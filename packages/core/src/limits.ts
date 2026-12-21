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
import type { PeriodPlan, PeriodView } from './period'
import { PERIOD_BOUNDS } from './period'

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
 *  dollar limits that apply (null: no dollar limit). pct: the highest share used of any limit, 0..100 whole. */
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
 *  for the new period only; save: true also keeps them as the advocate's own values. */
export interface AdminRenewRequest extends AdminIdempotent { email: string; plan?: Partial<PeriodPlan>; save?: true }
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
/** oldest first */
export interface MoreRequestsResponse { rows: MoreRequestRow[] }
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

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const onlyKeys = (o: Obj, allowed: readonly string[]): boolean => Object.keys(o).every((k) => allowed.includes(k))
const isWhole = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
const isEmail = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 320 && v.includes('@')
const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 200

export const isLimitKind = (v: unknown): v is LimitKind => typeof v === 'string' && (LIMIT_KINDS as readonly string[]).includes(v)

export function parseLimitStop(raw: unknown): LimitStop | null {
  if (!isObj(raw) || !onlyKeys(raw, ['limit', 'untilMs']) || !isLimitKind(raw.limit)) return null
  if (raw.untilMs !== null && !isWhole(raw.untilMs)) return null
  return { limit: raw.limit, untilMs: raw.untilMs }
}

/** The limit and its end out of a 429 body; null when the body is not a limit_reached answer. */
export function parseLimitReached(raw: unknown): LimitStop | null {
  if (!isObj(raw) || !isObj(raw.error) || raw.error.code !== 'limit_reached') return null
  return parseLimitStop({ limit: raw.limit, untilMs: raw.untilMs })
}

export function parseReadingStopped(raw: unknown): ReadingStopped | null {
  if (!isObj(raw) || !onlyKeys(raw, ['limit', 'untilMs', 'partsDone', 'of'])) return null
  const stop = parseLimitStop({ limit: raw.limit, untilMs: raw.untilMs })
  if (stop === null || !isWhole(raw.partsDone) || !isWhole(raw.of) || raw.of < 1 || raw.partsDone >= raw.of) return null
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

export function parsePlanPart(raw: unknown): Partial<PeriodPlan> | null {
  if (!isObj(raw)) return null
  for (const [k, v] of Object.entries(raw)) if (!planValueOk(k, v)) return null
  return { ...raw } as Partial<PeriodPlan>
}

export function parsePlanChange(raw: unknown): PlanChange | null {
  if (!isObj(raw)) return null
  for (const [k, v] of Object.entries(raw)) if (v !== null && !planValueOk(k, v)) return null
  if (Object.keys(raw).some((k) => k !== 'autoRenew' && !(PLAN_FIELDS as string[]).includes(k))) return null
  return { ...raw } as PlanChange
}

export function parseRenewRequest(raw: unknown): AdminRenewRequest | null {
  if (!isObj(raw) || !onlyKeys(raw, ['idempotencyId', 'email', 'plan', 'save'])) return null
  if (!isId(raw.idempotencyId) || !isEmail(raw.email)) return null
  if (raw.save !== undefined && raw.save !== true) return null
  const out: AdminRenewRequest = { idempotencyId: raw.idempotencyId, email: raw.email }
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
  return { email: raw.email, askedMs: raw.askedMs, limit: raw.limit, note: raw.note }
}
export function parseMoreRequestsResponse(raw: unknown): MoreRequestsResponse | null {
  if (!isObj(raw) || !Array.isArray(raw.rows)) return null
  const rows = raw.rows.map(parseRow)
  return rows.every((r): r is MoreRequestRow => r !== null) ? { rows } : null
}

const ENDED_BY = ['dollars', 'drafts', 'days', 'document', 'hour', 'day', 'dayDrafts', 'renewed', 'removed', 'switch']
function parsePlan(raw: unknown): PeriodPlan | null {
  const part = parsePlanPart(raw)
  if (part === null || typeof part.autoRenew !== 'boolean') return null
  return PLAN_FIELDS.every((f) => isWhole(part[f])) ? (part as PeriodPlan) : null
}
export function parsePeriodView(raw: unknown): PeriodView | null {
  if (!isObj(raw)) return null
  const plan = parsePlan(raw.plan)
  const whole = ['n', 'startMs', 'endsMs', 'spentMicroUsd', 'settledMicroUsd', 'calls', 'drafts', 'usedDays']
  if (plan === null || !whole.every((k) => isWhole(raw[k])) || typeof raw.enforced !== 'boolean') return null
  if (raw.endedMs !== null && !isWhole(raw.endedMs)) return null
  if (raw.endedBy !== null && !(typeof raw.endedBy === 'string' && ENDED_BY.includes(raw.endedBy))) return null
  return { ...(raw as unknown as PeriodView), plan }
}

export function parsePeriodHistoryResponse(raw: unknown): PeriodHistoryResponse | null {
  if (!isObj(raw) || !isEmail(raw.email) || !Array.isArray(raw.periods)) return null
  const periods = raw.periods.map(parsePeriodView)
  return periods.every((p): p is PeriodView => p !== null) ? { email: raw.email, periods } : null
}

export function parseAllowanceView(raw: unknown): AllowanceView | null {
  if (!isObj(raw) || !Array.isArray(raw.stops)) return null
  const period = raw.period === null ? null : parsePeriodView(raw.period)
  if (raw.period !== null && period === null) return null
  if (raw.leftMicroUsd !== null && !isWhole(raw.leftMicroUsd)) return null
  if (!isWhole(raw.pct) || raw.pct > 100) return null
  const stops = raw.stops.map(parseLimitStop)
  if (!stops.every((s): s is LimitStop => s !== null)) return null
  return { period, leftMicroUsd: raw.leftMicroUsd, stops, pct: raw.pct }
}

/** An admin act answer whose before/after each pass `inner`. */
export function parseActResponse<T>(raw: unknown, inner: (v: unknown) => v is T): AdminActResponse<T> | null {
  if (!isObj(raw) || (raw.result !== 'applied' && raw.result !== 'repeat')) return null
  if (!inner(raw.before) || !inner(raw.after)) return null
  return { result: raw.result, before: raw.before, after: raw.after }
}
export const isPeriodViewOrNull = (v: unknown): v is PeriodView | null => v === null || parsePeriodView(v) !== null
export const isPlanPart = (v: unknown): v is Partial<PeriodPlan> => parsePlanPart(v) !== null
export const isRequestState = (v: unknown): v is 'open' | 'done' | null => v === null || v === 'open' || v === 'done'

// ---- reading estimate (3b) -------------------------------------------------------------------------------------

/** POST /v1/reading/estimate: what reading a document of `pages` pages is expected to cost. */
export interface ReadingEstimateRequest { pages: number; purpose: 'summary' | 'review' }
/** Its answer: the estimate and what is left of the allowance (null when no dollar limit applies). */
export interface ReadingEstimateResponse { aboutMicroUsd: number; leftMicroUsd: number | null }

export function parseReadingEstimateRequest(raw: unknown): ReadingEstimateRequest | null {
  if (!isObj(raw) || !onlyKeys(raw, ['pages', 'purpose'])) return null
  if (!isWhole(raw.pages) || raw.pages < 1) return null
  if (raw.purpose !== 'summary' && raw.purpose !== 'review') return null
  return { pages: raw.pages, purpose: raw.purpose }
}

export function parseReadingEstimateResponse(raw: unknown): ReadingEstimateResponse | null {
  if (!isObj(raw) || !onlyKeys(raw, ['aboutMicroUsd', 'leftMicroUsd'])) return null
  if (!isWhole(raw.aboutMicroUsd)) return null
  if (raw.leftMicroUsd !== null && !isWhole(raw.leftMicroUsd)) return null
  return { aboutMicroUsd: raw.aboutMicroUsd, leftMicroUsd: raw.leftMicroUsd }
}
