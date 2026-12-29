// PLAN3 pieces A1 + B3: period records in the ledger (K1 `period:<account>`, K2 `periodHist:<account>:<n>`, the
// advocate's own values K3 `advPlan:<account>` read through ledgerAdvPlan). Pure: no clock, no I/O, the caller
// supplies nowMs.
//
// A period starts at the advocate's first draft claim (need.matterId !== null); a document call before that is
// outside any period. Money, papers, docs (per draft matter), the hour bucket, the day bucket, usedDays and
// lastUsedDay are kept in the record so every figure shown is the stored one.
// papers[paper].microUsd holds SETTLED money only (nothing at claim, the actual at settle), so the paper parts add
// up to settledMicroUsd and the averages are on settled money; reservedMicroUsd keeps the running reserve.
//
// Rule 'off' (LIMITS_JSON draftPeriod.rule, the default) COUNTS only, exactly as 3a: periodOnClaim never throws on a
// damaged counting key (the claim goes on, that key is left alone) and a window whose end is met is closed into
// history at the next draft claim and a new one starts in the same step (M3).
// Rule 'on' (3b): a damaged period or advPlan key throws `unreadable` (the claim answers 503; a damaged limit never
// lifts a limit). C7: the first claim that finds a window counted under the rule off closes it (endedBy 'switch')
// and starts an enforced period whose drafts are max(plan.drafts, effective draftsPerMonth - drafted this month).
// C6: a period that has ended (its dollars, drafts or days do not hold this call) is renewed in the same step when
// autoRenew is on (history n with renewedBy 'auto', n + 1 with the plan in force); with autoRenew off it is left as
// it is and the caller's capCheck refuses period_* with untilMs null until the admin renews.
// periodOnClaim itself never refuses: the one rule for every limit is core capCheck.ts, fed with `caps` and `plan`.

import type { Limits } from '@arzi/core/types'
import { indiaDay } from '@arzi/core/indiaTime'
import { capCheck } from '@arzi/core/capCheck'
import type { LimitKind } from '@arzi/core/capCheck'
import { PAPER_KEYS_MAX, PERIOD_DOCS_MAX, PERIOD_DRAFT_IDS_MAX, PERIOD_HISTORY_MAX, PERIOD_OPEN_MAX, planOf } from '@arzi/core/period'
import type {
  PaperKey,
  PaperTally,
  PeriodEndReason,
  PeriodEndedBy,
  PeriodPlan,
  PeriodRecord,
  PeriodRenewedBy,
  PeriodView,
  PlanField,
} from '@arzi/core/period'
import { advPlanKey, readAdvPlan } from './ledgerAdvPlan'
import type { CapsPeriodState } from './ledgerCaps'
import type { AccountId } from './signatures'

export interface PeriodNeed { matterId: string | null; paper: PaperKey; max: number }
export interface PeriodResRef { account: AccountId; period?: number; paper?: PaperKey; microUsd: number;
  matterId: string | null; atMs?: number }
/** A stored record: PeriodRecord (renewedBy now lives in core period.ts). */
export type StoredPeriodRecord = PeriodRecord
export type { PeriodRenewedBy }
/** C7: the month figures of the advocate at the switch-over: the effective draftsPerMonth (override and bonus
 *  included) and the drafts counted this month. */
export interface PeriodMonth { draftsPerMonth: number; drafted: number }
export interface PeriodClaim {
  /** The period the reservation is stamped with (K12), or null when the call is outside a period. */
  n: number | null
  /** Always null: a refusal comes only from capCheck (kept for the callers' shape). */
  refusal: 'period_ended' | null
  /** The period part of capCheck's CapState, before this call's reserve; null outside a period. */
  caps: CapsPeriodState | null
  /** The plan capCheck must use: the period ends (microUsd, drafts, days) of the record `caps` describes, the
   *  window limits from the plan in force. */
  plan: PeriodPlan
  writes: Map<string, unknown>
}

const HOUR_MS = 3_600_000

export const periodKey = (account: AccountId): string => `period:${account}`
export const periodHistKey = (account: AccountId, n: number): string => `periodHist:${account}:${n}`
/** The key of the advocate's own values (3b: `advPlan:<account>`, ledgerAdvPlan.ts). */
export const periodPlanKey = (account: AccountId): string => advPlanKey(account)

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** An amount is a whole, non-negative, exactly representable number (same rule as ledger.ts isAmount). */
const isAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

/** A stored value that does not read back as this file wrote it (same wording as ledger.ts unreadable). */
export const unreadable = (key: string): Error => new Error(`usage ledger storage is unreadable: ${key}`)

const requireAmount = (value: unknown, field: string): number => {
  if (!isAmount(value)) throw new RangeError(`${field} must be a non-negative safe integer`)
  return value
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

const RECORD_FIELDS: ReadonlySet<string> = new Set([
  'v', 'n', 'startMs', 'enforced', 'plan', 'reservedMicroUsd', 'settledMicroUsd', 'calls', 'drafts', 'draftIds',
  'open', 'docs', 'hour', 'day', 'papers', 'usedDays', 'lastUsedDay', 'endedMs', 'endedBy',
])
const PLAN_FIELDS: ReadonlySet<string> = new Set([
  'microUsd', 'drafts', 'days', 'perDocumentMicroUsd', 'perHourMicroUsd', 'perDayMicroUsd', 'draftsPerDay', 'autoRenew',
])
const ENDED_BY: ReadonlySet<string> = new Set([
  'dollars', 'drafts', 'days', 'document', 'hour', 'day', 'dayDrafts', 'renewed', 'removed', 'switch',
])
const PAPER_TALLY_FIELDS: ReadonlySet<string> = new Set(['calls', 'microUsd', 'drafts'])

const hasExactFields = (raw: Record<string, unknown>, fields: ReadonlySet<string>): boolean =>
  Object.keys(raw).length === fields.size && Object.keys(raw).every((field) => fields.has(field))

/** Every amount in a record of amounts, each <= maxKeys entries. */
function readAmountMap(raw: unknown, key: string, maxKeys: number): Record<string, number> {
  if (!isRecord(raw)) throw unreadable(key)
  const entries = Object.entries(raw)
  if (entries.length > maxKeys) throw unreadable(key)
  const out: Record<string, number> = {}
  for (const [name, value] of entries) {
    if (!isAmount(value)) throw unreadable(key)
    out[name] = value
  }
  return out
}

function readPlan(raw: unknown, key: string): PeriodPlan {
  if (!isRecord(raw) || !hasExactFields(raw, PLAN_FIELDS)) throw unreadable(key)
  if (typeof raw.autoRenew !== 'boolean') throw unreadable(key)
  const plan: PeriodPlan = {
    microUsd: raw.microUsd as number,
    drafts: raw.drafts as number,
    days: raw.days as number,
    perDocumentMicroUsd: raw.perDocumentMicroUsd as number,
    perHourMicroUsd: raw.perHourMicroUsd as number,
    perDayMicroUsd: raw.perDayMicroUsd as number,
    draftsPerDay: raw.draftsPerDay as number,
    autoRenew: raw.autoRenew,
  }
  for (const field of ['microUsd', 'drafts', 'days', 'perDocumentMicroUsd', 'perHourMicroUsd', 'perDayMicroUsd', 'draftsPerDay'] as const) {
    if (!isAmount(plan[field])) throw unreadable(key)
  }
  return plan
}

const RENEWED_BY: ReadonlySet<unknown> = new Set([null, 'admin', 'auto'])

function readRecord(raw: unknown, key: string): StoredPeriodRecord {
  if (!isRecord(raw)) throw unreadable(key)
  // renewedBy (3b) is the only optional field: a record written before it has none.
  const hasRenewedBy = Object.hasOwn(raw, 'renewedBy')
  if (hasRenewedBy && !RENEWED_BY.has(raw.renewedBy)) throw unreadable(key)
  const { renewedBy, ...fields } = raw
  if (!hasExactFields(fields, RECORD_FIELDS)) throw unreadable(key)
  if (raw.v !== 1) throw unreadable(key)
  if (!isAmount(raw.n) || raw.n < 1) throw unreadable(key)
  if (!isAmount(raw.startMs) || typeof raw.enforced !== 'boolean') throw unreadable(key)
  if (!isAmount(raw.reservedMicroUsd) || !isAmount(raw.settledMicroUsd)) throw unreadable(key)
  if (!isAmount(raw.calls) || !isAmount(raw.drafts)) throw unreadable(key)
  if (!isAmount(raw.usedDays)) throw unreadable(key)
  const plan = readPlan(raw.plan, key)

  const draftIds = raw.draftIds
  if (!Array.isArray(draftIds) || draftIds.length > PERIOD_DRAFT_IDS_MAX) throw unreadable(key)
  if (!draftIds.every((id) => typeof id === 'string')) throw unreadable(key)

  // An entry with 0 open claims is no open place (finding 7): a damaged record holding one is read as if it were
  // not there, so it can never hold a draft place and never refuses a new draft; the next write drops it.
  const open = readAmountMap(raw.open, key, PERIOD_OPEN_MAX)
  for (const matterId of Object.keys(open)) if (open[matterId] === 0) delete open[matterId]
  const docs = readAmountMap(raw.docs, key, PERIOD_DOCS_MAX)

  const hourRaw = raw.hour
  if (!isRecord(hourRaw) || !hasExactFields(hourRaw, new Set(['startMs', 'microUsd']))) throw unreadable(key)
  if (!isAmount(hourRaw.startMs) || !isAmount(hourRaw.microUsd)) throw unreadable(key)

  const dayRaw = raw.day
  if (!isRecord(dayRaw) || !hasExactFields(dayRaw, new Set(['day', 'microUsd', 'drafts']))) throw unreadable(key)
  if (typeof dayRaw.day !== 'string' || !ISO_DATE.test(dayRaw.day)) throw unreadable(key)
  if (!isAmount(dayRaw.microUsd) || !isAmount(dayRaw.drafts)) throw unreadable(key)

  if (!isRecord(raw.papers)) throw unreadable(key)
  const paperEntries = Object.entries(raw.papers)
  if (paperEntries.length > PAPER_KEYS_MAX) throw unreadable(key)
  const papers: Record<PaperKey, PaperTally> = {}
  for (const [paper, tally] of paperEntries) {
    if (!isRecord(tally) || !hasExactFields(tally, PAPER_TALLY_FIELDS)) throw unreadable(key)
    if (!isAmount(tally.calls) || !isAmount(tally.microUsd) || !isAmount(tally.drafts)) throw unreadable(key)
    papers[paper] = { calls: tally.calls, microUsd: tally.microUsd, drafts: tally.drafts }
  }

  // Upgrade a record written by 1.16.0: when its open map was full (PERIOD_OPEN_MAX) a new draft was counted in
  // `drafts` and `draftIds` at claim but never added to the paper tallies, so drafts > sum(papers[].drafts). Every
  // other code path adds a draft to both in the same step (reserveIn's overflow branch, periodOnSettle), and every
  // path that counts a draft also pushes its id, so a readable record written by any version has
  // drafts === draftIds.length. The record carries no version marker or overflow-paper marker (1.16.0 wrote no
  // paper tally for the overflow), so the conservative rule is: repair only when the shortfall can come from that
  // path at all, i.e. it is positive and drafts === draftIds.length with every id distinct (periodOnSettle and
  // reserveIn's overflow branch only push an id not already in draftIds, so a repeated id is a damaged record, not
  // an overflow record). Missing drafts go to 'other' only, never to a real paper; if the paper-key limit leaves
  // no room for 'other' (all PAPER_KEYS_MAX keys held without it) the record is left unrepaired rather than charged
  // to a real paper. Money is never touched.
  // settledMicroUsd is EQUAL to the sum of papers[].microUsd in every record this file writes: periodOnSettle
  // adds the actual to settledMicroUsd and to one paper tally in the same step (failed settles included), and no
  // other path changes either (reserveIn adds drafts only, never money; admin renewal copies the record as stored).
  // So equality is the 1.16.0 invariant too, and a record where settled money is below the paper tallies (or above
  // them) cannot have come from a settle and is left alone.
  // A record whose paper draft totals exceed drafts, whose shortfall cannot be explained by the overflow path
  // (drafts !== draftIds.length or a repeated id), or whose settled money is not equal to the paper tallies is NOT
  // damaged here: main read such records unchanged, so this repair never adds a new unreadable case and leaves them
  // exactly as stored.
  //
  // day.drafts is NOT repaired and no day count is invented: it is a single IST day's bucket (it rolls at midnight
  // and holds none of the drafts of earlier days), not a period total, so it can legitimately be below `drafts`,
  // and the record does not say on which day an old overflow draft was claimed. It stays exactly as stored.
  let paperDrafts = 0
  let paperMoney = 0
  let sumsSafe = true
  for (const tally of Object.values(papers)) {
    paperDrafts += tally.drafts
    paperMoney += tally.microUsd
    if (!Number.isSafeInteger(paperDrafts) || !Number.isSafeInteger(paperMoney)) sumsSafe = false
  }
  const missingDrafts = raw.drafts - paperDrafts
  // The repair is applied on every read and written back only with the next write; the result is the same either way.
  if (sumsSafe && missingDrafts > 0 && raw.drafts === draftIds.length
    && new Set(draftIds).size === draftIds.length && raw.settledMicroUsd === paperMoney) {
    const other = papers.other
    if (other !== undefined) {
      papers.other = { calls: other.calls, microUsd: other.microUsd, drafts: other.drafts + missingDrafts }
    } else if (Object.keys(papers).length < PAPER_KEYS_MAX) {
      papers.other = { calls: 0, microUsd: 0, drafts: missingDrafts }
    }
  }

  const lastUsedDay = raw.lastUsedDay
  if (lastUsedDay !== null && (typeof lastUsedDay !== 'string' || !ISO_DATE.test(lastUsedDay))) throw unreadable(key)
  const endedMs = raw.endedMs
  if (endedMs !== null && !isAmount(endedMs)) throw unreadable(key)
  const endedBy = raw.endedBy
  if (endedBy !== null && (typeof endedBy !== 'string' || !ENDED_BY.has(endedBy))) throw unreadable(key)

  return {
    v: 1,
    n: raw.n,
    startMs: raw.startMs,
    enforced: raw.enforced,
    plan,
    reservedMicroUsd: raw.reservedMicroUsd,
    settledMicroUsd: raw.settledMicroUsd,
    calls: raw.calls,
    drafts: raw.drafts,
    draftIds: [...(draftIds as string[])],
    open,
    docs,
    hour: { startMs: hourRaw.startMs, microUsd: hourRaw.microUsd },
    day: { day: dayRaw.day, microUsd: dayRaw.microUsd, drafts: dayRaw.drafts },
    papers,
    usedDays: raw.usedDays,
    lastUsedDay: lastUsedDay as string | null,
    endedMs: endedMs as number | null,
    endedBy: endedBy as PeriodEndedBy | null,
    ...(hasRenewedBy ? { renewedBy: renewedBy as PeriodRenewedBy | null } : {}),
  }
}

/** Reads `period:<account>`; absent is null; anything that does not read back as written throws `unreadable`. */
export function readPeriod(values: ReadonlyMap<string, unknown>, account: AccountId): StoredPeriodRecord | null {
  const key = periodKey(account)
  const raw = values.get(key)
  if (raw === undefined) return null
  return readRecord(raw, key)
}

/**
 * The record whose limits are in force now, or null when the stored record is not in force. Mirrors claimRuleOn's
 * three fresh-period cases under the rule on: (1) an unenforced window (counted under the rule off) is closed by
 * the next claim and replaced by a fresh enforced period; (2) an ended record (endedMs set: removed, or closed)
 * is not running, so the next draft claim moves it to history and starts n + 1 (and a document call after a
 * removal stays outside every period); (3) an enforced window whose windowEnd gives a reason while the plan in
 * force has autoRenew is renewed by the next claim into a fresh period with the in-force plan, so the record is
 * not in force now (the view shows the fresh plan's full room, as the next claim would). An ended window with
 * autoRenew off stays in force, so its stop is shown. Under the rule off nothing is enforced, so the record stands.
 */
export function periodInForce(record: StoredPeriodRecord | null, rule: 'on' | 'off', nowMs: number,
  need: PeriodNeed, inForce: PeriodPlan): StoredPeriodRecord | null {
  if (record === null) return null
  if (rule !== 'on') return record
  if (record.endedMs !== null || !record.enforced) return null
  if (inForce.autoRenew && windowEnd(record, need, nowMs) !== null) return null
  return record
}

/** Reads `periodHist:<account>:<n>`; absent is null; damaged throws. */
export function readPeriodHist(values: ReadonlyMap<string, unknown>, account: AccountId, n: number): StoredPeriodRecord | null {
  const key = periodHistKey(account, n)
  const raw = values.get(key)
  if (raw === undefined) return null
  return readRecord(raw, key)
}

/** The plan in force: the advocate's own `advPlan` values over the setting over the defaults (0 = no limit of that
 *  kind is kept). Damaged throws `unreadable` (ledgerAdvPlan.readAdvPlan). */
export function readPeriodPlan(values: ReadonlyMap<string, unknown>, account: AccountId, limits: Limits): PeriodPlan {
  return planOf(limits.draftPeriod, readAdvPlan(values, account))
}

const cloneRecord = (r: StoredPeriodRecord): StoredPeriodRecord => {
  const papers: Record<PaperKey, PaperTally> = {}
  for (const [paper, tally] of Object.entries(r.papers)) papers[paper] = { ...tally }
  return {
    ...r,
    plan: { ...r.plan },
    draftIds: [...r.draftIds],
    open: { ...r.open },
    docs: { ...r.docs },
    hour: { ...r.hour },
    day: { ...r.day },
    papers,
  }
}

const freshRecord = (n: number, startMs: number, plan: PeriodPlan, enforced: boolean): PeriodRecord => ({
  v: 1,
  n,
  startMs,
  // A window started under the rule off only counts; one started under the rule on is enforced (C6/C7).
  enforced,
  plan,
  reservedMicroUsd: 0,
  settledMicroUsd: 0,
  calls: 0,
  drafts: 0,
  draftIds: [],
  open: {},
  docs: {},
  hour: { startMs, microUsd: 0 },
  day: { day: indiaDay(startMs), microUsd: 0, drafts: 0 },
  papers: {},
  usedDays: 0,
  lastUsedDay: null,
  endedMs: null,
  endedBy: null,
})

/** The paper slot of this call: its own key, an existing key, or 'other' once 40 keys are held. */
const paperSlot = (papers: Record<PaperKey, PaperTally>, paper: PaperKey): PaperKey => {
  if (Object.hasOwn(papers, paper)) return paper
  if (paper === 'other') return 'other'
  // 'other' always keeps a slot, so an overflow can never grow the record past PAPER_KEYS_MAX keys.
  const limit = Object.hasOwn(papers, 'other') ? PAPER_KEYS_MAX : PAPER_KEYS_MAX - 1
  return Object.keys(papers).length < limit ? paper : 'other'
}

/** A period as the screens show it. ONE copy for every answer that shows a period: the admin's Spending table, the
 *  admin acts (renew, period history) and the drawer's renewal/own column. A caller that must not show `own` or
 *  `renewedBy` (the advocate's own /v1/me) removes them from this view explicitly. */
const DAY_MS = 86_400_000
const PLAN_FIELD_ORDER: readonly PlanField[] = ['microUsd', 'drafts', 'days', 'perDocumentMicroUsd',
  'perHourMicroUsd', 'perDayMicroUsd', 'draftsPerDay', 'autoRenew']

/** The plan fields the advocate's own advPlan record sets (the record itself, never a guess from values that happen
 *  to differ from the defaults), in plan order. */
export const ownFields = (own: Partial<PeriodPlan>): PlanField[] =>
  PLAN_FIELD_ORDER.filter((field) => Object.hasOwn(own, field) && own[field] !== undefined)

export function periodViewOf(record: PeriodRecord, own: Partial<PeriodPlan>): PeriodView {
  return {
    n: record.n,
    startMs: record.startMs,
    endsMs: record.startMs + record.plan.days * DAY_MS,
    enforced: record.enforced,
    plan: { ...record.plan },
    spentMicroUsd: record.reservedMicroUsd + record.settledMicroUsd,
    settledMicroUsd: record.settledMicroUsd,
    calls: record.calls,
    drafts: record.drafts,
    usedDays: record.usedDays,
    endedMs: record.endedMs,
    endedBy: record.endedBy,
    renewedBy: record.renewedBy ?? null,
    own: ownFields(own),
  }
}

/** The period part of capCheck's CapState. openMatters are the places a new draft would add to: matters held open
 *  and not yet counted (a counted draft with a call still running is counted once, through draftIds). */
export const capsOf = (r: PeriodRecord): CapsPeriodState => ({
  startMs: r.startMs,
  reservedMicroUsd: r.reservedMicroUsd,
  settledMicroUsd: r.settledMicroUsd,
  drafts: r.drafts,
  // Only an entry with a positive count is a place held by a running call (finding 7: a 0 is no open place).
  openMatters: Object.keys(r.open).filter((matterId) => (r.open[matterId] ?? 0) > 0 && !r.draftIds.includes(matterId)),
  draftIds: [...r.draftIds],
})

/** The plan capCheck uses for a call in record r: r's own period ends (microUsd, drafts, days: fixed for the life of
 *  a period, changed by a renewal) over the plan in force (document, hour, day, day drafts, autoRenew: as now). */
const planWithEnds = (r: PeriodRecord | null, inForce: PeriodPlan): PeriodPlan =>
  r === null ? inForce : { ...inForce, microUsd: r.plan.microUsd, drafts: r.plan.drafts, days: r.plan.days }

/**
 * The largest call in micro-USD the period dollars accept now, or null when no dollar limit applies (a plan amount
 * of 0 means no limit, as capCheck reads it). Under autoRenew a claim that would pass the running period's cap
 * renews into the in-force plan's fresh period, so the room is the larger of the running cap's room and the
 * in-force plan's full amount. Callers join this room with the hour and day rooms.
 */
export function periodDollarRoom(record: StoredPeriodRecord | null, inForce: PeriodPlan): number | null {
  if (record === null) return inForce.microUsd === 0 ? null : inForce.microUsd
  const runningCap = record.plan.microUsd
  const spent = record.reservedMicroUsd + record.settledMicroUsd
  if (!inForce.autoRenew) return runningCap === 0 ? null : Math.max(0, runningCap - spent)
  if (runningCap === 0 || inForce.microUsd === 0) return null
  return Math.max(runningCap - spent, inForce.microUsd)
}

const PERIOD_ENDS: Partial<Record<LimitKind, PeriodEndReason>> = {
  period_dollars: 'dollars', period_drafts: 'drafts', period_days: 'days',
}

/** The end of r's window this call meets (C6: dollars, drafts, days, in that order), or null. The rule is capCheck's
 *  own period part (0 = no limit of that kind), so a roll, an auto-renewal and a refusal can never disagree. */
function windowEnd(r: PeriodRecord, need: PeriodNeed, nowMs: number): PeriodEndReason | null {
  const ends: PeriodPlan = { ...r.plan, perDocumentMicroUsd: 0, perHourMicroUsd: 0, perDayMicroUsd: 0, draftsPerDay: 0 }
  const state = { period: capsOf(r), paper: { reservedMicroUsd: 0, settledMicroUsd: 0 }, slots: [], day: null }
  const { stops } = capCheck(state, { maxMicroUsd: need.max, matterId: need.matterId }, ends, nowMs)
  for (const stop of stops) {
    const reason = PERIOD_ENDS[stop.limit]
    if (reason !== undefined) return reason
  }
  return null
}

/** C7: the plan of the first enforced period. Nobody loses drafts at the switch-over: drafts = max(plan.drafts,
 *  effective draftsPerMonth - drafted this month); dollars and days are the plan's, fresh. 0 (no limit) stays 0. */
function switchPlan(plan: PeriodPlan, month: PeriodMonth | undefined): PeriodPlan {
  if (month === undefined || plan.drafts === 0) return plan
  const allowed = requireAmount(month.draftsPerMonth, 'month.draftsPerMonth')
  const left = Math.max(0, allowed - requireAmount(month.drafted, 'month.drafted'))
  // A drafts limit is never above the ids a period can store (PERIOD_BOUNDS).
  return { ...plan, drafts: Math.min(PERIOD_DRAFT_IDS_MAX, Math.max(plan.drafts, left)) }
}

/** r after this call's reserve: money, hour and day buckets, the paper and (a draft) its open place and docs. */
function reserveIn(r: StoredPeriodRecord, need: PeriodNeed, nowMs: number): StoredPeriodRecord {
  const after = cloneRecord(r)
  after.reservedMicroUsd += need.max

  const today = indiaDay(nowMs)
  if (nowMs < after.hour.startMs || nowMs >= after.hour.startMs + HOUR_MS) after.hour = { startMs: nowMs, microUsd: 0 }
  after.hour.microUsd += need.max
  if (after.day.day !== today) after.day = { day: today, microUsd: 0, drafts: 0 }
  after.day.microUsd += need.max

  // papers[paper].microUsd is settled money only: a claim adds nothing to it (the reserve is reservedMicroUsd).

  if (need.matterId !== null) {
    const matterId = need.matterId
    const held = after.open[matterId]
    if (held !== undefined && held > 0) after.open[matterId] = held + 1
    else if (held !== undefined) after.open[matterId] = 1
    else if (Object.keys(after.open).length < PERIOD_OPEN_MAX) after.open[matterId] = 1
    // H1: the open map is full (50 matters at once). A new matter is counted as a draft now, by its id, instead of at
    // its settle: it counts once however many calls run on it, and no place is left behind. Should its only call
    // fail, it stays counted. Its settle finds it counted and its release finds no open place. The draft is counted
    // in all three figures here (drafts, the paper's drafts, the day's drafts), so the paper and day figures never
    // read too low; the settle skips the draft (its id is in draftIds) and only adds calls and settled money.
    else if (!after.draftIds.includes(matterId) && after.draftIds.length < PERIOD_DRAFT_IDS_MAX) {
      after.drafts += 1
      after.draftIds.push(matterId)
      const slot = paperSlot(after.papers, need.paper)
      const tally = after.papers[slot] ?? { calls: 0, microUsd: 0, drafts: 0 }
      after.papers[slot] = { calls: tally.calls, microUsd: tally.microUsd, drafts: tally.drafts + 1 }
      after.day.drafts += 1
    }
    if (Object.hasOwn(after.docs, matterId) || Object.keys(after.docs).length < PERIOD_DOCS_MAX) {
      after.docs[matterId] = (after.docs[matterId] ?? 0) + need.max
    }
  }
  return after
}

/** The plan for a new record; under the rule off a damaged `advPlan` key is left alone and the
 *  settings/defaults apply. */
function planFor(values: ReadonlyMap<string, unknown>, account: AccountId, limits: Limits, fallback: PeriodPlan | null): PeriodPlan {
  try {
    return readPeriodPlan(values, account, limits)
  } catch {
    return fallback ?? planOf(limits.draftPeriod, undefined)
  }
}

/** The next period number: one past the highest history record the values hold for this account (1 if none). */
function nextPeriodNumber(values: ReadonlyMap<string, unknown>, account: AccountId): number {
  const prefix = `periodHist:${account}:`
  let highest = 0
  for (const key of values.keys()) {
    if (!key.startsWith(prefix)) continue
    const suffix = key.slice(prefix.length)
    if (!/^\d+$/.test(suffix)) continue
    const n = Number(suffix)
    if (Number.isSafeInteger(n) && n > highest) highest = n
  }
  return highest + 1
}

/**
 * A claim in the period. It never refuses (refusal is always null): the caller runs capCheck on the returned `caps`
 * and `plan` and, when that refuses, drops these writes. The returned n is the period the reservation is stamped
 * with (K12), or null when the call is outside a period.
 *
 * Rule 'off' (the default; 3a exactly): never throws on a damaged key.
 * * a draft claim (need.matterId !== null) opens a period when there is none, joins the current one, and when the
 *   window's end is met closes it into history (endedMs = nowMs, endedBy = the reason) and starts n + 1 with the
 *   plan in force, all in the same writes; a document call counts in the current period and starts none;
 * * a damaged `period:<account>` (or `advPlan:<account>` when a new period needs it) is left alone; the claim goes on
 *   with n = null (or with the settings/defaults plan);
 * * caps (for the dry run, C8) describe the window as found, before a roll: what a check under the rule on would
 *   have seen.
 * Rule 'on' (3b): a damaged `period:` or `advPlan:` key throws `unreadable` (503). A window counted under the rule
 * off is closed by the first claim (endedBy 'switch', C7); an ended period is renewed in the same step when the plan
 * in force has autoRenew (C6); caps describe the period the call is charged to.
 * `month` (C7) is the advocate's effective draftsPerMonth and drafts counted this month; without it the first
 * enforced period takes the plan's drafts.
 */
export function periodOnClaim(values: ReadonlyMap<string, unknown>, account: AccountId, need: PeriodNeed, limits: Limits,
  nowMs: number, month?: PeriodMonth): PeriodClaim {
  requireAmount(nowMs, 'nowMs')
  requireAmount(need.max, 'need.max')
  return (limits.draftPeriod?.rule ?? 'off') === 'on'
    ? claimRuleOn(values, account, need, limits, nowMs, month)
    : claimRuleOff(values, account, need, limits, nowMs)
}

function claimRuleOff(values: ReadonlyMap<string, unknown>, account: AccountId, need: PeriodNeed, limits: Limits,
  nowMs: number): PeriodClaim {
  const writes = new Map<string, unknown>()
  const draft = need.matterId !== null
  const outside = (): PeriodClaim => ({ n: null, refusal: null, caps: null, plan: planFor(values, account, limits, null), writes })

  let current: StoredPeriodRecord | null
  try {
    current = readPeriod(values, account)
  } catch {
    // Damaged counting key under the rule off: left alone, the claim goes on outside any period.
    return outside()
  }

  let nextN: number | null = null
  if (current !== null && current.endedMs !== null) {
    // A closed record still in the current slot (a removed advocate's period): it moves to history n as it
    // stands (endedMs, endedBy 'removed') and n + 1 starts in the same step. A document call stays out.
    if (!draft) return outside()
    writes.set(periodHistKey(account, current.n), { ...current })
    nextN = current.n + 1
    current = null
  }

  let r: StoredPeriodRecord
  let seen: StoredPeriodRecord
  if (current === null) {
    if (!draft) return outside()
    r = freshRecord(nextN ?? nextPeriodNumber(values, account), nowMs, planFor(values, account, limits, null), false)
    seen = r
  } else if (draft) {
    const ended = windowEnd(current, need, nowMs)
    if (ended !== null) {
      writes.set(periodHistKey(account, current.n), { ...current, endedMs: nowMs, endedBy: ended })
      r = freshRecord(current.n + 1, nowMs, planFor(values, account, limits, current.plan), false)
    } else {
      r = current
    }
    seen = current
  } else {
    r = current
    seen = current
  }

  writes.set(periodKey(account), reserveIn(r, need, nowMs))
  return { n: r.n, refusal: null, caps: capsOf(seen), plan: planWithEnds(seen, planFor(values, account, limits, seen.plan)), writes }
}

function claimRuleOn(values: ReadonlyMap<string, unknown>, account: AccountId, need: PeriodNeed, limits: Limits,
  nowMs: number, month: PeriodMonth | undefined): PeriodClaim {
  const writes = new Map<string, unknown>()
  const draft = need.matterId !== null
  // A damaged period or advPlan key throws here: the claim answers 503, a damaged limit never lifts a limit.
  const found = readPeriod(values, account)
  const inForce = readPeriodPlan(values, account, limits)

  let r: StoredPeriodRecord
  if (found === null || found.endedMs !== null) {
    // No running period: a draft claim starts one, a document call stays outside.
    if (!draft) return { n: null, refusal: null, caps: null, plan: inForce, writes }
    if (found !== null) {
      // A closed record still in the current slot (a removed advocate's period): history n as it stands
      // (endedMs, endedBy 'removed'), whatever autoRenew says, and n + 1 starts in this same step.
      writes.set(periodHistKey(account, found.n), { ...found })
    }
    const n = found === null ? nextPeriodNumber(values, account) : found.n + 1
    // The first enforced period (nothing before it, or only windows counted under the rule off) is a switch-over.
    r = freshRecord(n, nowMs, found?.enforced === true ? inForce : switchPlan(inForce, month), true)
  } else if (!found.enforced) {
    // C7: the window counted under the rule off is closed by the first claim, whatever kind of claim it is.
    writes.set(periodHistKey(account, found.n), { ...found, endedMs: nowMs, endedBy: 'switch' })
    r = freshRecord(found.n + 1, nowMs, switchPlan(inForce, month), true)
  } else {
    const ended = windowEnd(found, need, nowMs)
    if (ended !== null && inForce.autoRenew) {
      // C6 auto-renew: history n, n + 1 with the plan in force, in this same step. Finding 4: an auto-renewal keeps
      // at most PERIOD_HISTORY_MAX history rows, so it deletes the row that falls out (n - 120) here; the value is
      // null, which the claim step's writes turn into a plain key delete (ledgerDo.ts applyWrites), so the claim
      // step needs no extra read for it.
      writes.set(periodHistKey(account, found.n), { ...found, endedMs: nowMs, endedBy: ended, renewedBy: 'auto' })
      if (found.n > PERIOD_HISTORY_MAX) writes.set(periodHistKey(account, found.n - PERIOD_HISTORY_MAX), null)
      r = freshRecord(found.n + 1, nowMs, inForce, true)
    } else {
      // Running, or ended with autoRenew off: the caller's capCheck refuses period_* (untilMs null) on these caps
      // until the admin renews, and these writes are dropped.
      r = found
    }
  }

  writes.set(periodKey(account), reserveIn(r, need, nowMs))
  return { n: r.n, refusal: null, caps: capsOf(r), plan: planWithEnds(r, inForce), writes }
}

/** The record holding period n: the current one when it has n, else `periodHist:<account>:<n>`. Damaged: null. */
function findPeriod(values: ReadonlyMap<string, unknown>, account: AccountId, n: number): { key: string; record: PeriodRecord } | null {
  let current: PeriodRecord | null = null
  try {
    current = readPeriod(values, account)
  } catch {
    // Damaged current record: left alone, the history record may still hold n.
  }
  if (current !== null && current.n === n) return { key: periodKey(account), record: current }
  let hist: PeriodRecord | null = null
  try {
    hist = readPeriodHist(values, account, n)
  } catch {
    // Damaged history record: left alone.
  }
  if (hist !== null && hist.n === n) return { key: periodHistKey(account, n), record: hist }
  return null
}

/**
 * A settle against the record that holds res.period (current or history, so a claim of period 1 settling after
 * the window rolled counts in period 1). The reserve is replaced by the actual in full (also above it; also when
 * failed - the money stays counted). A settle that is not 'failed' turns the matter's place into a counted draft
 * once; 'failed' gives the place back and counts no draft. calls, the paper's calls and the day used grow by one.
 * No period stamp, unknown or damaged record: nothing is written (the new counting keys never stop a settle).
 */
export function periodOnSettle(values: ReadonlyMap<string, unknown>, res: PeriodResRef, actual: number, failed: boolean,
  nowMs: number): Map<string, unknown> {
  const writes = new Map<string, unknown>()
  const reserved = requireAmount(res.microUsd, 'reservation.microUsd')
  const settled = requireAmount(actual, 'actual')
  requireAmount(nowMs, 'nowMs')
  if (res.period === undefined) return writes
  const found = findPeriod(values, res.account, res.period)
  if (found === null) return writes

  const after = cloneRecord(found.record)
  const today = indiaDay(nowMs)
  const atMs = res.atMs === undefined ? undefined : requireAmount(res.atMs, 'reservation.atMs')
  after.reservedMicroUsd = Math.max(0, after.reservedMicroUsd - reserved)
  after.settledMicroUsd += settled
  after.calls += 1

  const matterId = res.matterId
  let counted = false
  // Finding 6: a draft is counted only while its id can be stored in draftIds (at most PERIOD_DRAFT_IDS_MAX ids).
  // Above that many distinct matters in one period the list is full and no further draft is counted: drafts holds
  // at PERIOD_DRAFT_IDS_MAX and neither the first settle of a new matter nor a later call on a matter whose id
  // was not stored adds to it (counting without storing would count that matter again on every later settle).
  // A drafts limit is at most PERIOD_DRAFT_IDS_MAX (PERIOD_BOUNDS) and 0 is no limit, so above the list only
  // "no drafts limit" plans reach this point; the plan's drafts figure and the paper's stop at the stored ids.
  if (!failed && matterId !== null && after.draftIds.length < PERIOD_DRAFT_IDS_MAX
    && !after.draftIds.includes(matterId)) {
    counted = true
    after.drafts += 1
    after.draftIds.push(matterId)
  }

  const slot = paperSlot(after.papers, res.paper ?? 'other')
  const tally = after.papers[slot] ?? { calls: 0, microUsd: 0, drafts: 0 }
  after.papers[slot] = {
    calls: tally.calls + 1,
    microUsd: tally.microUsd + settled,
    drafts: tally.drafts + (counted ? 1 : 0),
  }

  if (matterId !== null) {
    after.open = { ...after.open }
    const held = after.open[matterId]
    if (held !== undefined) {
      if (held <= 1) delete after.open[matterId]
      else after.open[matterId] = held - 1
    }
    after.docs = { ...after.docs }
    if (Object.hasOwn(after.docs, matterId)) after.docs[matterId] = Math.max(0, (after.docs[matterId] ?? 0) - reserved) + settled
  }

  // The hour and day buckets move only when the CLAIM fell in them (its atMs), never by the settle's own clock,
  // so a call that crossed an hour or an IST midnight still leaves the bucket it was claimed in right. A
  // reservation from an older version has no atMs and moves neither bucket.
  if (atMs !== undefined && atMs >= after.hour.startMs && atMs < after.hour.startMs + HOUR_MS) {
    after.hour.microUsd = Math.max(0, after.hour.microUsd - reserved) + settled
  }
  if (atMs !== undefined && after.day.day === indiaDay(atMs)) {
    after.day.microUsd = Math.max(0, after.day.microUsd - reserved) + settled
    if (counted) after.day.drafts += 1
  }

  // A settled call that produced its work is a day of use, counted once per IST day; a failed call is not a day
  // of use (L2, the same rule as the document path's markDayUsed).
  if (!failed && after.lastUsedDay !== today) {
    after.usedDays += 1
    after.lastUsedDay = today
  }

  writes.set(found.key, after)
  return writes
}

/**
 * A release gives the reserve back to the record holding res.period (current or history) and frees the place;
 * no call and no day of use is counted. The current hour and day buckets give the reserve back only when nowMs
 * still falls in them (as periodOnSettle does), so a release never empties a bucket another call has since
 * started. No period stamp, unknown or damaged record: nothing is written.
 */
export function periodOnRelease(values: ReadonlyMap<string, unknown>, res: PeriodResRef, nowMs: number):
  Map<string, unknown> {
  const writes = new Map<string, unknown>()
  const reserved = requireAmount(res.microUsd, 'reservation.microUsd')
  requireAmount(nowMs, 'nowMs')
  if (res.period === undefined) return writes
  const found = findPeriod(values, res.account, res.period)
  if (found === null) return writes

  const after = cloneRecord(found.record)
  const atMs = res.atMs === undefined ? undefined : requireAmount(res.atMs, 'reservation.atMs')
  after.reservedMicroUsd = Math.max(0, after.reservedMicroUsd - reserved)
  // papers[paper].microUsd is settled money only: the reserve was never added at claim, so a release leaves it.

  const matterId = res.matterId
  if (matterId !== null) {
    after.open = { ...after.open }
    const held = after.open[matterId]
    if (held !== undefined) {
      if (held <= 1) delete after.open[matterId]
      else after.open[matterId] = held - 1
    }
    after.docs = { ...after.docs }
    if (Object.hasOwn(after.docs, matterId)) {
      const left = Math.max(0, (after.docs[matterId] ?? 0) - reserved)
      if (left === 0) delete after.docs[matterId]
      else after.docs[matterId] = left
    }
  }

  // As on settle: the buckets give the reserve back only when the CLAIM (its atMs) fell in them.
  if (atMs !== undefined && atMs >= after.hour.startMs && atMs < after.hour.startMs + HOUR_MS) {
    after.hour.microUsd = Math.max(0, after.hour.microUsd - reserved)
  }
  if (atMs !== undefined && after.day.day === indiaDay(atMs)) {
    after.day.microUsd = Math.max(0, after.day.microUsd - reserved)
  }

  writes.set(found.key, after)
  return writes
}
