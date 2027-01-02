import type {
  AccountId,
  ApplyLedgerOp,
  LedgerKeys,
  LedgerOp,
  LedgerResults,
  Reservation,
} from './signatures'
import type { MonthKey, UsageRecord } from '@arzi/core/types'
import type { PaperKey } from '@arzi/core/period'
import { planOf } from '@arzi/core/period'
import { emptyUsage, evaluateQuota, ikSpendCheck, ikTotalSpendFits } from '@arzi/core/quota'
import { PAUSE_KEY, bonusKey, effectiveLimits, pausedFor, readMonthBonus } from './ledgerBonus'
import { applyOverride, overrideKey, overridesIgnored, readOverride } from './ledgerOverride'
import { SHARED_LIMITS_KEY, withSharedLimits } from './ledgerShared'
import {
  periodHistKey,
  periodKey,
  periodOnClaim,
  periodOnRelease,
  periodOnSettle,
  periodPlanKey,
} from './ledgerPeriod'
import { capsKeys, capsOnClaim, capsOnRelease, capsOnSettle, paperCostKey } from './ledgerCaps'
import type { CapsResRef } from './ledgerCaps'
import {
  daysUsedKey,
  markDayUsed,
  spendByKey,
  spendOnClaim,
  spendOnRelease,
  spendOnSettle,
  spendSplitKey,
} from './ledgerSpendBy'
import { fnSpendKey, fnSpendOnSettle } from './ledgerFunctionSpend'

/**
 * The pure half of the usage ledger: which keys an op reads, and the result and writes that follow from those
 * values alone. No clock, no I/O, no mutation of the values given. The Durable Object supplies the values, the
 * reservation id and the storage.
 *
 * Keys. Account ids are Google subs and matter ids are UUIDs, so neither contains ':' and the names are
 * unambiguous. Every op reads at most four keys.
 *
 * Stored values are taken at face value only when they have the shape this file writes. Anything else is an
 * error, never a zero: a record we cannot read is a bug we must not paper over with a fresh month.
 */
// The account record and the month spend are shared with the document ledger (ledgerDoc.ts), which counts its units
// in the very same summaryReview counter and reserves its money in the very same month spend.
export const usageKey = (account: AccountId, month: MonthKey): string => `usage:${month}:${account}`
export const spendKey = (month: MonthKey): string => `spend:${month}`
const reservationKey = (id: string): string => `reservation:${id}`
/** Indian Kanoon money for the month over ALL accounts, reserved plus settled. Its own record, never the model's. */
export const ikSpendKey = (month: MonthKey): string => `ikSpend:${month}`
/** Indian Kanoon money for the month of each account: one number per account, written in the same step as the
 *  account's own record and the month's total. The month's total is the sum of these records, so a month whose total
 *  is missing reads from all of them instead of from the one account that happens to be asking. */
export const ikAccountsKey = (month: MonthKey): string => `ikAccounts:${month}`

/** Month spend is model spend only, reserved plus settled; Indian Kanoon spend lives per account and in ikSpendKey. */
type Spend = number

/** The stored record per account and month: the public UsageRecord plus the places a running call holds. */
export interface LedgerRecord extends UsageRecord {
  /**
   * matterId -> calls for it that are running now and hold a place for it. A draft counts only once an answer has
   * come back, so a place is what keeps two calls at once from passing the allowance; the place is given back when
   * the call fails. A record written before the places were kept has no such field and opens with no place held.
   */
  openClaims: Record<string, number>
}

/** A reservation while it is still live. A settled or released one shrinks to its state. */
interface LiveReservation {
  state: 'reserved'
  kind: 'model' | 'ik'
  account: AccountId
  month: MonthKey
  microUsd: number
  matterId: string | null
  countedUnit: boolean
  /** PLAN3 K8: n of the period charged (absent = none) and the paper the call was for (absent = 'other'). */
  period?: number
  paper?: PaperKey
  /** PLAN3 3b (K12): the paper's id for paperCost and the claim time for the hour slot and the day (absent = none). */
  paperId?: string
  atMs?: number
}

/** PLAN3 M13: the Durable Object stamps the time of every op as nowMs. A caller from before this piece carries none;
 *  the clock is then read here so a counting key still gets a day. */
function nowMsOf(op: unknown): number {
  const value = (op as { nowMs?: unknown }).nowMs
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : Date.now()
}

/**
 * PLAN3 3a (COMMON3): the new period and spend keys only count. A damaged stored value in one of them (or a counting
 * step that cannot read its key) leaves that key alone and never stops a claim, a settle or a release. The old keys
 * keep their behaviour: a damaged value there still throws unreadable.
 */
function mergeCounting(writes: Map<string, unknown>, counting: () => Map<string, unknown>): void {
  let added: Map<string, unknown>
  try {
    added = counting()
  } catch {
    return
  }
  for (const [key, value] of added) writes.set(key, value)
}

/** PLAN3 3b (W3): the period and the cap writes of one step name disjoint keys. A key written by both would let one
 *  overwrite the other's count, so it is a bug, never a silent merge. */
export function mergeDisjoint(into: Map<string, unknown>, from: ReadonlyMap<string, unknown>,
  other: ReadonlyMap<string, unknown>): void {
  for (const [key, value] of from) {
    if (other.has(key)) throw new Error(`usage ledger step writes one key twice: ${key}`)
    into.set(key, value)
  }
}

/** The draftPeriod rule of the limits given: 'off' unless the setting says 'on'. */
export const ruleOf = (limits: { draftPeriod?: { rule?: unknown } }): 'off' | 'on' =>
  limits.draftPeriod?.rule === 'on' ? 'on' : 'off'

/**
 * The paper a model claim is charged to (K8): its matter for a draft; a summary or review names no paper, so its
 * reservationId is used. That gives each of its calls a fresh (empty) paper state for the per-document cap check
 * (its single call is still held to that cap), and claim writes no paperCost key for it (see paperIdOf's caller), so
 * nothing piles up. Settle and release of such a reservation find no key and touch none, exactly as an old
 * reservation of this kind does.
 */
const paperIdOf = (need: { kind: string; matterId?: string }, reservationId: string): string =>
  need.kind === 'draft' && typeof need.matterId === 'string' ? need.matterId : reservationId

/** The cap part of a reservation (K12): without paperId and atMs the cap keys are not touched. */
const capsRefOf = (stored: LiveReservation): CapsResRef => ({
  account: stored.account, microUsd: stored.microUsd, matterId: stored.matterId,
  ...(stored.paperId === undefined ? {} : { paperId: stored.paperId }),
  ...(stored.atMs === undefined ? {} : { atMs: stored.atMs }),
})

/** The period writes of a settle or release and its cap writes as one map; a key named by both throws. Each half that
 *  cannot read its key is left alone and the other still goes out (on a settle or release these keys only count). */
export function periodAndCaps(period: () => Map<string, unknown>, caps: () => Map<string, unknown>):
  Map<string, unknown> {
  const attempt = (step: () => Map<string, unknown>): Map<string, unknown> => {
    try {
      return step()
    } catch {
      return new Map()
    }
  }
  const periodWrites = attempt(period)
  const capWrites = attempt(caps)
  const out = new Map<string, unknown>()
  mergeDisjoint(out, periodWrites, capWrites)
  mergeDisjoint(out, capWrites, periodWrites)
  return out
}

/** What is known about a reservation id: nothing, a live one, or one that was used up already. */
type StoredReservation = LiveReservation | { state: 'settled' | 'released' }

type Applied = { result: LedgerResults[LedgerOp['op']]; writes: Map<string, unknown> }

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** An amount is a whole, non-negative, exactly representable number. Anything else is a caller bug. */
export const isAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

export function requireAmount(value: unknown): number {
  if (!isAmount(value)) throw new RangeError('amount must be a non-negative safe integer')
  return value
}

/** A stored value that does not read back as this file wrote it. Distinct from RangeError: it is not the caller's
 *  mistake, so the Durable Object answers 500 rather than 400. */
export function unreadable(key: string): Error {
  return new Error(`usage ledger storage is unreadable: ${key}`)
}

/** Reads the account's record for the month, or an empty one when nothing was ever stored there. */
export function readUsage(values: ReadonlyMap<string, unknown>, account: AccountId, month: MonthKey): LedgerRecord {
  const key = usageKey(account, month)
  const raw = values.get(key)
  if (raw === undefined) return { ...emptyUsage(month), openClaims: {} }
  if (!isRecord(raw)) throw unreadable(key)
  if (raw.month !== month) throw unreadable(key)
  if (!isAmount(raw.summaryReview) || !isAmount(raw.ikSpendMicroUsd)) throw unreadable(key)
  const ids = raw.draftMatterIds
  if (!Array.isArray(ids) || !ids.every((id) => typeof id === 'string')) throw unreadable(key)
  // A record written before the places were kept carries no such field: it opens as one with no place held, and
  // every draft it already counts stays counted. A field that is there but damaged is a bug, never an empty one.
  const storedClaims = raw.openClaims ?? {}
  if (!isRecord(storedClaims)) throw unreadable(key)
  const openClaims: Record<string, number> = {}
  for (const [matterId, count] of Object.entries(storedClaims)) {
    if (!isAmount(count)) throw unreadable(key)
    openClaims[matterId] = count
  }
  return {
    month,
    draftMatterIds: [...ids],
    summaryReview: raw.summaryReview,
    ikSpendMicroUsd: raw.ikSpendMicroUsd,
    openClaims,
  }
}

export function readSpend(values: ReadonlyMap<string, unknown>, month: MonthKey): Spend {
  const key = spendKey(month)
  const raw = values.get(key)
  if (raw === undefined) return 0
  if (!isAmount(raw)) throw unreadable(key)
  return raw
}

/** The month's Indian Kanoon total over all accounts, or undefined when no such record was ever written. */
export function readIkSpend(values: ReadonlyMap<string, unknown>, month: MonthKey): number | undefined {
  const key = ikSpendKey(month)
  const raw = values.get(key)
  if (raw === undefined) return undefined
  if (!isAmount(raw)) throw unreadable(key)
  return raw
}

/** The month's Indian Kanoon spend of every account, or an empty record when nothing was ever written. */
export function readIkAccounts(values: ReadonlyMap<string, unknown>, month: MonthKey): Record<AccountId, number> {
  const key = ikAccountsKey(month)
  const raw = values.get(key)
  if (raw === undefined) return {}
  if (!isRecord(raw)) throw unreadable(key)
  const accounts: Record<AccountId, number> = {}
  for (const [account, spend] of Object.entries(raw)) {
    if (!isAmount(spend)) throw unreadable(key)
    accounts[account] = spend
  }
  return accounts
}

/**
 * The month's Indian Kanoon total before a change: the sum of the month's account records, and never less than the
 * store's own total.
 *
 * A month whose total record is missing starts from the spend of EVERY account of that month, never from the one
 * account that asks: the owner's amount is for all accounts together, so one account must not be able to pass it by
 * being the first to be read. The account asking is counted at what its own record holds, which is the last word on
 * its own spend. A month written before the account records were kept has only the account that asks, and each
 * account's own cap still holds there.
 */
function ikTotalBefore(values: ReadonlyMap<string, unknown>, month: MonthKey, account: AccountId,
  accountSpend: number): number {
  const accounts = readIkAccounts(values, month)
  // Any account record of this month that the step was given is counted too, so a month whose records are handed in
  // read as their sum even before the month's own record of them exists.
  const prefix = `usage:${month}:`
  for (const [key, raw] of values) {
    if (!key.startsWith(prefix)) continue
    const other = key.slice(prefix.length)
    if (other === '' || other.includes(':') || !isRecord(raw)) continue
    if (!isAmount(raw.ikSpendMicroUsd)) throw unreadable(key)
    if ((accounts[other] ?? 0) < raw.ikSpendMicroUsd) accounts[other] = raw.ikSpendMicroUsd
  }
  let sum = Math.max(accounts[account] ?? 0, accountSpend)
  for (const [other, spend] of Object.entries(accounts)) {
    if (other === account) continue
    sum += spend
    // A sum past the safe integer range is past any amount: it is read as the largest, never wrapped around.
    if (!Number.isSafeInteger(sum)) return Number.MAX_SAFE_INTEGER
  }
  const stored = readIkSpend(values, month)
  if (stored === undefined) return sum
  return stored < sum ? sum : stored
}

/** The month's account records with one account's spend set to what its own record now holds. */
function ikAccountsAfter(values: ReadonlyMap<string, unknown>, month: MonthKey, account: AccountId,
  spend: number): Record<AccountId, number> {
  const accounts = readIkAccounts(values, month)
  accounts[account] = spend
  return accounts
}

function readReservation(values: ReadonlyMap<string, unknown>, id: string): StoredReservation | null {
  const key = reservationKey(id)
  const raw = values.get(key)
  if (raw === undefined) return null
  if (!isRecord(raw)) throw unreadable(key)
  if (raw.state === 'settled' || raw.state === 'released') return { state: raw.state }
  if (raw.state !== 'reserved') throw unreadable(key)
  const { kind, account, month, microUsd, matterId, countedUnit, period, paper, paperId, atMs } = raw
  if (kind !== 'model' && kind !== 'ik') throw unreadable(key)
  if (typeof account !== 'string' || typeof month !== 'string') throw unreadable(key)
  if (!isAmount(microUsd)) throw unreadable(key)
  if (matterId !== null && typeof matterId !== 'string') throw unreadable(key)
  if (typeof countedUnit !== 'boolean') throw unreadable(key)
  // PLAN3 K8: both fields are optional on a reservation written before this piece; present they must be whole and
  // well formed, never read as a default.
  if (period !== undefined && (!isAmount(period) || period < 1)) throw unreadable(key)
  if (paper !== undefined && typeof paper !== 'string') throw unreadable(key)
  // PLAN3 3b (K12): absent on a reservation written before 3b; present they must be well formed.
  if (paperId !== undefined && (typeof paperId !== 'string' || paperId.length === 0)) throw unreadable(key)
  if (atMs !== undefined && !isAmount(atMs)) throw unreadable(key)
  return {
    state: 'reserved', kind, account, month, microUsd, matterId, countedUnit,
    ...(period !== undefined ? { period } : {}),
    ...(paper !== undefined ? { paper } : {}),
    ...(paperId !== undefined ? { paperId } : {}),
    ...(atMs !== undefined ? { atMs } : {}),
  }
}

/** The caller handed back the reservation we stored, field by field, and it is still untouched. A caller from before
 *  3a hands back no period or paper: that reservation still settles as it did. A field handed back must match. */
function isTheSameReservation(stored: StoredReservation | null, passed: Reservation): stored is LiveReservation {
  if (stored === null || stored.state !== 'reserved' || stored.kind !== passed.kind ||
    stored.account !== passed.account || stored.month !== passed.month || stored.microUsd !== passed.microUsd) return false
  if (passed.period !== undefined && stored.period !== passed.period) return false
  if (passed.paper !== undefined && stored.paper !== passed.paper) return false
  if (passed.paperId !== undefined && stored.paperId !== passed.paperId) return false
  if (passed.atMs !== undefined && stored.atMs !== passed.atMs) return false
  return true
}

/** A total that fits a safe integer and is not negative; anything else would corrupt the counters. */
export function requireTotal(total: number): number {
  if (!isAmount(total)) throw new RangeError('total would leave the safe integer range')
  return total
}

/** What a caller of getUsage or claim may see: the stored record without the claim bookkeeping. */
export const publicRecord = (record: LedgerRecord): UsageRecord => ({
  month: record.month,
  draftMatterIds: [...record.draftMatterIds],
  summaryReview: record.summaryReview,
  ikSpendMicroUsd: record.ikSpendMicroUsd,
})

/**
 * What a quota check must see: the drafts that counted already, and the matters whose call is running now and holds
 * a place. A matter appears once however many calls it holds. The public record keeps the counted drafts alone, so
 * the meter never shows a draft that has not answered.
 */
function withPlaces(record: LedgerRecord): LedgerRecord {
  const held = Object.keys(record.openClaims)
  if (held.length === 0) return record
  const ids = [...record.draftMatterIds]
  const known = new Set(ids)
  for (const matterId of held) if (!known.has(matterId)) ids.push(matterId)
  return { ...record, draftMatterIds: ids }
}

/** One place of a draft is given back: the last call for it no longer holds it. A counted draft stays counted. */
function freePlace(record: LedgerRecord, matterId: string): void {
  const open = record.openClaims[matterId] ?? 0
  if (open > 1) record.openClaims[matterId] = open - 1
  else delete record.openClaims[matterId]
}

function claim(values: ReadonlyMap<string, unknown>, op: Extract<LedgerOp, { op: 'claim' }>): Applied {
  const { account, month, need, limits, reservationId } = op
  // Every stored value this op names is read and checked before anything is computed.
  const before = readUsage(values, account, month)
  const spend = readSpend(values, month)
  const max = requireAmount(need.maxCostMicroUsd)
  // Admin page v1 (P1): the month's bonus and the owner's pause. The pause is decided before every other refusal
  // and writes nothing; the bonus raises the per-account limits only, never the month's model spend ceiling.
  // Admin page LATER (AL-1): a stored override replaces the per-account base limits, the bonus is added on top.
  const bonus = readMonthBonus(values, account, month)
  // Admin off (AF-1): the router flags the parsed limits, so a stored override is never read or applied while off.
  const override = overridesIgnored(limits) ? {} : readOverride(values, account)
  const paused = pausedFor(values, 'drafting')
  if (paused) {
    return { result: { ok: false, reason: 'service_paused', record: publicRecord(before) }, writes: new Map() }
  }
  // Admin page shared limits (S2): the admin page's value replaces the LIMITS_JSON ceiling BEFORE applyOverride,
  // which removes the flag that says the admin is off.
  const effLimits = effectiveLimits(applyOverride(withSharedLimits(limits, values), override), bonus)

  const rule = ruleOf(limits)
  const decision = evaluateQuota({
    kind: need.kind,
    matterId: need.kind === 'draft' ? need.matterId : undefined,
    // The tenth and the eleventh draft at once: a running call's place counts like a counted draft, so two calls
    // can never pass the allowance between them.
    record: withPlaces(before),
    // PLAN3 3b (C9): with the rule on the period decides drafting; draftsPerMonth (override, bonus) no longer refuses
    // a draft. Summaries and reviews keep their month allowance.
    limits: rule === 'on' && need.kind === 'draft' ? { ...effLimits, draftsPerMonth: Number.MAX_SAFE_INTEGER } : effLimits,
  })
  if (!decision.ok) {
    // evaluateQuota only refuses for the quota; the ceiling is decided below, after the quota has passed.
    return { result: { ok: false, reason: 'quota_exceeded', record: publicRecord(before) }, writes: new Map() }
  }
  const total = spend + max
  // A total past the safe integer range is past any ceiling: refuse, never wrap around.
  if (!Number.isSafeInteger(total) || total > effLimits.modelSpendCeilingMicroUsd) {
    return { result: { ok: false, reason: 'spend_ceiling_reached', record: publicRecord(before) }, writes: new Map() }
  }

  const after: LedgerRecord = {
    ...before,
    draftMatterIds: [...before.draftMatterIds],
    openClaims: { ...before.openClaims },
  }
  let matterId: string | null = null
  if (need.kind === 'draft') {
    matterId = need.matterId
    // The draft does not count yet: this call holds a place for it, and an answer is what turns the place into a
    // count. A failed call gives the place back and leaves the draft uncounted.
    after.openClaims[matterId] = (after.openClaims[matterId] ?? 0) + 1
  } else {
    after.summaryReview += 1
  }

  const writes = new Map<string, unknown>()
  writes.set(usageKey(account, month), after)
  writes.set(spendKey(month), total)
  // PLAN3 3a (M1): the same step counts the period and the advocate's spend and paper.
  // PLAN3 3b (W3): then the caps. With the rule off a damaged period or cap key is left alone and the claim goes on
  // as today; with the rule on it reaches the caller (503): a damaged limit never lifts a limit.
  const paper: PaperKey = typeof need.paper === 'string' ? need.paper : 'other'
  const nowMs = nowMsOf(op)
  const paperId = paperIdOf(need, reservationId)
  const monthFigures = { draftsPerMonth: effLimits.draftsPerMonth, drafted: before.draftMatterIds.length }
  let periodN: number | null = null
  let periodWrites: Map<string, unknown> = new Map()
  let capsWrites: Map<string, unknown> = new Map()
  let period: ReturnType<typeof periodOnClaim> | null = null
  try {
    period = periodOnClaim(values, account, { matterId, paper, max }, limits, nowMs, monthFigures)
    periodN = period.n
    periodWrites = period.writes
  } catch (error) {
    if (rule === 'on') throw error
    // Rule off: an unreadable counting key is left alone, the claim goes on and no period is charged.
  }
  try {
    // The plan periodOnClaim used (its period ends over the plan in force), never a second read of the plan. With
    // the rule off a period that could not be read gives no period part and the plan of the settings.
    const plan = period !== null ? period.plan : planOf(limits.draftPeriod, undefined)
    const caps = capsOnClaim(values, account, { maxMicroUsd: max, matterId, paperId }, plan, rule,
      period !== null ? period.caps : null, nowMs)
    if (caps.stop !== null) {
      // A refused claim writes only limitHits: no usage, spend, period, roll or renewal (C1).
      return { result: { ok: false, reason: 'limit_reached', stop: caps.stop, record: publicRecord(before) },
        writes: caps.writes }
    }
    capsWrites = caps.writes
  } catch (error) {
    if (rule === 'on') throw error
    // Rule off: a damaged paperCost or throttle key is left alone (dry run only).
  }
  // A summary or review names no paper (paperIdOf): one call would be a paper of its own and its paperCost key would
  // pile up one per call. The call was still checked against the document cap on a fresh paper state above; no
  // paperCost key is written for it. Its reservation keeps paperId = reservationId, so settle and release find no
  // paperCost key and touch none (as for any old reservation of this kind).
  if (need.kind !== 'draft') capsWrites.delete(paperCostKey(account, paperId))
  mergeDisjoint(writes, periodWrites, capsWrites)
  mergeDisjoint(writes, capsWrites, periodWrites)
  // A call that had no period (periodN null) counts its money as outside a period in spendBy.
  mergeCounting(writes, () => spendOnClaim(values, account, month, paper, max, periodN !== null))
  writes.set(reservationKey(reservationId), {
    state: 'reserved',
    kind: 'model',
    account,
    month,
    microUsd: max,
    matterId,
    // For a summary or review this is the unit the claim counted. For a draft it says whether the claim took a new
    // place, which a release never gives back: only a failed settle does.
    countedUnit: decision.countsNew,
    ...(periodN === null ? {} : { period: periodN }),
    paper,
    paperId,
    atMs: nowMs,
  })
  return {
    result: {
      ok: true,
      reservation: { id: reservationId, kind: 'model', account, month, microUsd: max,
        ...(periodN === null ? {} : { period: periodN }), paper, paperId, atMs: nowMs },
      countsNew: decision.countsNew,
      record: publicRecord(after),
    },
    writes,
  }
}

function claimIk(values: ReadonlyMap<string, unknown>, op: Extract<LedgerOp, { op: 'claimIk' }>): Applied {
  const { account, month, limits, reservationId } = op
  const before = readUsage(values, account, month)
  const microUsd = requireAmount(op.microUsd)
  // Admin page v1 (P1): the month's bonus and the owner's pause, read with the other stored values.
  const bonus = readMonthBonus(values, account, month)
  // Admin page LATER (AL-1): the stored override replaces the account's own base cap before the bonus is added.
  const override = overridesIgnored(limits) ? {} : readOverride(values, account)
  const paused = pausedFor(values, 'ik')
  // The owner's amount is for all accounts together, so the month's total is read beside this account's record and
  // both caps are judged on the same values: one atomic step, or nothing at all.
  const totalBefore = ikTotalBefore(values, month, account, before.ikSpendMicroUsd)
  if (paused) {
    return { result: { ok: false, reason: 'service_paused', record: publicRecord(before) }, writes: new Map() }
  }
  // The bonus raises the account's own cap only; the owner's amount over all accounts never changes.
  const effLimits = effectiveLimits(applyOverride(withSharedLimits(limits, values), override), bonus)
  // ikSpendCheck and ikTotalSpendFits also refuse a spent + amount total that would leave the safe integer range.
  if (!ikSpendCheck(before, effLimits, microUsd).ok || !ikTotalSpendFits(totalBefore, effLimits, microUsd)) {
    return { result: { ok: false, reason: 'ik_cap_reached', record: publicRecord(before) }, writes: new Map() }
  }
  const after: LedgerRecord = { ...before, ikSpendMicroUsd: before.ikSpendMicroUsd + microUsd }

  const writes = new Map<string, unknown>()
  writes.set(usageKey(account, month), after)
  writes.set(ikSpendKey(month), requireTotal(totalBefore + microUsd))
  // The month's account records move with the account's own record, in the same step: the month's total is their sum.
  writes.set(ikAccountsKey(month), ikAccountsAfter(values, month, account, after.ikSpendMicroUsd))
  const nowMs = nowMsOf(op)
  writes.set(reservationKey(reservationId), {
    state: 'reserved',
    kind: 'ik',
    account,
    month,
    microUsd,
    matterId: null,
    countedUnit: false,
    atMs: nowMs,
  })
  // PLAN3 3a (K7): an Indian Kanoon call marks its day used at settle only, not at claim (and not when failed).
  // No period or model spend key is touched.
  return {
    result: {
      ok: true,
      reservation: { id: reservationId, kind: 'ik', account, month, microUsd, atMs: nowMs },
      record: publicRecord(after),
    },
    writes,
  }
}

/** The one extra word a settle may carry: its call failed, so the draft's place goes back while the money stays. */
function readFailure(failure: unknown): boolean {
  if (failure === undefined) return false
  if (failure === 'failed') return true
  throw new RangeError("a settle takes no word but 'failed'")
}

function settle(values: ReadonlyMap<string, unknown>, op: Extract<LedgerOp, { op: 'settle' }>): Applied {
  const { reservation } = op
  // Every stored value this op names is read and checked before anything is computed.
  const stored = readReservation(values, reservation.id)
  const record = readUsage(values, reservation.account, reservation.month)
  const spend = readSpend(values, reservation.month)
  const actual = requireAmount(op.actualMicroUsd)
  const failed = readFailure(op.failed)

  // Unknown ids, and reservations handed back with a field that does not match the stored one, change nothing.
  if (!isTheSameReservation(stored, reservation)) return { result: null, writes: new Map() }

  const writes = new Map<string, unknown>()
  // A draft's count is decided by the answer, not by the bill: an answer turns the place this call held into a
  // counted draft, and a failed call gives the place back and leaves the draft uncounted, whatever it cost.
  let usage: LedgerRecord | null = null
  if (stored.kind === 'model' && stored.matterId !== null) {
    usage = { ...record, draftMatterIds: [...record.draftMatterIds], openClaims: { ...record.openClaims } }
    freePlace(usage, stored.matterId)
    if (!failed && !usage.draftMatterIds.includes(stored.matterId)) usage.draftMatterIds.push(stored.matterId)
  }
  if (stored.kind === 'ik') {
    // The account's spend and the month's total move by the same difference, once each.
    const totalBefore = ikTotalBefore(values, stored.month, stored.account, record.ikSpendMicroUsd)
    const total = requireTotal(record.ikSpendMicroUsd - stored.microUsd + actual)
    writes.set(usageKey(stored.account, stored.month), { ...record, ikSpendMicroUsd: total })
    writes.set(ikSpendKey(stored.month), requireTotal(totalBefore - stored.microUsd + actual))
    writes.set(ikAccountsKey(stored.month), ikAccountsAfter(values, stored.month, stored.account, total))
  } else {
    // Both kinds of model claim land in the month of the claim, and are recorded in full even above the ceiling.
    writes.set(spendKey(stored.month), requireTotal(spend - stored.microUsd + actual))
    if (usage !== null) writes.set(usageKey(stored.account, stored.month), usage)
  }
  writes.set(reservationKey(reservation.id), { state: 'settled', countedUnit: stored.countedUnit })
  // PLAN3 3a (M8, C2): a reservation written by this piece carries its paper (and period). It counts in its period,
  // its paper and its day; a reservation from an older build carries neither and touches none of these keys.
  const nowMs = nowMsOf(op)
  const paper = stored.kind === 'model' ? stored.paper : undefined
  if (stored.kind === 'model' && paper !== undefined) {
    const periodRes = { account: stored.account, microUsd: stored.microUsd, matterId: stored.matterId, paper,
      ...(stored.period === undefined ? {} : { period: stored.period }),
      ...(stored.atMs === undefined ? {} : { atMs: stored.atMs }) }
    mergeCounting(writes, () => periodAndCaps(() => periodOnSettle(values, periodRes, actual, failed, nowMs),
      () => capsOnSettle(values, capsRefOf(stored), actual, failed, nowMs)))
    mergeCounting(writes, () => spendOnSettle(values, stored.account, stored.month, paper, stored.microUsd, actual, nowMs,
      stored.period !== undefined))
    // Piece M1: the settled call (failed or not) is counted by the function and model the caller names. Without
    // both names nothing is written; a fault here never stops or changes the settle.
    if (op.fn !== undefined && op.model !== undefined) {
      mergeCounting(writes, () => fnSpendOnSettle(values, stored.month,
        { fn: op.fn, model: op.model, ...(op.answeredModel === undefined ? {} : { answeredModel: op.answeredModel }) }, actual))
    }
    // L2: a failed call is not a day of use (the document path's rule); its money is still counted above.
    if (!failed) {
      mergeCounting(writes, () => markDayUsed(values, stored.account, stored.month,
        stored.matterId !== null ? 'drafting' : 'summaryReview', nowMs))
    }
  }
  // A reservation of an older build (no claim clock) touches no counting key.
  if (stored.kind === 'ik' && !failed && stored.atMs !== undefined) {
    mergeCounting(writes, () => markDayUsed(values, stored.account, stored.month, 'ik', nowMs))
  }
  return { result: null, writes }
}

function release(values: ReadonlyMap<string, unknown>, op: Extract<LedgerOp, { op: 'release' }>): Applied {
  const { reservation } = op
  // Every stored value this op names is read and checked before anything is computed.
  const stored = readReservation(values, reservation.id)
  const record = readUsage(values, reservation.account, reservation.month)
  const spend = readSpend(values, reservation.month)

  if (!isTheSameReservation(stored, reservation)) return { result: null, writes: new Map() }

  const after: LedgerRecord = {
    ...record,
    draftMatterIds: [...record.draftMatterIds],
    openClaims: { ...record.openClaims },
  }
  if (stored.kind === 'ik') {
    after.ikSpendMicroUsd = requireTotal(record.ikSpendMicroUsd - stored.microUsd)
  } else if (stored.matterId !== null) {
    // Only the place this call held is given back. A draft counts once an answer came back for it, and a call that
    // was never billed cannot have answered, so no draft is ever uncounted here.
    freePlace(after, stored.matterId)
  } else if (stored.countedUnit) {
    // A model claim without a matter is a summary or review: it counted one unit of its own, and the give back
    // never lowers the stored count below zero. A unit that is not there to give back is a corrupted counter, not a
    // caller mistake (the same rule as the document ledger's releaseDoc): it throws, never writes -1.
    if (record.summaryReview < 1) throw unreadable(usageKey(stored.account, stored.month))
    after.summaryReview -= 1
  }

  const writes = new Map<string, unknown>()
  // A released model claim gives its money back in the month spend; an Indian Kanoon one is given back in the
  // account's record and in the month's total, by the same amount.
  if (stored.kind === 'model') {
    writes.set(spendKey(stored.month), requireTotal(spend - stored.microUsd))
  } else {
    const totalBefore = ikTotalBefore(values, stored.month, stored.account, record.ikSpendMicroUsd)
    writes.set(ikSpendKey(stored.month), requireTotal(totalBefore - stored.microUsd))
    writes.set(ikAccountsKey(stored.month), ikAccountsAfter(values, stored.month, stored.account, after.ikSpendMicroUsd))
  }
  writes.set(usageKey(stored.account, stored.month), after)
  // A released reservation is remembered only as released, so it can never be paid back twice.
  writes.set(reservationKey(reservation.id), { state: 'released' })
  // PLAN3 3a (C2): giving the reserve back gives it back in the period and the paper totals too. A model reservation
  // written before this piece carries no paper and touches none of these keys; an ik one marks only its day.
  if (stored.kind === 'model' && stored.paper !== undefined) {
    const periodRes = { account: stored.account, microUsd: stored.microUsd, matterId: stored.matterId,
      paper: stored.paper, ...(stored.period === undefined ? {} : { period: stored.period }),
      ...(stored.atMs === undefined ? {} : { atMs: stored.atMs }) }
    const nowMs = nowMsOf(op)
    mergeCounting(writes, () => periodAndCaps(() => periodOnRelease(values, periodRes, nowMs),
      () => capsOnRelease(values, capsRefOf(stored), nowMs)))
    mergeCounting(writes, () => spendOnRelease(values, stored.account, stored.month, stored.paper ?? 'other',
      stored.microUsd, stored.period !== undefined))
  }
  return { result: null, writes }
}

function apply(values: ReadonlyMap<string, unknown>, op: LedgerOp): Applied {
  switch (op.op) {
    case 'getUsage':
      return { result: publicRecord(readUsage(values, op.account, op.month)), writes: new Map() }
    case 'totalSpend':
      return { result: readSpend(values, op.month), writes: new Map() }
    case 'claim':
      return claim(values, op)
    case 'claimIk':
      return claimIk(values, op)
    case 'settle':
      return settle(values, op)
    case 'release':
      return release(values, op)
  }
}

/**
 * PLAN3 3a (COMMON3): the new period and spend keys only count. Their names come from pieces A1 and A2; a counting
 * key that cannot even be named is left out of the read set, never allowed to stop a claim. The old keys are named
 * directly and keep their behaviour.
 */
function countingKeys(build: () => string[]): string[] {
  try {
    return build()
  } catch {
    return []
  }
}

/** Keys a ledger op needs beyond ledgerKeys(op). A settle or release whose caller left out the period still finds
 *  the reservation's history record: its n is on the stored reservation, so one more read follows the first. */
export function ledgerExtraKeys(values: ReadonlyMap<string, unknown>, op: LedgerOp): string[] {
  if (op.op !== 'settle' && op.op !== 'release') return []
  if (op.reservation.kind !== 'model' || op.reservation.period !== undefined) return []
  const raw = values.get(reservationKey(op.reservation.id))
  if (!isRecord(raw) || raw.state !== 'reserved') return []
  const { account, period } = raw
  if (typeof account !== 'string' || !isAmount(period) || period < 1) return []
  return [periodHistKey(account, period)]
}

export const ledgerKeys: LedgerKeys = (op) => {
  switch (op.op) {
    case 'getUsage':
      return [usageKey(op.account, op.month)]
    case 'totalSpend':
      return [spendKey(op.month)]
    case 'claim':
      // Admin page v1 (P1): the month's bonus and the owner's pause are read beside the account record and the
      // month spend, so a paused claim refuses and a bonus raises the account's limits in the very same step.
      // PLAN3 3a (M15): the period, the advocate's own plan, the month's spend for the advocate and its split, and
      // the days used are read in the same step: 6 + 5 = 11 keys. PLAN3 3b (C10): periodPlanKey is
      // `advPlan:<account>`, and the paper's cost, the throttle and the limit hits make 14.
      return [usageKey(op.account, op.month), spendKey(op.month), bonusKey(op.month, op.account), PAUSE_KEY,
        overrideKey(op.account), SHARED_LIMITS_KEY,
        ...countingKeys(() => [periodKey(op.account), periodPlanKey(op.account),
          spendByKey(op.month, op.account), spendSplitKey(op.month), daysUsedKey(op.month, op.account),
          ...capsKeys(op.account, paperIdOf(op.need, op.reservationId))])]
    case 'claimIk':
      // Indian Kanoon spend is capped per account and over all accounts together, and is never part of the month's
      // model spend. The account's own record, the month's total and the month's account records are read in the same
      // step, so the amount the owner named is judged on all of them at once. The bonus raises the account's cap
      // only; the pause and the bonus are read in the same step (P1). The day used is marked at settle only.
      return [usageKey(op.account, op.month), ikSpendKey(op.month), ikAccountsKey(op.month),
        bonusKey(op.month, op.account), PAUSE_KEY, overrideKey(op.account), SHARED_LIMITS_KEY]
    case 'settle':
    case 'release': {
      const reservation = op.reservation
      if (reservation.kind === 'ik') {
        return [
          reservationKey(reservation.id),
          usageKey(reservation.account, reservation.month),
          ikSpendKey(reservation.month),
          ikAccountsKey(reservation.month),
          ...(op.op === 'settle' ? countingKeys(() => [daysUsedKey(reservation.month, reservation.account)]) : []),
        ]
      }
      // A model settle reads 3 + 5 = 8 keys: the reservation, the account's record, the month spend, the period
      // (and its history when the reservation names one), the advocate's spend and the month's split, and the day
      // used. A release reads the same minus the day used.
      return [
        reservationKey(reservation.id),
        usageKey(reservation.account, reservation.month),
        // One spend record per kind: a model claim against the month's ceiling, an Indian Kanoon one against the
        // owner's amount. The other is neither read nor written.
        spendKey(reservation.month),
        ...countingKeys(() => [periodKey(reservation.account),
          ...(reservation.period === undefined ? [] : [periodHistKey(reservation.account, reservation.period)]),
          spendByKey(reservation.month, reservation.account), spendSplitKey(reservation.month),
          ...(op.op === 'settle' ? [daysUsedKey(reservation.month, reservation.account)] : []),
          // Piece M1: read only when the settle names its function and model, as only then it is written.
          ...(op.op === 'settle' && op.fn !== undefined && op.model !== undefined ? [fnSpendKey(reservation.month)] : []),
          // PLAN3 3b (C10): the cap keys of a reservation that names its paper (3 more: settle 11, release 10).
          ...(typeof reservation.paperId === 'string' ? capsKeys(reservation.account, reservation.paperId) : [])]),
      ]
    }
  }
}

// The result type is generic in the op, so it depends on the op passed in; the switch above covers every member.
export const applyLedgerOp: ApplyLedgerOp = apply as unknown as ApplyLedgerOp
