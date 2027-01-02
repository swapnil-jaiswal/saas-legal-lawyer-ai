// PLAN3 3c ROUTE: POST /v1/reading/estimate, the cost estimate before a long reading.
//
// Same sign-in and request rules as POST /v1/reading: method, bytes (MAX_MODEL_BODY_BYTES), shape, sign-in without a
// need. It makes NO claim, calls NO model and writes NO key: it reads the model, prompt and prices only to run the
// pure estimateReading, and reads the allowance, the India day and the document cap through the read-only ledger op.
// The answer carries the estimate and the smallest room left (leftMicroUsd), or null when the rule is off or no
// dollar limit applies (rule off answers null whatever is stored, period or none).
import { ERROR_STATUS, MAX_MODEL_BODY_BYTES } from '@arzi/core/api'
import { readTextLimited } from '../http'
import type { ErrorBody, ErrorCode } from '@arzi/core/api'
import { NO_READING_PROMPT_MESSAGE } from '@arzi/core/apiReading'
import { READING_MAX_PARTS, READING_PART_MAX_BYTES, READING_PART_MAX_CHARS } from '@arzi/core/reading/contract'
import { estimateReading, leftOf } from '@arzi/core/readingEstimate'
import type { ReadingEstimateRequest as CoreEstimateRequest, ReadingPart } from '@arzi/core/readingEstimate'
import type { ReadingEstimateRequest, ReadingEstimateResponse } from '@arzi/core/readingEstimateApi'
import { parseReadingEstimateRequest } from '@arzi/core/readingEstimateApi'
import { utf8Bytes } from '@arzi/core/reserve'
import type { ModelPrice, Prices } from '@arzi/core/types'
import type { ModelConfig, PromptName, PromptRecord, PromptStore } from '../signatures'
import type { RouteDepsBase } from '../signatures'
import type { Env } from '../env'
import { READING_PROMPTS } from '../signaturesReading'
import { readingTool } from '../upstream/readingSchema'
import { resolveModel } from '../modelsConfig'
import { notConfiguredMessage } from '../signaturesProvider'
import type { ProviderRouteDeps } from '../signaturesProvider'
import { createReadingEstimateLedger } from '../ledgerReadingEstimate'
import { readModelsRecordFrom } from '../ledgerDo'
import { layModels, readRecord } from './laidModels'

export interface ReadingEstimateRouteDeps extends RouteDepsBase, ProviderRouteDeps {
  prompts: PromptStore; prices: Prices | null; config: ModelConfig | null
}
export type HandleReadingEstimate = (req: Request, env: Env, deps: ReadingEstimateRouteDeps) => Promise<Response>

/** Fixed texts only, the same words the reading route uses. */
const MESSAGES = {
  badRequest: 'The request is missing a valid field.',
  methodNotAllowed: 'This route does not take that method.',
  payloadTooLarge: 'The request is too large.',
  notConfigured: 'The relay is not configured for model calls.',
  upstreamUnavailable: 'A service the relay needs could not be reached.',
} as const satisfies Record<string, string>

/** One printed judgment page is about 2,667 characters (150 pages, 400,000 characters in readingLong.test.ts). */
const ESTIMATE_PAGE_CHARS = Math.ceil(400_000 / 150)
/** The most pages the estimate counts: what the reading contract's maximum parts can carry. */
const ESTIMATE_MAX_PAGES = Math.floor((READING_MAX_PARTS * READING_PART_MAX_CHARS) / ESTIMATE_PAGE_CHARS)

const fail = (deps: ReadingEstimateRouteDeps, code: ErrorCode, message: string): Response => {
  const body: ErrorBody = { error: { code, message } }
  return deps.respond(ERROR_STATUS[code], body)
}

/** Today's configuration of one model call, read the way the reading route reads it. */
interface LegacySettings { config: ModelConfig; prices: Prices }

const legacySettings = (config: ModelConfig | null, prices: Prices | null, apiKey: string | undefined):
  LegacySettings | null =>
  config === null || prices === null || apiKey === undefined || apiKey === ''
    ? null
    : { config, prices }

/**
 * M3: an optional planned part count and total byte count from the browser, the parts it really planned (a Hindi
 * paper is planned by UTF-8 bytes). Present and valid: the estimate uses them, with the count bounded to 1..8 and
 * the bytes to the whole document budget. Absent or damaged: today's pages rule stands, so an old client works.
 */
interface PlannedParts { plannedParts: number; totalBytes: number }
const MAX_PLANNED_BYTES = READING_MAX_PARTS * READING_PART_MAX_BYTES
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isWholePositive = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0
function plannedOf(raw: Record<string, unknown>): PlannedParts | null {
  const count = raw['plannedParts']
  const bytes = raw['totalBytes']
  if (!isWholePositive(count) || !isWholePositive(bytes)) return null
  if (count > READING_MAX_PARTS || bytes > MAX_PLANNED_BYTES) return null
  if (Math.ceil(bytes / count) > READING_PART_MAX_BYTES) return null
  return { plannedParts: count, totalBytes: bytes }
}

/**
 * The parts one document of `pages` pages is read in: total text is pages x ESTIMATE_PAGE_CHARS, split evenly into
 * the fewest parts of at most READING_PART_MAX_CHARS, never more than READING_MAX_PARTS. Capped pages keep the
 * multiplication and the parts inside the safe integer range. Bytes equal characters (English-like prose).
 * M3: with planned fields, the parts the browser planned are used instead, each carrying its share of total bytes.
 */
function partsOf(pages: number, planned: PlannedParts | null): ReadingPart[] {
  if (planned !== null) {
    const base = Math.floor(planned.totalBytes / planned.plannedParts)
    const extra = planned.totalBytes % planned.plannedParts
    const plannedSoFar: ReadingPart[] = []
    for (let index = 0; index < planned.plannedParts; index += 1) {
      const bytes = base + (index < extra ? 1 : 0)
      plannedSoFar.push({ chars: bytes, bytes })
    }
    return plannedSoFar
  }
  const counted = Math.max(1, Math.min(pages, ESTIMATE_MAX_PAGES))
  const totalChars = counted * ESTIMATE_PAGE_CHARS
  const count = Math.max(1, Math.min(READING_MAX_PARTS, Math.ceil(totalChars / READING_PART_MAX_CHARS)))
  const parts: ReadingPart[] = []
  let left = totalChars
  for (let index = 0; index < count; index += 1) {
    const chars = Math.ceil(left / (count - index))
    parts.push({ chars, bytes: chars })
    left -= chars
  }
  return parts
}

export const handleReadingEstimate: HandleReadingEstimate = async (req, env, deps) => {
  if (req.method !== 'POST') return fail(deps, 'method_not_allowed', MESSAGES.methodNotAllowed)

  const read = await readTextLimited(req, MAX_MODEL_BODY_BYTES)
  if (read.kind === 'too_large') return fail(deps, 'payload_too_large', MESSAGES.payloadTooLarge)
  if (read.kind === 'unreadable') return fail(deps, 'bad_request', MESSAGES.badRequest)
  const text = read.text
  let raw: unknown
  try {
    raw = JSON.parse(text) as unknown
  } catch {
    return fail(deps, 'bad_request', MESSAGES.badRequest)
  }
  // M3: the closed request shape plus the two optional planned fields; any other key still makes it a bad request.
  if (!isRecord(raw)) return fail(deps, 'bad_request', MESSAGES.badRequest)
  const allowed = ['pages', 'purpose', 'plannedParts', 'totalBytes']
  if (!Object.keys(raw).every((key) => allowed.includes(key))) return fail(deps, 'bad_request', MESSAGES.badRequest)
  const request: ReadingEstimateRequest | null = parseReadingEstimateRequest({ pages: raw['pages'], purpose: raw['purpose'] })
  if (request === null) return fail(deps, 'bad_request', MESSAGES.badRequest)
  const planned = plannedOf(raw)

  // Sign-in first, without a need: the estimate claims nothing and counts nothing.
  let signedIn: Awaited<ReturnType<ReadingEstimateRouteDeps['authorize']>>
  try {
    signedIn = await deps.authorize(req, env, deps)
  } catch {
    return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
  }
  if (!signedIn.ok) return signedIn.response

  const models = deps.models ?? null
  const legacy = models === null ? legacySettings(deps.config, deps.prices, env.ANTHROPIC_API_KEY) : null
  if (models === null && legacy === null) return fail(deps, 'not_configured', MESSAGES.notConfigured)

  // M2c: the stored record text is read once after the sign-in, started beside the prompt reads so it adds no
  // waiting. A failed read is the settings file and one neutral line; the same layModels as the reading call gives
  // the same price.
  const recordRead = readRecord({ getModelsRecord: () => readModelsRecordFrom(env.USAGE_LEDGER) })

  const task: 'reading_summary' | 'reading_review' = request.purpose === 'review'
    ? 'reading_review' : 'reading_summary'
  const promptName = READING_PROMPTS[task]
  let common: PromptRecord | null
  let prompt: PromptRecord | null
  try {
    ;[common, prompt] = await Promise.all([deps.prompts.get('system.common'), deps.prompts.get(promptName as PromptName)])
  } catch {
    return fail(deps, 'not_configured', MESSAGES.notConfigured)
  }
  if (common === null || prompt === null) {
    return fail(deps, 'not_configured', NO_READING_PROMPT_MESSAGE)
  }

  let price: ModelPrice
  let maxInputTokens: number
  let maxOutputTokens: number
  const laid = layModels(models, deps.prices, deps.config, await recordRead)
  if (laid.usesModels(task)) {
    if (laid.models === null) return fail(deps, 'not_configured', MESSAGES.notConfigured)
    const resolved = resolveModel({
      models: laid.models,
      task,
      tier: prompt.tier,
      promptMaxOutputTokens: prompt.maxOutputTokens,
      prices: laid.prices,
      keys: { ANTHROPIC_API_KEY: env.ANTHROPIC_API_KEY, OPENAI_API_KEY: env.OPENAI_API_KEY },
    })
    if (!resolved.ok) return fail(deps, 'not_configured', notConfiguredMessage(resolved.setting))
    price = resolved.target.price
    maxInputTokens = resolved.target.maxInputTokens
    maxOutputTokens = resolved.target.maxOutputTokens
  } else {
    if (legacy === null) return fail(deps, 'not_configured', MESSAGES.notConfigured)
    const { config, prices } = legacy
    const model = prompt.tier === 'drafting' ? config.drafting : config.light
    const chosenPrice = prices.models[model]
    const ceiling = config.maxInputTokens[model]
    if (chosenPrice === undefined || ceiling === undefined) {
      return fail(deps, 'not_configured', MESSAGES.notConfigured)
    }
    if (!Number.isSafeInteger(ceiling) || ceiling <= 0) {
      return fail(deps, 'not_configured', MESSAGES.notConfigured)
    }
    if (!Number.isSafeInteger(prompt.maxOutputTokens) || prompt.maxOutputTokens <= 0) {
      return fail(deps, 'not_configured', MESSAGES.notConfigured)
    }
    price = chosenPrice
    maxInputTokens = ceiling
    maxOutputTokens = prompt.maxOutputTokens
  }

  // The pure estimate: the same system text, tool schema, ceiling and output limit a reading call would carry.
  const system = [common.text, prompt.text].join('\n\n')
  const tool = readingTool(task, prompt.toolDescription, { reference: false, ratio: false })
  const estimateRequest: CoreEstimateRequest = { parts: partsOf(request.pages, planned), referenceBytes: 0 }
  const estimate = estimateReading(
    estimateRequest,
    {
      systemBytes: utf8Bytes(system),
      toolBytes: utf8Bytes(JSON.stringify(tool)),
      ceilingTokens: maxInputTokens,
      maxOutputTokens,
    },
    { inPerMillion: price.inputUsdPerMTok, outPerMillion: price.outputUsdPerMTok },
  )

  const ns = env.USAGE_LEDGER
  if (ns === undefined) return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
  let rooms: Awaited<ReturnType<ReturnType<typeof createReadingEstimateLedger>['rooms']>>
  try {
    rooms = await createReadingEstimateLedger(ns).rooms(signedIn.account, signedIn.limits, deps.now().getTime())
  } catch {
    return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
  }
  const leftMicroUsd = rooms === null ? null : leftOf(rooms)
  const body: ReadingEstimateResponse = { aboutMicroUsd: estimate.aboutMicroUsd, leftMicroUsd }
  return deps.respond(200, body)
}
