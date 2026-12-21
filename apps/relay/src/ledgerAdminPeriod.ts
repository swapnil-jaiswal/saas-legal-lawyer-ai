// PLAN3 piece B5: the admin acts of drafting periods. Pure: stored values in, writes (and deletes) out. Registered
// by ledgerAdminLater.ts (ops and reads), ledgerAdminGate.ts (done records) and ledgerAdmin.ts (remove ok, give-bonus).
// No clock, no I/O: the caller supplies nowMs.
//
// Stored keys read here:
//   period:<account>          the running period (ledgerPeriod.ts)
//   periodHist:<account>:<n>  closed periods, at most PERIOD_HISTORY_MAX kept (the oldest is deleted only here)
//   advPlan:<account>         the advocate's own plan values (ledgerAdvPlan.ts)
//   moreReq:<account>         the open request for more (ledgerMoreReq.ts; shape { v: 1; askedMs; limit; note; state })
import { PERIOD_BOUNDS, PERIOD_HISTORY_MAX, planOf } from '@arzi/core/period'
import type { DraftPeriodSetting, PeriodPlan, PeriodRecord, PeriodView } from '@arzi/core/period'
import type { PlanChange } from '@arzi/core/limits'
import { indiaDay } from '@arzi/core/indiaTime'
import type { AccountId } from './signatures'
import { advPlanKey, readAdvPlan, setAdvPlan } from './ledgerAdvPlan'
import { closeRequest as closeLedgerRequest } from './ledgerMoreReq'
import { periodHistKey, periodKey, periodViewOf, readPeriod, readPeriodHist } from './ledgerPeriod'

export type PeriodActRefusal = 'bad_request' | 'not_found' | 'allowance_changed'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

/** The key of the advocate's request for more (ledgerMoreReq.ts). */
export const moreReqKey = (account: AccountId): string => `moreReq:${account}`
/** The prefix of an account's closed period keys (listed by the Durable Object when the current period is
 *  missing or damaged, as reset-counter lists the paperCost keys). */
export const periodHistPrefix = (account: AccountId): string => `periodHist:${account}:`

/** A fresh period record (same shape ledgerPeriod.ts writes). */
function freshRecord(n: number, startMs: number, plan: PeriodPlan, enforced: boolean): PeriodRecord {
  return {
    v: 1, n, startMs, enforced, plan,
    reservedMicroUsd: 0, settledMicroUsd: 0, calls: 0, drafts: 0, draftIds: [], open: {}, docs: {},
    hour: { startMs, microUsd: 0 },
    day: { day: indiaDay(startMs), microUsd: 0, drafts: 0 },
    papers: {}, usedDays: 0, lastUsedDay: null, endedMs: null, endedBy: null,
  }
}

/** The history row numbers held in `values` for this account. */
function historyNumbers(values: ReadonlyMap<string, unknown>, account: AccountId): number[] {
  const prefix = periodHistPrefix(account)
  const out: number[] = []
  for (const key of values.keys()) {
    if (!key.startsWith(prefix)) continue
    const suffix = key.slice(prefix.length)
    if (!/^\d+$/.test(suffix)) continue
    const n = Number(suffix)
    if (Number.isSafeInteger(n) && n >= 1) out.push(n)
  }
  return out
}

/** The n of the current period record in values, or null when absent / not a record with a valid n. */
function currentNOf(values: ReadonlyMap<string, unknown>, account: AccountId): number | null {
  const raw = values.get(periodKey(account))
  if (!isRecord(raw) || !isAmount(raw.n) || raw.n < 1) return null
  return raw.n
}

/** True when period:<account> is missing or damaged, so a period-history read finds its rows by prefix (the DO
 *  lists periodHist:<account>: as reset-counter lists paperCost:<account>:). */
export function periodHistoryListNeeded(values: ReadonlyMap<string, unknown>, account: AccountId): boolean {
  return currentNOf(values, account) === null
}

/** Closes an open request for more through ledgerMoreReq.closeRequest (WIRE3B W5: renew closes it in the same
 *  step). A damaged stored request throws unreadable there and is never read as none. Returns what was there
 *  before and after, for the close-request answer. */
export function closeMoreRequest(values: ReadonlyMap<string, unknown>, account: AccountId):
  { before: 'open' | 'done' | null; after: 'open' | 'done' | null; writes: Map<string, unknown> } {
  const closed = closeLedgerRequest(values, account)
  if (!closed.ok) return { before: null, after: null, writes: new Map() }
  const value = closed.value
  if (value === null) return { before: null, after: null, writes: closed.writes }
  // open -> done writes one key; already done (or no change) writes nothing and was 'done' before too.
  return { before: closed.writes.size > 0 ? 'open' : value.state, after: value.state, writes: closed.writes }
}

const PLAN_FIELDS = ['microUsd', 'drafts', 'days', 'perDocumentMicroUsd', 'perHourMicroUsd', 'perDayMicroUsd',
  'draftsPerDay', 'autoRenew'] as const

/** A plan change sent with a renewal must have known fields of the right kind and within PERIOD_BOUNDS
 *  (parseRenewRequest checks bounds already; a direct caller may not). 0 is no limit of that kind. */
function planChangeOk(plan: unknown): plan is Partial<PeriodPlan> {
  if (!isRecord(plan)) return false
  for (const [field, value] of Object.entries(plan)) {
    if (!(PLAN_FIELDS as readonly string[]).includes(field)) return false
    if (field === 'autoRenew') {
      if (typeof value !== 'boolean') return false
    } else {
      if (typeof value !== 'number' || !Number.isSafeInteger(value)) return false
      const [min, max] = PERIOD_BOUNDS[field as keyof typeof PERIOD_BOUNDS]
      if (value !== 0 && (value < min || value > max)) return false
    }
  }
  return true
}

/**
 * renew-period: the running period -> periodHist n (endedBy 'renewed'), a new period n + 1 with the plan (own values
 * over settings over defaults, then `plan`); `save` also writes advPlan. Closes an open moreReq in the same step.
 * The 121st history row is deleted here (only here): its key is in `deletes`. A plan whose microUsd, drafts and days
 * would all be 0 is bad_request, nothing written.
 */
export function applyRenew(values: ReadonlyMap<string, unknown>, account: AccountId,
  req: { seenN: number; plan?: Partial<PeriodPlan>; save?: true }, setting: DraftPeriodSetting | undefined, nowMs: number,
): { ok: true; before: PeriodView | null; after: PeriodView; writes: Map<string, unknown>; deletes: string[] }
  | { ok: false; reason: PeriodActRefusal } {
  if (!isAmount(req.seenN)) return { ok: false, reason: 'bad_request' }
  if (req.plan !== undefined && !planChangeOk(req.plan)) return { ok: false, reason: 'bad_request' }
  // Damaged stored keys throw (never read as no limit): a damaged period or advPlan refuses the act.
  const current = readPeriod(values, account)
  // One renewal never happens twice: the page's seenN must be the stored n (0 when there is none; a closed or
  // removed record still has its n). Nothing is written on a conflict.
  if (req.seenN !== (current === null ? 0 : current.n)) return { ok: false, reason: 'allowance_changed' }
  const own = readAdvPlan(values, account)
  const base = planOf(setting, own)
  const plan: PeriodPlan = req.plan === undefined ? base : { ...base, ...req.plan }
  if (plan.microUsd === 0 && plan.drafts === 0 && plan.days === 0) return { ok: false, reason: 'bad_request' }

  const writes = new Map<string, unknown>()
  // The own fields of the answer: the record as it stood for `before`, and after this act for `after` (a saved
  // plan change becomes the advocate's own values; without save the own record is unchanged).
  let ownAfter: Partial<PeriodPlan> = own
  if (req.save === true && req.plan !== undefined) {
    const saved = setAdvPlan(values, account, req.plan as PlanChange, planOf(setting, undefined))
    if (!saved.ok) return { ok: false, reason: 'bad_request' }
    for (const [key, value] of saved.writes) writes.set(key, value)
    ownAfter = saved.plan
  }

  let n: number
  if (current === null) {
    const history = historyNumbers(values, account)
    n = (history.length === 0 ? 0 : Math.max(...history)) + 1
  } else {
    writes.set(periodHistKey(account, current.n), {
      ...current,
      endedMs: current.endedMs ?? nowMs,
      // A period already ended (removed) keeps its own reason; a running one ends because it was renewed.
      endedBy: current.endedBy ?? 'renewed',
      renewedBy: 'admin',
    })
    n = current.n + 1
  }
  const enforced = setting?.rule === 'on'
  const record = freshRecord(n, nowMs, plan, enforced)
  writes.set(periodKey(account), record)

  // Close an open request for more in the same step.
  const closed = closeMoreRequest(values, account)
  for (const [key, value] of closed.writes) writes.set(key, value)

  // Keep at most PERIOD_HISTORY_MAX history rows: the oldest are deleted.
  const deletes: string[] = []
  const held = new Set(historyNumbers(values, account))
  if (current !== null) held.add(current.n)
  if (held.size > PERIOD_HISTORY_MAX) {
    const sorted = [...held].sort((a, b) => a - b)
    for (const old of sorted.slice(0, sorted.length - PERIOD_HISTORY_MAX)) {
      deletes.push(periodHistKey(account, old))
    }
  } else if (current !== null && current.n > PERIOD_HISTORY_MAX) {
    // The Durable Object fetched only the candidate row: the oldest kept row follows from the period number.
    const candidate = periodHistKey(account, current.n - PERIOD_HISTORY_MAX)
    if (!deletes.includes(candidate)) deletes.push(candidate)
  }

  return {
    ok: true,
    before: current === null ? null : periodViewOf(current, own),
    after: periodViewOf(record, ownAfter),
    writes,
    deletes,
  }
}

/** The keys applyRenew reads: period, advPlan, moreReq, and the history row it may delete. */
export function renewKeys(values: ReadonlyMap<string, unknown>, account: AccountId): string[] {
  const keys = [periodKey(account), advPlanKey(account), moreReqKey(account)]
  for (const n of historyNumbers(values, account)) keys.push(periodHistKey(account, n))
  const n = currentNOf(values, account)
  if (n !== null && n > PERIOD_HISTORY_MAX) keys.push(periodHistKey(account, n - PERIOD_HISTORY_MAX))
  return [...new Set(keys)]
}

/**
 * set-advocate-plan: delegates the value rules to ledgerAdvPlan.setAdvPlan with the plan defaults (the settings
 * over the core defaults). Returns the own values before and after; a refusal writes nothing.
 */
export function applySetAdvocatePlan(values: ReadonlyMap<string, unknown>, account: AccountId, change: PlanChange,
  setting: DraftPeriodSetting | undefined,
): { ok: true; before: Partial<PeriodPlan>; after: Partial<PeriodPlan>; writes: Map<string, unknown> }
  | { ok: false; reason: 'bad_request' } {
  // Damaged advPlan throws (503), never read as empty.
  const before = readAdvPlan(values, account)
  const defaults = planOf(setting, undefined)
  const result = setAdvPlan(values, account, change, defaults)
  if (!result.ok) return { ok: false, reason: 'bad_request' }
  return { ok: true, before, after: result.plan, writes: result.writes }
}

/**
 * period-history: the account's closed periods, newest first, at most PERIOD_HISTORY_MAX. Damaged rows are skipped
 * (a bad history row never hides the others and never throws).
 */
export function readPeriodHistory(entries: readonly [string, unknown][], account: AccountId): PeriodView[] {
  const prefix = periodHistPrefix(account)
  const found: { n: number; view: PeriodView }[] = []
  const values = new Map(entries)
  // A damaged current period is said, never hidden: readPeriod reads period:<account> and throws unreadable on a
  // value that does not read back as written (a missing one is null and the rows are still read).
  readPeriod(values, account)
  // The advocate's own plan fields for the `own` list of every row; a damaged advPlan leaves the list empty
  // rather than hiding the history rows (this read never throws for it).
  let own: Partial<PeriodPlan> = {}
  try {
    own = readAdvPlan(values, account)
  } catch {
    // Damaged advPlan: no own fields shown.
  }
  for (const [key, raw] of entries) {
    if (!key.startsWith(prefix)) continue
    const suffix = key.slice(prefix.length)
    if (!/^\d+$/.test(suffix)) continue
    const n = Number(suffix)
    if (!Number.isSafeInteger(n) || n < 1) continue
    if (raw === undefined) continue
    try {
      const record = readPeriodHist(new Map([[key, raw]]), account, n)
      if (record !== null) found.push({ n, view: periodViewOf(record, own) })
    } catch {
      // Damaged history row: skipped.
    }
  }
  found.sort((a, b) => b.n - a.n)
  return found.slice(0, PERIOD_HISTORY_MAX).map((entry) => entry.view)
}

/** The key readPeriodHistory needs besides the gate's keys: the history rows and the own values of one account. */
export function periodHistoryKeys(values: ReadonlyMap<string, unknown>, account: AccountId): string[] {
  const keys = [periodKey(account), advPlanKey(account)]
  for (const n of historyNumbers(values, account)) keys.push(periodHistKey(account, n))
  return [...new Set(keys)]
}
