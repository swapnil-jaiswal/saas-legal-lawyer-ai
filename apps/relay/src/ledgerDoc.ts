// S1-6 LEDGER. The pure document ledger. Contract: ./signaturesReading.ts.
//
// One document is ONE unit of the month's summaryReview allowance, whatever its parts, retries, join or follow-ups.
// The unit and the money live in the SAME records the old ops write: `usage:<month>:<account>` (summaryReview) and
// `spend:<month>` (the month's model spend, reserved plus settled). So a document call and a model call compete for
// one ceiling, never two. Only the per-document bookkeeping is new, and it sits under its own key.
//
// Keys. A document record is keyed by month, account and docId, so an id reused by another account is another
// document of that account. The reservation of a document call is `docReservation:<id>`, a key the old settle and
// release never look at, and the new ones never look at `reservation:<id>`.
import type {
  ApplyDocLedgerOp,
  DocClaimResult,
  DocLedgerKeys,
  DocLedgerOp,
  DocNeed,
  DocPurpose,
  DocReservation,
} from './signaturesReading'
import type { AccountId } from './signatures'
import type { MonthKey } from '@arzi/core/types'
import type { PaperKey } from '@arzi/core/period'
import { periodOnClaim, periodOnRelease, periodOnSettle } from './ledgerPeriod'
import type { PeriodResRef } from './ledgerPeriod'
import { capsKeys, capsOnClaim, capsOnRelease, capsOnSettle } from './ledgerCaps'
import type { CapsResRef } from './ledgerCaps'
import { advPlanKey } from './ledgerAdvPlan'
import { planOf } from '@arzi/core/period'
import { markDayUsed, spendOnClaim, spendOnRelease, spendOnSettle } from './ledgerSpendBy'
import { fnSpendKey, fnSpendOnSettle } from './ledgerFunctionSpend'
import { READING_MAX_PARTS } from '@arzi/core/reading/contract'
import { emptyUsage } from '@arzi/core/quota'
import { DOCUMENT_USED_UP } from '@arzi/core/reading/docUsedUp'
import {
  isAmount,
  mergeDisjoint,
  periodAndCaps,
  publicRecord,
  readSpend,
  readUsage,
  requireAmount,
  requireTotal,
  ruleOf,
  spendKey,
  unreadable,
  usageKey,
} from './ledger'
import { PAUSE_KEY, bonusKey, effectiveLimits, pausedFor, readMonthBonus } from './ledgerBonus'
import { applyOverride, overrideKey, readOverride, overridesIgnored } from './ledgerOverride'
import { SHARED_LIMITS_KEY, withSharedLimits } from './ledgerShared'
import type { LedgerRecord } from './ledger'

// The one written form of a document id: folded here, so the key every reader builds is the key every writer writes,
// whatever case the caller sent. The pure step folds it too (requireDocId); this is the same fold at the storage edge,
// so a claim, a settle and a release of one document always meet one record.
// `docId` is text by contract, but the keys are built before the apply step checks it: a non-text value gets the empty
// form here so the apply step still refuses it as a bad amount (RangeError, 400), never a storage read failure (500).
const docKey = (account: AccountId, month: MonthKey, docId: string): string =>
  `doc:${month}:${account}:${typeof docId === 'string' ? docId.toLowerCase() : ''}`
const docReservationKey = (id: string): string => `docReservation:${id}`
/** The docId as the pure step folds it (requireDocId), so the paperCost key read is the one written. */
const docIdKey = (docId: unknown): string => (typeof docId === 'string' ? docId.toLowerCase() : '')

// Key names of the counting records this step reads (PLAN3 K1, K5-K7). They are spelled here, as the doc record of
// this file is, so the key list is built the same way the pure steps build their own keys.
const periodKey = (account: AccountId): string => `period:${account}`
const periodHistKey = (account: AccountId, n: number): string => `periodHist:${account}:${n}`
// PLAN3 3b: the advocate's own values live under `advPlan:<account>` (ledgerAdvPlan.ts), the key readPeriodPlan reads.
const periodPlanKey = (account: AccountId): string => advPlanKey(account)
const spendByKey = (month: MonthKey, account: AccountId): string => `spendBy:${month}:${account}`
const spendSplitKey = (month: MonthKey): string => `spendSplit:${month}`
const daysUsedKey = (month: MonthKey, account: AccountId): string => `daysUsed:${month}:${account}`

/** Per month, account and document: whether it holds a unit, how many of its calls are open and settled, its
 *  follow-ups so far, how many of its read calls settled and how many are open or settled, and the pages of it the
 *  relay has seen. A record written before these three fields existed reads with them at zero and no pages. */
interface DocRecord {
  counted: boolean
  open: number
  settled: number
  followUps: number
  reads: number
  tries: number
  pages: number[]
}

/** The read calls one document may settle: its parts and the join that puts them together. */
const MAX_READS = READING_MAX_PARTS + 1
/** And as many read calls again while the earlier ones fail (a released call is given back). */
const MAX_READ_TRIES = MAX_READS * 2

/** A document reservation while it is still live. A settled or released one shrinks to its state.
 *  period and paper (PLAN3 K12): absent on a reservation written before PR 3a. */
interface LiveDocReservation {
  state: 'reserved'
  account: AccountId
  month: MonthKey
  microUsd: number
  docId: string
  purpose: DocPurpose
  period?: number
  paper?: PaperKey
  /** PLAN3 3b (K12): the docId for paperCost and the claim time; absent on a reservation written before 3b. */
  paperId?: string
  atMs?: number
}

type StoredDocReservation = LiveDocReservation | { state: 'settled' | 'released' }

type Applied = { result: DocClaimResult | null; writes: Map<string, unknown> }

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Every reason a document claim can be refused for, read off the contract so a new one cannot be forgotten here. */
type DocRefusal = Exclude<Extract<DocClaimResult, { ok: false }>['reason'], 'limit_reached'>

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The document id is a UUID and nothing else. A text passed as one is a caller bug, not a new document.
 *  Uppercase is folded, so one document cannot be counted twice by sending its id in another case. */
function requireDocId(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw new RangeError('docId must be a UUID')
  return value.toLowerCase()
}

function requirePurpose(value: unknown): DocPurpose {
  if (value !== 'read' && value !== 'followup') throw new RangeError('purpose must be read or followup')
  return value
}

/** The document's record for the month, or null when this account has no record for this document there. A stored
 *  value of another shape is an error, never a fresh record: a document we cannot read must not be counted twice. */
function readDoc(values: ReadonlyMap<string, unknown>, account: AccountId, month: MonthKey,
  docId: string): DocRecord | null {
  const key = docKey(account, month, docId)
  const raw = values.get(key)
  if (raw === undefined) return null
  if (!isRecord(raw)) throw unreadable(key)
  const { counted, open, settled, followUps, reads, tries, pages } = raw
  // Negative, fractional and missing numbers are all refused here, so none of them can ever read as zero.
  if (typeof counted !== 'boolean') throw unreadable(key)
  if (!isAmount(open) || !isAmount(settled) || !isAmount(followUps)) throw unreadable(key)
  // The three fields this change adds: a record written before them reads with none of them used. A value of the
  // wrong shape is still refused, so a damaged counter can never read as a fresh allowance.
  if (reads !== undefined && !isAmount(reads)) throw unreadable(key)
  if (tries !== undefined && !isAmount(tries)) throw unreadable(key)
  if (pages !== undefined && (!Array.isArray(pages) || !pages.every((n) => isAmount(n)))) throw unreadable(key)
  return { counted, open, settled, followUps, reads: reads ?? 0, tries: tries ?? 0,
    pages: (pages as number[] | undefined) ?? [] }
}

/** The pages of the document this one request carries: a whole number from 1, once each. A caller that sends none
 *  (an older client, a join, a follow-up) claims none. */
const pagesOfNeed = (need: DocNeed): number[] => {
  const raw = (need as { pages?: unknown }).pages
  if (!Array.isArray(raw)) return []
  const pages: number[] = []
  for (const one of raw) if (isAmount(one) && one >= 1 && !pages.includes(one)) pages.push(one)
  return pages
}

function readDocReservation(values: ReadonlyMap<string, unknown>, id: string): StoredDocReservation | null {
  const key = docReservationKey(id)
  const raw = values.get(key)
  if (raw === undefined) return null
  if (!isRecord(raw)) throw unreadable(key)
  if (raw.state === 'settled' || raw.state === 'released') return { state: raw.state }
  if (raw.state !== 'reserved') throw unreadable(key)
  const { account, month, microUsd, docId, purpose, period, paper, paperId, atMs } = raw
  if (typeof account !== 'string' || typeof month !== 'string') throw unreadable(key)
  if (!isAmount(microUsd)) throw unreadable(key)
  if (typeof docId !== 'string') throw unreadable(key)
  if (purpose !== 'read' && purpose !== 'followup') throw unreadable(key)
  // The fields PR 3a adds: absent on an older reservation, a wrong shape is damaged.
  if (period !== undefined && (!isAmount(period) || period < 1)) throw unreadable(key)
  if (paper !== undefined && typeof paper !== 'string') throw unreadable(key)
  // The two fields PR 3b adds (K12): absent on an older reservation, a wrong shape is damaged.
  if (paperId !== undefined && (typeof paperId !== 'string' || paperId.length === 0)) throw unreadable(key)
  if (atMs !== undefined && !isAmount(atMs)) throw unreadable(key)
  return { state: 'reserved', account, month, microUsd, docId, purpose,
    ...(period === undefined ? {} : { period }), ...(paper === undefined ? {} : { paper }),
    ...(paperId === undefined ? {} : { paperId }), ...(atMs === undefined ? {} : { atMs }) }
}

/** The caller handed back the document reservation we stored, field by field, and it is still untouched. */
function isTheSameDocReservation(stored: StoredDocReservation | null, passed: DocReservation):
  stored is LiveDocReservation {
  return stored !== null && stored.state === 'reserved' && stored.account === passed.account &&
    stored.month === passed.month && stored.microUsd === passed.microUsd &&
    stored.docId === (typeof passed.docId === 'string' ? passed.docId.toLowerCase() : null) &&
    stored.purpose === passed.purpose &&
    stored.period === passed.period && stored.paper === passed.paper &&
    stored.paperId === passed.paperId && stored.atMs === passed.atMs
}

/** The cap part of a document reservation (K12): without paperId and atMs no cap key is touched. */
const capsRefOf = (stored: LiveDocReservation): CapsResRef => ({
  account: stored.account, microUsd: stored.microUsd, matterId: null,
  ...(stored.paperId === undefined ? {} : { paperId: stored.paperId }),
  ...(stored.atMs === undefined ? {} : { atMs: stored.atMs }),
})

/** The time this step runs at: the Durable Object stamps it on every op (M13); a direct call without it is now. */
function nowOf(op: object): number {
  const raw = (op as { nowMs?: unknown }).nowMs
  return typeof raw === 'number' && Number.isSafeInteger(raw) && raw >= 0 ? raw : Date.now()
}

/** The paper a document call counts under (PLAN3 K5). The route may name it (its reading task); an older caller
 *  names none, so a follow-up is 'followup' and any other document work is 'reading'. */
function docPaper(need: DocNeed): PaperKey {
  const raw = (need as { paper?: unknown }).paper
  if (typeof raw === 'string' && raw.length > 0 && raw.length <= 64) return raw
  return need.purpose === 'followup' ? 'followup' : 'reading'
}

/** Adds the writes of the counting keys (PLAN3 3a) to the one write set. These keys only count: a damaged stored
 *  value there, or any failure of that step, leaves that key alone and never stops the document call (COMMON3). */
function mergeCounting(writes: Map<string, unknown>, build: () => Map<string, unknown>): void {
  try {
    for (const [key, value] of build()) writes.set(key, value)
  } catch {
    // The old keys of the call are already in `writes` and still go out; the counting key is left as it was.
  }
}

/** The doc record of a live reservation. It has to be there: a missing one means the storage was changed by
 *  something other than this ledger, and inventing a fresh record would lose or double a counted unit. */
function requireDoc(record: DocRecord | null, account: AccountId, month: MonthKey, docId: string): DocRecord {
  if (record === null) throw unreadable(docKey(account, month, docId))
  return record
}

function claimDoc(values: ReadonlyMap<string, unknown>, op: Extract<DocLedgerOp, { op: 'claimDoc' }>): Applied {
  const { account, month, need, limits, reservationId } = op
  // Every value read or given is checked before anything is computed.
  const docId = requireDocId(need.docId)
  const purpose = requirePurpose(need.purpose)
  const max = requireAmount(need.maxCostMicroUsd)
  // The pause is decided before every other refusal and writes nothing. It also comes before the stored values
  // (usage, spend, document record, the month's bonus and the account's override) are read, so a damaged value
  // cannot refuse a paused service with anything but service_paused.
  if (pausedFor(values, 'drafting')) {
    return {
      result: { ok: false, reason: 'service_paused', followUpsUsed: 0, record: emptyUsage(month) },
      writes: new Map(),
    }
  }
  const usage = readUsage(values, account, month)
  const spend = readSpend(values, month)
  const before = readDoc(values, account, month, docId)
  const counted = before !== null && before.counted
  const followUps = before?.followUps ?? 0
  const reads = before?.reads ?? 0
  const tries = before?.tries ?? 0
  const pages = before?.pages ?? []
  // The pages this request carries, merged into the pages already seen for the document. The union is capped one past
  // the limit, so a caller cannot grow the record without bound.
  const asked = pagesOfNeed(op.need)
  const allPages: number[] = [...pages]
  for (const n of asked) {
    if (allPages.length > limits.pagesPerDocument) break
    if (!allPages.includes(n)) allPages.push(n)
  }
  // A refusal names what is used up: the month's units, the document's own calls, its follow-up questions, or the
  // month's model spend ceiling. A document that has used its own calls is NOT a used-up month: it has its own code
  // (DOCUMENT_USED_UP, docUsedUp.ts) and its own words in English and Hindi, so a screen never tells the advocate to
  // wait for the next month over a finished reading.
  const refuse = (reason: DocRefusal): Applied => ({
    result: { ok: false, reason, followUpsUsed: followUps, record: publicRecord(usage) },
    writes: new Map(),
  })

  // Admin page v1 (P1): the month's bonus, read with the other stored values.
  // Admin page LATER (AL-1): a stored override replaces the per-account base limits, the bonus is added on top.
  const bonus = readMonthBonus(values, account, month)
  // With the admin off a stored override is never read, so a damaged one cannot refuse a document (AG M1).
  const override = overridesIgnored(limits) ? {} : readOverride(values, account)
  // The bonus raises the account's summaryReview allowance only; pages, follow-ups and the ceiling never change.
  // Admin page shared limits (S2): the admin page's ceiling applies BEFORE applyOverride, which drops the flag
  // that says the admin is off.
  const effLimits = effectiveLimits(applyOverride(withSharedLimits(limits, values), override), bonus)

  // The quota only speaks for a document that still needs its unit: a counted one goes on.
  if (!counted && usage.summaryReview >= effLimits.summaryReviewPerMonth) return refuse('quota_exceeded')
  if (purpose === 'followup' && followUps >= limits.followUpsPerDocument) return refuse('follow_up_limit')
  // A document is read once: its parts and the join are its reading. Past that count the reading is complete, and a
  // further read is told so with its own code and its own words, never with the words of a used-up month. As many
  // calls again are allowed while earlier ones fail.
  if (purpose === 'read' && (reads >= MAX_READS || tries >= MAX_READ_TRIES)) return refuse(DOCUMENT_USED_UP)
  // And the relay can see the pages of the document it sends: one document is at most the pages the plan allows, so a
  // second document cannot ride on the id of the first.
  if (purpose === 'read' && allPages.length > limits.pagesPerDocument) return refuse('quota_exceeded')
  // The ceiling is the month's model spend, shared with every other model call of the month.
  const total = spend + max
  // A total past the safe integer range is past any ceiling: refuse, never wrap around.
  if (!Number.isSafeInteger(total) || total > effLimits.modelSpendCeilingMicroUsd) return refuse('spend_ceiling_reached')

  const countsNew = !counted
  const paper = docPaper(need)
  const now = nowOf(op)
  // PLAN3 3a: the period (never started by a document call: M2, so matterId is null) and the month's spend split
  // count this call in the same step. They only count and can never refuse it.
  // PLAN3 3b (W3): then the caps, paper = this document. With the rule off a damaged period or cap key is left alone
  // and the call goes on as today; with the rule on it reaches the caller (503), never lifting a limit.
  const rule = ruleOf(limits)
  let periodN: number | null = null
  let periodWrites: Map<string, unknown> = new Map()
  let capsWrites: Map<string, unknown> = new Map()
  let period: ReturnType<typeof periodOnClaim> | null = null
  try {
    period = periodOnClaim(values, account, { matterId: null, paper, max }, limits, now,
      { draftsPerMonth: effLimits.draftsPerMonth, drafted: usage.draftMatterIds.length })
    periodN = period.n
    periodWrites = period.writes
  } catch (error) {
    if (rule === 'on') throw error
    // A damaged period (or a period step that cannot run) leaves that key alone; the claim goes on.
  }
  try {
    // The plan periodOnClaim used, never a second read of the plan.
    const plan = period !== null ? period.plan : planOf(limits.draftPeriod, undefined)
    const caps = capsOnClaim(values, account, { maxMicroUsd: max, matterId: null, paperId: docId }, plan, rule,
      period !== null ? period.caps : null, now)
    if (caps.stop !== null) {
      // A refused call writes only limitHits: no unit, money, document record, period, roll or renewal (C1).
      return { result: { ok: false, reason: 'limit_reached', stop: caps.stop, followUpsUsed: followUps,
        record: publicRecord(usage) }, writes: caps.writes }
    }
    capsWrites = caps.writes
  } catch (error) {
    if (rule === 'on') throw error
    // Rule off: a damaged paperCost or throttle key is left alone (dry run only).
  }
  const counting = new Map<string, unknown>()
  mergeDisjoint(counting, periodWrites, capsWrites)
  mergeDisjoint(counting, capsWrites, periodWrites)
  // A call that had no period (n null, or a damaged period key) counts its money as outside a period in spendBy.
  mergeCounting(counting, () => spendOnClaim(values, account, month, paper, max, periodN !== null))
  const after: LedgerRecord = {
    ...usage,
    draftMatterIds: [...usage.draftMatterIds],
    openClaims: { ...usage.openClaims },
    summaryReview: countsNew ? requireTotal(usage.summaryReview + 1) : usage.summaryReview,
  }
  const docAfter: DocRecord = {
    counted: true,
    open: requireTotal((before?.open ?? 0) + 1),
    settled: before?.settled ?? 0,
    followUps: purpose === 'followup' ? requireTotal(followUps + 1) : followUps,
    reads,
    tries: purpose === 'read' ? requireTotal(tries + 1) : tries,
    pages: purpose === 'read' ? allPages : pages,
  }

  const writes = new Map<string, unknown>()
  writes.set(usageKey(account, month), after)
  writes.set(spendKey(month), total)
  writes.set(docKey(account, month, docId), docAfter)
  // The document's own reservation key: an old settle or release can never act on it. period rides along only
  // when the call is inside a period; paper always names what the call was for.
  const reservation: DocReservation = { id: reservationId, account, month, microUsd: max, docId, purpose, paper,
    ...(periodN === null ? {} : { period: periodN }), paperId: docId, atMs: now }
  writes.set(docReservationKey(reservationId), { ...reservation, state: 'reserved' })
  for (const [key, value] of counting) writes.set(key, value)
  return {
    result: {
      ok: true,
      reservation,
      countsNew,
      followUpsUsed: docAfter.followUps,
      record: publicRecord(after),
    },
    writes,
  }
}

/** The one extra word a doc settle may carry: its call failed or was cut, so its place goes back while the money stays. */
function readFailure(failure: unknown): boolean {
  if (failure === undefined) return false
  if (failure === 'failed') return true
  throw new RangeError("a settle takes no word but 'failed'")
}

function settleDoc(values: ReadonlyMap<string, unknown>, op: Extract<DocLedgerOp, { op: 'settleDoc' }>): Applied {
  const { reservation } = op
  // Every stored value this op names is read and checked before anything is computed.
  const docId = requireDocId(reservation.docId)
  const stored = readDocReservation(values, reservation.id)
  // Read for its checks and, when a failed call gives the unit back, its summaryReview counter is rewritten.
  const usage = readUsage(values, reservation.account, reservation.month)
  const spend = readSpend(values, reservation.month)
  const doc = readDoc(values, reservation.account, reservation.month, docId)
  const actual = requireAmount(op.actualMicroUsd)
  const failed = readFailure(op.failed)

  // Unknown ids, and reservations handed back with a field that does not match the stored one, change nothing.
  if (!isTheSameDocReservation(stored, reservation)) return { result: null, writes: new Map() }
  const record = requireDoc(doc, reservation.account, reservation.month, docId)
  if (record.open < 1) throw unreadable(docKey(reservation.account, reservation.month, docId))
  const open = requireTotal(record.open - 1)

  let docAfter: DocRecord
  let usageAfter: LedgerRecord | null = null
  if (failed) {
    // A failed call produced no text: its place goes back, its try or follow-up goes back, and its money is still
    // recorded in full. When no call of the document is open and none was settled, the unit goes back as on release.
    const followUps = stored.purpose === 'followup' ? Math.max(0, record.followUps - 1) : record.followUps
    const tries = stored.purpose === 'read' ? Math.max(0, record.tries - 1) : record.tries
    const givesBackUnit = open === 0 && record.settled === 0
    // A unit that is not there to give back is a corrupted counter, not a caller mistake: it must be a 500.
    if (givesBackUnit && usage.summaryReview < 1) throw unreadable(usageKey(stored.account, stored.month))
    if (givesBackUnit) {
      usageAfter = {
        ...usage,
        draftMatterIds: [...usage.draftMatterIds],
        openClaims: { ...usage.openClaims },
        summaryReview: requireTotal(usage.summaryReview - 1),
      }
    }
    docAfter = {
      counted: givesBackUnit ? false : record.counted,
      open,
      settled: record.settled,
      followUps,
      reads: record.reads,
      tries,
      pages: record.pages,
    }
  } else {
    // The document stays counted: a settled call produced text, so the unit is spent for good.
    docAfter = { ...record, open, settled: requireTotal(record.settled + 1),
      reads: stored.purpose === 'read' ? requireTotal(record.reads + 1) : record.reads }
  }

  const writes = new Map<string, unknown>()
  // Recorded in full even above the reservation or the ceiling, like the model settle.
  writes.set(spendKey(stored.month), requireTotal(spend - stored.microUsd + actual))
  if (usageAfter !== null) writes.set(usageKey(stored.account, stored.month), usageAfter)
  writes.set(docKey(stored.account, stored.month, stored.docId), docAfter)
  writes.set(docReservationKey(reservation.id), { state: 'settled' })
  // PLAN3 3a: the period (its own n, even after a roll or renewal), the month's spend split and today's day of use.
  // A reservation stored before this version has no paper: it touches none of the counting keys, as in ledger.ts.
  const now = nowOf(op)
  if (stored.paper !== undefined) {
    const paper = stored.paper
    const ref: PeriodResRef = { account: stored.account, period: stored.period, paper, microUsd: stored.microUsd,
      matterId: null, ...(stored.atMs === undefined ? {} : { atMs: stored.atMs }) }
    mergeCounting(writes, () => periodAndCaps(() => periodOnSettle(values, ref, actual, failed, now),
      () => capsOnSettle(values, capsRefOf(stored), actual, failed, now)))
    mergeCounting(writes, () => spendOnSettle(values, stored.account, stored.month, paper, stored.microUsd, actual, now,
      stored.period !== undefined))
    // Piece M1: the settled document call (failed or not) is counted by the function and model the caller names.
    // Without both names nothing is written; a fault here never stops or changes the settle.
    if (op.fn !== undefined && op.model !== undefined) {
      mergeCounting(writes, () => fnSpendOnSettle(values, stored.month,
        { fn: op.fn, model: op.model, ...(op.answeredModel === undefined ? {} : { answeredModel: op.answeredModel }) }, actual))
    }
  }
  // A settled call is a day on which the summaryReview counter was really used; a failed one is not. The unit
  // itself was counted at claim time, so a failed call still keeps the day it was claimed on.
  // A reservation of an older build (no paper) touches no counting key.
  if (!failed && stored.paper !== undefined) {
    mergeCounting(writes, () => markDayUsed(values, stored.account, stored.month, 'summaryReview', now))
  }
  return { result: null, writes }
}

function releaseDoc(values: ReadonlyMap<string, unknown>, op: Extract<DocLedgerOp, { op: 'releaseDoc' }>): Applied {
  const { reservation } = op
  const docId = requireDocId(reservation.docId)
  const stored = readDocReservation(values, reservation.id)
  const usage = readUsage(values, reservation.account, reservation.month)
  const spend = readSpend(values, reservation.month)
  const doc = readDoc(values, reservation.account, reservation.month, docId)

  if (!isTheSameDocReservation(stored, reservation)) return { result: null, writes: new Map() }
  const record = requireDoc(doc, reservation.account, reservation.month, docId)
  if (record.open < 1) throw unreadable(docKey(reservation.account, reservation.month, docId))
  if (stored.purpose === 'followup' && record.followUps < 1) {
    throw unreadable(docKey(reservation.account, reservation.month, docId))
  }

  const open = requireTotal(record.open - 1)
  const followUps = stored.purpose === 'followup' ? requireTotal(record.followUps - 1) : record.followUps
  // A failed read call gives its attempt back: the retry of a part is not one of the calls the reading may use. A
  // record written before this counter existed reads as zero here, and a release still returns the money and the unit.
  const tries = stored.purpose === 'read' ? Math.max(0, record.tries - 1) : record.tries
  // The unit comes back only when no call of the document is open and none was settled: the last part released.
  const givesBackUnit = open === 0 && record.settled === 0
  // A unit that is not there to give back is a corrupted counter, not a caller mistake: it must be a 500.
  if (givesBackUnit && usage.summaryReview < 1) throw unreadable(usageKey(stored.account, stored.month))
  const after: LedgerRecord = {
    ...usage,
    draftMatterIds: [...usage.draftMatterIds],
    openClaims: { ...usage.openClaims },
    summaryReview: givesBackUnit ? requireTotal(usage.summaryReview - 1) : usage.summaryReview,
  }
  const docAfter: DocRecord = {
    counted: givesBackUnit ? false : record.counted,
    open,
    settled: record.settled,
    followUps,
    reads: record.reads,
    tries,
    pages: record.pages,
  }

  const writes = new Map<string, unknown>()
  writes.set(spendKey(stored.month), requireTotal(spend - stored.microUsd))
  writes.set(usageKey(stored.account, stored.month), after)
  writes.set(docKey(stored.account, stored.month, stored.docId), docAfter)
  // A released reservation is remembered only as released, so it can never be paid back twice.
  writes.set(docReservationKey(reservation.id), { state: 'released' })
  // PLAN3 3a: the reserve comes back out of its period (whichever n holds it) and out of the month's spend split.
  // A reservation stored before this version has no paper: it touches none of the counting keys, as in ledger.ts.
  if (stored.paper !== undefined) {
    const paper = stored.paper
    const ref: PeriodResRef = { account: stored.account, period: stored.period, paper, microUsd: stored.microUsd,
      matterId: null, ...(stored.atMs === undefined ? {} : { atMs: stored.atMs }) }
    mergeCounting(writes, () => periodAndCaps(() => periodOnRelease(values, ref, nowOf(op)),
      () => capsOnRelease(values, capsRefOf(stored), nowOf(op))))
    mergeCounting(writes, () => spendOnRelease(values, stored.account, stored.month, paper, stored.microUsd,
      stored.period !== undefined))
  }
  return { result: null, writes }
}

function apply(values: ReadonlyMap<string, unknown>, op: DocLedgerOp): Applied {
  switch (op.op) {
    case 'claimDoc':
      return claimDoc(values, op)
    case 'settleDoc':
      return settleDoc(values, op)
    case 'releaseDoc':
      return releaseDoc(values, op)
  }
}

export const docLedgerKeys: DocLedgerKeys = (op) => {
  switch (op.op) {
    case 'claimDoc':
      // Admin page v1 (P1): the month's bonus and the owner's pause are read beside the usage, spend and doc records.
      // PLAN3 3a: the period, the per-advocate plan and the month's spend split and days used are read in that step.
      return [usageKey(op.account, op.month), spendKey(op.month), docKey(op.account, op.month, op.need.docId),
        bonusKey(op.month, op.account), PAUSE_KEY, overrideKey(op.account), SHARED_LIMITS_KEY,
        periodKey(op.account), periodPlanKey(op.account), spendByKey(op.month, op.account), spendSplitKey(op.month),
        // PLAN3 3b (C10): the document's paper cost, the throttle and the limit hits (14 keys).
        ...capsKeys(op.account, docIdKey(op.need.docId))]
    case 'settleDoc':
    case 'releaseDoc':
      // PLAN3 3a: the period the reservation names (and its history record when a roll or renewal moved it), the
      // month's spend split and days used. periodHist is listed only when the reservation names a period.
      return [
        docReservationKey(op.reservation.id),
        usageKey(op.reservation.account, op.reservation.month),
        spendKey(op.reservation.month),
        docKey(op.reservation.account, op.reservation.month, op.reservation.docId),
        periodKey(op.reservation.account),
        ...(op.reservation.period === undefined ? [] : [periodHistKey(op.reservation.account, op.reservation.period)]),
        spendByKey(op.reservation.month, op.reservation.account),
        spendSplitKey(op.reservation.month),
        daysUsedKey(op.reservation.month, op.reservation.account),
        ...(op.op === 'settleDoc' && op.fn !== undefined && op.model !== undefined
          ? [fnSpendKey(op.reservation.month)] : []),
        // PLAN3 3b (C10): the cap keys of a reservation that names its paper (12 keys).
        ...(typeof op.reservation.paperId === 'string' ? capsKeys(op.reservation.account, op.reservation.paperId) : []),
      ]
  }
}

// The result type is generic in the op, so it depends on the op passed in; the switch above covers every member.
export const applyDocLedgerOp: ApplyDocLedgerOp = apply as unknown as ApplyDocLedgerOp
