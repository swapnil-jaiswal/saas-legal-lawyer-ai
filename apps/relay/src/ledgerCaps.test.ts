// PLAN3 piece B2: cap keys (ledgerCaps.ts). Pure tests: invented advocate, matter and paper ids, invented amounts.
import { describe, expect, it } from 'vitest'
import type { PeriodPlan } from '@arzi/core/period'
import {
  capsKeys,
  capsOnClaim,
  capsOnRelease,
  capsOnSettle,
  limitHitsKey,
  paperCostKey,
  readLimitHits,
  readPaperCost,
  readThrottle,
  resetCounterWrites,
  sweepablePaperCostKeys,
  throttleKey,
} from './ledgerCaps'
import type { CapsNeed, CapsPeriodState, CapsResRef, PaperCost, Throttle } from './ledgerCaps'

const A = 'sub-0001'
const B = 'sub-0002'
const T0 = Date.UTC(2030, 0, 15, 2, 0, 0) // 2030-01-15 07:30 IST
const MIN = 60_000
const HOUR = 3_600_000
const SLOT = 300_000
// 18:29:59.999Z is 23:59:59.999 IST on the 14th; 18:30Z is 00:00 IST on the 15th.
const IST_MIDNIGHT_MINUS_1 = Date.UTC(2030, 0, 14, 18, 29, 59, 999)
const IST_MIDNIGHT = Date.UTC(2030, 0, 14, 18, 30, 0)

const M = (n: number) => `3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e${String(n).padStart(2, '0')}`

const plan = (over: Partial<PeriodPlan> = {}): PeriodPlan => ({
  microUsd: 0, drafts: 0, days: 0, perDocumentMicroUsd: 0, perHourMicroUsd: 0, perDayMicroUsd: 0,
  draftsPerDay: 0, autoRenew: false, ...over,
})

const need = (over: Partial<CapsNeed> = {}): CapsNeed => ({
  maxMicroUsd: 100, matterId: M(1), paperId: M(1), ...over,
})
const res = (over: Partial<CapsResRef> = {}): CapsResRef => ({
  account: A, microUsd: 100, paperId: M(1), atMs: T0, matterId: M(1), ...over,
})
const throttle = (over: Partial<Throttle> = {}): Throttle => ({
  day: '2030-01-15', dayMicroUsd: 0, dayDrafts: 0, dayDraftIds: [], slots: [], ...over,
})
const paper = (over: Partial<PaperCost> = {}): PaperCost => ({
  reservedMicroUsd: 0, settledMicroUsd: 0, firstMs: T0, ...over,
})
const store = (entries: Record<string, unknown> = {}): Map<string, unknown> => new Map(Object.entries(entries))
const apply = (values: Map<string, unknown>, writes: Map<string, unknown>): Map<string, unknown> => {
  const next = new Map(values)
  for (const [key, value] of writes) next.set(key, value)
  return next
}
const DAY_MS = 86_400_000
const period = (over: Partial<CapsPeriodState> = {}): CapsPeriodState => ({
  startMs: T0, reservedMicroUsd: 0, settledMicroUsd: 0, drafts: 0, openMatters: [], draftIds: [], ...over,
})

describe('keys and readers', () => {
  it('names the three keys', () => {
    expect(paperCostKey(A, M(1))).toBe(`paperCost:${A}:${M(1)}`)
    expect(throttleKey(A)).toBe(`throttle:${A}`)
    expect(limitHitsKey(A)).toBe(`limitHits:${A}`)
    expect(capsKeys(A, M(1))).toEqual([paperCostKey(A, M(1)), throttleKey(A), limitHitsKey(A)])
  })

  it('a missing key reads as null or {} and a stored one reads back field for field', () => {
    expect(readPaperCost(store(), A, M(1))).toBeNull()
    expect(readThrottle(store(), A)).toBeNull()
    expect(readLimitHits(store(), A)).toEqual({})
    const p = paper({ reservedMicroUsd: 20, settledMicroUsd: 40 })
    expect(readPaperCost(store({ [paperCostKey(A, M(1))]: p }), A, M(1))).toEqual(p)
    // A record of an older build (no lastMs) still reads; a damaged lastMs throws.
    const oldPaper = { reservedMicroUsd: 20, settledMicroUsd: 40, firstMs: T0 }
    expect(readPaperCost(store({ [paperCostKey(A, M(1))]: oldPaper }), A, M(1))).toEqual(oldPaper)
    expect(readPaperCost(store({ [paperCostKey(A, M(1))]: paper({ lastMs: T0 + MIN }) }), A, M(1)))
      .toEqual(paper({ lastMs: T0 + MIN }))
    expect(() => readPaperCost(store({ [paperCostKey(A, M(1))]: paper({ lastMs: -1 }) }), A, M(1)))
      .toThrow(/unreadable/)
    const t = throttle({ dayMicroUsd: 60, dayDrafts: 1, dayDraftIds: [M(1)], slots: [{ atMs: T0, microUsd: 60 }] })
    expect(readThrottle(store({ [throttleKey(A)]: t }), A)).toEqual(t)
    const marked = throttle({
      dayMicroUsd: 60, dayDrafts: 1, dayDraftIds: [M(1)], slots: [{ atMs: T0, microUsd: 60 }],
      dayMarks: { [M(1)]: { running: 1, settled: false } },
    })
    expect(readThrottle(store({ [throttleKey(A)]: marked }), A)).toEqual(marked)
    const hits = { paper_dollars: { n: 2, lastMs: T0, dry: false } }
    expect(readLimitHits(store({ [limitHitsKey(A)]: hits }), A)).toEqual(hits)
  })

  it('a damaged paperCost or throttle throws naming its key', () => {
    const badPaper = (value: unknown) => () => readPaperCost(store({ [paperCostKey(A, M(1))]: value }), A, M(1))
    expect(badPaper([])).toThrow(`usage ledger storage is unreadable: ${paperCostKey(A, M(1))}`)
    expect(badPaper({ ...paper(), reservedMicroUsd: -1 })).toThrow(/unreadable/)
    expect(badPaper({ ...paper(), settledMicroUsd: 1.5 })).toThrow(/unreadable/)
    expect(badPaper({ ...paper(), surprise: 1 })).toThrow(/unreadable/)
    expect(badPaper({ reservedMicroUsd: 0, settledMicroUsd: 0 })).toThrow(/unreadable/)

    const badThrottle = (value: unknown) => () => readThrottle(store({ [throttleKey(A)]: value }), A)
    expect(badThrottle([])).toThrow(`usage ledger storage is unreadable: ${throttleKey(A)}`)
    expect(badThrottle({ ...throttle(), day: '15-01-2030' })).toThrow(/unreadable/)
    expect(badThrottle({ ...throttle(), dayMicroUsd: -1 })).toThrow(/unreadable/)
    expect(badThrottle({ ...throttle(), dayDraftIds: [M(1), 2] })).toThrow(/unreadable/)
    expect(badThrottle({ ...throttle(), slots: Array.from({ length: 13 }, (_, i) => ({ atMs: i * SLOT, microUsd: 1 })) }))
      .toThrow(/unreadable/)
    expect(badThrottle({ ...throttle(), slots: [{ atMs: T0 }] })).toThrow(/unreadable/)
    expect(badThrottle({ ...throttle(), dayMarks: { [M(1)]: { running: -1, settled: false } } })).toThrow(/unreadable/)
    expect(badThrottle({ ...throttle(), dayMarks: { [M(1)]: { running: 1, settled: 'yes' } } })).toThrow(/unreadable/)
    expect(badThrottle({ ...throttle(), dayMarks: { [M(1)]: { running: 1 } } })).toThrow(/unreadable/)
    expect(badThrottle({ ...throttle(), dayMarks: 'x' })).toThrow(/unreadable/)
    expect(badThrottle({ ...throttle(), surprise: 1 })).toThrow(/unreadable/)
    // Up to 1000 ids are kept (the highest allowed draftsPerDay); 1001 is damaged.
    const ids = (n: number) => Array.from({ length: n }, (_, i) => M(i + 1))
    expect(readThrottle(store({ [throttleKey(A)]: throttle({ dayDrafts: 1000, dayDraftIds: ids(1000) }) }), A)
      ?.dayDraftIds).toHaveLength(1000)
    expect(badThrottle({ ...throttle(), dayDrafts: 1001, dayDraftIds: ids(1001) })).toThrow(/unreadable/)
  })

  it('a damaged limitHits reads as {}', () => {
    expect(readLimitHits(store({ [limitHitsKey(A)]: 'damaged' }), A)).toEqual({})
    expect(readLimitHits(store({ [limitHitsKey(A)]: [] }), A)).toEqual({})
    expect(readLimitHits(store({ [limitHitsKey(A)]: { paper_dollars: { n: -1, lastMs: T0, dry: false } } }), A))
      .toEqual({})
    expect(readLimitHits(store({ [limitHitsKey(A)]: { not_a_limit: { n: 1, lastMs: T0, dry: false } } }), A))
      .toEqual({})
  })
})

describe('capsOnClaim', () => {
  it('reserves the max in paperCost, the five-minute slot and the IST day', () => {
    const at = T0 + 60_000
    const { stop, writes } = capsOnClaim(store(), A, need({ maxMicroUsd: 120 }), plan(), 'off', null, at)
    expect(stop).toBeNull()
    expect(writes.get(paperCostKey(A, M(1)))).toEqual({
      reservedMicroUsd: 120, settledMicroUsd: 0, firstMs: at, lastMs: at,
    })
    expect(writes.get(throttleKey(A))).toEqual({
      day: '2030-01-15', dayMicroUsd: 120, dayDrafts: 1, dayDraftIds: [M(1)],
      slots: [{ atMs: T0, microUsd: 120 }],
      dayMarks: { [M(1)]: { running: 1, settled: false } },
    })
  })

  it('adds a matter to dayDraftIds once and keeps the first timestamp of a paper', () => {
    const first = capsOnClaim(store(), A, need({ maxMicroUsd: 50 }), plan(), 'off', null, T0)
    const values = store({ ...Object.fromEntries(first.writes) })
    const second = capsOnClaim(values, A, need({ maxMicroUsd: 30 }), plan(), 'off', null, T0 + 60_000)
    const p = second.writes.get(paperCostKey(A, M(1))) as PaperCost
    expect(p).toEqual({ reservedMicroUsd: 80, settledMicroUsd: 0, firstMs: T0, lastMs: T0 + 60_000 })
    const t = second.writes.get(throttleKey(A)) as Throttle
    expect(t.dayDraftIds).toEqual([M(1)])
    expect(t.dayDrafts).toBe(1)
    expect(t.dayMarks).toEqual({ [M(1)]: { running: 2, settled: false } })
    expect(t.slots).toEqual([{ atMs: T0, microUsd: 80 }])
  })

  it('a 13th slot drops the oldest', () => {
    const slots = Array.from({ length: 12 }, (_, i) => ({ atMs: T0 + i * SLOT, microUsd: 10 }))
    const values = store({ [throttleKey(A)]: throttle({ dayMicroUsd: 120, slots }) })
    const at = T0 + 12 * SLOT
    const { writes } = capsOnClaim(values, A, need({ maxMicroUsd: 20, matterId: null }), plan(), 'off', null, at)
    const t = writes.get(throttleKey(A)) as Throttle
    expect(t.slots).toHaveLength(12)
    expect(t.slots[0]).toEqual({ atMs: T0 + SLOT, microUsd: 10 })
    expect(t.slots[11]).toEqual({ atMs: at, microUsd: 20 })
    expect(t.dayMicroUsd).toBe(140)
  })

  it('rolls the day at IST midnight (18:29:59.999Z vs 18:30Z)', () => {
    const before = capsOnClaim(store(), A, need({ maxMicroUsd: 40 }), plan(), 'off', null, IST_MIDNIGHT_MINUS_1)
    expect((before.writes.get(throttleKey(A)) as Throttle).day).toBe('2030-01-14')
    const values = store({ ...Object.fromEntries(before.writes) })
    const after = capsOnClaim(values, A, need({ maxMicroUsd: 60, matterId: M(2), paperId: M(2) }), plan(), 'off', null,
      IST_MIDNIGHT)
    const t = after.writes.get(throttleKey(A)) as Throttle
    expect(t.day).toBe('2030-01-15')
    expect(t.dayMicroUsd).toBe(60)
    expect(t.dayDrafts).toBe(1)
    expect(t.dayDraftIds).toEqual([M(2)])
    expect(t.dayMarks).toEqual({ [M(2)]: { running: 1, settled: false } })
    // The rolling hour keeps the previous day's slot across midnight.
    expect(t.slots).toEqual([
      { atMs: Math.floor(IST_MIDNIGHT_MINUS_1 / SLOT) * SLOT, microUsd: 40 },
      { atMs: IST_MIDNIGHT, microUsd: 60 },
    ])
  })

  it('a refused claim writes only limitHits and counts the hit', () => {
    const values = store({ [paperCostKey(A, M(1))]: paper({ reservedMicroUsd: 450 }) })
    const p = plan({ perDocumentMicroUsd: 500 })
    const out = capsOnClaim(values, A, need({ maxMicroUsd: 100 }), p, 'on', null, T0)
    expect(out.stop).toEqual({ limit: 'paper_dollars', untilMs: null })
    expect([...out.writes.keys()]).toEqual([limitHitsKey(A)])
    expect(out.writes.get(limitHitsKey(A))).toEqual({ paper_dollars: { n: 1, lastMs: T0, dry: false } })

    const after = store({ ...Object.fromEntries(values), ...Object.fromEntries(out.writes) })
    const again = capsOnClaim(after, A, need({ maxMicroUsd: 100 }), p, 'on', null, T0 + MIN)
    expect(again.writes.get(limitHitsKey(A))).toEqual({ paper_dollars: { n: 2, lastMs: T0 + MIN, dry: false } })
  })

  it('under rule off a would-be stop never refuses and is recorded dry', () => {
    const values = store({ [paperCostKey(A, M(1))]: paper({ reservedMicroUsd: 450 }) })
    const p = plan({ perDocumentMicroUsd: 500 })
    const out = capsOnClaim(values, A, need({ maxMicroUsd: 100 }), p, 'off', null, T0)
    expect(out.stop).toBeNull()
    expect([...out.writes.keys()].sort()).toEqual([limitHitsKey(A), paperCostKey(A, M(1)), throttleKey(A)].sort())
    expect(out.writes.get(limitHitsKey(A))).toEqual({ paper_dollars: { n: 1, lastMs: T0, dry: true } })
    expect((out.writes.get(paperCostKey(A, M(1))) as PaperCost).reservedMicroUsd).toBe(550)
  })

  it('under rule off a claim inside every limit writes no limitHits at all', () => {
    const out = capsOnClaim(store(), A, need(), plan({ perDocumentMicroUsd: 500 }), 'off', null, T0)
    expect(out.stop).toBeNull()
    expect(out.writes.has(limitHitsKey(A))).toBe(false)
  })

  it('reads the period part for period limits and the hour and day limits', () => {
    const p = plan({ perHourMicroUsd: 500 })
    const values = store({ [throttleKey(A)]: throttle({ slots: [{ atMs: T0, microUsd: 400 }] }) })
    const hour = capsOnClaim(values, A, need({ maxMicroUsd: 200 }), p, 'on', null, T0 + MIN)
    expect(hour.stop).toEqual({ limit: 'hour_dollars', untilMs: T0 + HOUR })
    expect([...hour.writes.keys()]).toEqual([limitHitsKey(A)])

    const withPeriod = capsOnClaim(store(), A, need({ matterId: M(5), maxMicroUsd: 10 }), plan({ microUsd: 100 }), 'on',
      period({ settledMicroUsd: 95 }), T0)
    expect(withPeriod.stop).toEqual({ limit: 'period_dollars', untilMs: null })
  })

  it('refuses on a damaged paperCost or throttle', () => {
    const badPaper = store({ [paperCostKey(A, M(1))]: { reservedMicroUsd: 'x' } })
    expect(() => capsOnClaim(badPaper, A, need(), plan(), 'on', null, T0)).toThrow(/unreadable/)
    const badThrottle = store({ [throttleKey(A)]: { ...throttle(), slots: 'x' } })
    expect(() => capsOnClaim(badThrottle, A, need(), plan(), 'on', null, T0)).toThrow(/unreadable/)
  })
})

describe('capsOnSettle and capsOnRelease', () => {
  const base = () => store({
    [paperCostKey(A, M(1))]: paper({ reservedMicroUsd: 120 }),
    [throttleKey(A)]: throttle({
      dayMicroUsd: 120, dayDrafts: 1, dayDraftIds: [M(1)], slots: [{ atMs: T0, microUsd: 120 }],
      dayMarks: { [M(1)]: { running: 1, settled: false } },
    }),
  })

  it('settle replaces the reserve by the actual in the paper, its slot and the day', () => {
    const writes = capsOnSettle(base(), res({ microUsd: 120 }), 80, false, T0 + MIN)
    expect(writes.get(paperCostKey(A, M(1)))).toEqual({
      reservedMicroUsd: 0, settledMicroUsd: 80, firstMs: T0, lastMs: T0 + MIN,
    })
    const t = writes.get(throttleKey(A)) as Throttle
    expect(t.slots).toEqual([{ atMs: T0, microUsd: 80 }])
    expect(t.dayMicroUsd).toBe(80)
    expect(t.dayDraftIds).toEqual([M(1)])
    expect(t.dayDrafts).toBe(1)
    expect(t.dayMarks).toEqual({ [M(1)]: { running: 0, settled: true } })
  })

  it('a failed settle keeps the money and frees the day-draft place of a call that never settled', () => {
    const writes = capsOnSettle(base(), res({ microUsd: 120 }), 80, true, T0 + MIN)
    expect(writes.get(paperCostKey(A, M(1)))).toEqual({
      reservedMicroUsd: 0, settledMicroUsd: 80, firstMs: T0, lastMs: T0 + MIN,
    })
    const t = writes.get(throttleKey(A)) as Throttle
    expect(t.dayMicroUsd).toBe(80)
    expect(t.dayDraftIds).toEqual([])
    expect(t.dayDrafts).toBe(0)
    expect(t.dayMarks).toEqual({})
  })

  it('a settle of yesterday\'s call does not touch today\'s day counters', () => {
    const yesterday = IST_MIDNIGHT_MINUS_1 - 10 * MIN // 23:40 IST on the 14th
    const values = store({
      [paperCostKey(A, M(1))]: paper({ reservedMicroUsd: 100 }),
      [throttleKey(A)]: throttle({
        day: '2030-01-15', dayMicroUsd: 300, dayDrafts: 1, dayDraftIds: [M(9)],
        slots: [{ atMs: Math.floor(yesterday / SLOT) * SLOT, microUsd: 100 }, { atMs: IST_MIDNIGHT, microUsd: 300 }],
      }),
    })
    const writes = capsOnSettle(values, res({ microUsd: 100, atMs: yesterday }), 70, false, IST_MIDNIGHT + MIN)
    expect(writes.get(paperCostKey(A, M(1)))).toEqual({
      reservedMicroUsd: 0, settledMicroUsd: 70, firstMs: T0, lastMs: IST_MIDNIGHT + MIN,
    })
    const t = writes.get(throttleKey(A)) as Throttle
    expect(t.dayMicroUsd).toBe(300) // today untouched
    expect(t.dayMicroUsd).not.toBe(270)
    // The slot of yesterday's atMs still holds the call and is updated.
    expect(t.slots[0]).toEqual({ atMs: Math.floor(yesterday / SLOT) * SLOT, microUsd: 70 })
    expect(t.slots[1]).toEqual({ atMs: IST_MIDNIGHT, microUsd: 300 })
  })

  it('an old reservation without paperId or atMs writes nothing', () => {
    const values = base()
    expect(capsOnSettle(values, { account: A, microUsd: 120, matterId: M(1) }, 80, false, T0).size).toBe(0)
    expect(capsOnSettle(values, res({ atMs: undefined }), 80, false, T0).size).toBe(0)
    expect(capsOnRelease(values, { account: A, microUsd: 120, matterId: M(1) }, T0).size).toBe(0)
    expect(capsOnRelease(values, res({ paperId: undefined }), T0).size).toBe(0)
  })

  it('release gives the reserve back in the paper, its slot and the day, and frees the day-draft place', () => {
    const writes = capsOnRelease(base(), res({ microUsd: 120 }), T0 + MIN)
    expect(writes.get(paperCostKey(A, M(1)))).toEqual({
      reservedMicroUsd: 0, settledMicroUsd: 0, firstMs: T0, lastMs: T0 + MIN,
    })
    const t = writes.get(throttleKey(A)) as Throttle
    expect(t.slots).toEqual([{ atMs: T0, microUsd: 0 }])
    expect(t.dayMicroUsd).toBe(0)
    expect(t.dayDraftIds).toEqual([])
    expect(t.dayDrafts).toBe(0)
    expect(t.dayMarks).toEqual({})
  })

  it('a settle whose slot or paper is gone touches only what is stored', () => {
    const values = store({
      [throttleKey(A)]: throttle({ day: '2030-01-15', dayMicroUsd: 50, slots: [{ atMs: T0 + 3 * SLOT, microUsd: 50 }] }),
    })
    const writes = capsOnSettle(values, res({ microUsd: 40 }), 30, false, T0 + MIN)
    expect(writes.has(paperCostKey(A, M(1)))).toBe(false)
    const t = writes.get(throttleKey(A)) as Throttle
    expect(t.dayMicroUsd).toBe(40)
    expect(t.slots).toEqual([{ atMs: T0 + 3 * SLOT, microUsd: 50 }])
  })
})

describe('resetCounterWrites', () => {
  it('hour clears the slots and reports the used hour', () => {
    const values = store({
      [throttleKey(A)]: throttle({
        dayMicroUsd: 400,
        slots: [{ atMs: T0 - 2 * HOUR, microUsd: 100 }, { atMs: T0, microUsd: 150 }],
      }),
    })
    const out = resetCounterWrites(values, A, 'hour_dollars', T0 + MIN)
    expect(out.before).toBe(150) // only the slot inside the last hour counts
    expect(out.after).toBe(0)
    const t = out.writes.get(throttleKey(A)) as Throttle
    expect(t.slots).toEqual([])
    expect(t.dayMicroUsd).toBe(400)
  })

  it('day zeroes the day money and day_drafts clears the day draft ids', () => {
    const values = store({
      [throttleKey(A)]: throttle({ dayMicroUsd: 400, dayDrafts: 2, dayDraftIds: [M(1), M(2)], slots: [{ atMs: T0, microUsd: 40 }] }),
    })
    const day = resetCounterWrites(values, A, 'day_dollars', T0)
    expect(day.before).toBe(400)
    expect(day.after).toBe(0)
    const afterDay = day.writes.get(throttleKey(A)) as Throttle
    expect(afterDay.dayMicroUsd).toBe(0)
    expect(afterDay.dayDraftIds).toEqual([M(1), M(2)])
    expect(afterDay.slots).toEqual([{ atMs: T0, microUsd: 40 }])

    const drafts = resetCounterWrites(values, A, 'day_drafts', T0)
    expect(drafts.before).toBe(2)
    expect(drafts.after).toBe(0)
    const afterDrafts = drafts.writes.get(throttleKey(A)) as Throttle
    expect(afterDrafts.dayDraftIds).toEqual([])
    expect(afterDrafts.dayDrafts).toBe(0)
    expect(afterDrafts.dayMicroUsd).toBe(400)
  })

  it('paper_dollars clears every paperCost of that account only', () => {
    const values = store({
      [paperCostKey(A, M(1))]: paper({ reservedMicroUsd: 100, settledMicroUsd: 200, firstMs: T0 }),
      [paperCostKey(A, M(2))]: paper({ reservedMicroUsd: 10, settledMicroUsd: 20, firstMs: T0 + MIN }),
      [paperCostKey(B, M(1))]: paper({ reservedMicroUsd: 500, settledMicroUsd: 0 }),
    })
    const out = resetCounterWrites(values, A, 'paper_dollars', T0)
    expect(out.before).toBe(330)
    expect(out.after).toBe(0)
    expect([...out.writes.keys()].sort()).toEqual([paperCostKey(A, M(1)), paperCostKey(A, M(2))].sort())
    expect(out.writes.get(paperCostKey(A, M(1)))).toEqual({
      reservedMicroUsd: 0, settledMicroUsd: 0, firstMs: T0, lastMs: T0,
    })
    expect(out.writes.get(paperCostKey(A, M(2)))).toEqual({
      reservedMicroUsd: 0, settledMicroUsd: 0, firstMs: T0 + MIN, lastMs: T0,
    })
  })

  it('a missing throttle or a damaged paperCost is handled', () => {
    expect(resetCounterWrites(store(), A, 'day_dollars', T0)).toEqual({ before: 0, after: 0, writes: new Map() })
    expect(resetCounterWrites(store(), A, 'paper_dollars', T0)).toEqual({ before: 0, after: 0, writes: new Map() })
    const damaged = store({ [paperCostKey(A, M(1))]: { reservedMicroUsd: -1 } })
    expect(() => resetCounterWrites(damaged, A, 'paper_dollars', T0)).toThrow(/unreadable/)
  })

  it('day_drafts clears the marks too, and counts the matter above the id and mark limit', () => {
    const ids = Array.from({ length: 1000 }, (_, i) => `m-${i + 1}`)
    const values = store({
      [throttleKey(A)]: throttle({
        dayDrafts: 1002, dayDraftIds: ids,
        dayMarks: Object.fromEntries(ids.map((id) => [id, { running: 0, settled: true }])),
      }),
    })
    const out = resetCounterWrites(values, A, 'day_drafts', T0)
    expect(out.before).toBe(1002)
    const t = out.writes.get(throttleKey(A)) as Throttle
    expect(t.dayDrafts).toBe(0)
    expect(t.dayDraftIds).toEqual([])
    expect(t.dayMarks).toEqual({})
  })
})

describe('finding 2: a counted draft of the day stays counted', () => {
  const T0900 = T0 + 90 * MIN      // 09:00 IST
  const T0910 = T0 + 100 * MIN     // 09:10 IST
  const T0915 = T0 + 105 * MIN     // 09:15 IST
  const T0920 = T0 + 110 * MIN     // 09:20 IST
  const T0930 = T0 + 120 * MIN     // 09:30 IST
  const p2 = plan({ draftsPerDay: 2 })
  const claim = (values: Map<string, unknown>, matterId: string, atMs: number, p: PeriodPlan, rule: 'on' | 'off' = 'on') =>
    capsOnClaim(values, A, need({ matterId, paperId: matterId, maxMicroUsd: 100 }), p, rule, null, atMs)
  const failedSettle = (values: Map<string, unknown>, matterId: string, atMs: number, failed: boolean) =>
    capsOnSettle(values, res({ matterId, paperId: matterId, microUsd: 100, atMs }), 80, failed, atMs + MIN)

  it('a repeat call on M1 that fails keeps M1 counted; M3 is refused against draftsPerDay 2', () => {
    let values = store()
    // 09:00 draft M1 answers.
    let out = claim(values, M(1), T0900, p2)
    expect(out.stop).toBeNull()
    values = apply(values, out.writes)
    values = apply(values, failedSettle(values, M(1), T0900, false))
    let t = readThrottle(values, A) as Throttle
    expect(t.dayDraftIds).toEqual([M(1)])
    expect(t.dayDrafts).toBe(1)
    expect(t.dayMarks).toEqual({ [M(1)]: { running: 0, settled: true } })
    // 09:10 a revision call on M1 fails: the money is kept, M1 stays counted.
    out = claim(values, M(1), T0910, p2)
    expect(out.stop).toBeNull()
    values = apply(values, out.writes)
    values = apply(values, failedSettle(values, M(1), T0910, true))
    t = readThrottle(values, A) as Throttle
    expect(t.dayDraftIds).toEqual([M(1)])
    expect(t.dayDrafts).toBe(1)
    expect(t.dayMarks).toEqual({ [M(1)]: { running: 0, settled: true } })
    // 09:20 M2 is allowed.
    out = claim(values, M(2), T0920, p2)
    expect(out.stop).toBeNull()
    values = apply(values, out.writes)
    t = readThrottle(values, A) as Throttle
    expect(t.dayDraftIds).toEqual([M(1), M(2)])
    expect(t.dayDrafts).toBe(2)
    // 09:30 M3 is refused with day_drafts; only limitHits is written.
    out = claim(values, M(3), T0930, p2)
    expect(out.stop).toEqual({ limit: 'day_drafts', untilMs: Date.UTC(2030, 0, 15, 18, 30, 0) })
    expect([...out.writes.keys()]).toEqual([limitHitsKey(A)])
    // A later repeat call on M1 is not charged a second day-draft and is allowed.
    out = claim(values, M(1), T0930, p2)
    expect(out.stop).toBeNull()
    t = out.writes.get(throttleKey(A)) as Throttle
    expect(t.dayDrafts).toBe(2)
    expect(t.dayDraftIds).toEqual([M(1), M(2)])
  })

  it('a repeat call on M1 that is released keeps M1 counted; M2 and M3 fill the cap of 2', () => {
    let values = store()
    let out = claim(values, M(1), T0900, p2)
    values = apply(values, out.writes)
    values = apply(values, failedSettle(values, M(1), T0900, false))
    // 09:10 a revision call on M1 is released.
    out = claim(values, M(1), T0910, p2)
    expect(out.stop).toBeNull()
    values = apply(values, out.writes)
    values = apply(values, capsOnRelease(values, res({ matterId: M(1), paperId: M(1), microUsd: 100, atMs: T0910 }), T0910 + MIN))
    const t = readThrottle(values, A) as Throttle
    expect(t.dayDraftIds).toEqual([M(1)])
    expect(t.dayDrafts).toBe(1)
    expect(t.dayMarks).toEqual({ [M(1)]: { running: 0, settled: true } })
    out = claim(values, M(2), T0920, p2)
    expect(out.stop).toBeNull()
    values = apply(values, out.writes)
    out = claim(values, M(3), T0930, p2)
    expect(out.stop?.limit).toBe('day_drafts')
    expect([...out.writes.keys()]).toEqual([limitHitsKey(A)])
  })

  it('a matter gives its place back only when all its calls today failed or were released', () => {
    const p1 = plan({ draftsPerDay: 1 })
    let values = store()
    // Two calls on M1 still running: one fails and M1 keeps its place, so M2 is refused.
    const first = claim(values, M(1), T0900, p1)
    expect(first.stop).toBeNull()
    values = apply(values, first.writes)
    const second = claim(values, M(1), T0910, p1)
    expect(second.stop).toBeNull()
    values = apply(values, second.writes)
    values = apply(values, failedSettle(values, M(1), T0900, true))
    let t = readThrottle(values, A) as Throttle
    expect(t.dayDrafts).toBe(1)
    expect(t.dayDraftIds).toEqual([M(1)])
    expect(t.dayMarks).toEqual({ [M(1)]: { running: 1, settled: false } })
    expect(claim(values, M(2), T0920, p1).stop?.limit).toBe('day_drafts')
    // The second call is released: now every call failed or was released, so M1 gives its place back.
    values = apply(values, capsOnRelease(values, res({ matterId: M(1), paperId: M(1), microUsd: 100, atMs: T0910 }), T0915))
    t = readThrottle(values, A) as Throttle
    expect(t.dayDrafts).toBe(0)
    expect(t.dayDraftIds).toEqual([])
    expect(t.dayMarks).toEqual({})
    const next = claim(values, M(2), T0920, p1)
    expect(next.stop).toBeNull()
    expect((next.writes.get(throttleKey(A)) as Throttle).dayDrafts).toBe(1)
  })
})

describe('finding 3: day-draft ids up to 1000 and the count above it', () => {
  const day = (ids: string[], marks: Record<string, { running: number; settled: boolean }>, dayDrafts: number) =>
    throttle({ dayDrafts, dayDraftIds: ids.slice(0, 1000), dayMarks: marks })
  const allSettled = (ids: string[]) =>
    Object.fromEntries(ids.map((id) => [id, { running: 0, settled: true }]))

  it('draftsPerDay 300: matter 201 is stored and counted; matter 301 is refused', () => {
    const p = plan({ draftsPerDay: 300 })
    let values = store()
    for (let n = 1; n <= 300; n++) {
      const out = capsOnClaim(values, A, need({ matterId: `m-${n}`, paperId: `p-${n}`, maxMicroUsd: 10 }), p, 'on', null,
        T0 + n * 1000)
      expect(out.stop).toBeNull()
      values = apply(values, out.writes)
      if (n === 199 || n === 200 || n === 201 || n === 300) {
        const t = readThrottle(values, A) as Throttle
        expect(t.dayDraftIds).toHaveLength(n)
        expect(t.dayDrafts).toBe(n)
        expect(t.dayDraftIds[n - 1]).toBe(`m-${n}`)
      }
    }
    const refused = capsOnClaim(values, A, need({ matterId: 'm-301', paperId: 'p-301', maxMicroUsd: 10 }), p, 'on',
      null, T0 + 300 * 1000)
    expect(refused.stop?.limit).toBe('day_drafts')
    expect([...refused.writes.keys()]).toEqual([limitHitsKey(A)])
  })

  it('draftsPerDay 1000 keeps the 1000th id and refuses the 1001st matter', () => {
    const p = plan({ draftsPerDay: 1000 })
    const ids999 = Array.from({ length: 999 }, (_, i) => `m-${i + 1}`)
    let values = store({ [throttleKey(A)]: day(ids999, allSettled(ids999), 999) })
    const out = capsOnClaim(values, A, need({ matterId: 'm-1000', paperId: 'p-1000', maxMicroUsd: 10 }), p, 'on',
      null, T0 + MIN)
    expect(out.stop).toBeNull()
    const t = out.writes.get(throttleKey(A)) as Throttle
    expect(t.dayDraftIds).toHaveLength(1000)
    expect(t.dayDraftIds[999]).toBe('m-1000')
    expect(t.dayDrafts).toBe(1000)
    values = apply(values, out.writes)
    const refused = capsOnClaim(values, A, need({ matterId: 'm-1001', paperId: 'p-1001', maxMicroUsd: 10 }), p, 'on',
      null, T0 + 2 * MIN)
    expect(refused.stop?.limit).toBe('day_drafts')
    expect([...refused.writes.keys()]).toEqual([limitHitsKey(A)])
  })

  it('L2: above 1000 counted matters dayMarks stops at 1000 like dayDraftIds (the count still rises)', () => {
    const ids = Array.from({ length: 1000 }, (_, i) => `m-${i + 1}`)
    let values = store({ [throttleKey(A)]: day(ids, allSettled(ids), 1000) })
    // No day limit: matter 1001 is allowed and counted (1001) but neither its id nor its mark is stored.
    let out = capsOnClaim(values, A, need({ matterId: 'm-1001', paperId: 'p-1001', maxMicroUsd: 10 }), plan(), 'on',
      null, T0 + MIN)
    expect(out.stop).toBeNull()
    const t = out.writes.get(throttleKey(A)) as Throttle
    expect(t.dayDrafts).toBe(1001)
    expect(t.dayDraftIds).toHaveLength(1000)
    expect(Object.keys(t.dayMarks ?? {})).toHaveLength(1000)
    expect(t.dayMarks?.['m-1001']).toBeUndefined()
    values = apply(values, out.writes)
    values = apply(values, capsOnSettle(values, res({ matterId: 'm-1001', paperId: 'p-1001', microUsd: 10, atMs: T0 + MIN }),
      10, false, T0 + 2 * MIN))
    expect((readThrottle(values, A) as Throttle).dayDrafts).toBe(1001)
    // Above the bound there is no mark to know the matter again: a repeat counts as new, and a failed settle
    // does not give a place back.
    out = capsOnClaim(values, A, need({ matterId: 'm-1001', paperId: 'p-1001', maxMicroUsd: 10 }), plan(), 'on',
      null, T0 + 3 * MIN)
    expect(out.stop).toBeNull()
    expect((out.writes.get(throttleKey(A)) as Throttle).dayDrafts).toBe(1002)
    values = apply(values, out.writes)
    values = apply(values, capsOnSettle(values, res({ matterId: 'm-1001', paperId: 'p-1001', microUsd: 10, atMs: T0 + 3 * MIN }),
      10, true, T0 + 4 * MIN))
    expect((readThrottle(values, A) as Throttle).dayDrafts).toBe(1002)
    // Matter 1002 raises the count to 1003.
    out = capsOnClaim(values, A, need({ matterId: 'm-1002', paperId: 'p-1002', maxMicroUsd: 10 }), plan(), 'on',
      null, T0 + 5 * MIN)
    expect(out.stop).toBeNull()
    expect((out.writes.get(throttleKey(A)) as Throttle).dayDrafts).toBe(1003)
    values = apply(values, out.writes)
    // With draftsPerDay 1000 both 1003 and 1002 are new to the kept list, so both are refused.
    const p = plan({ draftsPerDay: 1000 })
    const fresh = capsOnClaim(values, A, need({ matterId: 'm-1003', paperId: 'p-1003', maxMicroUsd: 10 }), p, 'on',
      null, T0 + 6 * MIN)
    expect(fresh.stop?.limit).toBe('day_drafts')
    const repeat = capsOnClaim(values, A, need({ matterId: 'm-1001', paperId: 'p-1001', maxMicroUsd: 10 }), p, 'on',
      null, T0 + 7 * MIN)
    expect(repeat.stop?.limit).toBe('day_drafts')
  })

  it('L2: readThrottle refuses a throttle holding more than 1000 dayMarks', () => {
    const ids = Array.from({ length: 1001 }, (_, i) => `m-${i + 1}`)
    const marks = Object.fromEntries(ids.map((id) => [id, { running: 0, settled: true }]))
    const bad = store({ [throttleKey(A)]: throttle({ dayDrafts: 1001, dayDraftIds: ids.slice(0, 1000), dayMarks: marks }) })
    expect(() => readThrottle(bad, A)).toThrow(/unreadable/)
  })

  it('L2: 1500 new matters in one IST day keep dayMarks at 1000 and the stored value under 128 KiB', () => {
    let values = store()
    for (let n = 1; n <= 1500; n++) {
      const out = capsOnClaim(values, A, need({ matterId: `m-${n}`, paperId: `p-${n}`, maxMicroUsd: 1 }), plan(), 'off',
        null, T0 + n)
      values = apply(values, out.writes)
    }
    const t = readThrottle(values, A) as Throttle
    expect(t.dayDrafts).toBe(1500)
    expect(Object.keys(t.dayMarks ?? {})).toHaveLength(1000)
    expect(t.dayDraftIds).toHaveLength(1000)
    expect(JSON.stringify(t).length).toBeLessThan(128 * 1024)
  })
})

describe('sweepablePaperCostKeys', () => {
  it('names only paperCost keys with nothing reserved and lastMs older than 60 days', () => {
    const now = T0 + 200 * DAY_MS
    const values = store({
      [paperCostKey(A, M(1))]: paper({ lastMs: now - 61 * DAY_MS }),
      [paperCostKey(A, M(2))]: paper({ lastMs: now - 60 * DAY_MS }),
      [paperCostKey(A, M(3))]: paper({ lastMs: now - 59 * DAY_MS }),
      [paperCostKey(A, M(4))]: paper({ lastMs: now - 90 * DAY_MS, reservedMicroUsd: 1 }),
      [paperCostKey(A, M(5))]: { reservedMicroUsd: 0, settledMicroUsd: 30, firstMs: now - 70 * DAY_MS },
      [paperCostKey(A, M(6))]: { reservedMicroUsd: -1 },
      [paperCostKey(B, M(1))]: paper({ lastMs: now - 61 * DAY_MS, reservedMicroUsd: 5, settledMicroUsd: 10 }),
      [throttleKey(A)]: throttle({ day: '2030-01-15' }),
    })
    expect(sweepablePaperCostKeys(values, now)).toEqual([paperCostKey(A, M(1)), paperCostKey(A, M(5))].sort())
  })

  it('one millisecond past 60 days is swept; exactly 60 days is kept', () => {
    const now = T0 + 200 * DAY_MS
    const values = store({
      [paperCostKey(A, M(1))]: paper({ lastMs: now - 60 * DAY_MS - 1 }),
      [paperCostKey(A, M(2))]: paper({ lastMs: now - 60 * DAY_MS }),
    })
    expect(sweepablePaperCostKeys(values, now)).toEqual([paperCostKey(A, M(1))])
  })

  it('claim, settle and release each move the lastMs of the paper', () => {
    const first = capsOnClaim(store(), A, need({ maxMicroUsd: 50 }), plan(), 'off', null, T0)
    const afterClaim = first.writes.get(paperCostKey(A, M(1))) as PaperCost
    expect(afterClaim.lastMs).toBe(T0)
    const claimed = apply(store(), first.writes)
    const settled = capsOnSettle(claimed, res({ microUsd: 50, atMs: T0, matterId: M(1) }), 40, false, T0 + 10 * MIN)
    expect(settled.get(paperCostKey(A, M(1)))).toEqual({
      reservedMicroUsd: 0, settledMicroUsd: 40, firstMs: T0, lastMs: T0 + 10 * MIN,
    })
    const second = capsOnClaim(apply(claimed, settled), A, need({ maxMicroUsd: 30 }), plan(), 'off', null,
      T0 + 120 * DAY_MS)
    expect((second.writes.get(paperCostKey(A, M(1))) as PaperCost).lastMs).toBe(T0 + 120 * DAY_MS)
    const third = capsOnRelease(apply(claimed, second.writes), res({ microUsd: 30, atMs: T0 + 120 * DAY_MS }),
      T0 + 121 * DAY_MS)
    expect((third.get(paperCostKey(A, M(1))) as PaperCost).lastMs).toBe(T0 + 121 * DAY_MS)
  })
})
