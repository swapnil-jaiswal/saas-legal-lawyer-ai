// M4b: POST /v1/admin/models/test, /switch and /back. The route supplies everything the ledger acts must not trust
// from a browser: the version entry (family and ceiling from the stored list, prices from the body), the settings,
// the live prompt records of the group and their SHA-256 marks, and the present prices. Never prompt text, a sample,
// an answer or a key is logged or stored.
import { ERROR_STATUS } from '@arzi/core/api'
import type { ErrorCode } from '@arzi/core/api'
import { ADMIN_PREFIX } from '@arzi/core/apiAdmin'
import { costMicroUsd, estimateMaxCost, parsePrices } from '@arzi/core/prices'
import type { ModelPrice, Prices } from '@arzi/core/types'
import type { ModelSwitchGroup, ModelSwitchLevel, ModelSwitchPrices, ModelSwitchRefusal } from '@arzi/core/limits'
import type { Env } from '../env'
import { parseModelConfig } from '../config'
import { parseModelsConfig } from '../modelsConfig'
import { parsePromptRecord } from '../prompts'
import { promptTaskOf } from '../adminModels'
import { PROVIDER_ENDPOINTS, THINKING_LEVELS } from '../signaturesProvider'
import type { ModelTaskName } from '../signaturesProvider'
import { callAnthropic } from '../upstream/anthropic'
import { toolFor } from '../upstream/toolSchemas'
import { modelPayload } from '../modelPayload'
import { isValidSwitchPrices } from '../modelSwitchRules'
import type { ModelTestPass } from '../modelSwitchRules'
import { parseModelsRecord } from '../modelsRecord'
import type { ModelsRecord, RecordFamily, RecordGroupName, RecordVersion } from '../modelsRecord'
import { readModelsListStored } from '../ledgerModelsList'
import type { ModelEntry } from '../upstream/modelsList'
import { checkAdmin } from '../admin/adminAuth'
import type { AdminRouteDeps, AdminSessionClaim } from '../signaturesAdmin'
import type { AdminLaterAct, AdminLaterLedger, AdminLaterOp, ModelGroupPrompt, ModelGroupSettings, ModelsRead } from '../signaturesAdminLater'
import type { AnthropicCall, AnthropicOutcome, PromptRecord } from '../signatures'
import { MESSAGES } from './admin'
import { groupTasks, sampleRequestFor, sampleUserFor } from '../modelTestSamples'
import type { TestGroup } from '../modelTestSamples'

export type ModelsSwitchPath = 'test' | 'switch' | 'back'
export const MODELS_SWITCH_PREFIX = ADMIN_PREFIX + '/models/'
/** The most one test may cost and the most one UTC day of tests may cost (micro-USD). */
export const MODEL_TEST_MAX_MICRO_USD = 500_000
export const MODEL_TEST_DAY_MAX_MICRO_USD = 2_000_000
export const MODEL_TEST_TIMEOUT_MS = 60_000
/** A test never runs with a smaller output cap than this: a shorter one would fail good versions as cut off. */
const MODEL_TEST_MIN_OUTPUT_TOKENS = 2_000
/** How long the same press is answered from the first run. Later the test runs again. */
const SAME_PRESS_MS = 30_000
/** Room for the request's fixed parts; one token is never less than one byte of the rest. */
const REQUEST_OVERHEAD_TOKENS = 2_000
const DEFAULT_MAX_INPUT_TOKENS = 200_000
const FAMILIES: readonly RecordFamily[] = ['haiku', 'sonnet', 'opus', 'fable']
const GROUPS: readonly ModelSwitchGroup[] = ['draft', 'facts', 'change', 'support', 'read']
const REFUSALS: readonly string[] = [
  'needs_test', 'needs_reason', 'needs_verdict', 'drafting_locked', 'bad_price', 'check_price', 'not_usable',
  'nothing_before', 'stopped', 'changed', 'not_offered', 'test_limit',
]

export function modelsSwitchPath(pathname: string): ModelsSwitchPath | null {
  if (!pathname.startsWith(MODELS_SWITCH_PREFIX)) return null
  const tail = pathname.slice(MODELS_SWITCH_PREFIX.length)
  return tail === 'test' || tail === 'switch' || tail === 'back' ? tail : null
}

/** MODELS_SWITCH_ON absent (or another word): the three routes answer like an unknown admin path. */
export function modelsSwitchOn(env: Env): boolean {
  const raw = (env as unknown as { MODELS_SWITCH_ON?: unknown }).MODELS_SWITCH_ON
  return raw === 'true' || raw === '1'
}

type SwitchDeps = AdminRouteDeps & { laterLedger: AdminLaterLedger | null; fetchImpl?: typeof fetch }

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

const isGroup = (v: unknown): v is ModelSwitchGroup => typeof v === 'string' && (GROUPS as readonly string[]).includes(v)
const isLevel = (v: unknown): v is ModelSwitchLevel =>
  v === null || (typeof v === 'string' && (THINKING_LEVELS as readonly string[]).includes(v))
const isNonNegInt = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0

const exactKeys = (raw: unknown, required: readonly string[], optional: readonly string[] = []): raw is Record<string, unknown> => {
  if (!isPlainObject(raw)) return false
  const keys = Object.keys(raw)
  return required.every((k) => k in raw) && keys.every((k) => required.includes(k) || optional.includes(k))
}

function switchPricesOf(price: ModelPrice): ModelSwitchPrices {
  return {
    inputPerMillionUsd: price.inputUsdPerMTok,
    outputPerMillionUsd: price.outputUsdPerMTok,
    cacheReadPerMillionUsd: price.cachedInputUsdPerMTok ?? null,
    cacheWritePerMillionUsd: price.cacheWrite5mUsdPerMTok ?? price.cacheWrite1hUsdPerMTok ?? null,
  }
}

function modelPriceOf(prices: ModelSwitchPrices): ModelPrice {
  const price: ModelPrice = { inputUsdPerMTok: prices.inputPerMillionUsd, outputUsdPerMTok: prices.outputPerMillionUsd }
  if (prices.cacheReadPerMillionUsd !== null) price.cachedInputUsdPerMTok = prices.cacheReadPerMillionUsd
  if (prices.cacheWritePerMillionUsd !== null) price.cacheWrite1hUsdPerMTok = prices.cacheWritePerMillionUsd
  return price
}

function pricesInUse(env: Env): Prices | null {
  try {
    return parsePrices(env.PRICES_JSON ?? '')
  } catch {
    return null
  }
}

function settingsOf(env: Env): ModelGroupSettings {
  const models = parseModelsConfig(env.MODELS_JSON)
  const legacy = parseModelConfig(env.MODEL_CONFIG_JSON)
  return { models, legacy, prices: pricesInUse(env) }
}

function presentPricesOf(settings: ModelGroupSettings, model: string): ModelSwitchPrices | null {
  const price = settings.prices?.models[model]
  if (price === undefined) return null
  try {
    const out = switchPricesOf(price)
    return isValidSwitchPrices(out) ? out : null
  } catch {
    return null
  }
}

interface LivePrompt { name: string; raw: string | null; record: PromptRecord | null; task: ModelTaskName; tier: 'drafting' | 'light'; maxOutputTokens: number }

/** Live prompt records of one group, sorted by name. */
async function livePromptsOf(env: Env, group: TestGroup): Promise<LivePrompt[]> {
  const kv = env.ARZI_PROMPTS
  if (kv === undefined) return []
  const tasks = groupTasks(group)
  const names: string[] = []
  let cursor: string | undefined
  for (;;) {
    const page = cursor === undefined ? await kv.list({ prefix: 'prompt:' }) : await kv.list({ prefix: 'prompt:', cursor })
    for (const key of page.keys) names.push(key.name)
    if (page.list_complete) break
    cursor = page.cursor
  }
  names.sort()
  const out: LivePrompt[] = []
  for (const key of names) {
    const name = key.slice('prompt:'.length)
    const task = promptTaskOf(name)
    if (task === null || !tasks.includes(task)) continue
    let raw: string | null
    try {
      const value = await kv.get(key, 'text')
      raw = typeof value === 'string' ? value : null
    } catch {
      raw = null
    }
    let record: PromptRecord | null = null
    if (raw !== null) {
      try { record = parsePromptRecord(JSON.parse(raw) as unknown) } catch { record = null }
    }
    out.push({ name, raw, record, task, tier: record?.tier ?? (group === 'draft' || group === 'read' ? 'drafting' : 'light'),
      maxOutputTokens: record?.maxOutputTokens ?? 0 })
  }
  return out
}

async function commonRecordOf(env: Env): Promise<PromptRecord | null> {
  const kv = env.ARZI_PROMPTS
  if (kv === undefined) return null
  try {
    const raw = await kv.get('prompt:system.common', 'text')
    if (typeof raw !== 'string') return null
    return parsePromptRecord(JSON.parse(raw) as unknown)
  } catch {
    return null
  }
}

/** Version entry from the stored list and the record; family and ceiling from stored data, prices from the body. */
function versionEntryOf(
  model: string, prices: ModelSwitchPrices, level: ModelSwitchLevel, entries: readonly ModelEntry[] | null,
  record: ModelsRecord | null,
): RecordVersion | null {
  const listed = (entries ?? []).find((one) => one.id === model)
  const existing = record === null ? undefined
    : Object.values(record.versions).find((one) => one.model === model)
  let family: RecordFamily | null = null
  const line = listed?.line?.toLowerCase() ?? null
  if (line !== null && (FAMILIES as readonly string[]).includes(line)) family = line as RecordFamily
  if (family === null && existing !== undefined) family = existing.family
  if (family === null) return null
  return {
    family,
    model,
    maxInputTokens: existing?.maxInputTokens ?? DEFAULT_MAX_INPUT_TOKENS,
    // Thinking belongs to the group's own level, never to the shared version entry: keep the entry's field as it was.
    thinking: existing?.thinking ?? false,
    price: modelPriceOf(prices),
    testedAt: null,
  }
}

function isOfferedOrPresent(model: string, entries: readonly ModelEntry[] | null, record: ModelsRecord | null): boolean {
  if ((entries ?? []).some((one) => one.id === model && one.lifecycle !== 'retired')) return true
  if (record !== null) {
    if (Object.values(record.versions).some((one) => one.model === model)) return true
    for (const choice of Object.values(record.groups)) {
      if (choice !== undefined && record.versions[choice.version]?.model === model) return true
    }
  }
  return false
}

const sha256HexOf = async (deps: SwitchDeps, text: string): Promise<string> => {
  try {
    return await deps.auth.sha256Hex(text)
  } catch {
    return ''
  }
}

/** SHA-256 marks of the live prompt record texts; null when any of them could not be read. */
async function promptMarksOf(deps: SwitchDeps, prompts: readonly LivePrompt[]): Promise<string[] | null> {
  const marks: string[] = []
  for (const p of prompts) {
    if (p.raw === null || p.record === null) return null
    const mark = await sha256HexOf(deps, p.raw)
    if (mark === '') return null
    marks.push(mark)
  }
  return marks
}

const dayOf = (nowMs: number): string => new Date(nowMs).toISOString().slice(0, 10)

type LedgerAnswer = { ok: true; value: unknown } | { ok: false; reason: string }

async function readModelsState(ledger: AdminLaterLedger, session: AdminSessionClaim, nowMs: number):
  Promise<ModelsRead | null> {
  const answer = await ledger.read(session, nowMs, { view: 'models', month: new Date(nowMs).toISOString().slice(0, 7) }) as LedgerAnswer
  if (!answer.ok) return null
  return answer.value as ModelsRead
}

async function actOnce(
  ledger: AdminLaterLedger, session: AdminSessionClaim, nowMs: number, idempotencyId: string, act: AdminLaterAct,
): Promise<{ ok: true; value: unknown } | { ok: false; reason: string }> {
  const op: AdminLaterOp = { op: 'adminLaterAct', session, nowMs, idempotencyId, bodyHash: idempotencyId, act }
  void op
  const answer = await ledger.act(session, nowMs, idempotencyId, act, idempotencyId) as LedgerAnswer
  return answer
}

function categoryOf(outcome: AnthropicOutcome): 'pass' | 'format' | 'cut_off' | 'refused' | 'request' | 'no_answer' {
  if (outcome.ok) return outcome.truncated ? 'cut_off' : 'pass'
  if (outcome.kind === 'refusal') return 'refused'
  if (outcome.kind === 'timeout' || outcome.kind === 'network') return 'no_answer'
  if (outcome.kind === 'http_error' && outcome.status !== null && (outcome.status === 429 || outcome.status >= 500)) {
    return 'no_answer'
  }
  if (outcome.kind === 'http_error' && outcome.status !== null && outcome.status >= 400) return 'request'
  return 'format'
}

interface PlannedCall { task: ModelTaskName; call: AnthropicCall; maxMicroUsd: number }

const byteLength = (text: string): number => new TextEncoder().encode(text).length

/**
 * One call per prompt kind of the group, each bounded by its own real size, all together within the limit of one
 * test. Where the live output caps would pass it, every call gets the same smaller cap.
 */
function plannedCalls(
  group: TestGroup, prompts: readonly LivePrompt[], common: PromptRecord, model: string, price: ModelPrice,
): PlannedCall[] | 'not_usable' | 'test_limit' {
  const calls: { task: ModelTaskName; call: AnthropicCall; inputTokens: number }[] = []
  for (const task of groupTasks(group)) {
    const live = prompts.filter((p) => p.task === task)
    const sample = sampleRequestFor(task)
    const sectionId = (sample as { sectionId?: string } | null)?.sectionId
    const record = (live.find((p) => p.name === `section.${sectionId}`) ?? live[0])?.record ?? null
    if (record === null || sample === null) return 'not_usable'
    const user = task.startsWith('reading_') ? sampleUserFor(task)
      : modelPayload(sample, { common, task: record, language: null }, toolFor).user
    const call: AnthropicCall = {
      model, system: [common.text, record.text].join('\n\n'), user,
      tool: toolFor(task as Parameters<typeof toolFor>[0], record.toolDescription), maxOutputTokens: record.maxOutputTokens,
    }
    calls.push({ task, call,
      inputTokens: byteLength(call.system) + byteLength(user) + byteLength(JSON.stringify(call.tool)) + REQUEST_OVERHEAD_TOKENS })
  }
  // A price of 1 dollar per million tokens is 1 micro-dollar per token. One micro-dollar per call is kept for rounding.
  const inputMicroUsd = calls.reduce((sum, one) => sum + one.inputTokens * price.inputUsdPerMTok, 0)
  const forOutput = MODEL_TEST_MAX_MICRO_USD - inputMicroUsd - calls.length
  const wanted = calls.reduce((sum, one) => sum + one.call.maxOutputTokens, 0)
  const cap = wanted * price.outputUsdPerMTok <= forOutput ? Number.POSITIVE_INFINITY
    : Math.floor(forOutput / price.outputUsdPerMTok / calls.length)
  if (cap < MODEL_TEST_MIN_OUTPUT_TOKENS) return 'test_limit'
  return calls.map(({ task, call, inputTokens }) => {
    const maxOutputTokens = Math.min(call.maxOutputTokens, cap)
    return { task, call: { ...call, maxOutputTokens },
      maxMicroUsd: estimateMaxCost({ maxInputTokens: inputTokens, maxOutputTokens, price }) }
  })
}

/** POST /v1/admin/models/test with a checked admin session. */
async function handleTest(
  env: Env, deps: SwitchDeps, session: AdminSessionClaim, body: Record<string, unknown>, nowMs: number,
): Promise<Response> {
  const refused = (reason: ModelSwitchRefusal): Response => deps.respond(200, { refused: reason })
  const fail = (code: ErrorCode, message: string): Response => deps.respond(ERROR_STATUS[code], { error: { code, message } })
  const ledger = deps.laterLedger
  if (ledger === null) return fail('not_found', MESSAGES.notFound)
  if (!exactKeys(body, ['group', 'model', 'level', 'prices'], ['priceSeen'])) return fail('bad_request', MESSAGES.badRequest)
  const group = body.group
  if (!isGroup(group) || typeof body.model !== 'string' || body.model.length === 0 || !isLevel(body.level)
    || !isValidSwitchPrices(body.prices) || (body.priceSeen !== undefined && body.priceSeen !== true)) {
    return fail('bad_request', MESSAGES.badRequest)
  }
  const level = body.level as ModelSwitchLevel
  const prices = body.prices as ModelSwitchPrices
  const model = body.model

  const state = await readModelsState(ledger, session, nowMs)
  const entries: ModelEntry[] | null = state?.listEntries ?? readModelsListStored(new Map()).entries
  const record = state?.modelsRecord == null ? null : parseModelsRecord(state.modelsRecord)
  if (!isOfferedOrPresent(model, entries, record)) return refused('not_offered')

  const settings = settingsOf(env)
  const common = await commonRecordOf(env)
  const prompts = await livePromptsOf(env, group as TestGroup)
  const marks = await promptMarksOf(deps, prompts)
  if (marks === null || common === null) return refused('not_usable')

  const version = versionEntryOf(model, prices, level, entries, record)
  if (version === null) return refused('not_usable')
  const price = version.price
  let planned: ReturnType<typeof plannedCalls>
  try {
    planned = plannedCalls(group as TestGroup, prompts, common, model, price)
  } catch {
    return refused('not_usable')
  }
  if (typeof planned === 'string') return refused(planned)
  const estimate = planned.reduce((sum, one) => sum + one.maxMicroUsd, 0)
  if (!Number.isSafeInteger(estimate) || estimate <= 0 || estimate > MODEL_TEST_MAX_MICRO_USD) return refused('test_limit')

  const press = await sha256HexOf(deps, `test:${JSON.stringify([group, model, level, prices, marks])}`)
  if (press === '') return fail('upstream_unavailable', MESSAGES.upstream)
  const doneKey = `modelsSwitchDone:test:${press}`
  const firstRun = async (): Promise<unknown> => {
    try {
      const stored = JSON.parse(await deps.kv.get(doneKey, 'text') ?? 'null') as { testedAtMs?: unknown } | null
      const age = typeof stored?.testedAtMs === 'number' ? nowMs - stored.testedAtMs : -1
      return age >= 0 && age < SAME_PRESS_MS ? stored : null
    } catch {
      return null
    }
  }
  const before = await firstRun()
  if (before !== null) return deps.respond(200, before)

  const apiKey = env.ANTHROPIC_API_KEY
  if (apiKey === undefined || apiKey === '') return fail('not_configured', 'The relay is not configured for model calls.')
  const fetchImpl = deps.fetchImpl ?? fetch
  const config = settings.legacy
  const rawBlock = settings.models?.anthropic ?? null
  const block = rawBlock !== null && typeof rawBlock === 'object' && !('bad' in rawBlock) ? rawBlock : null
  const rawTimeout = settings.models?.timeoutMs ?? null
  const modelTimeout = typeof rawTimeout === 'number' ? rawTimeout : MODEL_TEST_TIMEOUT_MS
  const outputMode = block?.outputMode ?? config?.outputMode ?? 'json_schema'
  const versionHeader = block?.version ?? config?.anthropicVersion ?? ''
  const timeoutMs = Math.min(modelTimeout, MODEL_TEST_TIMEOUT_MS)

  // The money is taken in the ledger before the first call: two tests at once can't pass the day's limit together.
  const runId = await sha256HexOf(deps, `${press}:${Math.floor(nowMs / SAME_PRESS_MS)}`)
  const day = dayOf(nowMs)
  const spend = (id: string, microUsd: number) => actOnce(ledger, session, nowMs, `${runId}-${id}`,
    { act: 'recordModelTestSpend', day, microUsd, dayMaxMicroUsd: MODEL_TEST_DAY_MAX_MICRO_USD })
  const reserved = await spend('reserve', estimate)
  if (!reserved.ok) {
    return reserved.reason === 'test_limit' ? refused('test_limit') : fail('upstream_unavailable', MESSAGES.upstream)
  }
  if ((reserved.value as { result?: unknown } | null)?.result === 'repeat') {
    // The same press is running or has just run: no second set of calls.
    return deps.respond(200, await firstRun() ?? { passed: false, reason: 'no_answer', costUsd: 0, testedAtMs: nowMs })
  }

  let realMicroUsd = 0
  let countedMicroUsd = 0
  let reason: Exclude<ReturnType<typeof categoryOf>, 'pass'> | null = null
  for (const { call, maxMicroUsd } of planned) {
    let outcome: AnthropicOutcome
    try {
      outcome = await callAnthropic(call, {
        apiKey, version: versionHeader, timeoutMs, messagesUrl: PROVIDER_ENDPOINTS.anthropic, outputMode,
        ...(level === null ? {} : { thinkingLevel: level }), fetchImpl,
      })
    } catch {
      outcome = { ok: false, kind: 'network', status: null, retryable: true, billing: 'unknown' }
    }
    if (outcome.ok || outcome.billing === 'usage') {
      try {
        const real = costMicroUsd(outcome.usage, price)
        realMicroUsd += real
        countedMicroUsd += real
      } catch {
        countedMicroUsd += maxMicroUsd
      }
    } else if (outcome.billing === 'unknown') countedMicroUsd += maxMicroUsd
    const category = categoryOf(outcome)
    if (category !== 'pass') { reason = category; break }
  }

  // A settlement that fails leaves the whole reservation counted: never too little.
  try { await spend('settle', countedMicroUsd - estimate) } catch { /* the reservation stays */ }
  const answer = { passed: reason === null, reason, costUsd: realMicroUsd / 1_000_000, testedAtMs: nowMs }
  if (reason === null) {
    const pass: ModelTestPass = { group, model, level, prices, promptMarks: marks, atMs: nowMs, costMicroUsd: realMicroUsd }
    const stored = await actOnce(ledger, session, nowMs, `${runId}-pass`, { act: 'recordModelTest', pass })
    if (!stored.ok) return fail('upstream_unavailable', MESSAGES.upstream)
  }
  try { await deps.kv.put(doneKey, JSON.stringify(answer), { expirationTtl: 60 }) } catch { /* not kept */ }
  return deps.respond(200, answer)
}

/** The stored record's groups plus the acted group, each once. */
function recordGroupsOf(record: ModelsRecord | null, acted: RecordGroupName): RecordGroupName[] {
  const names: RecordGroupName[] = []
  for (const name of GROUPS) {
    const groupName = name as RecordGroupName
    if (groupName === acted || record?.groups[groupName] !== undefined) names.push(groupName)
  }
  return names
}

interface HeldPrompts { prompts: ModelGroupPrompt[]; unreadable: boolean; byGroup: Map<RecordGroupName, LivePrompt[]> }

/** Live prompts of every listed group; unreadable is true when any live prompt record of any of them could not be read. */
async function livePromptsOfGroups(env: Env, groups: readonly RecordGroupName[]): Promise<HeldPrompts> {
  const byGroup = new Map<RecordGroupName, LivePrompt[]>()
  const prompts: ModelGroupPrompt[] = []
  let unreadable = false
  for (const name of groups) {
    const live = await livePromptsOf(env, name as TestGroup)
    byGroup.set(name, live)
    for (const p of live) {
      if (p.raw === null || p.record === null) { unreadable = true; continue }
      prompts.push({ task: p.task, tier: p.record.tier, maxOutputTokens: p.record.maxOutputTokens })
    }
  }
  return { prompts, unreadable, byGroup }
}

/** POST /v1/admin/models/switch with a checked admin session. */
async function handleSwitchAct(
  env: Env, deps: SwitchDeps, session: AdminSessionClaim, body: Record<string, unknown>, nowMs: number,
): Promise<Response> {
  const fail = (code: ErrorCode, message: string): Response => deps.respond(ERROR_STATUS[code], { error: { code, message } })
  const ledger = deps.laterLedger
  if (ledger === null) return fail('not_found', MESSAGES.notFound)
  if (!exactKeys(body, ['group', 'model', 'level', 'prices', 'reason', 'rev'], ['priceSeen'])) {
    return fail('bad_request', MESSAGES.badRequest)
  }
  const group = body.group
  if (!isGroup(group) || typeof body.model !== 'string' || body.model.length === 0 || !isLevel(body.level)
    || !isValidSwitchPrices(body.prices) || typeof body.reason !== 'string' || !isNonNegInt(body.rev)
    || (body.priceSeen !== undefined && body.priceSeen !== true)) return fail('bad_request', MESSAGES.badRequest)
  const level = body.level as ModelSwitchLevel
  const prices = body.prices as ModelSwitchPrices
  const model = body.model
  const rev = body.rev

  const state = await readModelsState(ledger, session, nowMs)
  const entries: ModelEntry[] | null = state?.listEntries ?? null
  const record = state?.modelsRecord == null ? null : parseModelsRecord(state.modelsRecord)
  if (!isOfferedOrPresent(model, entries, record)) return deps.respond(200, { refused: 'not_offered' })
  const version = versionEntryOf(model, prices, level, entries, record)
  if (version === null) return deps.respond(200, { refused: 'not_usable' })
  const settings = settingsOf(env)
  const held = await livePromptsOfGroups(env, recordGroupsOf(record, group as RecordGroupName))
  const marks = await promptMarksOf(deps, held.byGroup.get(group as RecordGroupName) ?? [])
  const idempotencyId = await sha256HexOf(deps, `switch:${model}:${group}:${rev}:${JSON.stringify(body)}`)
  const act = {
    act: 'switchModelGroup' as const, group, model, level, prices,
    ...(body.priceSeen === true ? { priceSeen: true as const } : {}),
    reason: body.reason, version, rev, settings, prompts: held.prompts,
    ...(held.unreadable ? { promptsUnreadable: true as const } : {}),
    presentPrices: presentPricesOf(settings, model), promptMarks: marks,
  }
  let answer: LedgerAnswer
  try {
    answer = await actOnce(ledger, session, nowMs, idempotencyId, act as unknown as AdminLaterAct)
  } catch {
    return fail('upstream_unavailable', MESSAGES.upstream)
  }
  if (!answer.ok) {
    return REFUSALS.includes(answer.reason)
      ? deps.respond(200, { refused: answer.reason })
      : fail('bad_request', MESSAGES.badRequest)
  }
  return deps.respond(200, { applied: true, rev: rev + 1 })
}

/** POST /v1/admin/models/back with a checked admin session. */
async function handleBack(
  env: Env, deps: SwitchDeps, session: AdminSessionClaim, body: Record<string, unknown>, nowMs: number,
): Promise<Response> {
  const fail = (code: ErrorCode, message: string): Response => deps.respond(ERROR_STATUS[code], { error: { code, message } })
  const ledger = deps.laterLedger
  if (ledger === null) return fail('not_found', MESSAGES.notFound)
  if (!exactKeys(body, ['group', 'rev']) || !isGroup(body.group) || !isNonNegInt(body.rev)) {
    return fail('bad_request', MESSAGES.badRequest)
  }
  const group = body.group
  const rev = body.rev
  const state = await readModelsState(ledger, session, nowMs)
  const record = state?.modelsRecord == null ? null : parseModelsRecord(state.modelsRecord)
  const settings = settingsOf(env)
  const held = await livePromptsOfGroups(env, recordGroupsOf(record, group as RecordGroupName))
  const idempotencyId = await sha256HexOf(deps, `back:${group}:${rev}:${JSON.stringify(body)}`)
  let answer: LedgerAnswer
  try {
    answer = await actOnce(ledger, session, nowMs, idempotencyId,
      { act: 'backModelGroup', group, rev, settings, prompts: held.prompts,
        ...(held.unreadable ? { promptsUnreadable: true as const } : {}) })
  } catch {
    return fail('upstream_unavailable', MESSAGES.upstream)
  }
  if (!answer.ok) {
    return REFUSALS.includes(answer.reason)
      ? deps.respond(200, { refused: answer.reason })
      : fail('bad_request', MESSAGES.badRequest)
  }
  return deps.respond(200, { applied: true, rev: rev + 1 })
}

export async function handleAdminModelsSwitchWithSession(
  _req: Request, env: Env, deps: SwitchDeps, session: AdminSessionClaim, body: unknown, path: ModelsSwitchPath,
): Promise<Response> {
  const fail = (code: ErrorCode, message: string): Response => deps.respond(ERROR_STATUS[code], { error: { code, message } })
  if (!isPlainObject(body)) return fail('bad_request', MESSAGES.badRequest)
  const nowMs = deps.auth.nowMs()
  try {
    if (path === 'test') return await handleTest(env, deps, session, body, nowMs)
    if (path === 'switch') return await handleSwitchAct(env, deps, session, body, nowMs)
    return await handleBack(env, deps, session, body, nowMs)
  } catch {
    return fail('upstream_unavailable', MESSAGES.upstream)
  }
}

export async function handleAdminModelsSwitch(
  req: Request, env: Env, deps: SwitchDeps, path: ModelsSwitchPath,
): Promise<Response> {
  const gate = await checkAdmin(req, env, deps.auth, `models/${path}` as Parameters<typeof checkAdmin>[3])
  if (!gate.ok) return gate.response
  const session = gate.admin
  if (session === null) {
    const code: ErrorCode = 'not_found'
    return deps.respond(ERROR_STATUS[code], { error: { code, message: MESSAGES.notFound } })
  }
  return handleAdminModelsSwitchWithSession(req, env, deps, session, gate.body, path)
}
