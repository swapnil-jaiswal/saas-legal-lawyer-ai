// S1-7 ROUTE. POST /v1/reading. Contract: ../signaturesReading.ts and @arzi/core/apiReading.
//
// One order and nothing else, the same order routes/model.ts keeps: method, bytes and shape, sign-in without a need,
// configuration, prompts, prices, ONE claimDoc for the upper bound of this call, ONE upstream call, then exactly one
// settleDoc (the actual cost, the reserved amount, or a release that is proven unbilled), and the answer.
// A release that is proven unbilled: a documented provider error with no usage in it (decision 6) is such a proof for
// Anthropic, and each adapter decides which of its failures are unbilled.
//
// One model call has two ways to be chosen, exactly as in routes/model.ts. Without MODELS_JSON the MODEL_CONFIG_JSON
// path below runs as it always has. With MODELS_JSON the choice of this request's wire task is resolved by
// configuration, MODEL_CONFIG_JSON takes no part in the request, and the call goes through the provider adapter; the
// claimDoc, the settlement, the waitUntil and the answer stay ONE block of code shared by both.
//
// A document is ONE unit of the month's summaryReview allowance whatever the number of parts, the join, the retries
// and the follow-ups, because every call of a document carries the same docId and the ledger counts a docId once.
// Every fixed reply below is a plain sentence: no request text, no page text, no prompt text and no upstream text
// ever reaches a reply or a log.
import { ERROR_STATUS, MAX_MODEL_BODY_BYTES } from '@arzi/core/api'
import { readTextLimited } from '../http'
import type { ErrorBody, ErrorCode } from '@arzi/core/api'
import { FOLLOW_UPS_USED_MESSAGE, NO_READING_PROMPT_MESSAGE } from '@arzi/core/apiReading'
import type { ReadingRequest, ReadingResponse, ReadingWirePage, ReadingWireTask } from '@arzi/core/apiReading'
import { MAX_FOCUS_CHARS, READING_MAX_PARTS, READING_PART_MAX_CHARS, READING_REFERENCE_MAX_CHARS } from '@arzi/core/reading/contract'
import type { ReadingTask } from '@arzi/core/reading/contract'
import { DOCUMENT_USED_UP, DOCUMENT_USED_UP_WORDS } from '@arzi/core/reading/docUsedUp'
import { readingOutputState } from '@arzi/core/reading/readingResult'
import { paperKeyOf } from '@arzi/core/period'
import type { PaperKey } from '@arzi/core/period'
import { usageSnapshot } from '@arzi/core/quota'
import { reserveInputTokens, utf8Bytes } from '@arzi/core/reserve'
import { messageFor } from '@arzi/core/messages'
import type { LimitReachedBody } from '@arzi/core/limits'
import type { ModelPrice, Prices, TokenUsage } from '@arzi/core/types'
import type { CostMicroUsdFn, EstimateMaxCostFn } from '@arzi/core/signatures'
import type { AnthropicCall, CallAnthropic, ModelConfig, PromptName, PromptRecord,
  RouteDepsBase } from '../signatures'
import type { PromptStore } from '../signatures'
import type { Env } from '../env'
import { READING_PROMPTS } from '../signaturesReading'
import type { DocClaimResult, DocLedger, DocNeed, DocPurpose } from '../signaturesReading'
import { readingTool } from '../upstream/readingSchema'
import { markNotTallied } from '../admin/tally'
import { BUSY_STATUSES, SETTINGS_STATUSES } from './model'
import { resolveModel } from '../modelsConfig'
import { notConfiguredMessage } from '../signaturesProvider'
import type { ProviderId, ProviderOutcome, ProviderRouteDeps } from '../signaturesProvider'
import { layModels, readRecord } from './laidModels'

/** The tool schema of every reading task is this piece's own, in upstream/readingSchema.ts (readingTool).
 *  Like ModelRouteDeps, with the document ledger beside the usage ledger (deps.ledger is used for getUsage only). */
export interface ReadingRouteDeps extends RouteDepsBase, ProviderRouteDeps {
  docLedger: DocLedger | null; prompts: PromptStore; callAnthropic: CallAnthropic
  prices: Prices | null; config: ModelConfig | null; estimate: EstimateMaxCostFn; cost: CostMicroUsdFn; fetchImpl: typeof fetch
}
export type HandleReading = (req: Request, env: Env, deps: ReadingRouteDeps) => Promise<Response>

/** Fixed texts only: no part of a request or of an upstream answer ever reaches a reply. */
const MESSAGES = {
  badRequest: 'The request is missing a valid field.',
  methodNotAllowed: 'This route does not take that method.',
  payloadTooLarge: 'The request is too large.',
  notConfigured: 'The relay is not configured for model calls.',
  quotaExceeded: 'The monthly allowance for reading documents is used up.',
  spendCeilingReached: 'The monthly model spend ceiling is reached.',
  servicePaused: 'This service is paused for now by the person who runs the app. Try again later.',
  // A finished reading is not a spent month: its own code and its own words (reading/docUsedUp.ts).
  documentUsedUp: DOCUMENT_USED_UP_WORDS.en,
  upstreamUnavailable: 'A service the relay needs could not be reached.',
  upstreamError: 'The model could not answer this request.',
  upstreamTimeout: 'The model did not answer in time.',
  modelBusy: 'The model service is busy. Please try again in a few minutes.',
} as const satisfies Record<string, string>

/** The task names the wire allows, in one place: anything else is a bad request before the prompt is read. */
const WIRE_TASKS: readonly ReadingWireTask[] = ['reading_summary', 'reading_review', 'reading_followup',
  'reading_join']

/** A docId is an opaque UUID made in the browser, never a name or a file name. It is written in ONE form, the lower
 *  case one: a caller that sends another case of the same UUID is refused here rather than folded, so the browser is
 *  told its mistake instead of a document quietly becoming a second one. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const MAX_REQUEST_ID_CHARS = 128
/** A follow-up question is 1 to 1000 characters of already masked text. */
const MAX_QUESTION_CHARS = 1_000
/** One part: 0 <= index < count <= READING_MAX_PARTS. */
const MAX_PARTS = READING_MAX_PARTS
/** A join needs at least two parts: one part is sent on its own and never joined. */
const MIN_JOIN_PARTS = 2
/** What the service adds to a request by itself: the wrapping of messages and the text that explains the tool. */
const INPUT_OVERHEAD_TOKENS = 1_000

type Json = Record<string, unknown>

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isText = (value: unknown): value is string => typeof value === 'string' && value.length > 0

const isWireTask = (value: unknown): value is ReadingWireTask =>
  (WIRE_TASKS as readonly unknown[]).includes(value)

/** A place numbered from 1: 'page' of a PDF, 'para' of a Word or text file. */
const isPage = (value: unknown): value is ReadingWirePage =>
  isObject(value)
  && (value.ref === 'page' || value.ref === 'para')
  && Number.isInteger(value.n) && (value.n as number) >= 1
  && typeof value.text === 'string'

/**
 * The part slice of a request. 0 <= index < count <= 8 for a part of a long document; a join and a follow-up always
 * send the whole of what THEY were given, so their part is exactly { index: 0, count: 1 }.
 */
function parsePart(value: unknown, task: ReadingWireTask): { index: number; count: number } | null {
  if (!isObject(value)) return null
  const { index, count } = value
  if (!Number.isInteger(index) || !Number.isInteger(count)) return null
  if ((index as number) < 0 || (count as number) < 1 || (count as number) > MAX_PARTS) return null
  if ((index as number) >= (count as number)) return null
  if (task === 'reading_join' || task === 'reading_followup') {
    return (index === 0 && count === 1) ? { index: 0, count: 1 } : null
  }
  return { index: index as number, count: count as number }
}

/**
 * The shape check. A field that is missing, of the wrong type or out of range makes the whole request a bad request,
 * so nothing downstream has to trust the body. The task picks the fields that must be there: a summary or a review
 * carries pages and nothing else, a follow-up adds its question, a join carries no pages but the results of at least
 * two parts and the purpose those parts were read for. Decision 10: a review may also carry `reference`, a non-empty
 * list of the second paper's pages within READING_REFERENCE_MAX_CHARS; no other task may carry it.
 */
function parseRequest(value: unknown): ReadingRequest | null {
  if (!isObject(value)) return null
  const { task, docId, requestId } = value
  if (!isWireTask(task)) return null
  // Decision 10: the second paper rides only with a review; any other task carrying the field is a bad request.
  const hasReference = value.reference !== undefined
  if (hasReference && task !== 'reading_review') return null
  if (typeof docId !== 'string' || !UUID.test(docId)) return null
  if (!isText(requestId) || requestId.length > MAX_REQUEST_ID_CHARS) return null
  const part = parsePart(value.part, task)
  if (part === null) return null
  // The one language a request may ask its text in: the exact string 'hi', or no field at all.
  if (value.language !== undefined && value.language !== 'hi') return null
  const language = value.language === 'hi' ? { language: 'hi' as const } : {}
  // The advocate's optional focus on a summary: 1 to MAX_FOCUS_CHARS characters, never blank. It is refused on any
  // other task, so a review, a follow-up or a join of a review never carries it.
  let focus: string | undefined
  if (value.focus !== undefined) {
    if (typeof value.focus !== 'string') return null
    const trimmed = value.focus.trim()
    if (trimmed.length === 0 || trimmed.length > MAX_FOCUS_CHARS) return null
    focus = trimmed
  }
  // One masked UUID, the same for every call of this document; never a name, and never a file name.
  const id = docId.toLowerCase()

  if (task === 'reading_join') {
    if (!Array.isArray(value.pages) || value.pages.length !== 0) return null
    if (value.question !== undefined) return null
    const purpose = value.purpose
    if (purpose !== 'summary' && purpose !== 'review') return null
    // A focus rides only with a summary join; a review join carrying it is a bad request.
    if (focus !== undefined && purpose !== 'summary') return null
    const partResults = value.partResults
    if (!Array.isArray(partResults)) return null
    if (partResults.length < MIN_JOIN_PARTS || partResults.length > MAX_PARTS) return null
    return { task, docId: id, requestId, part, pages: [], partResults, purpose, ...language,
      ...(focus === undefined ? {} : { focus }) }
  }
  // A focus belongs to a summary alone: a review or a follow-up carrying the field is a bad request.
  if (focus !== undefined && task !== 'reading_summary') return null

  if (value.partResults !== undefined || value.purpose !== undefined) return null
  // At least one page, each with its own place; the page text of one request is bounded here, so a part can never be
  // larger than the contract allows whatever the body's own byte count was.
  const pages = value.pages
  if (!Array.isArray(pages) || pages.length === 0) return null
  if (!pages.every(isPage)) return null
  let chars = 0
  for (const page of pages as ReadingWirePage[]) chars += page.text.length
  if (chars > READING_PART_MAX_CHARS) return null

  if (task === 'reading_followup') {
    const question = value.question
    if (typeof question !== 'string' || question.trim().length === 0) return null
    if (question.length > MAX_QUESTION_CHARS) return null
    return { task, docId: id, requestId, part, pages: pages as ReadingWirePage[], question, ...language }
  }
  if (value.question !== undefined) return null
  const focusField = focus === undefined ? {} : { focus }
  if (!hasReference) return { task, docId: id, requestId, part, pages: pages as ReadingWirePage[], ...language,
    ...focusField }

  // The second paper (decision 10): a non-empty list of places, within its own cap and together with the paper's
  // pages within the part cap, so one request never passes READING_PART_MAX_CHARS.
  const reference = value.reference
  if (!Array.isArray(reference) || reference.length === 0) return null
  if (!reference.every(isPage)) return null
  let refChars = 0
  for (const page of reference as ReadingWirePage[]) refChars += page.text.length
  if (refChars > READING_REFERENCE_MAX_CHARS) return null
  if (chars + refChars > READING_PART_MAX_CHARS) return null
  return { task, docId: id, requestId, part, pages: pages as ReadingWirePage[],
    reference: reference as ReadingWirePage[], ...language }
}

/** True when a point of any part result names a place in the second paper (refPage, refPara or refQuote). */
function partsCarryReference(partResults: unknown): boolean {
  if (!Array.isArray(partResults)) return false
  return partResults.some((part: unknown) => {
    const points = typeof part === 'object' && part !== null ? (part as { points?: unknown }).points : undefined
    return Array.isArray(points) && points.some((point: unknown) => typeof point === 'object' && point !== null
      && ('refPage' in point || 'refPara' in point || 'refQuote' in point))
  })
}

/** The instruction added for a summary with a focus: the ratio on that point first, with its paragraph number. */
const focusInstruction = (focus: string): string =>
  `The advocate's case concerns: ${focus}. Begin the summary with the ratio decidendi relevant to this point, with its paragraph number, before the facts, issues, findings and order. If the judgment holds no ratio on this point, say so in one line.`

/**
 * The user message is the data of the request and nothing more: the instructions are the prompt records in KV.
 * Pages go as numbered blocks, one block per page or paragraph, in the order the browser read them; a follow-up
 * adds its question after them; a join carries the results of the parts it joins and the purpose they were read for.
 * A summary with a focus carries the focus instruction as its own clearly separated block; without one the message
 * is exactly today's.
 */
function userText(request: ReadingRequest): string {
  if (request.task === 'reading_join') {
    const head = request.focus !== undefined && request.purpose === 'summary'
      ? `${focusInstruction(request.focus)}\n\n` : ''
    return `${head}Purpose: ${request.purpose ?? ''}\n\nPart results:\n${JSON.stringify(request.partResults ?? [])}`
  }
  const blockOf = (page: ReadingWirePage): string =>
    `${page.ref === 'page' ? 'Page' : 'Para'} ${page.n}:\n${page.text}`
  const blocks = request.pages.map(blockOf).join('\n\n')
  if (request.task === 'reading_followup') return `${blocks}\n\nQuestion: ${request.question ?? ''}`
  // Decision 10: the paper's blocks first, then a marker naming the second paper, then its own blocks. Without a
  // reference the message is exactly today's.
  if (request.reference !== undefined) {
    return `${blocks}\n\nSecond paper:\n\n${request.reference.map(blockOf).join('\n\n')}`
  }
  if (request.focus !== undefined) return `${blocks}\n\n${focusInstruction(request.focus)}`
  return blocks
}

/** One fixed reply for one failure code: never the input, never the upstream text. */
const fail = (deps: ReadingRouteDeps, code: ErrorCode, message: string): Response => {
  const body: ErrorBody = { error: { code, message } }
  return deps.respond(ERROR_STATUS[code], body)
}

/**
 * A ledger write after the call: it is awaited so the answer is only given once the money is reconciled. A rejected
 * write is swallowed: the outcome stays one of reserved, settled or released, and text that exists is never withheld.
 */
const awaitable = (work: () => Promise<void>): Promise<void> => {
  let started: Promise<void>
  try {
    started = work()
  } catch {
    return Promise.resolve()
  }
  return started.catch(() => undefined)
}

/** Every call of a document is the same single unit: only a follow-up asks for the follow-up branch of the claim. */
const purposeOf = (task: ReadingWireTask): DocPurpose => task === 'reading_followup' ? 'followup' : 'read'

/** What the call is for (PLAN3 K12, piece A6): a follow-up is 'followup', a read is its task ('summary' or
 *  'review'), and a join is the reading it joins. The ledger counts it under paper and never refuses on it. */
const paperOf = (request: ReadingRequest): PaperKey => {
  const task: 'summary' | 'review' = request.task === 'reading_review'
    || (request.task === 'reading_join' && request.purpose === 'review') ? 'review' : 'summary'
  return paperKeyOf({ kind: 'doc', purpose: purposeOf(request.task), task })
}

/** The reading task the strict reader judges this answer by: a join is judged as the reading it joins. */
const outputTaskOf = (request: ReadingRequest): ReadingTask => {
  switch (request.task) {
    case 'reading_summary': return 'summary'
    case 'reading_review': return 'review'
    case 'reading_followup': return 'followup'
    case 'reading_join': return request.purpose === 'review' ? 'review' : 'summary'
  }
}

/** The pages the relay itself can see in a request: the places it is asked to read, once each, pages only. */
const pageNumbers = (pages: readonly ReadingWirePage[]): number[] => {
  const numbers: number[] = []
  for (const page of pages) if (page.ref === 'page' && !numbers.includes(page.n)) numbers.push(page.n)
  return numbers
}

/** Today's configuration of one model call: MODEL_CONFIG_JSON, its prices and the Anthropic key, all present. */
interface LegacyCallSettings { config: ModelConfig; prices: Prices; apiKey: string }

/**
 * Today's configuration, read once after sign-in and before the prompts, exactly where that check has always stood: a
 * config, a price table or a key that is missing or empty leaves the route unconfigured, with the same fixed text.
 */
const legacySettings = (config: ModelConfig | null, prices: Prices | null, apiKey: string | undefined):
  LegacyCallSettings | null =>
  config === null || prices === null || apiKey === undefined || apiKey === ''
    ? null
    : { config, prices, apiKey }

/** The one path a request takes: the models path on the laid settings, or the MODEL_CONFIG_JSON path kept as it is. */
export const handleReading: HandleReading = async (req, env, deps) => {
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
  const request = parseRequest(raw)
  if (request === null) return fail(deps, 'bad_request', MESSAGES.badRequest)

  // Sign-in and the usage read first, without a need: this route claims later, once it knows the upper bound.
  let signedIn: Awaited<ReturnType<ReadingRouteDeps['authorize']>>
  try {
    signedIn = await deps.authorize(req, env, deps)
  } catch {
    return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
  }
  if (!signedIn.ok) return signedIn.response

  // The document ledger is the only place a unit, a follow-up or a reservation is counted. Without it nothing is
  // claimed and nothing is sent: a document that could not be counted is never read for free.
  const docLedger = deps.docLedger
  if (docLedger === null) return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)

  // Which path this request is on: MODELS_JSON's per-use configuration, or today's MODEL_CONFIG_JSON. The old path's
  // configuration is read here, before the prompts, exactly where it has always been read; on the MODELS_JSON path
  // neither MODEL_CONFIG_JSON nor deps.config takes any part in the request (decision 2). M2c: the stored record is
  // laid over the settings; only a covered task on the legacy path takes the models path.
  const models = deps.models ?? null
  const legacy = models === null ? legacySettings(deps.config, deps.prices, env.ANTHROPIC_API_KEY) : null
  if (models === null && legacy === null) {
    return fail(deps, 'not_configured', MESSAGES.notConfigured)
  }
  // The stored model settings record is read once after the sign-in, started beside the prompt reads so it adds no
  // waiting of its own. A failed read is the settings file (and one neutral line).
  const recordRead = readRecord(deps.ledger)

  // The common record, the task's reading record and, for Hindi, the language record: a missing one is answered
  // before anything is claimed or sent, so an unconfigured relay costs the advocate no unit.
  const promptName = READING_PROMPTS[request.task]
  const needsLanguage = request.language === 'hi'
  let common: PromptRecord | null
  let prompt: PromptRecord | null
  let language: PromptRecord | null
  try {
    ;[common, prompt, language] = await Promise.all([deps.prompts.get('system.common'),
      deps.prompts.get(promptName as PromptName), needsLanguage ? deps.prompts.get('system.language.hi') : null])
  } catch {
    return fail(deps, 'not_configured', MESSAGES.notConfigured)
  }
  if (common === null || prompt === null || (needsLanguage && language === null)) {
    return fail(deps, 'not_configured', NO_READING_PROMPT_MESSAGE)
  }
  const laid = layModels(models, deps.prices, deps.config, await recordRead)
  const onModelsPath = laid.usesModels(request.task)

  // What the one call is, and how it goes out. Both paths fill these; the claimDoc, the settlement, the waitUntil and
  // the answer below are ONE block shared by both, so the money is handled the same way whatever chose the model.
  let model: string
  let price: ModelPrice
  let maxInputTokens: number
  let maxOutputTokens: number
  /** Set only when MODELS_JSON chose this call: the failure log then carries the provider beside the model. */
  let provider: ProviderId | undefined
  let send: (sentCall: AnthropicCall) => Promise<ProviderOutcome>

  if (onModelsPath) {
    // The one choice of this wire task, checked whole before anything is claimed or sent (decision 3). A refusal names
    // the first setting that is missing or invalid, never a value, and answers 503 before any claim or call.
    if (laid.models === null) return fail(deps, 'not_configured', MESSAGES.notConfigured)
    const resolved = resolveModel({
      models: laid.models,
      task: request.task,
      tier: prompt.tier,
      promptMaxOutputTokens: prompt.maxOutputTokens,
      prices: laid.prices,
      keys: { ANTHROPIC_API_KEY: env.ANTHROPIC_API_KEY, OPENAI_API_KEY: env.OPENAI_API_KEY },
    })
    if (!resolved.ok) return fail(deps, 'not_configured', notConfiguredMessage(resolved.setting))
    const callProvider = deps.callProvider
    if (callProvider === undefined) return fail(deps, 'not_configured', notConfiguredMessage('MODELS_JSON'))
    const target = resolved.target
    // The target decides everything the call is bounded by: its model, its enforced input ceiling, its effective output
    // limit (the use's own, or the prompt's) and its price, which the estimate and the actual cost both use.
    model = target.model
    price = target.price
    maxInputTokens = target.maxInputTokens
    maxOutputTokens = target.maxOutputTokens
    provider = target.provider
    send = (sentCall) => callProvider(target, sentCall, deps.fetchImpl)
  } else {
    // Today's path, unchanged: MODEL_CONFIG_JSON names the model, PRICES_JSON its price, the config its input ceiling,
    // the prompt record its output limit, and deps.callAnthropic makes the one call.
    if (legacy === null) return fail(deps, 'not_configured', MESSAGES.notConfigured)
    const { config, prices, apiKey } = legacy
    model = prompt.tier === 'drafting' ? config.drafting : config.light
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
    const anthropicDeps = { apiKey, version: config.anthropicVersion, timeoutMs: config.timeoutMs,
      messagesUrl: config.messagesUrl, outputMode: config.outputMode, fetchImpl: deps.fetchImpl }
    send = (sentCall) => deps.callAnthropic(sentCall, anthropicDeps)
  }

  const call: AnthropicCall = {
    model,
    // The records in order, joined by a blank line: common, task, and the language record when one was asked for.
    system: [common.text, prompt.text, ...(language === null ? [] : [language.text])].join('\n\n'),
    user: userText(request),
    // A join of a review allows the reference fields only when one of its parts carried one (TX M1): a review with no
    // second paper keeps today's schema byte for byte. A join request never has `reference` itself.
    tool: readingTool(request.task, prompt.toolDescription, {
      reference: request.reference !== undefined
        || (request.task === 'reading_join' && request.purpose === 'review' && partsCarryReference(request.partResults)),
      ratio: request.focus !== undefined,
    }),
    maxOutputTokens,
  }
  // A token is at least one byte, so the bytes are a true upper bound on the input that will be billed. Without this
  // check a request larger than the configured ceiling would cost more than was reserved for it. The browser plans
  // each part under READING_PART_MAX_BYTES, which leaves room for these fixed additions and the prompt records.
  const systemBytes = utf8Bytes(call.system)
  const userBytes = utf8Bytes(call.user)
  const toolBytes = utf8Bytes(JSON.stringify(call.tool))
  if (systemBytes + userBytes + toolBytes + INPUT_OVERHEAD_TOKENS > maxInputTokens) {
    return fail(deps, 'payload_too_large', MESSAGES.payloadTooLarge)
  }
  // T1 (PLAN3, not behind the rule switch: it only ever lowers a reserve): on BOTH configuration paths reserve on this
  // request's measured bytes (the system text with any language record, the page text and the serialized tool) rather
  // than the whole configured ceiling. The byte check above keeps the ceiling as the hard bound: the reserve is never
  // above the ceiling and never below the bytes the call can bill.
  maxInputTokens = reserveInputTokens({ systemBytes, userBytes, toolBytes, ceiling: maxInputTokens })

  // The bound covers the enforced input ceiling, the prompt's own output limit and the price of the chosen model.
  let maxCostMicroUsd: number
  try {
    maxCostMicroUsd = deps.estimate({ maxInputTokens, maxOutputTokens, price })
  } catch {
    return fail(deps, 'not_configured', MESSAGES.notConfigured)
  }
  // A call that costs nothing would never be counted, so a price of zero is a broken config and not a free call.
  if (!Number.isSafeInteger(maxCostMicroUsd) || maxCostMicroUsd <= 0) {
    return fail(deps, 'not_configured', MESSAGES.notConfigured)
  }

  // Exactly ONE claimDoc for every task of the document, with the one docId the browser made: the ledger counts the
  // document once, a follow-up adds its own count and no part, retry or join adds another unit. The pages of this
  // request go with it, so the ledger can count the pages of the document it has seen.
  const need: DocNeed & { pages: number[]; paper: PaperKey } = {
    docId: request.docId, purpose: purposeOf(request.task), maxCostMicroUsd,
    pages: pageNumbers(request.pages), paper: paperOf(request),
  }
  let claimed: DocClaimResult
  try {
    claimed = await docLedger.claimDoc(signedIn.account, signedIn.month, need, signedIn.limits)
  } catch {
    // The claim may have been recorded before it failed, so the app cannot tell whether a unit was counted.
    // The ledger is the service that just failed, so this answer must not add a tally request to it.
    return markNotTallied(fail(deps, 'upstream_error', MESSAGES.upstreamError))
  }
  if (!claimed.ok) {
    // PLAN3 3b: a cap stopped the claim; the 429 carries the limit and its end and never goes through fail().
    if (claimed.reason === 'limit_reached') {
      const body = { error: { code: 'limit_reached', message: messageFor('limit_reached') }, limit: claimed.stop.limit,
        untilMs: claimed.stop.untilMs } satisfies LimitReachedBody
      return deps.respond(429, body)
    }
    // The owner paused drafting on the admin page: 503 service_paused with its own fixed words, and no model call.
    if (claimed.reason === 'service_paused') return fail(deps, 'service_paused', MESSAGES.servicePaused)
    // A used-up follow-up allowance is answered as a quota refusal with its own fixed text; the other two refusals
    // keep the relay's words.
    if (claimed.reason === 'follow_up_limit') return fail(deps, 'quota_exceeded', FOLLOW_UPS_USED_MESSAGE)
    const message = claimed.reason === 'quota_exceeded' ? MESSAGES.quotaExceeded
      : claimed.reason === DOCUMENT_USED_UP ? MESSAGES.documentUsedUp : MESSAGES.spendCeilingReached
    return fail(deps, claimed.reason, message)
  }
  const reservation = claimed.reservation

  // A call that failed carries the one word that gives its place back; a good answer and a cut one carry nothing,
  // because a cut answer is still handed to the advocate and so counts like a success.
  let settledFailed = false
  let answeredModel: string | undefined
  const settle = (actualMicroUsd: number, failed?: 'failed'): Promise<void> => {
    if (failed !== undefined) settledFailed = true
    // M3: a settle above the reservation is the one signal the owner gets that a cap was passed by a provider
    // billing above its limits. Fixed word, kind of call, reserved and actual amounts only: no email, account,
    // matter or text. No answer changes.
    if (actualMicroUsd > reservation.microUsd) {
      const over = { event: 'over_reserve', task: request.task, reservedMicroUsd: reservation.microUsd, actualMicroUsd }
      // eslint-disable-next-line no-console -- the one line the owner can read on a settle above the reserve
      console.error(JSON.stringify(over))
    }
    const counting = { fn: promptName, model, ...(answeredModel === undefined ? {} : { answeredModel }) }
    return awaitable(() => failed === undefined
      ? docLedger.settleDoc(reservation, actualMicroUsd, undefined, counting)
      : docLedger.settleDoc(reservation, actualMicroUsd, failed, counting))
  }
  const release = (): Promise<void> => awaitable(() => docLedger.releaseDoc(reservation))

  // If the actual cost cannot be worked out, the reservation is settled in full: never less than was billed.
  const costOf = (usage: TokenUsage): number => {
    // An answered call always has input, so a count of zero is a missing count.
    if (usage.inputTokens === 0) return reservation.microUsd
    try {
      const counted = deps.cost(usage, price)
      if (Number.isSafeInteger(counted) && counted >= 0) return counted
    } catch {
      // falls through to the reserved amount
    }
    return reservation.microUsd
  }

  /**
   * The paid operation is ONE bounded promise: the one upstream call and then exactly one settlement for it, on every
   * path. It is registered with waitUntil BEFORE it is awaited, because Cloudflare can cancel a request's outstanding
   * work when the client disconnects, and a promise registered up front is not left unregistered while the call is in
   * flight. Nothing else waits on the client: the call has its own timeout and never takes the client's abort signal.
   */
  const paid: Promise<{ outcome: ProviderOutcome; costMicroUsd: number }> = (async () => {
    let outcome: ProviderOutcome
    try {
      outcome = await send(call)
    } catch {
      // The adapter swallows its own failures; one that escapes is a disconnect, so billing is unknown.
      outcome = { ok: false, kind: 'network', status: null, retryable: true, billing: 'unknown' }
    }
    answeredModel = outcome.answeredModel
    if (outcome.ok) {
      // A nonempty list in which every point is unusable (for example a page of zero) is not a success: the real
      // tokens are booked, the place is handled as a failed call, and the advocate is told it did not work. A cut
      // answer keeps its cutoff mark, so earlier parts are kept and the reading is marked incomplete.
      if (readingOutputState(outputTaskOf(request), outcome.toolInput) === 'unusable') {
        const failedOutcome: ProviderOutcome = { ok: false, kind: 'bad_response', status: 200, retryable: false,
          billing: 'usage', usage: outcome.usage, ...(outcome.truncated ? { cutoff: true as const } : {}) }
        await settle(costOf(outcome.usage), 'failed')
        return { outcome: failedOutcome, costMicroUsd: 0 }
      }
      const costMicroUsd = costOf(outcome.usage)
      // A cut-off answer is still given to the advocate, so it counts like a success: the unit, the read and the
      // follow-up stay counted, and the money is settled without the word that gives the place back.
      await settle(costMicroUsd)
      return { outcome, costMicroUsd }
    }
    if (outcome.billing === 'usage') {
      await settle(costOf(outcome.usage), 'failed')
    } else if (outcome.billing === 'none') {
      await release()
    } else {
      // Unknown billing settles the whole reservation: a call that may have run is never given back uncharged, and
      // the settled amount is reported as its cost (as routes/model.ts does), never shown as free.
      await settle(reservation.microUsd, 'failed')
      return { outcome, costMicroUsd: reservation.microUsd }
    }
    return { outcome, costMicroUsd: 0 }
  })()
  deps.waitUntil(paid.catch(() => undefined))
  const { outcome } = await paid

  // A cut-off answer whose JSON could not be read still reaches the browser as cut off: it carries no parseable
  // output of its own and is marked truncated, so earlier parts are kept and the reading is marked incomplete.
  const cutoff = !outcome.ok && outcome.cutoff === true
  // L7: one fixed line for a cut-off call, so the owner can see an output limit set too low. Task, model and (on the
  // MODELS_JSON path) provider only: never the request, the page text, the prompt or any reply text.
  if ((outcome.ok && outcome.truncated) || cutoff) {
    const logged = provider === undefined
      ? { event: 'model_call_cut_off', task: request.task, model }
      : { event: 'model_call_cut_off', task: request.task, model, provider }
    // eslint-disable-next-line no-console -- the one line the owner can read when a model answer is cut off
    console.error(JSON.stringify(logged))
  }
  if (!outcome.ok && !cutoff) {
    // The same single fixed log line routes/model.ts writes: the kind and the status only, so a fault can be
    // found; never the request, the page text, the reply, the key or the account. On the MODELS_JSON path the
    // provider is added after the model; on the old path the line stays as model.ts writes it.
    const logged = provider === undefined
      ? { event: 'model_call_failed', task: request.task, model, kind: outcome.kind, status: outcome.status }
      : { event: 'model_call_failed', task: request.task, model, provider, kind: outcome.kind, status: outcome.status }
    // eslint-disable-next-line no-console -- the one line the owner can read when the live model call fails
    console.error(JSON.stringify(logged))
    // A failure an adapter marks as needing the owner (money, not a retry) is answered like a refused key only
    // when the provider proved nothing was billed; a failure that may have counted cannot say nothing was set up.
    if (outcome.ownerAction === true) {
      return outcome.billing === 'none'
        ? fail(deps, 'not_configured', MESSAGES.notConfigured)
        : fail(deps, 'upstream_error', MESSAGES.upstreamError)
    }
    // The drafting route's own rule: a refused key, account or model name needs the owner, and a busy service a wait.
    if (outcome.kind === 'http_error' && outcome.status !== null) {
      if (SETTINGS_STATUSES.has(outcome.status)) {
        return outcome.billing === 'none'
          ? fail(deps, 'not_configured', MESSAGES.notConfigured)
          : fail(deps, 'upstream_error', MESSAGES.upstreamError)
      }
      if (BUSY_STATUSES.has(outcome.status)) {
        // upstream_unavailable promises nothing was billed; a busy answer that may have billed cannot say so.
        return outcome.billing === 'none'
          ? fail(deps, 'upstream_unavailable', MESSAGES.modelBusy)
          : fail(deps, 'upstream_busy', MESSAGES.modelBusy)
      }
    }
    return outcome.kind === 'timeout'
      ? fail(deps, 'upstream_timeout', MESSAGES.upstreamTimeout)
      : fail(deps, 'upstream_error', MESSAGES.upstreamError)
  }

  // The monitor is what the month holds after the settling, not what it held at the claim: the usage is read again
  // when a usage ledger is wired, and a failed settlement gives back the unit and the follow-up it took at the claim.
  // A follow-up count above the limit is clamped, so a screen never shows a negative number left.
  let monthRecord = claimed.record
  const usageLedger = deps.ledger
  if (usageLedger !== null) {
    try {
      monthRecord = await usageLedger.getUsage(signedIn.account, signedIn.month)
    } catch {
      // A ledger that cannot be read leaves the claim's record in place; the answer is never withheld for it.
    }
  } else if (settledFailed && claimed.countsNew) {
    monthRecord = { ...claimed.record, summaryReview: Math.max(0, claimed.record.summaryReview - 1) }
  }
  const limit = signedIn.limits.followUpsPerDocument
  const failedFollowUp = settledFailed && request.task === 'reading_followup' ? 1 : 0
  const used = Math.max(0, claimed.followUpsUsed - failedFollowUp)
  const body: ReadingResponse = {
    task: request.task,
    requestId: request.requestId,
    output: outcome.ok ? outcome.toolInput : null,
    truncated: outcome.ok ? outcome.truncated : true,
    summaryReview: usageSnapshot(monthRecord, signedIn.limits).summaryReview,
    followUps: { used, limit, remaining: Math.max(0, limit - used) },
  }
  return deps.respond(200, body)
}
