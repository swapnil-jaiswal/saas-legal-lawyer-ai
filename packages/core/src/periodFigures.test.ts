import { describe, expect, it } from 'vitest'
import { PERIOD_DEFAULTS, planOf, type PeriodRecord } from './period'
import { averageCostPerDraft, daysSince, draftsPer } from './periodFigures'

const record = (over: Partial<PeriodRecord> = {}): PeriodRecord => ({
  v: 1, n: 1, startMs: Date.UTC(2026, 0, 1), enforced: false, plan: planOf(PERIOD_DEFAULTS),
  reservedMicroUsd: 0, settledMicroUsd: 0, calls: 0, drafts: 0, draftIds: [], open: {}, docs: {},
  hour: { startMs: 0, microUsd: 0 }, day: { day: '2026-01-01', microUsd: 0, drafts: 0 }, papers: {},
  usedDays: 0, lastUsedDay: null, endedMs: null, endedBy: null, ...over,
})

describe('averageCostPerDraft', () => {
  it('is null with no counted draft', () => {
    expect(averageCostPerDraft(record({ papers: { petition: { calls: 2, microUsd: 900, drafts: 0 } } }))).toBeNull()
  })
  it('counts only draft papers, not summary/review/reading/followup', () => {
    const r = record({
      drafts: 4,
      papers: {
        petition: { calls: 3, microUsd: 1_000_000, drafts: 2 },
        first_appeal: { calls: 2, microUsd: 600_000, drafts: 1 },
        other: { calls: 1, microUsd: 400_001, drafts: 1 },
        summary: { calls: 5, microUsd: 9_000_000, drafts: 0 },
        review: { calls: 1, microUsd: 1, drafts: 0 },
        reading: { calls: 1, microUsd: 1, drafts: 0 },
        followup: { calls: 1, microUsd: 1, drafts: 0 },
      },
    })
    expect(averageCostPerDraft(r)).toBe(500_000)
  })
})

describe('draftsPer', () => {
  it('4 drafts is too early', () => {
    expect(draftsPer(record({ drafts: 4, settledMicroUsd: 2_000_000 }), 25_000_000)).toEqual({ tooEarly: true, drafts: 4 })
  })
  it('5 drafts gives a value: 5 drafts for $2 -> 62.5 drafts per $25', () => {
    expect(draftsPer(record({ drafts: 5, settledMicroUsd: 2_000_000 }), 25_000_000))
      .toEqual({ tooEarly: false, drafts: 5, value: 62.5 })
  })
  it('rounds to one decimal; no settled money is still too early', () => {
    expect(draftsPer(record({ drafts: 7, settledMicroUsd: 3_000_000 }), 25_000_000))
      .toEqual({ tooEarly: false, drafts: 7, value: 58.3 })
    expect(draftsPer(record({ drafts: 9, settledMicroUsd: 0 }), 25_000_000)).toEqual({ tooEarly: true, drafts: 9 })
  })
  it('a value above Number.MAX_SAFE_INTEGER or not finite is too early (no figure)', () => {
    // Decision: the Spending parser (limits.ts parseDraftsPer) refuses a value above MAX_SAFE_INTEGER, so a damaged
    // record with 400,000,000 drafts and 1 micro-USD settled must emit the existing no-figure shape, not 1e16.
    expect(draftsPer(record({ drafts: 400_000_000, settledMicroUsd: 1 }), 25_000_000))
      .toEqual({ tooEarly: true, drafts: 400_000_000 })
    expect(draftsPer(record({ drafts: 5, settledMicroUsd: 1 }), Number.POSITIVE_INFINITY))
      .toEqual({ tooEarly: true, drafts: 5 })
    expect(draftsPer(record({ drafts: 5, settledMicroUsd: 1 }), -25_000_000))
      .toEqual({ tooEarly: true, drafts: 5 })
  })
})

describe('daysSince (India days)', () => {
  it('across IST midnight: 23:59 IST to 00:01 IST is one day, though it is the same UTC day', () => {
    const start = Date.UTC(2026, 2, 10, 18, 29) // 23:59 IST on 10 March
    expect(daysSince(start, Date.UTC(2026, 2, 10, 18, 31))).toBe(1) // 00:01 IST on 11 March
    expect(daysSince(start, start + 60_000 - 120_000)).toBe(0)
  })
  it('the same IST day across a UTC midnight is 0', () => {
    expect(daysSince(Date.UTC(2026, 2, 10, 19, 0), Date.UTC(2026, 2, 11, 1, 0))).toBe(0) // 00:30 IST to 06:30 IST
  })
  it('across the UTC month end: 31 Jan 20:00 UTC is 1 Feb IST; one IST day later is 1', () => {
    const start = Date.UTC(2026, 0, 31, 12, 0) // 31 Jan 17:30 IST
    expect(daysSince(start, Date.UTC(2026, 0, 31, 20, 0))).toBe(1) // 1 Feb 01:30 IST, still January in UTC
    expect(daysSince(start, Date.UTC(2026, 1, 1, 12, 0))).toBe(1)
    expect(daysSince(start, Date.UTC(2026, 1, 28, 12, 0))).toBe(28)
  })
  it('never below 0 when the clock is earlier than the start', () => {
    expect(daysSince(Date.UTC(2026, 5, 2), Date.UTC(2026, 5, 1))).toBe(0)
  })
})
