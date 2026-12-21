// PLAN3 piece A2: monthly per-advocate money, the month's split by paper and day, and days used. Pure; the
// Durable Object supplies the values and writes what is returned. No clock, no I/O, no mutation of the values
// given. Every amount is a safe whole number >= 0 in micro-USD; days are India (IST) calendar days.
//
// Keys (PLAN3 K5-K7):
//   spendBy:<month>:<account>  { microUsd (reserved+settled); settledMicroUsd; calls (settled); papers;
//                               outsideMicroUsd (money of calls that had no period) }
//   spendSplit:<month>         { fromMs; papers; days }  (written on settle only; at most 33 IST day keys)
//   daysUsed:<month>:<account> { drafting?; summaryReview?; ik?; dictation? }  Day = { n; last }
//
// A stored value that does not read back as this file wrote it throws `unreadable(key)`, never a zero. These
// keys only count: the claim path treats a damaged counting key as one to leave alone (PLAN3 COMMON3).
import type { IsoDate, MonthKey } from '@arzi/core/types'
import type { PaperKey } from '@arzi/core/period'
import { PAPER_KEYS_MAX } from '@arzi/core/period'
import { indiaDayOf } from '@arzi/core/indiaTime'
import type { AccountId } from './signatures'

export interface SpendBy { microUsd: number; settledMicroUsd: number; calls: number; papers: Record<PaperKey, { calls: number; microUsd: number }>; outsideMicroUsd: number }
export interface SpendSplit { fromMs: number; papers: Record<PaperKey, { calls: number; microUsd: number }>; days: Record<IsoDate, number> }
export interface UsedDay { n: number; last: IsoDate }
export type DayCounter = 'drafting' | 'summaryReview' | 'ik' | 'dictation'
export type DaysUsed = Partial<Record<DayCounter, UsedDay>>

/** At most this many IST day keys in one `spendSplit:<month>` record. */
export const SPEND_SPLIT_DAYS_MAX = 33

const DAY_COUNTERS: readonly DayCounter[] = ['drafting', 'summaryReview', 'ik', 'dictation']
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/

export const spendByKey = (month: MonthKey, account: AccountId): string => `spendBy:${month}:${account}`
export const spendSplitKey = (month: MonthKey): string => `spendSplit:${month}`
export const daysUsedKey = (month: MonthKey, account: AccountId): string => `daysUsed:${month}:${account}`

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** An amount is a whole, non-negative, exactly representable number. */
const isAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

function requireAmount(value: unknown): number {
  if (!isAmount(value)) throw new RangeError('amount must be a non-negative safe integer')
  return value
}

function requireNow(value: unknown): number {
  if (!isAmount(value)) throw new RangeError('nowMs must be a non-negative safe integer')
  return value
}

function requirePaper(value: unknown): PaperKey {
  if (typeof value !== 'string' || value.length === 0) throw new RangeError('paper must be a non-empty string')
  return value
}

function addAmount(a: number, b: number): number {
  const total = a + b
  if (!isAmount(total)) throw new RangeError('total would leave the safe integer range')
  return total
}

/** A stored value that does not read back as this file wrote it (same wording as ledger.ts unreadable). */
const unreadable = (key: string): Error => new Error(`usage ledger storage is unreadable: ${key}`)

/** A real IST calendar day 'YYYY-MM-DD'. */
function isIsoDay(value: unknown): value is IsoDate {
  if (typeof value !== 'string') return false
  const match = DAY.exec(value)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const date = Number(match[3])
  const parsed = new Date(Date.UTC(year, month - 1, date))
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === date
}

/** The paper tally table: at most PAPER_KEYS_MAX keys, each `{ calls, microUsd }` with exact fields. */
function readPapers(raw: unknown, key: string): Record<PaperKey, { calls: number; microUsd: number }> {
  if (!isRecord(raw)) throw unreadable(key)
  const entries = Object.entries(raw)
  if (entries.length > PAPER_KEYS_MAX) throw unreadable(key)
  const papers: Record<PaperKey, { calls: number; microUsd: number }> = {}
  for (const [paper, value] of entries) {
    if (paper.length === 0 || !isRecord(value)) throw unreadable(key)
    if (!isAmount(value.calls) || !isAmount(value.microUsd)) throw unreadable(key)
    if (Object.keys(value).length !== 2) throw unreadable(key)
    papers[paper] = { calls: value.calls, microUsd: value.microUsd }
  }
  return papers
}

/** `spendBy:<month>:<account>`, or a fresh zero record when nothing was stored. Damaged throws. */
export function readSpendBy(values: ReadonlyMap<string, unknown>, month: MonthKey, account: AccountId): SpendBy {
  const key = spendByKey(month, account)
  const raw = values.get(key)
  if (raw === undefined) return { microUsd: 0, settledMicroUsd: 0, calls: 0, papers: {}, outsideMicroUsd: 0 }
  if (!isRecord(raw)) throw unreadable(key)
  const fields = Object.keys(raw)
  // outsideMicroUsd is optional: a record written before the field existed reads as zero outside money.
  const hasOutside = Object.hasOwn(raw, 'outsideMicroUsd')
  if (fields.length !== (hasOutside ? 5 : 4) ||
    !['microUsd', 'settledMicroUsd', 'calls', 'papers'].every((field) => Object.hasOwn(raw, field))) {
    throw unreadable(key)
  }
  if (!isAmount(raw.microUsd) || !isAmount(raw.settledMicroUsd) || !isAmount(raw.calls)) throw unreadable(key)
  if (hasOutside && !isAmount(raw.outsideMicroUsd)) throw unreadable(key)
  return {
    microUsd: raw.microUsd,
    settledMicroUsd: raw.settledMicroUsd,
    calls: raw.calls,
    papers: readPapers(raw.papers, key),
    outsideMicroUsd: hasOutside ? (raw.outsideMicroUsd as number) : 0,
  }
}

/** `spendSplit:<month>`, or null when no settle has written it yet. Damaged throws. */
export function readSpendSplit(values: ReadonlyMap<string, unknown>, month: MonthKey): SpendSplit | null {
  const key = spendSplitKey(month)
  const raw = values.get(key)
  if (raw === undefined) return null
  if (!isRecord(raw)) throw unreadable(key)
  const fields = Object.keys(raw)
  if (fields.length !== 3 || !['fromMs', 'papers', 'days'].every((field) => Object.hasOwn(raw, field))) {
    throw unreadable(key)
  }
  if (!isAmount(raw.fromMs)) throw unreadable(key)
  const papers = readPapers(raw.papers, key)
  if (!isRecord(raw.days)) throw unreadable(key)
  const dayEntries = Object.entries(raw.days)
  if (dayEntries.length > SPEND_SPLIT_DAYS_MAX) throw unreadable(key)
  const days: Record<IsoDate, number> = {}
  for (const [day, amount] of dayEntries) {
    if (!isIsoDay(day) || !isAmount(amount)) throw unreadable(key)
    days[day] = amount
  }
  return { fromMs: raw.fromMs, papers, days }
}

/** `daysUsed:<month>:<account>`, or an empty record when nothing was stored. Damaged throws. */
export function readDaysUsed(values: ReadonlyMap<string, unknown>, month: MonthKey, account: AccountId): DaysUsed {
  const key = daysUsedKey(month, account)
  const raw = values.get(key)
  if (raw === undefined) return {}
  if (!isRecord(raw)) throw unreadable(key)
  const out: DaysUsed = {}
  for (const [counter, value] of Object.entries(raw)) {
    if (!(DAY_COUNTERS as readonly string[]).includes(counter)) throw unreadable(key)
    if (!isRecord(value)) throw unreadable(key)
    if (Object.keys(value).length !== 2 || !Object.hasOwn(value, 'n') || !Object.hasOwn(value, 'last')) {
      throw unreadable(key)
    }
    if (!isAmount(value.n) || !isIsoDay(value.last)) throw unreadable(key)
    out[counter as DayCounter] = { n: value.n, last: value.last }
  }
  return out
}

/** The tally key a paper's money is counted under: a full table sends a new paper to 'other'. One slot is kept
 *  for the 'other' bucket so the stored table never passes PAPER_KEYS_MAX keys. */
function paperBucket(papers: Record<PaperKey, { calls: number; microUsd: number }>, paper: PaperKey): PaperKey {
  if (Object.hasOwn(papers, paper)) return paper
  const count = Object.keys(papers).length
  if (count >= PAPER_KEYS_MAX) return 'other'
  if (count === PAPER_KEYS_MAX - 1 && !Object.hasOwn(papers, 'other')) return 'other'
  return paper
}

/** Claim: reserve max on the advocate's month money and its paper tally. No settle counts yet. `inPeriod` is false
 *  for a call that had no period (its money also moves outsideMicroUsd). */
export function spendOnClaim(values: ReadonlyMap<string, unknown>, account: AccountId, month: MonthKey, paper: PaperKey,
  max: number, inPeriod = true): Map<string, unknown> {
  const amount = requireAmount(max)
  requirePaper(paper)
  const key = spendByKey(month, account)
  const current = readSpendBy(values, month, account)
  const target = paperBucket(current.papers, paper)
  const previous = current.papers[target]
  const next: SpendBy = {
    microUsd: addAmount(current.microUsd, amount),
    settledMicroUsd: current.settledMicroUsd,
    calls: current.calls,
    papers: {
      ...current.papers,
      [target]: { calls: previous?.calls ?? 0, microUsd: addAmount(previous?.microUsd ?? 0, amount) },
    },
    outsideMicroUsd: inPeriod ? current.outsideMicroUsd : addAmount(current.outsideMicroUsd, amount),
  }
  return new Map([[key, next]])
}

/**
 * Settle: replace the reservation by the actual amount, in the advocate's month money and the month's split.
 * The call is counted once (failed or not: the provider billed it) and `nowMs` gives the IST day of the split.
 * An old reservation whose reserve was never put in spendBy adds the actual alone.
 *
 * The two records are independent (H1): a damaged `spendBy:<month>:<account>` leaves that key alone and the split
 * is still updated, and a damaged `spendSplit:<month>` leaves the split alone and the spendBy is still updated.
 * The caller's mergeCounting never has to drop a good update because the other key is torn. Caller mistakes (a
 * bad amount, paper or clock) still throw RangeError before either record is read.
 */
export function spendOnSettle(values: ReadonlyMap<string, unknown>, account: AccountId, month: MonthKey, paper: PaperKey,
  reserved: number, actual: number, nowMs: number, inPeriod = true): Map<string, unknown> {
  const r = requireAmount(reserved)
  const a = requireAmount(actual)
  requireNow(nowMs)
  requirePaper(paper)
  const day = indiaDayOf(nowMs)
  if (day === null) throw new RangeError('invalid date')
  const byKey = spendByKey(month, account)
  const splitKey = spendSplitKey(month)
  const writes = new Map<string, unknown>()

  try {
    const current = readSpendBy(values, month, account)
    const target = paperBucket(current.papers, paper)
    const previous = current.papers[target]
    // Both callers only reach here for a reservation that was claimed with a paper (and so reserved here): a
    // missing paper tally is a torn record, left alone, never an old reservation to add the actual for.
    if (previous === undefined) throw new RangeError('no stored reserve for the paper')
    const nextTotal = requireAmount(current.microUsd - r + a)
    const nextPaper = requireAmount(previous.microUsd - r + a)
    // A reservation claimed before outsideMicroUsd existed has no reserve in that field: subtract at zero, as
    // release does, never below it; the whole spend update must not be dropped for that.
    const nextOutside = inPeriod ? current.outsideMicroUsd : requireAmount(Math.max(0, current.outsideMicroUsd - r) + a)
    const nextBy: SpendBy = {
      microUsd: nextTotal,
      settledMicroUsd: addAmount(current.settledMicroUsd, a),
      calls: addAmount(current.calls, 1),
      papers: {
        ...current.papers,
        [target]: { calls: addAmount(previous.calls, 1), microUsd: nextPaper },
      },
      outsideMicroUsd: nextOutside,
    }
    writes.set(byKey, nextBy)
  } catch {
    // A damaged spendBy record: left alone, the split below still moves.
  }

  try {
    const storedSplit = readSpendSplit(values, month)
    const fromMs = storedSplit === null ? nowMs : storedSplit.fromMs
    const splitPapers = storedSplit?.papers ?? {}
    const splitTarget = paperBucket(splitPapers, paper)
    const splitPrevious = splitPapers[splitTarget]
    const days: Record<IsoDate, number> = { ...(storedSplit?.days ?? {}) }
    if (Object.hasOwn(days, day)) {
      days[day] = addAmount(days[day] ?? 0, a)
    } else if (Object.keys(days).length < SPEND_SPLIT_DAYS_MAX) {
      days[day] = a
    }
    const nextSplit: SpendSplit = {
      fromMs,
      papers: {
        ...splitPapers,
        [splitTarget]: {
          calls: addAmount(splitPrevious?.calls ?? 0, 1),
          microUsd: addAmount(splitPrevious?.microUsd ?? 0, a),
        },
      },
      days,
    }
    writes.set(splitKey, nextSplit)
  } catch {
    // A damaged spendSplit record: left alone, the spendBy above still moves.
  }

  return writes
}

/** Release: give the reservation back from the advocate's month money and its paper tally (outsideMicroUsd too
 *  when the reservation carried no period). */
export function spendOnRelease(values: ReadonlyMap<string, unknown>, account: AccountId, month: MonthKey, paper: PaperKey,
  reserved: number, inPeriod = true): Map<string, unknown> {
  const r = requireAmount(reserved)
  requirePaper(paper)
  const key = spendByKey(month, account)
  if (!values.has(key)) return new Map()
  const current = readSpendBy(values, month, account)
  const target = paperBucket(current.papers, paper)
  const previous = current.papers[target]
  const papers = { ...current.papers }
  if (previous !== undefined) {
    papers[target] = { calls: previous.calls, microUsd: Math.max(0, previous.microUsd - r) }
  }
  const next: SpendBy = {
    microUsd: Math.max(0, current.microUsd - r),
    settledMicroUsd: current.settledMicroUsd,
    calls: current.calls,
    papers,
    outsideMicroUsd: inPeriod ? current.outsideMicroUsd : Math.max(0, current.outsideMicroUsd - r),
  }
  return new Map([[key, next]])
}

/** Mark the counter as really used on the IST day of `nowMs`: one more day only when the day is a new one. */
export function markDayUsed(values: ReadonlyMap<string, unknown>, account: AccountId, month: MonthKey, counter: DayCounter,
  nowMs: number): Map<string, unknown> {
  requireNow(nowMs)
  if (!(DAY_COUNTERS as readonly string[]).includes(counter)) throw new RangeError('unknown day counter')
  const key = daysUsedKey(month, account)
  const current = readDaysUsed(values, month, account)
  const day = indiaDayOf(nowMs)
  if (day === null) throw new RangeError('invalid date')
  const previous = current[counter]
  const next: DaysUsed = {
    ...current,
    [counter]: previous === undefined
      ? { n: 1, last: day }
      : previous.last === day
        ? { n: previous.n, last: previous.last }
        : { n: addAmount(previous.n, 1), last: day },
  }
  return new Map([[key, next]])
}
