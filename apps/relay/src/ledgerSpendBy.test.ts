// PLAN3 piece A2: the monthly per-advocate money, the month's split by paper and IST day, and days used.
// Pure tests with invented accounts, papers and amounts only.
import { describe, expect, it } from 'vitest'
import {
  SPEND_SPLIT_DAYS_MAX, daysUsedKey, markDayUsed, readDaysUsed, readSpendBy, readSpendSplit, spendByKey, spendOnClaim,
  spendOnRelease, spendOnSettle, spendSplitKey,
} from './ledgerSpendBy'

const A = 'sub-0001'
const B = 'sub-0002'
const JAN = '2030-01'
const IST_OFFSET = 330 * 60_000

/** An instant at an IST date and time. */
const ist = (y: number, m: number, d: number, h = 12, min = 0): number =>
  Date.UTC(y, m - 1, d, h, min) - IST_OFFSET

/** Applies a writes map to a copy of a store, as the Durable Object does before the next op. */
const run = (values: ReadonlyMap<string, unknown>, writes: Map<string, unknown>): Map<string, unknown> => {
  const next = new Map(values)
  for (const [key, value] of writes) next.set(key, value)
  return next
}

const claim = (values: ReadonlyMap<string, unknown>, paper: string, max: number): Map<string, unknown> =>
  spendOnClaim(values, A, JAN, paper, max)
const settle = (values: ReadonlyMap<string, unknown>, paper: string, reserved: number, actual: number,
  nowMs: number): Map<string, unknown> => spendOnSettle(values, A, JAN, paper, reserved, actual, nowMs)

describe('keys and empty readers', () => {
  it('key names are the contract', () => {
    expect(spendByKey(JAN, A)).toBe(`spendBy:${JAN}:${A}`)
    expect(spendSplitKey(JAN)).toBe(`spendSplit:${JAN}`)
    expect(daysUsedKey(JAN, A)).toBe(`daysUsed:${JAN}:${A}`)
  })

  it('missing keys read as zero / null / empty, per account and month', () => {
    const empty = new Map<string, unknown>()
    expect(readSpendBy(empty, JAN, A)).toEqual({ microUsd: 0, settledMicroUsd: 0, calls: 0, papers: {}, outsideMicroUsd: 0 })
    expect(readSpendSplit(empty, JAN)).toBeNull()
    expect(readDaysUsed(empty, JAN, A)).toEqual({})
    const values = new Map<string, unknown>([[spendByKey(JAN, B), { microUsd: 5, settledMicroUsd: 5, calls: 1,
      papers: { petition: { calls: 1, microUsd: 5 } } }]])
    expect(readSpendBy(values, JAN, A)).toEqual({ microUsd: 0, settledMicroUsd: 0, calls: 0, papers: {}, outsideMicroUsd: 0 })
    expect(readSpendBy(values, '2030-02', B).microUsd).toBe(0)
  })

  it('a record written before outsideMicroUsd existed reads as zero outside money', () => {
    const old = { microUsd: 5, settledMicroUsd: 5, calls: 1, papers: { petition: { calls: 1, microUsd: 5 } } }
    expect(readSpendBy(new Map([[spendByKey(JAN, A), old]]), JAN, A).outsideMicroUsd).toBe(0)
  })
})

describe('outside a period: the money of calls that had no period is counted directly', () => {
  const now = ist(2030, 1, 15, 12)
  it('a claim with no period moves outsideMicroUsd; settle replaces the reserve by the actual there; release gives it back', () => {
    let values: ReadonlyMap<string, unknown> = new Map()
    values = run(values, spendOnClaim(values, A, JAN, 'petition', 100, false))
    expect(readSpendBy(values, JAN, A)).toEqual({ microUsd: 100, settledMicroUsd: 0, calls: 0,
      papers: { petition: { calls: 0, microUsd: 100 } }, outsideMicroUsd: 100 })
    values = run(values, spendOnSettle(values, A, JAN, 'petition', 100, 40, now, false))
    expect(readSpendBy(values, JAN, A)).toEqual({ microUsd: 40, settledMicroUsd: 40, calls: 1,
      papers: { petition: { calls: 1, microUsd: 40 } }, outsideMicroUsd: 40 })
    values = run(values, spendOnClaim(values, A, JAN, 'petition', 50, false))
    expect(readSpendBy(values, JAN, A).outsideMicroUsd).toBe(90)
    values = run(values, spendOnRelease(values, A, JAN, 'petition', 50, false))
    expect(readSpendBy(values, JAN, A).outsideMicroUsd).toBe(40)
  })

  it('settle of a call claimed before outsideMicroUsd existed clamps the subtraction at zero (never drops the update)', () => {
    // The record has no outsideMicroUsd (read as 0) and holds the 400000 reserve of the open call.
    const old = { microUsd: 400_000, settledMicroUsd: 0, calls: 0, papers: { petition: { calls: 0, microUsd: 400_000 } } }
    let values: ReadonlyMap<string, unknown> = new Map([[spendByKey(JAN, A), old]])
    const writes = spendOnSettle(values, A, JAN, 'petition', 400_000, 50_000, ist(2030, 1, 15), false)
    expect(writes.has(spendByKey(JAN, A))).toBe(true)
    values = run(values, writes)
    expect(readSpendBy(values, JAN, A)).toEqual({
      microUsd: 50_000, settledMicroUsd: 50_000, calls: 1,
      papers: { petition: { calls: 1, microUsd: 50_000 } }, outsideMicroUsd: 50_000,
    })
    // A partial outside figure smaller than the reserve clamps at zero too.
    const partial = new Map<string, unknown>([[spendByKey(JAN, A), { ...old, outsideMicroUsd: 100_000 }]])
    const after = run(partial, spendOnSettle(partial, A, JAN, 'petition', 400_000, 50_000, ist(2030, 1, 15), false))
    expect(readSpendBy(after, JAN, A).outsideMicroUsd).toBe(50_000)
  })

  it('a call inside a period moves outsideMicroUsd not at all', () => {
    const now = ist(2030, 1, 15, 12)
    let values: ReadonlyMap<string, unknown> = new Map()
    values = run(values, spendOnClaim(values, A, JAN, 'petition', 100, false))
    values = run(values, spendOnSettle(values, A, JAN, 'petition', 100, 40, now, false))
    values = run(values, spendOnClaim(values, A, JAN, 'petition', 200, true))
    expect(readSpendBy(values, JAN, A).outsideMicroUsd).toBe(40)
    values = run(values, spendOnSettle(values, A, JAN, 'petition', 200, 70, now, true))
    expect(readSpendBy(values, JAN, A).outsideMicroUsd).toBe(40)
    values = run(values, spendOnClaim(values, A, JAN, 'review', 60, true))
    values = run(values, spendOnRelease(values, A, JAN, 'review', 60, true))
    expect(readSpendBy(values, JAN, A).outsideMicroUsd).toBe(40)
  })
})

describe('claim, settle and release move the money', () => {
  it('claim reserves max in the advocate and the paper; settle replaces the reserve by the actual in one write set', () => {
    const now = ist(2030, 1, 15, 12)
    let values: ReadonlyMap<string, unknown> = new Map()
    const claimed = claim(values, 'petition', 100)
    expect([...claimed.keys()]).toEqual([spendByKey(JAN, A)])
    values = run(values, claimed)
    expect(readSpendBy(values, JAN, A)).toEqual({ microUsd: 100, settledMicroUsd: 0, calls: 0,
      papers: { petition: { calls: 0, microUsd: 100 } }, outsideMicroUsd: 0 })
    expect(readSpendSplit(values, JAN)).toBeNull()

    const settled = settle(values, 'petition', 100, 40, now)
    expect(settled.has(spendByKey(JAN, A))).toBe(true)
    expect(settled.has(spendSplitKey(JAN))).toBe(true)
    values = run(values, settled)
    expect(readSpendBy(values, JAN, A)).toEqual({ microUsd: 40, settledMicroUsd: 40, calls: 1,
      papers: { petition: { calls: 1, microUsd: 40 } }, outsideMicroUsd: 0 })
    expect(readSpendSplit(values, JAN)).toEqual({
      fromMs: now,
      papers: { petition: { calls: 1, microUsd: 40 } },
      days: { '2030-01-15': 40 },
    })
  })

  it('actual above the reserve moves spendBy (and the split) by the difference only', () => {
    const earlier = ist(2030, 1, 10, 9)
    const later = ist(2030, 1, 11, 9)
    let values: ReadonlyMap<string, unknown> = new Map()
    values = run(values, claim(values, 'petition', 100))
    values = run(values, settle(values, 'petition', 100, 40, earlier))
    values = run(values, claim(values, 'review', 50))
    values = run(values, settle(values, 'review', 50, 75, later))
    expect(readSpendBy(values, JAN, A)).toEqual({
      microUsd: 115,
      settledMicroUsd: 115,
      calls: 2,
      papers: { petition: { calls: 1, microUsd: 40 }, review: { calls: 1, microUsd: 75 } },
      outsideMicroUsd: 0,
    })
    // fromMs is the first settle and never moves; the day map sums each IST day.
    expect(readSpendSplit(values, JAN)).toEqual({
      fromMs: earlier,
      papers: { petition: { calls: 1, microUsd: 40 }, review: { calls: 1, microUsd: 75 } },
      days: { '2030-01-10': 40, '2030-01-11': 75 },
    })
  })

  it('release gives the reserve back, leaves settled money and settled calls alone, and touches no split', () => {
    let values: ReadonlyMap<string, unknown> = new Map()
    values = run(values, claim(values, 'petition', 100))
    values = run(values, settle(values, 'petition', 100, 40, ist(2030, 1, 15)))
    values = run(values, claim(values, 'petition', 60))
    const before = values.get(spendSplitKey(JAN))
    const released = spendOnRelease(values, A, JAN, 'petition', 60)
    expect([...released.keys()]).toEqual([spendByKey(JAN, A)])
    values = run(values, released)
    expect(readSpendBy(values, JAN, A)).toEqual({ microUsd: 40, settledMicroUsd: 40, calls: 1,
      papers: { petition: { calls: 1, microUsd: 40 } }, outsideMicroUsd: 0 })
    expect(values.get(spendSplitKey(JAN))).toEqual(before)
  })

  it('an old reservation with no stored reserve leaves spendBy alone and the split counts the actual', () => {
    const values0 = new Map<string, unknown>()
    const settled = settle(values0, 'other', 80, 30, ist(2030, 1, 15))
    expect(settled.has(spendByKey(JAN, A))).toBe(false)
    const values = run(values0, settled)
    expect(readSpendBy(values, JAN, A)).toEqual({ microUsd: 0, settledMicroUsd: 0, calls: 0, papers: {}, outsideMicroUsd: 0 })
    expect(readSpendSplit(values, JAN)?.papers.other).toEqual({ calls: 1, microUsd: 30 })
  })

  it('a reservation on another month or account does not mix', () => {
    const values = run(new Map<string, unknown>(), spendOnClaim(new Map(), A, JAN, 'petition', 100))
    expect(readSpendBy(values, JAN, B).microUsd).toBe(0)
    expect(readSpendBy(values, '2030-02', A).microUsd).toBe(0)
  })
})

describe('the split by paper and IST day stays bounded', () => {
  it('a 41st paper goes to other and the table never passes 40 keys', () => {
    let values: ReadonlyMap<string, unknown> = new Map()
    for (let i = 1; i <= 41; i++) values = run(values, claim(values, `paper-${i}`, 10))
    const spend = readSpendBy(values, JAN, A)
    expect(spend.microUsd).toBe(410)
    expect(Object.keys(spend.papers).length).toBeLessThanOrEqual(40)
    expect(spend.papers.other?.microUsd).toBeGreaterThan(0)
    expect(spend.papers['paper-41']).toBeUndefined()
  })

  it('a 34th IST day key is not written; the money stays in the paper totals and calls', () => {
    const days: Array<[number, number, number]> = []
    for (let d = 1; d <= 31; d++) days.push([2030, 3, d])
    days.push([2030, 4, 1], [2030, 4, 2])
    expect(days.length).toBe(SPEND_SPLIT_DAYS_MAX)
    let values: ReadonlyMap<string, unknown> = new Map<string, unknown>()
    for (const [y, m, d] of days) {
      values = run(values, claim(values, 'petition', 10))
      values = run(values, settle(values, 'petition', 10, 10, ist(y, m, d)))
    }
    expect(Object.keys(readSpendSplit(values, JAN)?.days ?? {}).length).toBe(SPEND_SPLIT_DAYS_MAX)
    values = run(values, claim(values, 'petition', 20))
    values = run(values, settle(values, 'petition', 20, 20, ist(2030, 4, 3)))
    const split = readSpendSplit(values, JAN)
    expect(split).not.toBeNull()
    expect(Object.keys(split?.days ?? {}).length).toBe(SPEND_SPLIT_DAYS_MAX)
    expect(split?.days['2030-04-03']).toBeUndefined()
    expect(split?.papers.petition).toEqual({ calls: 34, microUsd: 350 })
    expect(readSpendBy(values, JAN, A).papers.petition).toEqual({ calls: 34, microUsd: 350 })
  })
})

describe('days used', () => {
  it('same IST day twice is 1; the next IST day is 2; counters are separate', () => {
    let values: ReadonlyMap<string, unknown> = new Map()
    values = run(values, markDayUsed(values, A, JAN, 'drafting', ist(2030, 1, 15, 0, 10)))
    values = run(values, markDayUsed(values, A, JAN, 'drafting', ist(2030, 1, 15, 23, 50)))
    expect(readDaysUsed(values, JAN, A)).toEqual({ drafting: { n: 1, last: '2030-01-15' } })
    // 00:10 IST on the 16th is still the 15th in UTC (18:40), inside the same UTC month key.
    values = run(values, markDayUsed(values, A, JAN, 'drafting', ist(2030, 1, 16, 0, 10)))
    expect(readDaysUsed(values, JAN, A)).toEqual({ drafting: { n: 2, last: '2030-01-16' } })
    values = run(values, markDayUsed(values, A, JAN, 'summaryReview', ist(2030, 1, 16, 12)))
    values = run(values, markDayUsed(values, A, JAN, 'ik', ist(2030, 1, 16, 12)))
    values = run(values, markDayUsed(values, A, JAN, 'dictation', ist(2030, 1, 16, 12)))
    expect(readDaysUsed(values, JAN, A)).toEqual({
      drafting: { n: 2, last: '2030-01-16' },
      summaryReview: { n: 1, last: '2030-01-16' },
      ik: { n: 1, last: '2030-01-16' },
      dictation: { n: 1, last: '2030-01-16' },
    })
    expect(readDaysUsed(values, JAN, B)).toEqual({})
  })

  it('an unknown counter is refused', () => {
    expect(() => markDayUsed(new Map(), A, JAN, 'other' as never, ist(2030, 1, 15))).toThrow(RangeError)
  })
})

describe('damaged stored values throw unreadable', () => {
  const badSpendBy: unknown[] = [
    'garbage', null, [], -1, 1.5, true,
    { microUsd: 1, settledMicroUsd: 0, calls: 0 },
    { microUsd: -1, settledMicroUsd: 0, calls: 0, papers: {} },
    { microUsd: 1, settledMicroUsd: 0, calls: 0, papers: {}, extra: true },
    { microUsd: 1, settledMicroUsd: 0, calls: 0, papers: [] },
    { microUsd: 1, settledMicroUsd: 0, calls: 0, papers: { petition: { calls: 1 } } },
    { microUsd: 1, settledMicroUsd: 0, calls: 0, papers: { petition: { calls: 1, microUsd: -2 } } },
    { microUsd: 1, settledMicroUsd: 0, calls: 0, papers: {}, outsideMicroUsd: -1 },
    { microUsd: 1, settledMicroUsd: 0, calls: 0, papers: {}, outsideMicroUsd: 1.5 },
    { microUsd: 1, settledMicroUsd: 0, calls: 0, papers: {}, outsideMicroUsd: 'x' },
  ]
  const badSplit: unknown[] = [
    'garbage', null, [], true,
    { fromMs: -1, papers: {}, days: {} },
    { fromMs: 1, papers: {}, days: [], },
    { fromMs: 1, papers: {}, days: {}, extra: 1 },
    { fromMs: 1, papers: {}, days: { '2030-13-40': 5 } },
    { fromMs: 1, papers: {}, days: { '2030-01-15': -5 } },
  ]
  const badDays: unknown[] = [
    'garbage', null, [], 7,
    { drafting: { n: 1 } },
    { drafting: { n: -1, last: '2030-01-15' } },
    { drafting: { n: 1, last: '2030-1-1' } },
    { unknown: { n: 1, last: '2030-01-15' } },
    { drafting: { n: 1, last: '2030-01-15', extra: true } },
  ]

  it('readers throw for every damaged shape', () => {
    for (const bad of badSpendBy) {
      const values = new Map<string, unknown>([[spendByKey(JAN, A), bad]])
      expect(() => readSpendBy(values, JAN, A), JSON.stringify(bad)).toThrow(/unreadable/)
    }
    for (const bad of badSplit) {
      const values = new Map<string, unknown>([[spendSplitKey(JAN), bad]])
      expect(() => readSpendSplit(values, JAN), JSON.stringify(bad)).toThrow(/unreadable/)
    }
    for (const bad of badDays) {
      const values = new Map<string, unknown>([[daysUsedKey(JAN, A), bad]])
      expect(() => readDaysUsed(values, JAN, A), JSON.stringify(bad)).toThrow(/unreadable/)
    }
  })

  it('mutators throw unreadable and never invent a fresh record', () => {
    for (const bad of badSpendBy) {
      const values = new Map<string, unknown>([[spendByKey(JAN, A), bad]])
      expect(() => spendOnClaim(values, A, JAN, 'petition', 10), JSON.stringify(bad)).toThrow(/unreadable/)
      expect(() => spendOnRelease(values, A, JAN, 'petition', 5), JSON.stringify(bad)).toThrow(/unreadable/)
      expect(values.get(spendByKey(JAN, A))).toBe(bad)
    }
    const badDaysValues = new Map<string, unknown>([[daysUsedKey(JAN, A), { drafting: { n: 1 } }]])
    expect(() => markDayUsed(badDaysValues, A, JAN, 'drafting', ist(2030, 1, 15))).toThrow(/unreadable/)
    expect(badDaysValues.get(daysUsedKey(JAN, A))).toEqual({ drafting: { n: 1 } })
  })
})

describe('a damaged record never stops the other record of a settle (H1)', () => {
  const now = ist(2030, 1, 15, 12)

  it('damaged spendSplit: the split is left alone and spendBy still replaces the reserve by the actual', () => {
    const split = { fromMs: 1, papers: {}, days: {}, extra: 1 }
    const values = new Map<string, unknown>([
      [spendByKey(JAN, A), { microUsd: 100, settledMicroUsd: 0, calls: 0,
        papers: { petition: { calls: 0, microUsd: 100 } } }],
      [spendSplitKey(JAN), split],
    ])
    const writes = spendOnSettle(values, A, JAN, 'petition', 100, 40, now)
    expect([...writes.keys()]).toEqual([spendByKey(JAN, A)])
    expect(writes.get(spendByKey(JAN, A))).toEqual({ microUsd: 40, settledMicroUsd: 40, calls: 1,
      papers: { petition: { calls: 1, microUsd: 40 } }, outsideMicroUsd: 0 })
    expect(values.get(spendSplitKey(JAN))).toBe(split)
  })

  it('damaged spendBy: spendBy is left alone and the split still counts the call and its day', () => {
    const bad = { microUsd: 100, settledMicroUsd: 0, calls: 0, papers: {}, extra: true }
    const values = new Map<string, unknown>([
      [spendByKey(JAN, A), bad],
      [spendSplitKey(JAN), { fromMs: 7, papers: { petition: { calls: 1, microUsd: 20 } },
        days: { '2030-01-14': 20 } }],
    ])
    const writes = spendOnSettle(values, A, JAN, 'petition', 100, 40, now)
    expect([...writes.keys()]).toEqual([spendSplitKey(JAN)])
    expect(writes.get(spendSplitKey(JAN))).toEqual({
      fromMs: 7,
      papers: { petition: { calls: 2, microUsd: 60 } },
      days: { '2030-01-14': 20, '2030-01-15': 40 },
    })
    expect(values.get(spendByKey(JAN, A))).toBe(bad)
  })

  it('damaged spendBy with no split yet still writes the split alone', () => {
    const bad = { microUsd: 100, settledMicroUsd: 0, calls: 0, papers: {}, extra: true }
    const values = new Map<string, unknown>([[spendByKey(JAN, A), bad]])
    const writes = spendOnSettle(values, A, JAN, 'petition', 100, 40, now)
    expect([...writes.keys()]).toEqual([spendSplitKey(JAN)])
    expect(readSpendSplit(writes, JAN)).toEqual({
      fromMs: now,
      papers: { petition: { calls: 1, microUsd: 40 } },
      days: { '2030-01-15': 40 },
    })
  })

  it('a caller mistake still throws RangeError, not swallowed as a damaged key', () => {
    const values = new Map<string, unknown>([[spendSplitKey(JAN), 'garbage']])
    expect(() => spendOnSettle(values, A, JAN, '', 0, 5, now)).toThrow(RangeError)
    expect(() => spendOnSettle(values, A, JAN, 'petition', -1, 5, now)).toThrow(RangeError)
  })
})

describe('purity and argument checks', () => {
  it('never mutates the values or the stored records given', () => {
    const stored = { microUsd: 100, settledMicroUsd: 0, calls: 0,
      papers: { petition: { calls: 0, microUsd: 100 } } }
    const snapshot = JSON.stringify(stored)
    const values = new Map<string, unknown>([[spendByKey(JAN, A), stored]])
    settle(values, 'petition', 100, 40, ist(2030, 1, 15))
    claim(values, 'review', 20)
    spendOnRelease(values, A, JAN, 'petition', 10)
    expect(JSON.stringify(stored)).toBe(snapshot)
    expect(stored.papers.petition.microUsd).toBe(100)
  })

  it('refuses a damaged amount or date from the caller', () => {
    expect(() => spendOnClaim(new Map(), A, JAN, 'petition', -1)).toThrow(RangeError)
    expect(() => spendOnClaim(new Map(), A, JAN, 'petition', 1.5)).toThrow(RangeError)
    expect(() => spendOnClaim(new Map(), A, JAN, '', 1)).toThrow(RangeError)
    expect(() => spendOnSettle(new Map(), A, JAN, 'petition', 1, 1, -1)).toThrow(RangeError)
    expect(() => spendOnSettle(new Map(), A, JAN, 'petition', 1, 1, 1.5)).toThrow(RangeError)
    expect(() => markDayUsed(new Map(), A, JAN, 'drafting', -1)).toThrow(RangeError)
  })
})
