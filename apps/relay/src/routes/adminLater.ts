// Admin page LATER items, piece AL-4: the four new admin paths. routes/admin.ts recognises them (adminOperation) and
// hands them here after its own gate (checkAdmin), so every failure before this point is v1's 404.
// Answers carry counts, codes, emails and flags only: never a matter id, a document id, a grant or any text but the
// announcement the admin itself set. Error answers are v1's fixed texts, so no request body ever comes back.
import { ERROR_STATUS } from '@arzi/core/api'
import type { ErrorCode } from '@arzi/core/api'
import { announcementText } from '@arzi/core/announcement'
import { noteText } from '@arzi/core/adminNote'
import { OVERRIDE_FIELDS } from '@arzi/core/apiAdminLater'
import type { AdminSpendResponse } from '@arzi/core/period'
import { monthKey } from '@arzi/core/quota'
import { parsePrices } from '@arzi/core/prices'
import { SHARED_LIMIT_NAMES } from '@arzi/core/apiAdminLimits'
import type { AdminSetLimitResponse, SharedLimitName } from '@arzi/core/apiAdminLimits'
import type { AdminActResponse, PauseFlags } from '@arzi/core/apiAdmin'
import {
  ADMIN_CAPS_PATHS,
  parseRenewRequest, parseSetPlanRequest, parsePeriodHistoryRequest, parseCloseRequest, parseResetCounterRequest,
} from '@arzi/core/limits'
import type {
  AdminCapsPath, AdminCloseResponse, AdminRenewResponse, AdminResetCounterResponse, AdminSetPlanResponse,
  MoreRequestsResponse, PeriodHistoryResponse, PlanChange, ResetCounter,
} from '@arzi/core/limits'
import type { PeriodPlan } from '@arzi/core/period'
import type {
  AdminAnnounceResponse, AdminErrorsResponse, AdminLaterPath, AdminPauseAllResponse, AdminRefusalsResponse,
  AdminSetNoteResponse, AdminSetOverrideResponse, AdminSetPapersResponse, AdvocateNote, LimitOverride, PapersSwitch,
} from '@arzi/core/apiAdminLater'
import type { Env } from '../env'
import { parseModelConfig } from '../config'
import { largestCallMicroUsdOf } from '../largestCall'
import type { PromptOutputLimit } from '../largestCall'
import { withModelsRecord } from '../modelsRecord'
import { readModelsRecordFrom } from '../ledgerDo'
import { readRecord } from './laidModels'
import { adminModelsOf } from '../adminModels'
import type { AdminModelsPrompt } from '../adminModels'
import type { FnSpendRow } from '../ledgerFunctionSpend'
import type { AdminLaterAct, AdminLaterLedger, AdminLaterRead, ModelsRead } from '../signaturesAdminLater'
import { parseModelsConfig } from '../modelsConfig'
import type { AdminRefused, AdminRouteDeps, AdminSessionClaim, AdvocateRef } from '../signaturesAdmin'
import {
  MESSAGES, REFUSAL, advocateRef, bodyHashOf, emailOf, hasExactKeys, idOf, isRecord, limitsAt, mirrorPinOnce,
} from './admin'

/** The checked body of each path, or null (the route answers 400 bad_request). Exact keys only, like v1:
 *  refusals {email}; errors {}; set-override {email, override, idempotencyId} with override's keys among
 *  OVERRIDE_FIELDS and each value a non-negative safe integer; announce {text, idempotencyId} or
 *  {text, idempotencyId, until} with text passing announcementText (packages/core/src/announcement.ts, which also
 *  trims it) and until a positive safe integer (its allowed day is checked by the ledger, after the repeat lookup,
 *  against the request clock; a clear, text '', ignores and drops until whatever it is). email is lowercased;
 *  idempotencyId a UUID. set-reference-papers {email, on, idempotencyId} with on a boolean; the email must have a
 *  bound account, checked here as set-override does. set-limit {limit, value, idempotencyId} (aboveOwnerAmount: true
 *  only, and only for ik):
 *  limit one of the three shared limit names, value null (back to the default) or a non-negative safe integer in
 *  the limit's own unit (micro-USD for drafting and ik, seconds for dictation). Whether the value is below what is
 *  used, above the highest or needs the second confirmation is checked by the ledger. pause-all {paused, idempotencyId}
 *  with paused a boolean; whether anything is remembered for a resume is checked by the ledger. set-note {email, text,
 *  idempotencyId} with text passing noteText (packages/core/src/adminNote.ts, which also trims it; '' removes the
 *  note); the email must have a bound account, checked here as set-override does. */
export type LaterBody =
  | { path: 'refusals'; email: string }
  | { path: 'errors' }
  | { path: 'set-override'; email: string; override: LimitOverride; idempotencyId: string }
  | { path: 'announce'; text: string; idempotencyId: string; until?: number }
  | { path: 'set-limit'; limit: SharedLimitName; value: number | null; idempotencyId: string; aboveOwnerAmount?: true }
  | { path: 'pause-all'; paused: boolean; idempotencyId: string }
  | { path: 'set-note'; email: string; text: string; idempotencyId: string }
  | { path: 'spend' }
  | { path: 'models' }
  | { path: 'set-reference-papers'; email: string; on: boolean; idempotencyId: string }

/** The checked body of each ADMIN_CAPS_PATHS path (core limits.ts parsers), or null (400 bad_request). */
export type CapsBody =
  | { path: 'renew-period'; email: string; idempotencyId: string; seenN: number; plan?: Partial<PeriodPlan>; save?: true }
  | { path: 'set-advocate-plan'; email: string; idempotencyId: string; change: PlanChange }
  | { path: 'period-history'; email: string }
  | { path: 'more-requests' }
  | { path: 'close-request'; email: string; idempotencyId: string }
  | { path: 'reset-counter'; email: string; idempotencyId: string; counter: ResetCounter }

export function parseCapsBody(path: AdminCapsPath, body: unknown): CapsBody | null {
  switch (path) {
    case 'renew-period': {
      const req = parseRenewRequest(body)
      if (req === null) return null
      const email = req.email.toLowerCase()
      return {
        path: 'renew-period', email, idempotencyId: req.idempotencyId, seenN: req.seenN,
        ...(req.plan === undefined ? {} : { plan: req.plan }),
        ...(req.save === true ? { save: true as const } : {}),
      }
    }
    case 'set-advocate-plan': {
      const req = parseSetPlanRequest(body)
      if (req === null) return null
      return { path: 'set-advocate-plan', email: req.email.toLowerCase(), idempotencyId: req.idempotencyId, change: req.change }
    }
    case 'period-history': {
      const req = parsePeriodHistoryRequest(body)
      return req === null ? null : { path: 'period-history', email: req.email.toLowerCase() }
    }
    case 'more-requests':
      return isRecord(body) && Object.keys(body).length === 0 ? { path: 'more-requests' } : null
    case 'close-request': {
      const req = parseCloseRequest(body)
      return req === null
        ? null
        : { path: 'close-request', email: req.email.toLowerCase(), idempotencyId: req.idempotencyId }
    }
    case 'reset-counter': {
      const req = parseResetCounterRequest(body)
      return req === null
        ? null
        : {
          path: 'reset-counter', email: req.email.toLowerCase(), idempotencyId: req.idempotencyId,
          counter: req.counter,
        }
    }
  }
}

/** Every address with an `allow:` or `bind:` key, lowercased and sorted, with its AdvocateRef: the same list the
 *  overview read is given (routes/admin.ts listAdvocateEmails/advocateRefs, kept local because this file owns the
 *  spend path). */
async function spendAdvocateRefs(kv: KVNamespace): Promise<AdvocateRef[]> {
  const emails = new Set<string>()
  for (const prefix of ['allow:', 'bind:'] as const) {
    let cursor: string | undefined
    for (;;) {
      const page = cursor === undefined ? await kv.list({ prefix }) : await kv.list({ prefix, cursor })
      for (const key of page.keys) {
        const email = key.name.slice(prefix.length).trim().toLowerCase()
        if (email !== '') emails.add(email)
      }
      if (page.list_complete) break
      cursor = page.cursor
    }
  }
  const refs: AdvocateRef[] = []
  for (const email of [...emails].sort()) refs.push(await advocateRef(kv, email))
  return refs
}

/** How long one worker isolate reuses the prompt records' output limits for the largest-call bound (largestCall.ts).
 *  Sixty seconds: repeated admin spend reads within the window list and read no prompt record, they take the cached
 *  limits instead. Prompt records are edited outside the relay, so a raise of maxOutputTokens cannot invalidate the
 *  cache; 60 seconds is no longer than KV's own eventual-consistency delay for an edited record, so the cache adds
 *  little staleness beyond what KV already has. The cache is module-level, one per isolate, and keyed by time alone. */
export const PROMPT_OUTPUT_CACHE_MS = 60 * 1000

/** The cached prompt records' output limits and the moment they were read, or null when nothing is cached. */
let promptOutputCache: { atMs: number; limits: readonly PromptOutputLimit[] } | null = null

/** Empties the prompt output-limits cache, so a test starts from no cached list. */
export function resetPromptOutputTokensCacheForTests(): void {
  promptOutputCache = null
}

/** The prompt records that can be read (name, tier and output limit), for the largest-call bound (largestCall.ts), or
 *  null when the read was incomplete (a failed list, a failed get or a get that returns null). An incomplete read must
 *  not yield a shorter list, because that could show a largest-call figure that looks safe while the highest-limit
 *  record was not read. A missing binding returns an empty list (no prompt limits). Never throws. The result is only
 *  cached when complete, for PROMPT_OUTPUT_CACHE_MS (60 seconds); a list or get that failed (or returned null) is
 *  not cached, so the next read looks again. A get that returns null counts as a failed get: the record vanished
 *  between list and get, or KV was not yet consistent. A record whose JSON is damaged is a lasting state, so the
 *  list stays complete and is cached. */
async function promptOutputLimitsOf(prompts: KVNamespace | undefined): Promise<PromptOutputLimit[] | null> {
  if (prompts === undefined) return []
  const nowMs = Date.now()
  if (promptOutputCache !== null && nowMs - promptOutputCache.atMs < PROMPT_OUTPUT_CACHE_MS) {
    return [...promptOutputCache.limits]
  }
  const limits: PromptOutputLimit[] = []
  let complete = true
  try {
    let cursor: string | undefined
    for (;;) {
      const page = cursor === undefined
        ? await prompts.list({ prefix: 'prompt:' })
        : await prompts.list({ prefix: 'prompt:', cursor })
      for (const key of page.keys) {
        let raw: string | null
        try {
          raw = await prompts.get(key.name, 'text')
        } catch {
          complete = false
          continue
        }
        if (typeof raw !== 'string') {
          // A null get: the record vanished between list and get, or KV was not yet consistent. Treated like a
          // failed get, so the shorter list is not cached and the next read looks again.
          complete = false
          continue
        }
        try {
          const record = JSON.parse(raw) as unknown
          const value = isRecord(record) ? record.maxOutputTokens : undefined
          if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) {
            // The name and tier let largestCall.ts count only the limits a real call of a use or task can use; a
            // tier that could not be read is kept as null, counted for every use.
            const tier = isRecord(record) && (record.tier === 'drafting' || record.tier === 'light') ? record.tier : null
            limits.push({ name: key.name.slice('prompt:'.length), tier, maxOutputTokens: value })
          }
        } catch {
          // Damaged prompt record: no output limit from it. The list is still complete.
        }
      }
      if (page.list_complete) break
      cursor = page.cursor
    }
  } catch {
    // A failed list: the prompt output limits stay as far as they were read, and this partial list is not cached.
    complete = false
  }
  if (!complete) return null
  promptOutputCache = { atMs: nowMs, limits }
  return limits
}

/** The live prompt records under `prompt:` for the models admin read: each name and its stored JSON text (null when
 *  the get failed or gave no text). No binding: none. A failed list throws (the route treats it as no records). */
async function promptRecordsOf(prompts: KVNamespace | undefined): Promise<AdminModelsPrompt[]> {
  if (prompts === undefined) return []
  const records: AdminModelsPrompt[] = []
  let cursor: string | undefined
  for (;;) {
    const page = cursor === undefined
      ? await prompts.list({ prefix: 'prompt:' })
      : await prompts.list({ prefix: 'prompt:', cursor })
    for (const key of page.keys) {
      let raw: string | null
      try {
        const value = await prompts.get(key.name, 'text')
        raw = typeof value === 'string' ? value : null
      } catch {
        raw = null
      }
      records.push({ name: key.name.slice('prompt:'.length), raw })
    }
    if (page.list_complete) break
    cursor = page.cursor
  }
  return records
}

/** The largest reserve of one model call from this request's configuration, or null when a setting it needs is
 *  missing or damaged (prices, ceilings, output limits, measured-request bound). Never throws. */
async function largestCallOf(env: Env): Promise<number | null> {
  let prices: ReturnType<typeof parsePrices> | null
  try {
    prices = parsePrices(env.PRICES_JSON ?? '')
  } catch {
    prices = null
  }
  const legacyConfig = parseModelConfig(env.MODEL_CONFIG_JSON)
  const baseModels = parseModelsConfig(env.MODELS_JSON)
  // The stored record text is read beside the prompt limits with the same neutral line as the routes.
  const [promptLimits, raw] = await Promise.all([
    promptOutputLimitsOf(env.ARZI_PROMPTS),
    readRecord({ getModelsRecord: () => readModelsRecordFrom(env.USAGE_LEDGER) }),
  ])
  // An incomplete prompt read leaves the highest output limit unknown, so claim no figure rather than a low one.
  if (promptLimits === null) return null
  const laid = withModelsRecord(baseModels, prices, raw, legacyConfig)
  if (baseModels !== null) {
    return largestCallMicroUsdOf({ prices: laid.prices, config: null, models: laid.models, promptLimits })
  }
  const base = largestCallMicroUsdOf({ prices, config: legacyConfig, models: null, promptLimits })
  // With a good record beside the legacy settings, covered tasks run on the record's models and prices (and the
  // dearest group price that applies), the others on the legacy path: both are bounded and the higher is kept.
  if (laid.models === null) return base
  const withRecord = largestCallMicroUsdOf({ prices: laid.prices, config: legacyConfig, models: laid.models, promptLimits })
  if (base === null) return withRecord
  if (withRecord === null) return base
  return Math.max(base, withRecord)
}

/** The override object as stored: only the four per-account fields, each a non-negative safe integer. */
function overrideOf(value: unknown): LimitOverride | null {
  if (!isRecord(value)) return null
  const override: Record<string, number> = {}
  for (const [key, raw] of Object.entries(value)) {
    if (!(OVERRIDE_FIELDS as readonly string[]).includes(key)) return null
    if (typeof raw !== 'number' || !Number.isSafeInteger(raw) || raw < 0) return null
    override[key] = raw
  }
  return override as LimitOverride
}

const sharedLimitOf = (value: unknown): SharedLimitName | null =>
  typeof value === 'string' && (SHARED_LIMIT_NAMES as readonly string[]).includes(value)
    ? value as SharedLimitName
    : null
/** null: back to the default. Otherwise a non-negative safe integer (0 allowed here; the ledger refuses a dictation 0). */
const limitValueOf = (value: unknown): number | null | undefined =>
  value === null ? null
    : typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined

export function parseLaterBody(path: AdminLaterPath | AdminCapsPath, body: unknown): LaterBody | CapsBody | null {
  if ((ADMIN_CAPS_PATHS as readonly string[]).includes(path)) return parseCapsBody(path as AdminCapsPath, body)
  if (!isRecord(body)) return null
  switch (path as AdminLaterPath) {
    case 'refusals': {
      if (!hasExactKeys(body, ['email'])) return null
      const email = emailOf(body.email)
      return email === null ? null : { path: 'refusals', email }
    }
    case 'errors':
      return Object.keys(body).length === 0 ? { path: 'errors' } : null
    case 'set-override': {
      if (!hasExactKeys(body, ['email', 'override', 'idempotencyId'])) return null
      const email = emailOf(body.email)
      const override = overrideOf(body.override)
      const idempotencyId = idOf(body.idempotencyId)
      return email === null || override === null || idempotencyId === null
        ? null
        : { path: 'set-override', email, override, idempotencyId }
    }
    case 'announce': {
      const withUntil = hasExactKeys(body, ['text', 'idempotencyId', 'until'])
      if (!withUntil && !hasExactKeys(body, ['text', 'idempotencyId'])) return null
      if (typeof body.text !== 'string') return null
      const idempotencyId = idOf(body.idempotencyId)
      if (idempotencyId === null) return null
      const text = announcementText(body.text)
      if (text === null) return null
      // A clear (text '') ignores until whatever was sent with it: no end date is stored with it and none is
      // handed to the ledger, so a malformed until beside an empty text is not a bad body.
      if (text === '') return { path: 'announce', text, idempotencyId }
      if (!withUntil) return { path: 'announce', text, idempotencyId }
      if (typeof body.until !== 'number' || !Number.isSafeInteger(body.until) || body.until <= 0) return null
      return { path: 'announce', text, idempotencyId, until: body.until }
    }
    case 'set-limit': {
      const withConfirm = hasExactKeys(body, ['limit', 'value', 'idempotencyId', 'aboveOwnerAmount'])
      if (!withConfirm && !hasExactKeys(body, ['limit', 'value', 'idempotencyId'])) return null
      const limit = sharedLimitOf(body.limit)
      const value = limitValueOf(body.value)
      const idempotencyId = idOf(body.idempotencyId)
      if (limit === null || value === undefined || idempotencyId === null) return null
      if (!withConfirm) return { path: 'set-limit', limit, value, idempotencyId }
      // The second confirmation is only `true`, and only for Indian Kanoon.
      if (body.aboveOwnerAmount !== true || limit !== 'ik') return null
      return { path: 'set-limit', limit, value, idempotencyId, aboveOwnerAmount: true }
    }
    case 'pause-all': {
      if (!hasExactKeys(body, ['paused', 'idempotencyId'])) return null
      const idempotencyId = idOf(body.idempotencyId)
      if (typeof body.paused !== 'boolean' || idempotencyId === null) return null
      return { path: 'pause-all', paused: body.paused, idempotencyId }
    }
    case 'set-note': {
      if (!hasExactKeys(body, ['email', 'text', 'idempotencyId'])) return null
      const email = emailOf(body.email)
      const idempotencyId = idOf(body.idempotencyId)
      if (email === null || idempotencyId === null || typeof body.text !== 'string') return null
      // The one check the relay and the site share: one plain line, no link or markup, at most NOTE_MAX_CHARS.
      const text = noteText(body.text)
      if (text === null) return null
      return { path: 'set-note', email, text, idempotencyId }
    }
    // PLAN3 3a: the Spending read. An empty body, like errors.
    case 'spend':
      return Object.keys(body).length === 0 ? { path: 'spend' } : null
    // Piece M1: the models read. An empty body, like errors and spend.
    case 'models':
      return Object.keys(body).length === 0 ? { path: 'models' } : null
    // docs/REFERENCE_PAPERS.md, part S. Exact keys; on a boolean; the account is checked in the handler (a 400
    // bad_request for an address with no bound account, as for set-override).
    case 'set-reference-papers': {
      if (!hasExactKeys(body, ['email', 'on', 'idempotencyId'])) return null
      const email = emailOf(body.email)
      const idempotencyId = idOf(body.idempotencyId)
      if (email === null || idempotencyId === null || typeof body.on !== 'boolean') return null
      return { path: 'set-reference-papers', email, on: body.on, idempotencyId }
    }
  }
}

/** The only answer a refused resume gives (bad_request from the ledger for a pause-all false with nothing remembered).
 *  Said for this act alone: every other bad_request keeps v1's fixed text. */
const NOTHING_TO_RESTORE = 'Nothing to put back. Use the three switches one by one.'

/** After v1's gate: refusals and errors are reads (adminLaterRead), set-override and announce are acts
 *  (adminLaterAct) with v1's body hash, idempotency and refusal mapping (no_session 404, rate_limited 429,
 *  bonus_cap_reached 409, bad_request 400, a rejected ledger 503). ledger null: 404. */
export async function handleAdminLater(
  req: Request, env: Env, deps: AdminRouteDeps & { laterLedger: AdminLaterLedger | null },
  path: AdminLaterPath | AdminCapsPath, admin: AdminSessionClaim, body: unknown,
): Promise<Response> {
  if ((ADMIN_CAPS_PATHS as readonly string[]).includes(path)) {
    return handleAdminCaps(req, env, deps, path as AdminCapsPath, admin, body)
  }
  const fail = (code: ErrorCode, message: string): Response =>
    deps.respond(ERROR_STATUS[code], { error: { code, message } })
  const refused = (reason: AdminRefused['reason']): Response => {
    const [code, message] = REFUSAL[reason]
    return fail(code, message)
  }
  const ledger = deps.laterLedger
  if (ledger === null) return fail('not_found', MESSAGES.notFound)
  const session = admin as AdminSessionClaim | null
  if (session === null) return fail('not_found', MESSAGES.notFound)

  // A checker that throws (never a plain text check's own failure) fails closed as a bad body, 400.
  let parsed: LaterBody | null
  try {
    parsed = parseLaterBody(path as AdminLaterPath, body) as LaterBody | null
  } catch {
    parsed = null
  }
  if (parsed === null) return fail('bad_request', MESSAGES.badRequest)
  const nowMs = deps.auth.nowMs()
  // The until day window is checked in the ledger after its idempotency lookup: a retry of an applied announce
  // whose end day has since passed answers repeat, while a first call with a bad day is refused bad_request.

  if (parsed.path === 'refusals') {
    const limits = limitsAt(env, new Date(nowMs))
    if (limits === null) return fail('internal', MESSAGES.internal)
    let advocate: AdvocateRef
    try {
      advocate = await advocateRef(deps.kv, parsed.email)
    } catch {
      return fail('upstream_unavailable', MESSAGES.upstream)
    }
    const read: AdminLaterRead = { view: 'refusals', advocate, ...limits }
    try {
      const answer = await ledger.read(session, nowMs, read)
      if (!answer.ok) return refused(answer.reason)
      await mirrorPinOnce(answer as unknown as { pinnedNow?: boolean }, deps.kv, session)
      return deps.respond(200, answer.value as AdminRefusalsResponse)
    } catch {
      return fail('upstream_unavailable', MESSAGES.upstream)
    }
  }

  if (parsed.path === 'errors') {
    try {
      const answer = await ledger.read(session, nowMs, { view: 'errors' })
      if (!answer.ok) return refused(answer.reason)
      await mirrorPinOnce(answer as unknown as { pinnedNow?: boolean }, deps.kv, session)
      return deps.respond(200, answer.value as AdminErrorsResponse)
    } catch {
      return fail('upstream_unavailable', MESSAGES.upstream)
    }
  }

  if (parsed.path === 'spend') {
    const limits = limitsAt(env, new Date(nowMs))
    if (limits === null) return fail('internal', MESSAGES.internal)
    let advocates: AdvocateRef[]
    try {
      advocates = await spendAdvocateRefs(deps.kv)
    } catch {
      return fail('upstream_unavailable', MESSAGES.upstream)
    }
    const read: AdminLaterRead = {
      view: 'spend', month: monthKey(new Date(nowMs)), advocates, setting: limits.limits.draftPeriod,
      largestCallMicroUsd: await largestCallOf(env),
    }
    try {
      const answer = await ledger.read(session, nowMs, read)
      if (!answer.ok) return refused(answer.reason)
      await mirrorPinOnce(answer as unknown as { pinnedNow?: boolean }, deps.kv, session)
      return deps.respond(200, answer.value as AdminSpendResponse)
    } catch {
      return fail('upstream_unavailable', MESSAGES.upstream)
    }
  }

  if (parsed.path === 'models') {
    const month = monthKey(new Date(nowMs))
    let rows: FnSpendRow[] | null
    let modelsRecord: string | null
    try {
      const answer = await ledger.read(session, nowMs, { view: 'models', month })
      if (!answer.ok) return refused(answer.reason)
      await mirrorPinOnce(answer as unknown as { pinnedNow?: boolean }, deps.kv, session)
      const value = answer.value as ModelsRead
      rows = value.rows
      // The stored record text comes with the models read; an older ledger without the field gets the same
      // readRecord as the routes (one neutral line when the read fails). A failed read is the settings file.
      modelsRecord = value.modelsRecord === undefined
        ? await readRecord({ getModelsRecord: () => readModelsRecordFrom(env.USAGE_LEDGER) })
        : value.modelsRecord
    } catch {
      return fail('upstream_unavailable', MESSAGES.upstream)
    }
    let prompts: AdminModelsPrompt[]
    try {
      prompts = await promptRecordsOf(env.ARZI_PROMPTS)
    } catch {
      prompts = []
    }
    let prices: ReturnType<typeof parsePrices> | null
    try {
      prices = parsePrices(env.PRICES_JSON ?? '')
    } catch {
      prices = null
    }
    const answer = adminModelsOf({
      month,
      prompts,
      models: parseModelsConfig(env.MODELS_JSON),
      config: parseModelConfig(env.MODEL_CONFIG_JSON),
      prices,
      keys: { ANTHROPIC_API_KEY: env.ANTHROPIC_API_KEY, OPENAI_API_KEY: env.OPENAI_API_KEY },
      rows,
      modelsRecord,
    })
    return deps.respond(200, answer)
  }

  let act: AdminLaterAct
  if (parsed.path === 'set-override') {
    const limits = limitsAt(env, new Date(nowMs))
    if (limits === null) return fail('internal', MESSAGES.internal)
    let advocate: AdvocateRef
    try {
      advocate = await advocateRef(deps.kv, parsed.email)
    } catch {
      return fail('upstream_unavailable', MESSAGES.upstream)
    }
    // An override hangs on the account: an address with no bound Google account has none yet (as give-bonus).
    if (advocate.account === null) return fail('bad_request', MESSAGES.badRequest)
    act = { act: 'setOverride', advocate: { ...advocate, account: advocate.account }, override: parsed.override, ...limits }
  } else if (parsed.path === 'set-limit') {
    const limits = limitsAt(env, new Date(nowMs))
    if (limits === null) return fail('internal', MESSAGES.internal)
    act = {
      act: 'setSharedLimit', limit: parsed.limit, value: parsed.value,
      aboveOwnerAmount: parsed.aboveOwnerAmount === true, ...limits,
    }
  } else if (parsed.path === 'pause-all') {
    act = { act: 'pauseAll', paused: parsed.paused }
  } else if (parsed.path === 'set-note') {
    // A note hangs on the address: anyone on the allow list, also before their first sign-in. A removal of the
    // note (text '') is allowed for any valid address, also one no longer on the allow list: it only deletes. The
    // ledger step refuses a note while a removal of that address is running.
    if (parsed.text !== '') {
      let advocate: AdvocateRef
      try {
        advocate = await advocateRef(deps.kv, parsed.email)
      } catch {
        return fail('upstream_unavailable', MESSAGES.upstream)
      }
      if (!advocate.allowed) return fail('bad_request', MESSAGES.badRequest)
    }
    act = { act: 'setNote', email: parsed.email, text: parsed.text }
  } else if (parsed.path === 'set-reference-papers') {
    // The switch belongs to the Google account, as the override does: an address with no bound account has none
    // yet, so it is a bad request (400), as for set-override. It goes on for an address on the allow list only, as
    // set-note; switching it off always goes through, so an old switch can be cleared.
    let advocate: AdvocateRef
    try {
      advocate = await advocateRef(deps.kv, parsed.email)
    } catch {
      return fail('upstream_unavailable', MESSAGES.upstream)
    }
    if (parsed.on && !advocate.allowed) return fail('bad_request', MESSAGES.badRequest)
    if (advocate.account === null) return fail('bad_request', MESSAGES.badRequest)
    act = { act: 'setPapers', email: parsed.email, account: advocate.account, on: parsed.on }
  } else {
    act = parsed.until === undefined
      ? { act: 'announce', text: parsed.text }
      : { act: 'announce', text: parsed.text, until: parsed.until }
  }

  try {
    const hash = await bodyHashOf(deps, path as AdminLaterPath, body as Record<string, unknown>)
    const answer = await ledger.act(session, nowMs, parsed.idempotencyId, act, hash)
    if (!answer.ok) {
      // A resume with nothing remembered is the ledger's bad_request; only this act says what to do instead.
      if (answer.reason === 'bad_request' && parsed.path === 'pause-all' && !parsed.paused) {
        return fail('bad_request', NOTHING_TO_RESTORE)
      }
      return refused(answer.reason)
    }
    await mirrorPinOnce(answer as unknown as { pinnedNow?: boolean }, deps.kv, session)
    const value = answer.value as AdminActResponse<LimitOverride | string | PauseFlags | AdvocateNote | PapersSwitch>
    if (parsed.path === 'set-override') return deps.respond(200, value as AdminSetOverrideResponse)
    if (parsed.path === 'set-limit') return deps.respond(200, value as unknown as AdminSetLimitResponse)
    if (parsed.path === 'pause-all') return deps.respond(200, value as AdminPauseAllResponse)
    if (parsed.path === 'set-note') return deps.respond(200, value as AdminSetNoteResponse)
    if (parsed.path === 'set-reference-papers') return deps.respond(200, value as AdminSetPapersResponse)
    return deps.respond(200, value as AdminAnnounceResponse)
  } catch {
    return fail('upstream_unavailable', MESSAGES.upstream)
  }
}

/** PLAN3 3b/3c admin caps paths (ADMIN_CAPS_PATHS, core limits.ts): renew-period, set-advocate-plan,
 *  period-history, more-requests, close-request, reset-counter. Bad parse -> 400 bad_request; email not on the
 *  allow list -> 400; an act that needs the bound account without one -> 400. */
export async function handleAdminCaps(
  req: Request, env: Env, deps: AdminRouteDeps & { laterLedger: AdminLaterLedger | null },
  path: AdminCapsPath, admin: AdminSessionClaim, body: unknown,
): Promise<Response> {
  void req
  const fail = (code: ErrorCode, message: string): Response =>
    deps.respond(ERROR_STATUS[code], { error: { code, message } })
  const refused = (reason: AdminRefused['reason']): Response => {
    const [code, message] = REFUSAL[reason]
    return fail(code, message)
  }
  const ledger = deps.laterLedger
  if (ledger === null) return fail('not_found', MESSAGES.notFound)
  const session = admin as AdminSessionClaim | null
  if (session === null) return fail('not_found', MESSAGES.notFound)

  let parsed: CapsBody | null
  try {
    parsed = parseCapsBody(path, body)
  } catch {
    parsed = null
  }
  if (parsed === null) return fail('bad_request', MESSAGES.badRequest)
  const nowMs = deps.auth.nowMs()

  if (parsed.path === 'more-requests') {
    let advocates: AdvocateRef[]
    try {
      advocates = await spendAdvocateRefs(deps.kv)
    } catch {
      return fail('upstream_unavailable', MESSAGES.upstream)
    }
    try {
      const answer = await ledger.read(session, nowMs, { view: 'moreRequests', advocates })
      if (!answer.ok) return refused(answer.reason)
      await mirrorPinOnce(answer as unknown as { pinnedNow?: boolean }, deps.kv, session)
      return deps.respond(200, answer.value as MoreRequestsResponse)
    } catch {
      return fail('upstream_unavailable', MESSAGES.upstream)
    }
  }

  let advocate: AdvocateRef
  try {
    advocate = await advocateRef(deps.kv, parsed.email)
  } catch {
    return fail('upstream_unavailable', MESSAGES.upstream)
  }
  // A removed advocate's open request can still be closed; other acts need an allowed advocate.
  if (!advocate.allowed && parsed.path !== 'close-request') return fail('bad_request', MESSAGES.badRequest)

  if (parsed.path === 'period-history') {
    if (advocate.account === null) {
      return deps.respond(200, { email: parsed.email, periods: [] } satisfies PeriodHistoryResponse)
    }
    try {
      const answer = await ledger.read(session, nowMs, {
        view: 'periodHistory', email: parsed.email, account: advocate.account,
      })
      if (!answer.ok) return refused(answer.reason)
      await mirrorPinOnce(answer as unknown as { pinnedNow?: boolean }, deps.kv, session)
      return deps.respond(200, answer.value as PeriodHistoryResponse)
    } catch {
      return fail('upstream_unavailable', MESSAGES.upstream)
    }
  }

  let act: AdminLaterAct
  if (parsed.path === 'renew-period') {
    if (advocate.account === null) return fail('bad_request', MESSAGES.badRequest)
    const limits = limitsAt(env, new Date(nowMs))
    if (limits === null) return fail('internal', MESSAGES.internal)
    act = {
      act: 'renewPeriod', advocate: { ...advocate, account: advocate.account }, seenN: parsed.seenN,
      ...(parsed.plan === undefined ? {} : { plan: parsed.plan }),
      ...(parsed.save === true ? { save: true as const } : {}),
      setting: limits.limits.draftPeriod,
    }
  } else if (parsed.path === 'set-advocate-plan') {
    if (advocate.account === null) return fail('bad_request', MESSAGES.badRequest)
    const limits = limitsAt(env, new Date(nowMs))
    if (limits === null) return fail('internal', MESSAGES.internal)
    act = {
      act: 'setAdvocatePlan', email: parsed.email, account: advocate.account, change: parsed.change,
      setting: limits.limits.draftPeriod,
    }
  } else if (parsed.path === 'close-request') {
    act = { act: 'closeRequest', email: parsed.email, account: advocate.account }
  } else {
    if (advocate.account === null) return fail('bad_request', MESSAGES.badRequest)
    act = { act: 'resetCounter', email: parsed.email, account: advocate.account, counter: parsed.counter }
  }

  try {
    const hash = await bodyHashOf(deps, path as unknown as AdminLaterPath, body as Record<string, unknown>)
    const answer = await ledger.act(session, nowMs, parsed.idempotencyId, act, hash)
    if (!answer.ok) return refused(answer.reason)
    await mirrorPinOnce(answer as unknown as { pinnedNow?: boolean }, deps.kv, session)
    if (parsed.path === 'renew-period') return deps.respond(200, answer.value as AdminRenewResponse)
    if (parsed.path === 'set-advocate-plan') return deps.respond(200, answer.value as AdminSetPlanResponse)
    if (parsed.path === 'close-request') return deps.respond(200, answer.value as AdminCloseResponse)
    return deps.respond(200, answer.value as AdminResetCounterResponse)
  } catch {
    return fail('upstream_unavailable', MESSAGES.upstream)
  }
}
