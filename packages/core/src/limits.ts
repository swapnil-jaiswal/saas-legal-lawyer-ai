// PLAN3 PR 3b and 3c, contract only (piece B0): drafting periods with caps, renewals, history, the reading estimate
// and Request more. Nothing here is wired: no route answers these paths yet and no claim is refused differently.
// Every new field on an existing type is optional, so an older relay's answer and every existing test still read.
//
// The pure modules built beside this contract keep their own exports and fit these types structurally:
//   capCheck.ts (LimitKind, LimitStop, CapState, capCheck), reserve.ts (reserveInputTokens, utf8Bytes),
//   readingEstimate.ts (estimateReading, leftOf). At the join capCheck.ts re-exports LimitKind/LimitStop from here.
// Per-advocate values are stored as `{ v: 1 } & Partial<PeriodPlan>` under `advPlan:<account>` (ledgerAdvPlan.ts).

import type { AdminActResponse, AdminIdempotent } from './apiAdmin'
import type { ErrorBody } from './api'
import type { AdminSpendResponse, AdvocateLimitHit, AdvocatePeriod, PeriodPlan, PeriodView } from './period'
import { PERIOD_BOUNDS } from './period'
import type { PlanField } from './period'

// ---- limit kinds and stops --------------------------------------------------------------------------------------

export type LimitKind = 'period_dollars' | 'period_drafts' | 'period_days' | 'paper_dollars' | 'hour_dollars'
  | 'day_dollars' | 'day_drafts'
export const LIMIT_KINDS: readonly LimitKind[] = [
  'period_dollars', 'period_drafts', 'period_days', 'paper_dollars', 'hour_dollars', 'day_dollars', 'day_drafts',
]
/** Which limit stopped a call, and when the advocate can go on (epoch ms); null = only the administrator can lift it. */
export interface LimitStop { limit: LimitKind; untilMs: number | null }

/** 429 limit_reached: the usual error body plus the limit and its end. Never a matter id, an amount or a name. */
export interface LimitReachedBody extends ErrorBody { limit: LimitKind; untilMs: number | null }

/** ReadingResult.stopped (reading/contract.ts): a reading stopped by a limit midway. The parts read are kept. */
export interface ReadingStopped { limit: LimitKind; untilMs: number | null; partsDone: number; of: number }

/** /v1/me `allowance` (present only while the relay counts periods). left: the smallest room in micro-USD among the
 *  dollar limits that apply (null: no dollar limit). pct: the highest share used of any limit, 0..100 whole.
 *  Rule off: stops [], pct 0 and leftMicroUsd null, because no limit is enforced and nothing may be named as reached.
 *  Rule on: stops are ordered with the one that lasts longest first (untilMs null lasts longest of all, so first).
 *  The read has no matter, so it leaves out the stops by count of drafts (period_drafts, day_drafts): a draft
 *  already counted can go on, though the claim still refuses a new one. While plan.autoRenew is on it leaves out
 *  the period_* stops too: the next draft claim renews and passes. */
export interface AllowanceView { period: PeriodView | null; leftMicroUsd: number | null; stops: LimitStop[]; pct: number }

// ---- admin paths (their own union, so v1 and LATER switches stay exhaustive) -----------------------------------

export type AdminCapsPath = 'renew-period' | 'set-advocate-plan' | 'period-history' | 'more-requests' | 'close-request'
  | 'reset-counter'
export const ADMIN_CAPS_PATHS: readonly AdminCapsPath[] = [
  'renew-period', 'set-advocate-plan', 'period-history', 'more-requests', 'close-request', 'reset-counter',
]
/** The advocate's own path: POST /v1/me/request-more. */
export const REQUEST_MORE_PATH = '/v1/me/request-more' as const

/** A change of one advocate's own values (ledgerAdvPlan.setAdvPlan): null takes a field back to the default,
 *  0 is no limit of that kind. */
export type PlanChange = { [K in keyof PeriodPlan]?: PeriodPlan[K] | null }

/** POST /v1/admin/renew-period: ends the current period (endedBy 'renewed') and starts the next one. plan: changes
 *  for the new period only; save: true also keeps them as the advocate's own values. seenN: the number n of the
 *  allowance the page showed, 0 when there was none; a renewal whose seenN differs from the stored n (a closed or
 *  removed one still has its n) is refused with a conflict and writes nothing, so one renewal never happens twice. */
export interface AdminRenewRequest extends AdminIdempotent { email: string; seenN: number; plan?: Partial<PeriodPlan>; save?: true }
/** before: the period that was running (null: none yet); after: the new one. */
export type AdminRenewResponse = AdminActResponse<PeriodView | null>
/** POST /v1/admin/set-advocate-plan. change {} with every field null = back to the defaults. */
export interface AdminSetPlanRequest extends AdminIdempotent { email: string; change: PlanChange }
/** before / after: the advocate's own values ({} for none). */
export type AdminSetPlanResponse = AdminActResponse<Partial<PeriodPlan>>
/** POST /v1/admin/period-history (read). periods: newest first, at most PERIOD_HISTORY_MAX. */
export interface PeriodHistoryRequest { email: string }
export interface PeriodHistoryResponse { email: string; periods: PeriodView[] }

/** The counters an admin may set back to zero (money already spent stays counted in the period and the month). */
export type ResetCounter = Extract<LimitKind, 'hour_dollars' | 'day_dollars' | 'day_drafts' | 'paper_dollars'>
export const RESET_COUNTERS: readonly ResetCounter[] = ['hour_dollars', 'day_dollars', 'day_drafts', 'paper_dollars']
/** POST /v1/admin/reset-counter. paper_dollars resets every paper of the advocate. */
export interface AdminResetCounterRequest extends AdminIdempotent { email: string; counter: ResetCounter }
/** before / after: what was used of that counter (micro-USD, drafts for day_drafts). */
export type AdminResetCounterResponse = AdminActResponse<number>

// ---- Request more (3c) ------------------------------------------------------------------------------------------

/** Note length in code points after trimming (ledgerMoreReq.noteOf). */
export const MORE_NOTE_MAX_CHARS = 200 as const
/** POST /v1/me/request-more. */
export interface MoreRequest { limit: LimitKind | null; note: string }
export interface MoreRequestResponse { state: 'open'; askedMs: number }
/** One open request as the admin page shows it. */
export interface MoreRequestRow { email: string; askedMs: number; limit: LimitKind | null; note: string }
export type MoreRequestsRequest = Record<string, never>
/** oldest first; unreadable names the emails whose stored request is damaged (only when there are any). */
export interface MoreRequestsResponse { rows: MoreRequestRow[]; unreadable?: string[] }
/** POST /v1/admin/close-request: open -> done; a repeat writes nothing. */
export interface AdminCloseRequest extends AdminIdempotent { email: string }
export type AdminCloseResponse = AdminActResponse<'open' | 'done' | null>

export interface AdminCapsRequests {
  'renew-period': AdminRenewRequest; 'set-advocate-plan': AdminSetPlanRequest; 'period-history': PeriodHistoryRequest
  'more-requests': MoreRequestsRequest; 'close-request': AdminCloseRequest; 'reset-counter': AdminResetCounterRequest
}
export interface AdminCapsResponses {
  'renew-period': AdminRenewResponse; 'set-advocate-plan': AdminSetPlanResponse
  'period-history': PeriodHistoryResponse; 'more-requests': MoreRequestsResponse
  'close-request': AdminCloseResponse; 'reset-counter': AdminResetCounterResponse
}

// ---- parsers: null on anything damaged, never throw ------------------------------------------------------------
// Decision (docs/RELEASES.md, Answer parsers): answer parsers ignore unknown keys, so the relay can add fields
// before the page reads them. Known keys are still required and typed. Request-body parsers stay strict.

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
/** Request-body parsers only: reject any key the relay does not accept. */
const onlyKeys = (o: Obj, allowed: readonly string[]): boolean => Object.keys(o).every((k) => allowed.includes(k))
const isWhole = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
/** A real array with no holes and no extra keys (a sparse array must not pass). */
const isDenseArray = (v: unknown): v is unknown[] => {
  if (!Array.isArray(v)) return false
  const keys = Object.keys(v)
  if (keys.length !== v.length) return false
  for (let i = 0; i < keys.length; i += 1) if (keys[i] !== String(i)) return false
  return true
}
const isEmail = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 320 && v.includes('@')
/** The idempotencyId rule of every other admin act (routes/admin.ts idOf): a UUID and nothing else. A colon or
 *  any other text is a bad body (400), never a value that reaches the ledger and fails upstream (503). */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isId = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)

export const isLimitKind = (v: unknown): v is LimitKind => typeof v === 'string' && (LIMIT_KINDS as readonly string[]).includes(v)

export function parseLimitStop(raw: unknown): LimitStop | null {
  if (!isObj(raw) || !isLimitKind(raw.limit)) return null
  if (raw.untilMs !== null && !isWhole(raw.untilMs)) return null
  return { limit: raw.limit, untilMs: raw.untilMs }
}

/** The limit and its end out of a 429 body; null when the body is not a limit_reached answer. */
export function parseLimitReached(raw: unknown): LimitStop | null {
  if (!isObj(raw) || !isObj(raw.error) || raw.error.code !== 'limit_reached') return null
  return parseLimitStop({ limit: raw.limit, untilMs: raw.untilMs })
}

export function parseReadingStopped(raw: unknown): ReadingStopped | null {
  if (!isObj(raw)) return null
  const stop = parseLimitStop({ limit: raw.limit, untilMs: raw.untilMs })
  // partsDone equal to of is kept: every part was read and the joining step was refused. More than of is refused.
  if (stop === null || !isWhole(raw.partsDone) || !isWhole(raw.of) || raw.of < 1 || raw.partsDone > raw.of) return null
  return { ...stop, partsDone: raw.partsDone, of: raw.of }
}

const PLAN_FIELDS = Object.keys(PERIOD_BOUNDS) as (keyof typeof PERIOD_BOUNDS)[]

/** A plan field value: 0 (no limit) or within PERIOD_BOUNDS; autoRenew a boolean. */
function planValueOk(field: string, value: unknown): boolean {
  if (field === 'autoRenew') return typeof value === 'boolean'
  if (!(PLAN_FIELDS as string[]).includes(field)) return false
  const [min, max] = PERIOD_BOUNDS[field as keyof typeof PERIOD_BOUNDS]
  return isWhole(value) && (value === 0 || (value >= min && value <= max))
}

const isPlanField = (k: string): k is keyof PeriodPlan => k === 'autoRenew' || (PLAN_FIELDS as string[]).includes(k)

/** Request-body plan part: unknown fields are refused. */
export function parsePlanPart(raw: unknown): Partial<PeriodPlan> | null {
  if (!isObj(raw)) return null
  const out: Partial<PeriodPlan> = {}
  for (const [k, v] of Object.entries(raw)) {
    if (!isPlanField(k) || !planValueOk(k, v)) return null
    ;(out as Record<string, unknown>)[k] = v
  }
  return out
}

/** Answer plan part: unknown fields are ignored; only known fields are copied. */
export function parsePlanPartAnswer(raw: unknown): Partial<PeriodPlan> | null {
  if (!isObj(raw)) return null
  const out: Partial<PeriodPlan> = {}
  for (const [k, v] of Object.entries(raw)) {
    if (!isPlanField(k)) continue
    if (!planValueOk(k, v)) return null
    ;(out as Record<string, unknown>)[k] = v
  }
  return out
}

export function parsePlanChange(raw: unknown): PlanChange | null {
  if (!isObj(raw)) return null
  const out: PlanChange = {}
  for (const [k, v] of Object.entries(raw)) {
    if (!isPlanField(k)) return null
    if (v !== null && !planValueOk(k, v)) return null
    ;(out as Record<string, unknown>)[k] = v
  }
  return out
}

export function parseRenewRequest(raw: unknown): AdminRenewRequest | null {
  if (!isObj(raw) || !onlyKeys(raw, ['idempotencyId', 'email', 'seenN', 'plan', 'save'])) return null
  if (!isId(raw.idempotencyId) || !isEmail(raw.email) || !isWhole(raw.seenN)) return null
  if (raw.save !== undefined && raw.save !== true) return null
  const out: AdminRenewRequest = { idempotencyId: raw.idempotencyId, email: raw.email, seenN: raw.seenN }
  if (raw.plan !== undefined) {
    const plan = parsePlanPart(raw.plan)
    if (plan === null) return null
    out.plan = plan
  }
  if (raw.save === true) {
    if (out.plan === undefined) return null // save with nothing to keep
    out.save = true
  }
  return out
}

export function parseSetPlanRequest(raw: unknown): AdminSetPlanRequest | null {
  if (!isObj(raw) || !onlyKeys(raw, ['idempotencyId', 'email', 'change'])) return null
  if (!isId(raw.idempotencyId) || !isEmail(raw.email)) return null
  const change = parsePlanChange(raw.change)
  return change === null ? null : { idempotencyId: raw.idempotencyId, email: raw.email, change }
}

export function parseEmailRequest(raw: unknown): { email: string } | null {
  if (!isObj(raw) || !onlyKeys(raw, ['email']) || !isEmail(raw.email)) return null
  return { email: raw.email }
}
export const parsePeriodHistoryRequest = (raw: unknown): PeriodHistoryRequest | null => parseEmailRequest(raw)

export function parseCloseRequest(raw: unknown): AdminCloseRequest | null {
  if (!isObj(raw) || !onlyKeys(raw, ['idempotencyId', 'email'])) return null
  return isId(raw.idempotencyId) && isEmail(raw.email) ? { idempotencyId: raw.idempotencyId, email: raw.email } : null
}

export function parseResetCounterRequest(raw: unknown): AdminResetCounterRequest | null {
  if (!isObj(raw) || !onlyKeys(raw, ['idempotencyId', 'email', 'counter'])) return null
  if (!isId(raw.idempotencyId) || !isEmail(raw.email)) return null
  if (typeof raw.counter !== 'string' || !(RESET_COUNTERS as readonly string[]).includes(raw.counter)) return null
  return { idempotencyId: raw.idempotencyId, email: raw.email, counter: raw.counter as ResetCounter }
}

/** The note's length rule only (code points after trim); the text rules are ledgerMoreReq.noteOf's. */
export function parseMoreRequest(raw: unknown): MoreRequest | null {
  if (!isObj(raw) || !onlyKeys(raw, ['limit', 'note'])) return null
  if (raw.limit !== null && !isLimitKind(raw.limit)) return null
  if (typeof raw.note !== 'string' || [...raw.note.trim()].length > MORE_NOTE_MAX_CHARS) return null
  return { limit: raw.limit, note: raw.note }
}

export function parseMoreRequestResponse(raw: unknown): MoreRequestResponse | null {
  if (!isObj(raw) || raw.state !== 'open' || !isWhole(raw.askedMs)) return null
  return { state: 'open', askedMs: raw.askedMs }
}

function parseRow(raw: unknown): MoreRequestRow | null {
  if (!isObj(raw) || !isEmail(raw.email) || !isWhole(raw.askedMs) || typeof raw.note !== 'string') return null
  if (raw.limit !== null && !isLimitKind(raw.limit)) return null
  if ([...raw.note.trim()].length > MORE_NOTE_MAX_CHARS) return null
  return { email: raw.email, askedMs: raw.askedMs, limit: raw.limit, note: raw.note }
}
export function parseMoreRequestsResponse(raw: unknown): MoreRequestsResponse | null {
  if (!isObj(raw) || !isDenseArray(raw.rows)) return null
  const rows: MoreRequestRow[] = []
  for (let i = 0; i < raw.rows.length; i += 1) {
    const row = parseRow(raw.rows[i])
    if (row === null) return null
    rows.push(row)
  }
  if (!Object.hasOwn(raw, 'unreadable')) return { rows }
  if (!isDenseArray(raw.unreadable)) return null
  const unreadable: string[] = []
  for (let i = 0; i < raw.unreadable.length; i += 1) {
    if (!isEmail(raw.unreadable[i])) return null
    unreadable.push(raw.unreadable[i] as string)
  }
  return { rows, unreadable }
}

const ENDED_BY = ['dollars', 'drafts', 'days', 'document', 'hour', 'day', 'dayDrafts', 'renewed', 'removed', 'switch']
function parsePlan(raw: unknown): PeriodPlan | null {
  const part = parsePlanPartAnswer(raw)
  if (part === null || typeof part.autoRenew !== 'boolean') return null
  return PLAN_FIELDS.every((f) => isWhole(part[f])) ? (part as PeriodPlan) : null
}
const PLAN_ALL_FIELDS: readonly string[] = ['microUsd', 'drafts', 'days', 'perDocumentMicroUsd', 'perHourMicroUsd',
  'perDayMicroUsd', 'draftsPerDay', 'autoRenew']
const isPlanFieldName = (v: unknown): v is PlanField => typeof v === 'string' && PLAN_ALL_FIELDS.includes(v)
const RENEWED_BY = ['admin', 'auto']
export function parsePeriodView(raw: unknown): PeriodView | null {
  if (!isObj(raw)) return null
  const plan = parsePlan(raw.plan)
  const whole = ['n', 'startMs', 'endsMs', 'spentMicroUsd', 'settledMicroUsd', 'calls', 'drafts', 'usedDays']
  if (plan === null || !whole.every((k) => isWhole(raw[k])) || typeof raw.enforced !== 'boolean') return null
  if (raw.endedMs !== null && !isWhole(raw.endedMs)) return null
  if (raw.endedBy !== null && !(typeof raw.endedBy === 'string' && ENDED_BY.includes(raw.endedBy))) return null
  if (raw.enforced !== true && raw.enforced !== false) return null
  const view: PeriodView = {
    n: raw.n as number, startMs: raw.startMs as number, endsMs: raw.endsMs as number, enforced: raw.enforced,
    plan, spentMicroUsd: raw.spentMicroUsd as number, settledMicroUsd: raw.settledMicroUsd as number,
    calls: raw.calls as number, drafts: raw.drafts as number, usedDays: raw.usedDays as number,
    endedMs: raw.endedMs as number | null, endedBy: raw.endedBy as PeriodView['endedBy'],
  }
  // The two optional fields are rebuilt from known fields only: renewedBy null or 'admin' | 'auto'; own a dense
  // array of distinct known plan field names. Absent (an older relay) stays absent.
  if (Object.hasOwn(raw, 'renewedBy')) {
    if (raw.renewedBy !== null && !(typeof raw.renewedBy === 'string' && RENEWED_BY.includes(raw.renewedBy))) return null
    view.renewedBy = raw.renewedBy as PeriodView['renewedBy']
  }
  if (Object.hasOwn(raw, 'own')) {
    if (!isDenseArray(raw.own)) return null
    const own: PlanField[] = []
    for (let i = 0; i < raw.own.length; i += 1) {
      const field = raw.own[i]
      if (!isPlanFieldName(field) || own.includes(field)) return null
      own.push(field)
    }
    view.own = own
  }
  return view
}

export function parsePeriodHistoryResponse(raw: unknown): PeriodHistoryResponse | null {
  if (!isObj(raw) || !isEmail(raw.email) || !isDenseArray(raw.periods)) return null
  const periods: PeriodView[] = []
  for (let i = 0; i < raw.periods.length; i += 1) {
    const period = parsePeriodView(raw.periods[i])
    if (period === null) return null
    periods.push(period)
  }
  return { email: raw.email, periods }
}

export function parseAllowanceView(raw: unknown): AllowanceView | null {
  if (!isObj(raw) || !isDenseArray(raw.stops)) return null
  const period = raw.period === null ? null : parsePeriodView(raw.period)
  if (raw.period !== null && period === null) return null
  if (raw.leftMicroUsd !== null && !isWhole(raw.leftMicroUsd)) return null
  if (!isWhole(raw.pct) || raw.pct > 100) return null
  const stops: LimitStop[] = []
  for (let i = 0; i < raw.stops.length; i += 1) {
    const stop = parseLimitStop(raw.stops[i])
    if (stop === null) return null
    stops.push(stop)
  }
  return { period, leftMicroUsd: raw.leftMicroUsd, stops, pct: raw.pct }
}

/** The result of an inner answer parser: a tagged value, or a refusal of damaged input. `value` is required and
 *  never undefined (a T that allows undefined is narrowed), so { ok: true } with no value cannot be built. A plain
 *  boolean guard or a T | null parser does not fit, so false or null can never pass as a valid before/after value. */
export type Parsed<T> = { ok: true; value: Exclude<T, undefined> } | { ok: false }

/** Unwraps an inner parser's tagged result. Anything but an { ok: true } with an own `value` that is not undefined is
 *  refused as { ok: false }, so a missing value never reaches page state. A null value stays valid where T allows it. */
export function unwrapParsed<T>(result: unknown): Parsed<T> {
  if (!isObj(result) || result.ok !== true) return { ok: false }
  if (!Object.hasOwn(result, 'value') || result.value === undefined) return { ok: false }
  return { ok: true, value: result.value as Exclude<T, undefined> }
}

/** An admin act answer whose before/after each pass `inner`. `inner` returns { ok: false } for a damaged value; a
 *  null value is valid only when T allows it and is returned as { ok: true, value: null }. The parsed values replace
 *  raw.before/raw.after, so unknown keys (and an own __proto__ key) never reach page state. Damage (including an
 *  inner that returns something other than a tagged result, or { ok: true } without a value) is null, never a throw. */
export function parseActResponse<T>(raw: unknown, inner: (v: unknown) => Parsed<T>): AdminActResponse<T> | null {
  if (!isObj(raw) || (raw.result !== 'applied' && raw.result !== 'repeat')) return null
  const before = unwrapParsed<T>(inner(raw.before))
  const after = unwrapParsed<T>(inner(raw.after))
  if (!before.ok || !after.ok) return null
  return { result: raw.result, before: before.value, after: after.value }
}
export const isPeriodViewOrNull = (v: unknown): v is PeriodView | null => v === null || parsePeriodView(v) !== null
export const isPlanPart = (v: unknown): v is Partial<PeriodPlan> => parsePlanPartAnswer(v) !== null
export const isRequestState = (v: unknown): v is 'open' | 'done' | null => v === null || v === 'open' || v === 'done'

// ---- the admin Spending answer parser (PLAN3 3b: defaults and ownPlan are optional) ------------------------------
const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0
const parseDraftsPer = (raw: unknown): AdvocatePeriod['draftsPer25'] | null => {
  if (!isObj(raw) || typeof raw.tooEarly !== 'boolean' || !isWhole(raw.drafts)) return null
  // Counts of drafts per $25 allowance cannot exceed the safe-integer range without losing precision.
  const valueOk = (v: unknown): v is number => isFiniteNumber(v) && v <= Number.MAX_SAFE_INTEGER
  if (Object.hasOwn(raw, 'value') && !valueOk(raw.value)) return null
  if (raw.tooEarly) return { tooEarly: true, drafts: raw.drafts }
  if (!valueOk(raw.value)) return null
  return { tooEarly: false, drafts: raw.drafts, value: raw.value }
}
const parsePeriodEntry = (raw: unknown): AdvocatePeriod | null => {
  if (!isObj(raw) || !isEmail(raw.email) || !isWhole(raw.outsideMicroUsd)
    || !isWhole(raw.daysSince) || !isDenseArray(raw.papers)) return null
  const period = raw.period === null ? null : parsePeriodView(raw.period)
  if (raw.period !== null && period === null) return null
  if (raw.averagePerDraftMicroUsd !== null && !isWhole(raw.averagePerDraftMicroUsd)) return null
  const draftsPer25 = parseDraftsPer(raw.draftsPer25)
  if (draftsPer25 === null) return null
  const papers: AdvocatePeriod['papers'] = []
  for (let i = 0; i < raw.papers.length; i += 1) {
    const p = raw.papers[i]
    if (!isObj(p) || typeof p.paper !== 'string'
      || !isWhole(p.calls) || !isWhole(p.microUsd) || !isWhole(p.drafts)) return null
    papers.push({ paper: p.paper, calls: p.calls, microUsd: p.microUsd, drafts: p.drafts })
  }
  const entry: AdvocatePeriod = {
    email: raw.email, period, outsideMicroUsd: raw.outsideMicroUsd,
    averagePerDraftMicroUsd: raw.averagePerDraftMicroUsd as number | null, draftsPer25, daysSince: raw.daysSince,
    papers,
  }
  if (Object.hasOwn(raw, 'ownPlan')) {
    const ownPlan = parsePlanPartAnswer(raw.ownPlan)
    if (ownPlan === null) return null
    entry.ownPlan = ownPlan
  }
  return entry
}
const parseLimitHit = (raw: unknown): AdvocateLimitHit | null => {
  if (!isObj(raw)) return null
  if (!isEmail(raw.email) || !isLimitKind(raw.limit) || !isWhole(raw.count) || !isWhole(raw.lastMs)
    || typeof raw.dry !== 'boolean') return null
  return { email: raw.email, limit: raw.limit, count: raw.count, lastMs: raw.lastMs, dry: raw.dry }
}
/** Parses `POST /v1/admin/spend` answers: with or without the optional 3b fields `defaults` (a whole plan) and each
 *  advocate's `ownPlan` (a plan part). Unknown extra keys are ignored (docs/RELEASES.md, Answer parsers).
 *  Anything damaged is null, never a throw. */
export function parseAdminSpendResponse(raw: unknown): AdminSpendResponse | null {
  if (!isObj(raw) || typeof raw.month !== 'string') return null
  if (raw.fromMs !== null && !isWhole(raw.fromMs)) return null
  if (!isWhole(raw.notSplitMicroUsd) || !isDenseArray(raw.byAdvocate) || !isDenseArray(raw.byPaper)
    || !isDenseArray(raw.days) || !isDenseArray(raw.periods)) return null
  const byAdvocate: AdminSpendResponse['byAdvocate'] = []
  for (let i = 0; i < raw.byAdvocate.length; i += 1) {
    const row = raw.byAdvocate[i]
    if (!isObj(row) || !isEmail(row.email)
      || !isWhole(row.calls) || !isWhole(row.microUsd) || !isWhole(row.ikMicroUsd)) return null
    byAdvocate.push({ email: row.email, calls: row.calls, microUsd: row.microUsd, ikMicroUsd: row.ikMicroUsd })
  }
  const byPaper: AdminSpendResponse['byPaper'] = []
  for (let i = 0; i < raw.byPaper.length; i += 1) {
    const row = raw.byPaper[i]
    if (!isObj(row) || typeof row.paper !== 'string'
      || !isWhole(row.calls) || !isWhole(row.microUsd)) return null
    byPaper.push({ paper: row.paper, calls: row.calls, microUsd: row.microUsd })
  }
  const days: AdminSpendResponse['days'] = []
  for (let i = 0; i < raw.days.length; i += 1) {
    const row = raw.days[i]
    if (!isObj(row) || typeof row.day !== 'string'
      || !isWhole(row.microUsd)) return null
    days.push({ day: row.day as AdminSpendResponse['days'][number]['day'], microUsd: row.microUsd })
  }
  const periods: AdvocatePeriod[] = []
  for (let i = 0; i < raw.periods.length; i += 1) {
    const entry = parsePeriodEntry(raw.periods[i])
    if (entry === null) return null
    periods.push(entry)
  }
  const unreadable = raw.unreadable
  if (!isObj(unreadable) || !isDenseArray(unreadable.emails)
    || typeof unreadable.split !== 'boolean') return null
  const emails: string[] = []
  for (let i = 0; i < unreadable.emails.length; i += 1) {
    if (!isEmail(unreadable.emails[i])) return null
    emails.push(unreadable.emails[i] as string)
  }
  const out: AdminSpendResponse = {
    month: raw.month, fromMs: raw.fromMs as number | null, byAdvocate, byPaper, notSplitMicroUsd: raw.notSplitMicroUsd,
    days, periods, unreadable: { emails, split: unreadable.split },
  }
  if (Object.hasOwn(raw, 'limitHits')) {
    if (!isDenseArray(raw.limitHits)) return null
    const hits: AdvocateLimitHit[] = []
    for (let i = 0; i < raw.limitHits.length; i += 1) {
      const hit = parseLimitHit(raw.limitHits[i])
      if (hit === null) return null
      hits.push(hit)
    }
    out.limitHits = hits
  }
  if (Object.hasOwn(raw, 'ruleOn')) {
    if (typeof raw.ruleOn !== 'boolean') return null
    out.ruleOn = raw.ruleOn
  }
  if (Object.hasOwn(raw, 'defaults')) {
    const defaults = parsePlan(raw.defaults)
    if (defaults === null) return null
    out.defaults = defaults
  }
  if (Object.hasOwn(raw, 'largestCallMicroUsd')) {
    if (!isWhole(raw.largestCallMicroUsd) || raw.largestCallMicroUsd <= 0) return null
    out.largestCallMicroUsd = raw.largestCallMicroUsd
  }
  return out
}

// ---- the admin models read answer parser (piece M1, screen half) ----------------------------------------------
/** One row of the models read: the prompt record's function, the task it is sent for, the model and thinking level
 *  set for it (null when they could not be read), this month's calls and money (null: no counts yet) and the model
 *  that last answered (null: none recorded). */
export interface AdminModelsRow {
  fn: string
  task: string
  model: string | null
  level: string | null
  calls: number | null
  microUsd: number | null
  answeredModel: string | null
}
/** One counter row that did not match a live prompt record's model: an older model or a function with no record. */
export interface AdminModelsOther {
  fn: string
  model: string
  calls: number
  microUsd: number
  answeredModel: string | null
}
/** Where the models rows came from: the settings file, the stored panel record, or a damaged record (settings
 *  rows shown). Any other word from a newer server is kept and read as the settings file by the screen. */
export type AdminModelsSource = 'settings_file' | 'panel' | 'damaged' | (string & {});
/** M4b: the facts the AI version screen still lacks, per group: present prices (null when none), level, whether a
 *  previous choice exists, and the record's rev (0 when none). One optional field so an older page still reads the
 *  answer (its parser ignores unknown keys). */
export interface AdminModelsSwitchFact {
  prices: ModelSwitchPrices | null
  level: string | null
  hasPrevious: boolean
  rev: number
}
export type AdminModelsSwitchFacts = Partial<Record<ModelSwitchGroup, AdminModelsSwitchFact>>
/** `POST /v1/admin/models` `{}` answer (piece M1). */
export interface AdminModelsResponse {
  month: string
  source: AdminModelsSource
  rows: AdminModelsRow[]
  otherModels: AdminModelsOther[]
  switching?: AdminModelsSwitchFacts
}
const isText = (v: unknown): v is string => typeof v === 'string' && v.length > 0
const isTextOrNull = (v: unknown): v is string | null => v === null || isText(v)
const isWholeOrNull = (v: unknown): v is number | null => v === null || isWhole(v)
/** Parses `POST /v1/admin/models` answers: exact types, unknown extra keys ignored (docs/RELEASES.md, Answer
 *  parsers). Anything damaged is null, never a throw. */
export function parseAdminModelsResponse(raw: unknown): AdminModelsResponse | null {
  if (!isObj(raw) || !isText(raw.month) || !isText(raw.source)) return null
  if (!isDenseArray(raw.rows) || !isDenseArray(raw.otherModels)) return null
  const rows: AdminModelsRow[] = []
  for (let i = 0; i < raw.rows.length; i += 1) {
    const row = raw.rows[i]
    if (!isObj(row) || !isText(row.fn) || !isText(row.task) || !isTextOrNull(row.model)
      || !isTextOrNull(row.level) || !isWholeOrNull(row.calls) || !isWholeOrNull(row.microUsd)
      || !isTextOrNull(row.answeredModel)) return null
    rows.push({
      fn: row.fn, task: row.task, model: row.model, level: row.level, calls: row.calls,
      microUsd: row.microUsd, answeredModel: row.answeredModel,
    })
  }
  const otherModels: AdminModelsOther[] = []
  for (let i = 0; i < raw.otherModels.length; i += 1) {
    const row = raw.otherModels[i]
    if (!isObj(row) || !isText(row.fn) || !isText(row.model) || !isWhole(row.calls) || !isWhole(row.microUsd)
      || !isTextOrNull(row.answeredModel)) return null
    otherModels.push({
      fn: row.fn, model: row.model, calls: row.calls, microUsd: row.microUsd, answeredModel: row.answeredModel,
    })
  }
  const switching = parseAdminModelsSwitchFacts((raw as { switching?: unknown }).switching)
  if (switching === null) return null
  return { month: raw.month, source: raw.source, rows, otherModels, ...(switching === undefined ? {} : { switching }) }
}
const SWITCH_GROUPS: readonly string[] = ['draft', 'facts', 'change', 'support', 'read']
const isPosNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0
const parseSwitchPrices = (v: unknown): ModelSwitchPrices | null => {
  if (!isObj(v)) return null
  if (!isPosNum(v.inputPerMillionUsd) || !isPosNum(v.outputPerMillionUsd)) return null
  if (v.cacheReadPerMillionUsd !== null && !isPosNum(v.cacheReadPerMillionUsd)) return null
  if (v.cacheWritePerMillionUsd !== null && !isPosNum(v.cacheWritePerMillionUsd)) return null
  return { inputPerMillionUsd: v.inputPerMillionUsd, outputPerMillionUsd: v.outputPerMillionUsd,
    cacheReadPerMillionUsd: v.cacheReadPerMillionUsd as number | null,
    cacheWritePerMillionUsd: v.cacheWritePerMillionUsd as number | null }
}
/** undefined: absent (old server); null: damaged. */
function parseAdminModelsSwitchFacts(raw: unknown): AdminModelsSwitchFacts | undefined | null {
  if (raw === undefined) return undefined
  if (!isObj(raw)) return null
  const out: AdminModelsSwitchFacts = {}
  for (const [key, value] of Object.entries(raw)) {
    if (!SWITCH_GROUPS.includes(key) || !isObj(value)) return null
    const prices = value.prices === null ? null : parseSwitchPrices(value.prices)
    if (value.prices !== null && prices === null) return null
    if (value.level !== null && typeof value.level !== 'string') return null
    if (typeof value.hasPrevious !== 'boolean' || !isWhole(value.rev)) return null
    out[key as ModelSwitchGroup] = { prices, level: value.level as string | null, hasPrevious: value.hasPrevious, rev: value.rev }
  }
  return out
}

/** `POST /v1/admin/models-list` body (piece M3c): check false when the page opens, true for "Check now". */
export interface AdminModelsListRequest {
  check: boolean
}
/** How a version in use is in trouble; the relay sends the kind, the page writes the words. */
export type AdminVersionWarningKind = 'stops_on' | 'date_passed' | 'stopped' | 'not_listed'
/** One warning: the model name, the kind, and the retirement day in Indian date form (1 Feb 2027) or null. */
export interface AdminVersionWarning {
  model: string
  kind: AdminVersionWarningKind
  date: string | null
}
/** One newer version of the line in use: its id, display name, line and the provider's created_at as given. */
export interface AdminVersionOffered {
  id: string
  displayName: string
  line: string
  createdAt: string
}
/** The versions offered and the warnings for the settings in use. */
export interface AdminVersionNews {
  offered: AdminVersionOffered[]
  warnings: AdminVersionWarning[]
}
/** `POST /v1/admin/models-list` answer (piece M3c; relay routes/adminModelsList.ts). */
export interface AdminModelsListAnswer {
  /** Time of the last good list read (epoch ms) or null when there never was one. */
  lastGoodAtMs: number | null
  /** True when the newest try failed. */
  failed: boolean
  news: AdminVersionNews
}
const WARNING_KINDS: readonly string[] = ['stops_on', 'date_passed', 'stopped', 'not_listed']
const isWarningKind = (v: unknown): v is AdminVersionWarningKind => typeof v === 'string' && WARNING_KINDS.includes(v)
/** Parses `POST /v1/admin/models-list` answers strictly: an unknown warning kind, a wrong type, a missing field
 *  or a stops_on warning with no date is null (the check failed), never a throw. Unknown extra keys ignored. */
export function parseAdminModelsListAnswer(raw: unknown): AdminModelsListAnswer | null {
  if (!isObj(raw) || !isWholeOrNull(raw.lastGoodAtMs) || typeof raw.failed !== 'boolean' || !isObj(raw.news)) return null
  const news = raw.news
  if (!isDenseArray(news.offered) || !isDenseArray(news.warnings)) return null
  const offered: AdminVersionOffered[] = []
  for (let i = 0; i < news.offered.length; i += 1) {
    const item = news.offered[i]
    if (!isObj(item) || !isText(item.id) || typeof item.displayName !== 'string' || typeof item.line !== 'string'
      || typeof item.createdAt !== 'string') return null
    offered.push({ id: item.id, displayName: item.displayName, line: item.line, createdAt: item.createdAt })
  }
  const warnings: AdminVersionWarning[] = []
  for (let i = 0; i < news.warnings.length; i += 1) {
    const item = news.warnings[i]
    if (!isObj(item) || !isText(item.model) || !isWarningKind(item.kind)) return null
    if (!(item.date === null || typeof item.date === 'string')) return null
    if (item.kind === 'stops_on' && (typeof item.date !== 'string' || item.date === '')) return null
    warnings.push({ model: item.model, kind: item.kind, date: item.date })
  }
  return { lastGoodAtMs: raw.lastGoodAtMs, failed: raw.failed, news: { offered, warnings } }
}

// ---- switching an AI version (piece M4a): wire types shared by the relay store (M4a) and the admin client (M4c).
// The route bodies and answers are named here; M4a only declares them (no route, no call yet).
export type ModelSwitchGroup = 'draft' | 'facts' | 'change' | 'support' | 'read'
/** null = Standard (no thinking level). */
export type ModelSwitchLevel = null | 'low' | 'medium' | 'high'
export interface ModelSwitchPrices {
  inputPerMillionUsd: number
  outputPerMillionUsd: number
  cacheReadPerMillionUsd: number | null
  cacheWritePerMillionUsd: number | null
}
export type ModelSwitchRefusal = 'needs_test' | 'needs_reason' | 'needs_verdict' | 'drafting_locked' | 'bad_price'
  | 'check_price' | 'not_usable' | 'nothing_before' | 'stopped' | 'changed' | 'not_offered' | 'test_limit'
/** `POST /v1/admin/models/test` body and answer (M4c builds the route; M4a declares the shapes only). */
export interface ModelTestRequest {
  group: ModelSwitchGroup
  model: string
  level: ModelSwitchLevel
  prices: ModelSwitchPrices
  priceSeen?: true
}
export type ModelTestReason = null | 'format' | 'cut_off' | 'refused' | 'request' | 'no_answer'
export interface ModelTestAnswer {
  passed: boolean
  reason: ModelTestReason
  costUsd: number
  testedAtMs: number
}
/** `POST /v1/admin/models/switch` body and answer. */
export interface ModelSwitchRequest extends ModelTestRequest { reason: string; rev: number }
export type ModelSwitchAnswer = { applied: true; rev: number } | { refused: ModelSwitchRefusal }
/** `POST /v1/admin/models/back` body and answer. */
export interface ModelBackRequest { group: ModelSwitchGroup; rev: number }
export type ModelBackAnswer = { applied: true; rev: number } | { refused: ModelSwitchRefusal }

// ---- reading estimate (3b): one definition, in readingEstimateApi.ts, re-exported here so every caller keeps the
// same import path. ---------------------------------------------------------------------------------------------
export {
  READING_ESTIMATE_PATH, parseReadingEstimateRequest, parseReadingEstimateResponse,
} from './readingEstimateApi'
export type { ReadingEstimateRequest, ReadingEstimateResponse } from './readingEstimateApi'
