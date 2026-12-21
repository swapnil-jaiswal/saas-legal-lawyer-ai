// PLAN3 piece A1: period records in the ledger (K1 `period:<account>`, K2 `periodHist:<account>:<n>`, K3
// `periodPlan:<account>`). Pure: no clock, no I/O, the caller supplies nowMs. 3a COUNTS only: periodOnClaim never
// refuses and never throws on a damaged counting key (the claim goes on, that key is left alone; the admin readers
// readPeriod/readPeriodHist/readPeriodPlan throw so the admin page can say "could not be read").
//
// A period starts at the advocate's first draft claim (need.matterId !== null); a document call before that is
// outside any period. With the rule off (3a) a window whose end condition is met is closed into history at the
// next draft claim and a new one starts in the same step (M3). Money, papers, docs (per draft matter), the hour
// bucket, the day bucket, usedDays and lastUsedDay are kept in the record so every figure shown is the stored one.
// papers[paper].microUsd holds SETTLED money only (nothing at claim, the actual at settle), so the paper parts add
// up to settledMicroUsd and the averages are on settled money; reservedMicroUsd keeps the running reserve.

import type { Limits } from '@arzi/core/types'
import { indiaDay } from '@arzi/core/indiaTime'
import { PAPER_KEYS_MAX, PERIOD_DOCS_MAX, PERIOD_DRAFT_IDS_MAX, PERIOD_OPEN_MAX, planOf, readPeriodFields } from '@arzi/core/period'
import type {
  PaperKey,
  PaperTally,
  PeriodEndReason,
  PeriodEndedBy,
  PeriodPlan,
  PeriodPlanOverride,
  PeriodRecord,
} from '@arzi/core/period'
import type { AccountId } from './signatures'

export type PeriodRefusal = 'dollars' | 'drafts' | 'days' | 'document' | 'hour' | 'day' | 'dayDrafts'
export interface PeriodNeed { matterId: string | null; paper: PaperKey; max: number }
export interface PeriodResRef { account: AccountId; period?: number; paper?: PaperKey; microUsd: number;
  matterId: string | null; atMs?: number }

const HOUR_MS = 3_600_000
const DAY_MS = 86_400_000

export const periodKey = (account: AccountId): string => `period:${account}`
export const periodHistKey = (account: AccountId, n: number): string => `periodHist:${account}:${n}`
export const periodPlanKey = (account: AccountId): string => `periodPlan:${account}`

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

function readRecord(value: unknown, key: string): PeriodRecord {
  if (!isRecord(value)) throw unreadable(key)
  // A later build may add who renewed a closed period: read and left out here, so going back to this build still
  // reads the record.
  const { renewedBy, ...raw } = value
  if (renewedBy !== undefined && renewedBy !== null && typeof renewedBy !== 'string') throw unreadable(key)
  if (!hasExactFields(raw, RECORD_FIELDS)) throw unreadable(key)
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

  const open = readAmountMap(raw.open, key, PERIOD_OPEN_MAX)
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
  }
}

/** Reads `period:<account>`; absent is null; anything that does not read back as written throws `unreadable`. */
export function readPeriod(values: ReadonlyMap<string, unknown>, account: AccountId): PeriodRecord | null {
  const key = periodKey(account)
  const raw = values.get(key)
  if (raw === undefined) return null
  return readRecord(raw, key)
}

/** Reads `periodHist:<account>:<n>`; absent is null; damaged throws. */
export function readPeriodHist(values: ReadonlyMap<string, unknown>, account: AccountId, n: number): PeriodRecord | null {
  const key = periodHistKey(account, n)
  const raw = values.get(key)
  if (raw === undefined) return null
  return readRecord(raw, key)
}

/** The plan in force: the advocate's own `periodPlan` values over the setting over the defaults. Damaged throws. */
export function readPeriodPlan(values: ReadonlyMap<string, unknown>, account: AccountId, limits: Limits): PeriodPlan {
  const key = periodPlanKey(account)
  const raw = values.get(key)
  let own: PeriodPlanOverride | undefined
  if (raw !== undefined) {
    try {
      own = readPeriodFields(raw, false) as PeriodPlanOverride
    } catch {
      throw unreadable(key)
    }
  }
  return planOf(limits.draftPeriod, own)
}

const cloneRecord = (r: PeriodRecord): PeriodRecord => {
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

const freshRecord = (n: number, startMs: number, plan: PeriodPlan): PeriodRecord => ({
  v: 1,
  n,
  startMs,
  // 3a never enforces a period. 3b starts an enforced one (M4/M6).
  enforced: false,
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

/** open claims of matters not yet counted (the places a new draft would add to). */
const newOpenCount = (r: PeriodRecord): number =>
  Object.keys(r.open).filter((matterId) => !r.draftIds.includes(matterId)).length

const hourUsed = (r: PeriodRecord, nowMs: number): number =>
  nowMs >= r.hour.startMs && nowMs < r.hour.startMs + HOUR_MS ? r.hour.microUsd : 0

const dayUsed = (r: PeriodRecord, nowMs: number): number =>
  r.day.day === indiaDay(nowMs) ? r.day.microUsd : 0

const draftsFull = (r: PeriodRecord, matterId: string | null): boolean =>
  matterId !== null && !r.draftIds.includes(matterId) && !Object.hasOwn(r.open, matterId)
  && r.drafts + newOpenCount(r) >= r.plan.drafts

/**
 * The reason the period would end for this call, or null. In 3a the period never refuses a claim; this only says
 * whether the counting window has reached one of the ends of its plan (3b checks it before a claim).
 */
export function periodRefusal(r: PeriodRecord, need: PeriodNeed, nowMs: number): PeriodRefusal | null {
  if (r.reservedMicroUsd + r.settledMicroUsd + need.max > r.plan.microUsd) return 'dollars'
  if (draftsFull(r, need.matterId)) return 'drafts'
  if (nowMs >= r.startMs + r.plan.days * DAY_MS) return 'days'
  if (need.matterId !== null && (r.docs[need.matterId] ?? 0) + need.max > r.plan.perDocumentMicroUsd) return 'document'
  if (hourUsed(r, nowMs) + need.max > r.plan.perHourMicroUsd) return 'hour'
  if (dayUsed(r, nowMs) + need.max > r.plan.perDayMicroUsd) return 'day'
  if (need.matterId !== null && !r.draftIds.includes(need.matterId) && r.day.drafts + 1 > r.plan.draftsPerDay) return 'dayDrafts'
  return null
}

/** The three ends of a period window (C6): dollars, drafts, days. A rule-off window rolls on these (M3). */
const windowEnd = (r: PeriodRecord, need: PeriodNeed, nowMs: number): PeriodEndReason | null => {
  if (r.reservedMicroUsd + r.settledMicroUsd + need.max > r.plan.microUsd) return 'dollars'
  if (draftsFull(r, need.matterId)) return 'drafts'
  if (nowMs >= r.startMs + r.plan.days * DAY_MS) return 'days'
  return null
}

/** The plan for a new record; a damaged `periodPlan` key is left alone and the settings/defaults apply. */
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
 * A claim in the period. In 3a it never refuses (refusal is always null) and never throws on a damaged key:
 * * a draft claim (need.matterId !== null) opens period 1 when there is none, joins the current one, and when the
 *   window's end is met closes it into history (endedMs = nowMs, endedBy = the reason) and starts n + 1 with the
 *   plan in force, all in the same writes;
 * * a document call (need.matterId === null) counts in the current period when there is one and starts none.
 * A damaged `period:<account>` (or a damaged `periodPlan:<account>` when a new period needs it) leaves that key
 * alone; the claim goes on with n = null (or with the settings/defaults plan).
 * The returned n is the period the reservation is stamped with (K12), or null when the call is outside a period.
 */
export function periodOnClaim(values: ReadonlyMap<string, unknown>, account: AccountId, need: PeriodNeed, limits: Limits,
  nowMs: number): { n: number | null; refusal: 'period_ended' | null; writes: Map<string, unknown> } {
  const writes = new Map<string, unknown>()
  requireAmount(nowMs, 'nowMs')
  requireAmount(need.max, 'need.max')
  const draft = need.matterId !== null

  let current: PeriodRecord | null
  try {
    current = readPeriod(values, account)
  } catch {
    // Damaged counting key in 3a: left alone, the claim goes on outside any period.
    return { n: null, refusal: null, writes }
  }

  let nextN: number | null = null
  if (current !== null && current.endedMs !== null) {
    // A closed record still in the current slot (history kept as it is; never rewritten here).
    if (!draft) return { n: null, refusal: null, writes }
    nextN = current.n + 1
    current = null
  }

  let r: PeriodRecord
  if (current === null) {
    if (!draft) return { n: null, refusal: null, writes }
    r = freshRecord(nextN ?? nextPeriodNumber(values, account), nowMs, planFor(values, account, limits, null))
  } else if (draft) {
    const ended = windowEnd(current, need, nowMs)
    if (ended !== null) {
      writes.set(periodHistKey(account, current.n), { ...current, endedMs: nowMs, endedBy: ended })
      r = freshRecord(current.n + 1, nowMs, planFor(values, account, limits, current.plan))
    } else {
      r = current
    }
  } else {
    r = current
  }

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
    after.open = { ...after.open }
    const held = after.open[matterId]
    if (held !== undefined) after.open[matterId] = held + 1
    else if (Object.keys(after.open).length < PERIOD_OPEN_MAX) after.open[matterId] = 1
    after.docs = { ...after.docs }
    if (Object.hasOwn(after.docs, matterId) || Object.keys(after.docs).length < PERIOD_DOCS_MAX) {
      after.docs[matterId] = (after.docs[matterId] ?? 0) + need.max
    }
  }

  writes.set(periodKey(account), after)
  return { n: after.n, refusal: null, writes }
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
  if (!failed && matterId !== null && !after.draftIds.includes(matterId)) {
    counted = true
    after.drafts += 1
    if (after.draftIds.length < PERIOD_DRAFT_IDS_MAX) after.draftIds.push(matterId)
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
