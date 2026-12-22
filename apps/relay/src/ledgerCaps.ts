// PLAN3 piece B2: the cap keys of one advocate in the ledger. Pure: stored values in, writes out (as
// ledgerAdminNote.ts). Keys: paperCost:<account>:<paperId> (K8), throttle:<account> (K9), limitHits:<account> (K10).
// The decision itself is core capCheck.ts; this file reads the keys into a CapState, calls it and writes the result.
// Nothing calls it before B4. rule 'off' = dry run: never refuses, a would-be stop is kept as limitHits with dry true.

import type { PeriodPlan } from '@arzi/core/period'
import type { LimitKind, LimitStop } from '@arzi/core/limits'
import { capCheck } from '@arzi/core/capCheck'
import type { CapState } from '@arzi/core/capCheck'
import { indiaDay, indiaDayOf } from '@arzi/core/indiaTime'
import type { AccountId } from './signatures'

/** What one claim needs: its T1 reserve, the matter (null for a reading) and the paper it is charged to. */
export interface CapsNeed { maxMicroUsd: number; matterId: string | null; paperId: string }
/** The fields of a Reservation/DocReservation the cap keys need. Without paperId and atMs nothing is touched. */
export interface CapsResRef { account: AccountId; microUsd: number; paperId?: string; atMs?: number; matterId: string | null }
/** = core capCheck.ts CapState['period']. */
export type CapsPeriodState = NonNullable<CapState['period']>
/** K8. lastMs is the last claim, settle or release on the paper (absent in records of an older build). */
export interface PaperCost { reservedMicroUsd: number; settledMicroUsd: number; firstMs: number; lastMs?: number }
/** One matter counted today: calls still running on it, and whether any call on it settled (not failed). */
export interface DayDraftMark { running: number; settled: boolean }
/** K9: IST day; the rolling hour = the last 12 five-minute slots (reserved + settled). dayMarks is absent in
 *  records of an older build, where dayDraftIds alone says what counted. */
export interface Throttle {
  day: string; dayMicroUsd: number; dayDrafts: number; dayDraftIds: string[]
  slots: { atMs: number; microUsd: number }[]
  dayMarks?: Record<string, DayDraftMark>
}
/** K10 */
export type LimitHits = Partial<Record<LimitKind, { n: number; lastMs: number; dry: boolean }>>

export const paperCostKey = (account: AccountId, paperId: string): string => `paperCost:${account}:${paperId}`
export const throttleKey = (account: AccountId): string => `throttle:${account}`
export const limitHitsKey = (account: AccountId): string => `limitHits:${account}`
/** Every key a claim, settle or release reads (for the DO step's key list; 3 keys). */
export const capsKeys = (account: AccountId, paperId: string): string[] => [
  paperCostKey(account, paperId), throttleKey(account), limitHitsKey(account),
]

const SLOT_MS = 300_000
const HOUR_MS = 3_600_000
const SLOTS_MAX = 12
/** The highest draftsPerDay a plan may have (period.ts PERIOD_BOUNDS): ids are kept up to this. */
const DAY_DRAFT_IDS_MAX = 1000
/** A paperCost key may be swept once its last activity is older than this and nothing is reserved. */
export const PAPER_COST_KEEP_MS = 60 * 86_400_000
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const PAPER_COST_FIELDS: ReadonlySet<string> = new Set(['reservedMicroUsd', 'settledMicroUsd', 'firstMs'])
const PAPER_COST_FIELDS_LAST: ReadonlySet<string> = new Set(['reservedMicroUsd', 'settledMicroUsd', 'firstMs', 'lastMs'])
const THROTTLE_FIELDS: ReadonlySet<string> = new Set(['day', 'dayMicroUsd', 'dayDrafts', 'dayDraftIds', 'slots'])
const THROTTLE_FIELDS_MARKS: ReadonlySet<string> = new Set([
  'day', 'dayMicroUsd', 'dayDrafts', 'dayDraftIds', 'slots', 'dayMarks',
])
const MARK_FIELDS: ReadonlySet<string> = new Set(['running', 'settled'])
const SLOT_FIELDS: ReadonlySet<string> = new Set(['atMs', 'microUsd'])
const LIMIT_KINDS: readonly LimitKind[] = [
  'period_dollars', 'period_drafts', 'period_days', 'paper_dollars', 'hour_dollars', 'day_dollars', 'day_drafts',
]

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const hasExactFields = (raw: Record<string, unknown>, fields: ReadonlySet<string>): boolean =>
  Object.keys(raw).length === fields.size && Object.keys(raw).every((field) => fields.has(field))

const unreadable = (key: string): Error => new Error(`usage ledger storage is unreadable: ${key}`)

/** Damaged = throws (a damaged limit never lifts a limit). Missing = null. */
export function readPaperCost(values: ReadonlyMap<string, unknown>, account: AccountId, paperId: string): PaperCost | null {
  const key = paperCostKey(account, paperId)
  const raw = values.get(key)
  if (raw === undefined) return null
  if (!isRecord(raw)) throw unreadable(key)
  const oldShape = hasExactFields(raw, PAPER_COST_FIELDS)
  if (!oldShape && !hasExactFields(raw, PAPER_COST_FIELDS_LAST)) throw unreadable(key)
  if (!isAmount(raw.reservedMicroUsd) || !isAmount(raw.settledMicroUsd) || !isAmount(raw.firstMs)) throw unreadable(key)
  if (!oldShape && !isAmount(raw.lastMs)) throw unreadable(key)
  return {
    reservedMicroUsd: raw.reservedMicroUsd, settledMicroUsd: raw.settledMicroUsd, firstMs: raw.firstMs,
    ...(oldShape ? {} : { lastMs: raw.lastMs as number }),
  }
}

export function readThrottle(values: ReadonlyMap<string, unknown>, account: AccountId): Throttle | null {
  const key = throttleKey(account)
  const raw = values.get(key)
  if (raw === undefined) return null
  if (!isRecord(raw)) throw unreadable(key)
  const hasMarks = hasExactFields(raw, THROTTLE_FIELDS_MARKS)
  if (!hasMarks && !hasExactFields(raw, THROTTLE_FIELDS)) throw unreadable(key)
  if (typeof raw.day !== 'string' || !ISO_DATE.test(raw.day)) throw unreadable(key)
  if (!isAmount(raw.dayMicroUsd) || !isAmount(raw.dayDrafts)) throw unreadable(key)
  if (!Array.isArray(raw.dayDraftIds) || raw.dayDraftIds.length > DAY_DRAFT_IDS_MAX) throw unreadable(key)
  if (!raw.dayDraftIds.every((id) => typeof id === 'string')) throw unreadable(key)
  if (!Array.isArray(raw.slots) || raw.slots.length > SLOTS_MAX) throw unreadable(key)
  const slots: { atMs: number; microUsd: number }[] = []
  for (const slot of raw.slots) {
    if (!isRecord(slot) || !hasExactFields(slot, SLOT_FIELDS)) throw unreadable(key)
    if (!isAmount(slot.atMs) || !isAmount(slot.microUsd)) throw unreadable(key)
    slots.push({ atMs: slot.atMs, microUsd: slot.microUsd })
  }
  let dayMarks: Record<string, DayDraftMark> | undefined
  if (hasMarks) {
    const marks = raw.dayMarks
    if (!isRecord(marks)) throw unreadable(key)
    // L2: marks are bounded like dayDraftIds (one per matter counted today, first 1000 kept).
    if (Object.keys(marks).length > DAY_DRAFT_IDS_MAX) throw unreadable(key)
    dayMarks = {}
    for (const [matterId, mark] of Object.entries(marks)) {
      if (!isRecord(mark) || !hasExactFields(mark, MARK_FIELDS)) throw unreadable(key)
      if (!isAmount(mark.running) || typeof mark.settled !== 'boolean') throw unreadable(key)
      dayMarks[matterId] = { running: mark.running, settled: mark.settled }
    }
  }
  return {
    day: raw.day, dayMicroUsd: raw.dayMicroUsd, dayDrafts: raw.dayDrafts, dayDraftIds: [...(raw.dayDraftIds as string[])],
    slots,
    ...(dayMarks === undefined ? {} : { dayMarks }),
  }
}

/** Damaged = {} (only counts; never stops a claim). */
export function readLimitHits(values: ReadonlyMap<string, unknown>, account: AccountId): LimitHits {
  const raw = values.get(limitHitsKey(account))
  if (!isRecord(raw)) return {}
  const out: LimitHits = {}
  for (const [kind, hit] of Object.entries(raw)) {
    if (!(LIMIT_KINDS as readonly string[]).includes(kind)) continue
    if (!isRecord(hit) || !hasExactFields(hit, new Set(['n', 'lastMs', 'dry']))) continue
    if (!isAmount(hit.n) || !isAmount(hit.lastMs) || typeof hit.dry !== 'boolean') continue
    out[kind as LimitKind] = { n: hit.n, lastMs: hit.lastMs, dry: hit.dry }
  }
  return out
}

const cloneThrottle = (t: Throttle): Throttle => ({
  day: t.day, dayMicroUsd: t.dayMicroUsd, dayDrafts: t.dayDrafts, dayDraftIds: [...t.dayDraftIds],
  slots: t.slots.map((s) => ({ ...s })),
  ...(t.dayMarks === undefined
    ? {}
    : { dayMarks: Object.fromEntries(Object.entries(t.dayMarks).map(([id, m]) => [id, { ...m }])) }),
})

/** Marks of a day record of an older build (no dayMarks): every id it kept counted as a draft and stays counted. */
const marksOf = (t: Throttle): Record<string, DayDraftMark> => {
  if (t.dayMarks !== undefined) return t.dayMarks
  const seeded: Record<string, DayDraftMark> = {}
  for (const id of t.dayDraftIds) seeded[id] = { running: 0, settled: true }
  return seeded
}

/** Every matter that holds a day-draft place today: the kept ids plus any matter counted above the id limit. */
const countedDraftIds = (t: Throttle): string[] => {
  const ids = [...t.dayDraftIds]
  if (t.dayMarks === undefined) return ids
  const seen = new Set(ids)
  for (const id of Object.keys(t.dayMarks)) {
    if (!seen.has(id)) { ids.push(id); seen.add(id) }
  }
  return ids
}

/** Settle or release of one call on a matter: a settled matter stays counted; a place comes back only when
 *  every call today failed or was released. Returns whether the record changed. */
function settleDayPlace(t: Throttle, matterId: string, failed: boolean): boolean {
  const marks = marksOf(t)
  t.dayMarks = marks
  const mark = marks[matterId]
  if (mark === undefined) {
    if (failed) return false
    // The call settled on a matter not marked yet (an older record): it counts as a draft now. L2: no mark is
    // added once the map is full (dayDrafts keeps the count); the record stays bounded.
    if (Object.keys(marks).length >= DAY_DRAFT_IDS_MAX) return false
    marks[matterId] = { running: 0, settled: true }
    t.dayDrafts += 1
    if (t.dayDraftIds.length < DAY_DRAFT_IDS_MAX && !t.dayDraftIds.includes(matterId)) t.dayDraftIds.push(matterId)
    return true
  }
  let changed = false
  if (mark.running > 0) { mark.running -= 1; changed = true }
  if (!failed) {
    if (!mark.settled) { mark.settled = true; changed = true }
    return changed
  }
  if (!mark.settled && mark.running === 0) {
    delete marks[matterId]
    const index = t.dayDraftIds.indexOf(matterId)
    if (index !== -1) t.dayDraftIds.splice(index, 1)
    t.dayDrafts = Math.max(0, t.dayDrafts - 1)
    return true
  }
  return changed
}

const slotStart = (atMs: number): number => Math.floor(atMs / SLOT_MS) * SLOT_MS

/** Records one hit of a limit in limitHits (the only key a refused or a dry-run claim writes). */
function hitWrites(values: ReadonlyMap<string, unknown>, account: AccountId, limit: LimitKind, nowMs: number,
  dry: boolean, writes: Map<string, unknown>): void {
  const hits = readLimitHits(values, account)
  const prev = hits[limit]
  hits[limit] = { n: (prev?.n ?? 0) + 1, lastMs: nowMs, dry }
  writes.set(limitHitsKey(account), hits)
}

/** C1: allowed -> reserve max in K8, the current slot and the day (a new matter joins dayDraftIds); refused (rule
 *  'on') -> stop set and ONLY limitHits written; rule 'off' -> allowed as above, a would-be stop counted dry. The
 *  period half of C1 is periodOnClaim's (ledgerPeriod.ts); `period` is its CapState part, null for none. */
export function capsOnClaim(values: ReadonlyMap<string, unknown>, account: AccountId, need: CapsNeed, plan: PeriodPlan,
  rule: 'off' | 'on', period: CapsPeriodState | null, nowMs: number,
): { stop: LimitStop | null; writes: Map<string, unknown> } {
  const writes = new Map<string, unknown>()
  const paper = readPaperCost(values, account, need.paperId)
  const throttle = readThrottle(values, account)
  const today = indiaDay(nowMs)
  const day = throttle !== null && throttle.day === today
    ? { day: throttle.day, microUsd: throttle.dayMicroUsd, draftIds: countedDraftIds(throttle) }
    : null
  const state: CapState = {
    period,
    paper: paper === null
      ? { reservedMicroUsd: 0, settledMicroUsd: 0 }
      : { reservedMicroUsd: paper.reservedMicroUsd, settledMicroUsd: paper.settledMicroUsd },
    slots: throttle === null ? [] : throttle.slots.map((s) => ({ ...s })),
    day,
  }
  const { first } = capCheck(state, { maxMicroUsd: need.maxMicroUsd, matterId: need.matterId }, plan, nowMs)

  if (first !== null && rule === 'on') {
    hitWrites(values, account, first.limit, nowMs, false, writes)
    return { stop: first, writes }
  }

  // Allowed: reserve the max in the paper, the current 5-minute slot and the India day.
  const afterPaper: PaperCost = paper === null
    ? { reservedMicroUsd: need.maxMicroUsd, settledMicroUsd: 0, firstMs: nowMs, lastMs: nowMs }
    : {
      reservedMicroUsd: paper.reservedMicroUsd + need.maxMicroUsd,
      settledMicroUsd: paper.settledMicroUsd,
      firstMs: paper.firstMs,
      lastMs: nowMs,
    }
  writes.set(paperCostKey(account, need.paperId), afterPaper)

  const afterThrottle: Throttle = throttle === null
    ? { day: today, dayMicroUsd: 0, dayDrafts: 0, dayDraftIds: [], slots: [], dayMarks: {} }
    : cloneThrottle(throttle)
  if (afterThrottle.day !== today) {
    afterThrottle.day = today
    afterThrottle.dayMicroUsd = 0
    afterThrottle.dayDrafts = 0
    afterThrottle.dayDraftIds = []
    afterThrottle.dayMarks = {}
  }
  const atMs = slotStart(nowMs)
  const slot = afterThrottle.slots.find((s) => s.atMs === atMs)
  if (slot !== undefined) slot.microUsd += need.maxMicroUsd
  else afterThrottle.slots.push({ atMs, microUsd: need.maxMicroUsd })
  afterThrottle.slots.sort((a, b) => a.atMs - b.atMs)
  if (afterThrottle.slots.length > SLOTS_MAX) afterThrottle.slots = afterThrottle.slots.slice(-SLOTS_MAX)
  afterThrottle.dayMicroUsd += need.maxMicroUsd
  if (need.matterId !== null) {
    const marks = marksOf(afterThrottle)
    afterThrottle.dayMarks = marks
    const mark = marks[need.matterId]
    if (mark === undefined) {
      // A new matter takes a place today, kept while it has a call running or one that settled. L2: the marks map
      // stops at DAY_DRAFT_IDS_MAX entries like dayDraftIds (the count dayDrafts still rises).
      if (Object.keys(marks).length < DAY_DRAFT_IDS_MAX) {
        marks[need.matterId] = { running: 1, settled: false }
        if (afterThrottle.dayDraftIds.length < DAY_DRAFT_IDS_MAX) afterThrottle.dayDraftIds.push(need.matterId)
      }
      afterThrottle.dayDrafts += 1
    } else {
      mark.running += 1
    }
  }
  writes.set(throttleKey(account), afterThrottle)

  if (first !== null && rule === 'off') hitWrites(values, account, first.limit, nowMs, true, writes)
  return { stop: null, writes }
}

/**
 * Read-only: every cap that would stop a NEW draft now, from the same capCheck and the same state capsOnClaim builds
 * (period caps given, a fresh paper, the stored throttle). matterId '' is never a real matter id, so the draft-count
 * caps judge it as a new draft. smallestDraftReserveMicroUsd is the smallest reserve a real draft claim sends
 * (routes/model.ts: estimateMaxCost over the measured request and the task's output limit, least configured use,
 * largestCall.ts), so a dollar cap counts as reached when even the smallest draft is refused (used + reserve >
 * limit); a larger document may be refused with room left. The caller never passes a made-up call size.
 * Rule off: no stops. Damaged keys throw, as a claim does under the rule on.
 */
export function nextDraftStops(values: ReadonlyMap<string, unknown>, account: AccountId, plan: PeriodPlan,
  rule: 'off' | 'on', period: CapsPeriodState | null, smallestDraftReserveMicroUsd: number, nowMs: number,
): LimitStop[] {
  if (rule !== 'on') return []
  const throttle = readThrottle(values, account)
  const today = indiaDay(nowMs)
  const day = throttle !== null && throttle.day === today
    ? { day: throttle.day, microUsd: throttle.dayMicroUsd, draftIds: countedDraftIds(throttle) }
    : null
  const state: CapState = {
    period,
    paper: { reservedMicroUsd: 0, settledMicroUsd: 0 },
    slots: throttle === null ? [] : throttle.slots.map((s) => ({ ...s })),
    day,
  }
  return capCheck(state, { maxMicroUsd: smallestDraftReserveMicroUsd, matterId: '' }, plan, nowMs).stops
}

/** C2: reserved -> actual in K8, the slot of res.atMs (if still among the 12) and the day of res.atMs (if still today).
 *  A failed call keeps the money but frees its day-draft place. */
export function capsOnSettle(values: ReadonlyMap<string, unknown>, res: CapsResRef, actualMicroUsd: number,
  failed: boolean, nowMs: number): Map<string, unknown> {
  const writes = new Map<string, unknown>()
  if (res.paperId === undefined || res.atMs === undefined) return writes
  const paperId = res.paperId
  const atMs = res.atMs

  const paper = readPaperCost(values, res.account, paperId)
  if (paper !== null) {
    writes.set(paperCostKey(res.account, paperId), {
      reservedMicroUsd: Math.max(0, paper.reservedMicroUsd - res.microUsd),
      settledMicroUsd: paper.settledMicroUsd + actualMicroUsd,
      firstMs: paper.firstMs,
      lastMs: nowMs,
    })
  }

  const throttle = readThrottle(values, res.account)
  if (throttle === null) return writes
  const after = cloneThrottle(throttle)
  let changed = false

  const slot = after.slots.find((s) => s.atMs === slotStart(atMs))
  if (slot !== undefined) {
    slot.microUsd = Math.max(0, slot.microUsd - res.microUsd) + actualMicroUsd
    changed = true
  }

  const today = indiaDay(nowMs)
  const resDay = indiaDayOf(atMs)
  if (after.day === today && resDay === today) {
    after.dayMicroUsd = Math.max(0, after.dayMicroUsd - res.microUsd) + actualMicroUsd
    changed = true
  }

  if (res.matterId !== null && after.day === resDay) {
    if (settleDayPlace(after, res.matterId, failed)) changed = true
  }

  if (changed) writes.set(throttleKey(res.account), after)
  return writes
}

/** C2: gives the reserve back in K8, the slot of res.atMs and the day of res.atMs (if still today); frees the
 *  day-draft place. No time means no writes. */
export function capsOnRelease(values: ReadonlyMap<string, unknown>, res: CapsResRef, nowMs: number): Map<string, unknown> {
  const writes = new Map<string, unknown>()
  if (res.paperId === undefined || res.atMs === undefined) return writes
  const paperId = res.paperId
  const atMs = res.atMs

  const paper = readPaperCost(values, res.account, paperId)
  if (paper !== null) {
    writes.set(paperCostKey(res.account, paperId), {
      reservedMicroUsd: Math.max(0, paper.reservedMicroUsd - res.microUsd),
      settledMicroUsd: paper.settledMicroUsd,
      firstMs: paper.firstMs,
      lastMs: nowMs,
    })
  }

  const throttle = readThrottle(values, res.account)
  if (throttle === null) return writes
  const after = cloneThrottle(throttle)
  let changed = false

  const slot = after.slots.find((s) => s.atMs === slotStart(atMs))
  if (slot !== undefined) {
    slot.microUsd = Math.max(0, slot.microUsd - res.microUsd)
    changed = true
  }

  const today = indiaDay(nowMs)
  const resDay = indiaDayOf(atMs)
  if (after.day === today && resDay === today) {
    after.dayMicroUsd = Math.max(0, after.dayMicroUsd - res.microUsd)
    changed = true
  }

  if (res.matterId !== null && after.day === resDay) {
    if (settleDayPlace(after, res.matterId, true)) changed = true
  }

  if (changed) writes.set(throttleKey(res.account), after)
  return writes
}

/** Admin reset-counter: before/after use of that counter; paper_dollars clears every paperCost of the account given. */
export function resetCounterWrites(values: ReadonlyMap<string, unknown>, account: AccountId,
  counter: import('@arzi/core/limits').ResetCounter, nowMs: number,
): { before: number; after: number; writes: Map<string, unknown> } {
  const writes = new Map<string, unknown>()
  if (counter === 'paper_dollars') {
    const prefix = `paperCost:${account}:`
    let before = 0
    for (const key of values.keys()) {
      if (!key.startsWith(prefix)) continue
      const paperId = key.slice(prefix.length)
      const paper = readPaperCost(values, account, paperId)
      if (paper === null) continue
      before += paper.reservedMicroUsd + paper.settledMicroUsd
      writes.set(key, {
        reservedMicroUsd: 0, settledMicroUsd: 0, firstMs: paper.firstMs, lastMs: paper.lastMs ?? nowMs,
      })
    }
    return { before, after: 0, writes }
  }

  const throttle = readThrottle(values, account)
  if (throttle === null) return { before: 0, after: 0, writes }
  const after = cloneThrottle(throttle)
  const today = indiaDay(nowMs)

  if (counter === 'hour_dollars') {
    const before = after.slots
      .filter((slot) => slot.atMs > nowMs - HOUR_MS)
      .reduce((sum, slot) => sum + slot.microUsd, 0)
    after.slots = []
    writes.set(throttleKey(account), after)
    return { before, after: 0, writes }
  }
  if (counter === 'day_dollars') {
    const before = after.day === today ? after.dayMicroUsd : 0
    after.dayMicroUsd = 0
    writes.set(throttleKey(account), after)
    return { before, after: 0, writes }
  }
  // day_drafts: dayDrafts is the true count (dayMarks stops at 1000 entries, L2).
  const before = after.day === today ? after.dayDrafts : 0
  after.dayDraftIds = []
  after.dayDrafts = 0
  after.dayMarks = {}
  writes.set(throttleKey(account), after)
  return { before, after: 0, writes }
}

/** paperCost keys that may be deleted by the sweep: nothing reserved and no claim, settle or release on the paper
 *  for more than 60 days (lastMs; a record of an older build without lastMs counts from its firstMs). Damaged
 *  paperCost records are left alone. */
export function sweepablePaperCostKeys(values: ReadonlyMap<string, unknown>, nowMs: number): string[] {
  const keys: string[] = []
  const prefix = 'paperCost:'
  for (const key of values.keys()) {
    if (!key.startsWith(prefix)) continue
    const rest = key.slice(prefix.length)
    const colon = rest.indexOf(':')
    if (colon <= 0 || colon === rest.length - 1) continue
    let paper: PaperCost | null
    try {
      paper = readPaperCost(values, rest.slice(0, colon), rest.slice(colon + 1))
    } catch {
      continue
    }
    if (paper === null || paper.reservedMicroUsd !== 0) continue
    if (nowMs - (paper.lastMs ?? paper.firstMs) > PAPER_COST_KEEP_MS) keys.push(key)
  }
  return keys.sort()
}
