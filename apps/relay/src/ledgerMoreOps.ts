// PLAN3 3c relay: the two ledger operations of Request more and /v1/me's allowance block, in the one ledger object.
// Pure (stored values in, writes out) like ledgerMoreReq.ts; the client the routes use; and the small DO hook that
// ledgerDo.ts registers (applyMoreIn). No clock: nowMs is always an argument.
//
// Keys:
//   moreReq:<account>     the request (ledgerMoreReq.ts; one open request each account)
//   moreReqDay:<account>  `{ v: 1; day: IsoDate; n: number }`: how many requests this advocate sent on that India
//                         day (at most MORE_REQ_DAY_MAX a day; a damaged or other-day value reads as 0)
// The allowance read touches no key of its own: period:<account>, advPlan:<account> and throttle:<account> only.
import { capCheck } from '@arzi/core/capCheck'
import type { CapState } from '@arzi/core/capCheck'
import type { AllowanceView } from '@arzi/core/limits'
import { indiaDay } from '@arzi/core/indiaTime'
import type { PeriodPlan, PeriodView } from '@arzi/core/period'
import { planOf } from '@arzi/core/period'
import type { Limits } from '@arzi/core/types'
import type { AccountId } from './signatures'
import { advPlanKey, readAdvPlan } from './ledgerAdvPlan'
import { readThrottle, throttleKey, type Throttle } from './ledgerCaps'
import { moreReqKey, askForMore } from './ledgerMoreReq'
import { capsOf, periodDollarRoom, periodInForce, periodKey, periodViewOf, readPeriod, type PeriodNeed, type StoredPeriodRecord } from './ledgerPeriod'

/** At most this many requests a day (India day) for one advocate. */
export const MORE_REQ_DAY_MAX = 5
export const MORE_REQ_DAY_PREFIX = 'moreReqDay:'
export const moreReqDayKey = (account: AccountId): string => `${MORE_REQ_DAY_PREFIX}${account}`

const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000
const LEDGER_OBJECT_NAME = 'usage-ledger'
const LEDGER_URL = 'https://ledger.invalid/'

export type RequestMoreResult =
  /** wrote: false only when the call changed nothing (the same request again within ten seconds); absent (a
   *  write, and every answer from an older relay) means the stored request was written. */
  | { ok: true; state: 'open'; askedMs: number; wrote?: boolean }
  | { ok: false; reason: 'bad_request' | 'rate_limited' }

export type MoreOp =
  | { op: 'request-more'; account: AccountId; req: { limit: string | null; note: string }; nowMs: number }
  | { op: 'allowance'; account: AccountId; limits: Limits; nowMs: number }

export const MORE_OP_NAMES: ReadonlySet<string> = new Set(['request-more', 'allowance'])
export const isMoreOp = (raw: unknown): raw is MoreOp =>
  typeof raw === 'object' && raw !== null && typeof (raw as { op?: unknown }).op === 'string'
  && MORE_OP_NAMES.has((raw as { op: string }).op)

/** The keys one op reads: the request and its day count; the allowance read's period, plan and throttle. */
export const moreOpKeys = (op: MoreOp): string[] => op.op === 'request-more'
  ? [moreReqKey(op.account), moreReqDayKey(op.account)]
  : [periodKey(op.account), advPlanKey(op.account), throttleKey(op.account)]

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isTime = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const isIsoDay = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)

/** How many requests this advocate already sent today. Missing, damaged or another day reads as 0. */
function readDayCount(values: ReadonlyMap<string, unknown>, account: AccountId, today: string): number {
  const raw = values.get(moreReqDayKey(account))
  if (!isRecord(raw)) return 0
  const keys = Object.keys(raw)
  if (keys.length !== 3 || raw.v !== 1 || !isIsoDay(raw.day) || raw.day !== today) return 0
  if (!isTime(raw.n)) return 0
  return raw.n
}

/**
 * The `moreReqDay:<account>` keys the daily sweep deletes: those whose stored India day is earlier than the day of
 * nowMs. A key of today or a later day, and a damaged record (never read as a count either), is left alone.
 */
export function staleMoreReqDayKeys(values: ReadonlyMap<string, unknown>, nowMs: number): string[] {
  const today = indiaDay(nowMs)
  const keys: string[] = []
  for (const [key, raw] of values) {
    if (!key.startsWith(MORE_REQ_DAY_PREFIX)) continue
    if (!isRecord(raw)) continue
    if (Object.keys(raw).length !== 3 || raw.v !== 1 || !isIsoDay(raw.day) || !isTime(raw.n)) continue
    if (raw.day < today) keys.push(key)
  }
  return keys.sort()
}

function applyRequestMore(values: ReadonlyMap<string, unknown>,
  op: Extract<MoreOp, { op: 'request-more' }>): { result: RequestMoreResult; writes: Map<string, unknown> } {
  // askForMore refuses a bad account, req or time and throws key-only on a damaged stored request (the note is
  // never in an error text). Its writes are empty for a repeat within ten seconds, which is not a new request.
  const asked = askForMore(values, op.account, op.req, op.nowMs)
  if (!asked.ok) return { result: { ok: false, reason: 'bad_request' }, writes: new Map() }
  if (asked.writes.size === 0) {
    return { result: { ok: true, state: 'open', askedMs: asked.value.askedMs, wrote: false }, writes: new Map() }
  }
  const today = indiaDay(op.nowMs)
  const count = readDayCount(values, op.account, today)
  if (count >= MORE_REQ_DAY_MAX) return { result: { ok: false, reason: 'rate_limited' }, writes: new Map() }
  const writes = new Map(asked.writes)
  writes.set(moreReqDayKey(op.account), { v: 1, day: today, n: count + 1 })
  return { result: { ok: true, state: 'open', askedMs: asked.value.askedMs }, writes }
}

const periodViewOfForAdvocate = (record: StoredPeriodRecord): PeriodView => {
  const shared = periodViewOf(record, {})
  // The advocate's own answer carries exactly what it carried before: no admin-only renewedBy or own list.
  const { renewedBy: _renewedBy, own: _own, ...advocate } = shared
  return advocate
}

/** A limit reached now: capCheck with a 1-micro call and a draft id no matter ever has ('' is never a UUID), so
 *  every kind of limit can stop it. Used for both the shares and the stop list, so a banner and a claim agree. */
function allowanceViewOf(values: ReadonlyMap<string, unknown>, account: AccountId, limits: Limits,
  nowMs: number): AllowanceView {
  const rule = limits.draftPeriod?.rule ?? 'off'
  let period: StoredPeriodRecord | null = null
  try {
    period = readPeriod(values, account)
  } catch (error) {
    // Rule off never lets a damaged counting key stop the screen; rule on never reads it as none.
    if (rule === 'on') throw error
  }
  // Rule off: nothing is enforced, so the block names no stop and no share used, and no money left figure.
  if (rule === 'off') {
    return { period: period === null ? null : periodViewOfForAdvocate(period), leftMicroUsd: null, stops: [], pct: 0 }
  }
  let inForce: PeriodPlan
  try {
    inForce = planOf(limits.draftPeriod, readAdvPlan(values, account))
  } catch (error) {
    if (rule === 'on') throw error
    inForce = planOf(limits.draftPeriod, undefined)
  }
  let throttle: Throttle | null = null
  try {
    throttle = readThrottle(values, account)
  } catch (error) {
    if (rule === 'on') throw error
  }
  // The read has no matter: for the stops capCheck runs with a 1-micro call and a draft id no matter ever has
  // ('' is never a UUID), so every kind of limit can stop it. For the in-force mirror the need has matterId null:
  // the read has no matter, so a draft-count end does not hide the stored period (claimRuleOn only renews a
  // draft-count end on a new matter's draft claim; a dollar or days end is the same for every claim).
  const checkNeed: PeriodNeed = { matterId: '', paper: 'other', max: 1 }
  const endNeed: PeriodNeed = { matterId: null, paper: 'other', max: 1 }
  // A record not in force (unenforced, ended by removal, or an enforced window that has ended while the plan in
  // force has autoRenew: the next claim renews and starts a fresh period) is ignored for every limit figure below,
  // as claimRuleOn does.
  const inForcePeriod = periodInForce(period, rule, nowMs, endNeed, inForce)
  // The plan capCheck uses: the running period's own ends over the plan in force (same as ledgerPeriod.ts).
  const checkPlan: PeriodPlan = inForcePeriod === null
    ? inForce
    : { ...inForce, microUsd: inForcePeriod.plan.microUsd, drafts: inForcePeriod.plan.drafts, days: inForcePeriod.plan.days }

  const today = indiaDay(nowMs)
  const state: CapState = {
    period: inForcePeriod === null ? null : capsOf(inForcePeriod),
    paper: { reservedMicroUsd: 0, settledMicroUsd: 0 },
    slots: throttle === null ? [] : throttle.slots.map((slot) => ({ ...slot })),
    day: throttle !== null && throttle.day === today
      ? { day: throttle.day, microUsd: throttle.dayMicroUsd, draftIds: [...throttle.dayDraftIds] }
      : null,
  }
  // The read has no matter: the draft-count stops are left out (a draft already counted can go on, the claim still
  // refuses a new one), and the period_* stops are left out while autoRenew is on (the next claim renews and passes).
  // The one that ends last comes first (untilMs null lasts longest of all).
  const { stops: rawStops } = capCheck(state, { maxMicroUsd: checkNeed.max, matterId: checkNeed.matterId }, checkPlan, nowMs)
  const stops = rawStops
    .filter((stop) => stop.limit !== 'period_drafts' && stop.limit !== 'day_drafts')
    .filter((stop) => !(checkPlan.autoRenew && stop.limit.startsWith('period_')))
    .sort((a, b) => {
      if (a.untilMs === null) return b.untilMs === null ? 0 : -1
      if (b.untilMs === null) return 1
      return b.untilMs - a.untilMs
    })

  const spent = inForcePeriod === null ? 0 : inForcePeriod.reservedMicroUsd + inForcePeriod.settledMicroUsd
  const hourUsed = state.slots
    .filter((slot) => slot.atMs > nowMs - HOUR_MS)
    .reduce((sum, slot) => sum + slot.microUsd, 0)
  const dayUsed = state.day === null ? 0 : state.day.microUsd
  const dayDrafts = state.day === null ? 0 : state.day.draftIds.length

  const shares: { used: number; limit: number }[] = []
  // The period_* shares are left out while autoRenew is on, exactly as the period_* stops are: a limit that renews
  // by itself must not raise the share used (no warning for it).
  if (!checkPlan.autoRenew && checkPlan.microUsd > 0) shares.push({ used: spent, limit: checkPlan.microUsd })
  if (!checkPlan.autoRenew && checkPlan.drafts > 0) {
    shares.push({ used: inForcePeriod === null ? 0 : inForcePeriod.drafts, limit: checkPlan.drafts })
  }
  if (!checkPlan.autoRenew && checkPlan.days > 0 && inForcePeriod !== null) {
    shares.push({ used: Math.max(0, nowMs - inForcePeriod.startMs), limit: checkPlan.days * DAY_MS })
  }
  if (checkPlan.perHourMicroUsd > 0) shares.push({ used: hourUsed, limit: checkPlan.perHourMicroUsd })
  if (checkPlan.perDayMicroUsd > 0) shares.push({ used: dayUsed, limit: checkPlan.perDayMicroUsd })
  if (checkPlan.draftsPerDay > 0) shares.push({ used: dayDrafts, limit: checkPlan.draftsPerDay })
  let pct = 0
  for (const share of shares) {
    const whole = share.used >= share.limit ? 100 : Math.floor((share.used / share.limit) * 100)
    if (whole > pct) pct = whole
  }
  pct = Math.min(100, Math.max(0, pct))

  const rooms: number[] = []
  const dollarRoom = periodDollarRoom(inForcePeriod, inForce)
  if (dollarRoom !== null) rooms.push(dollarRoom)
  if (checkPlan.perHourMicroUsd > 0) rooms.push(checkPlan.perHourMicroUsd - hourUsed)
  if (checkPlan.perDayMicroUsd > 0) rooms.push(checkPlan.perDayMicroUsd - dayUsed)
  const leftMicroUsd = rooms.length === 0 ? null : Math.max(0, Math.min(...rooms))

  // A stored record not in force is shown as no period, as the screens already handle a null period.
  return { period: inForcePeriod === null ? null : periodViewOfForAdvocate(inForcePeriod), leftMicroUsd, stops, pct }
}

/**
 * One op over stored values. request-more asks ledgerMoreReq.askForMore, then counts the request on the India day:
 * the sixth request of a day is rate_limited and writes nothing (a repeat within ten seconds is no new request).
 * allowance is a read: no writes, its view never names a matter or a note.
 */
export function applyMoreOp(values: ReadonlyMap<string, unknown>, op: MoreOp):
  { result: RequestMoreResult | AllowanceView; writes: Map<string, unknown> } {
  if (!isRecord(op)) throw new RangeError('bad more op')
  if (op.op === 'request-more') return applyRequestMore(values, op)
  if (op.op === 'allowance') {
    if (typeof op.account !== 'string' || op.account === '' || !isRecord(op.limits) || !isTime(op.nowMs)) {
      throw new RangeError('bad more op')
    }
    return { result: allowanceViewOf(values, op.account, op.limits, op.nowMs), writes: new Map() }
  }
  throw new RangeError('bad more op')
}

/** The small hook ledgerDo.ts registers: read the op's keys, apply, store the writes in one put. */
export async function applyMoreIn(storage: DurableObjectStorage, raw: MoreOp): Promise<RequestMoreResult | AllowanceView> {
  const values = await storage.get(moreOpKeys(raw))
  const { result, writes } = applyMoreOp(values, raw)
  if (writes.size > 0) {
    const entries: Record<string, unknown> = {}
    for (const [key, value] of writes) entries[key] = value
    await storage.put(entries)
  }
  return result
}

/** The client the routes use: one instance and queue as every other op (LEDGER_OBJECT_NAME). */
export interface MoreOpsLedger {
  requestMore(account: AccountId, req: { limit: string | null; note: string }, nowMs: number): Promise<RequestMoreResult>
  allowance(account: AccountId, limits: Limits, nowMs: number): Promise<AllowanceView>
}
export const createMoreOpsLedger = (ns: DurableObjectNamespace): MoreOpsLedger => {
  async function post<R>(op: MoreOp): Promise<R> {
    const res = await ns.get(ns.idFromName(LEDGER_OBJECT_NAME)).fetch(LEDGER_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(op),
    })
    if (res.status === 400) throw new RangeError('usage ledger refused the request')
    if (res.status !== 200) throw new Error('usage ledger failed with status ' + String(res.status))
    const body = (await res.json()) as { result: R }
    return body.result
  }
  return {
    requestMore: (account, req, nowMs) => post<RequestMoreResult>({ op: 'request-more', account, req, nowMs }),
    allowance: (account, limits, nowMs) => post<AllowanceView>({ op: 'allowance', account, limits, nowMs }),
  }
}
