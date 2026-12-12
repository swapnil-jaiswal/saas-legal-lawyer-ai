import { describe, expect, it } from 'vitest'
import type { Limits, UsageRecord } from './types'
import { costMicroUsd, emptyUsage, evaluateQuota, ikSpendCheck, monthKey, parseLimits, usageSnapshot } from './quota'

const limits: Limits = {
  draftsPerMonth: 10,
  summaryReviewPerMonth: 15,
  pagesPerDocument: 40,
  followUpsPerDocument: 10,
  followUpWarnRemaining: 2,
  modelSpendCeilingMicroUsd: 20_000_000,
  ikSpendCapMicroUsdPerAccount: 2_000_000,
}

const record = (over: Partial<UsageRecord> = {}): UsageRecord => ({
  month: '2030-01',
  draftMatterIds: [],
  summaryReview: 0,
  ikSpendMicroUsd: 0,
  ...over,
})

const matters = (n: number): string[] => Array.from({ length: n }, (_, i) => 'm' + (i + 1))

describe('monthKey', () => {
  it('monthKey UTC', () => {
    expect(monthKey(new Date('2030-01-31T23:30:00Z'))).toBe('2030-01')
  })

  it('monthKey boundary', () => {
    expect(monthKey(new Date('2030-02-01T00:00:00Z'))).toBe('2030-02')
  })
})

describe('parseLimits', () => {
  it('parseLimits valid', () => {
    expect(parseLimits(JSON.stringify(limits))).toEqual(limits)
  })

  it('parseLimits missing field', () => {
    const { draftsPerMonth: _omit, ...rest } = limits
    expect(() => parseLimits(JSON.stringify(rest))).toThrow('invalid limits: draftsPerMonth')
  })

  it('parseLimits negative', () => {
    expect(() => parseLimits(JSON.stringify({ ...limits, draftsPerMonth: -1 }))).toThrow('invalid limits: draftsPerMonth')
  })
})

describe('emptyUsage', () => {
  it('emptyUsage', () => {
    expect(emptyUsage('2030-01')).toEqual({ month: '2030-01', draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 0 })
  })
})

describe('usageSnapshot', () => {
  it('snapshot', () => {
    const snap = usageSnapshot(record({ draftMatterIds: matters(2) }), limits)
    expect(snap.month).toBe('2030-01')
    expect(snap.drafts).toEqual({ used: 2, limit: limits.draftsPerMonth, remaining: limits.draftsPerMonth - 2 })
  })

  it('snapshot clamps', () => {
    const snap = usageSnapshot(record({ draftMatterIds: matters(limits.draftsPerMonth + 1) }), limits)
    expect(snap.drafts.remaining).toBe(0)
  })
})

describe('evaluateQuota', () => {
  const base = { limits }

  it('quota new draft', () => {
    expect(evaluateQuota({ ...base, kind: 'draft', matterId: 'new', record: record({ draftMatterIds: matters(limits.draftsPerMonth - 1) }) }))
      .toEqual({ ok: true, countsNew: true })
  })

  it('quota limit reached', () => {
    expect(evaluateQuota({ ...base, kind: 'draft', matterId: 'new', record: record({ draftMatterIds: matters(limits.draftsPerMonth) }) }))
      .toEqual({ ok: false, reason: 'quota_exceeded' })
  })

  it('quota same matter', () => {
    expect(evaluateQuota({ ...base, kind: 'draft', matterId: 'm3', record: record({ draftMatterIds: matters(limits.draftsPerMonth) }) }))
      .toEqual({ ok: true, countsNew: false })
  })

  it('summaryReview at limit', () => {
    expect(evaluateQuota({ ...base, kind: 'summaryReview', record: record({ summaryReview: 15 }) }))
      .toEqual({ ok: false, reason: 'quota_exceeded' })
  })

  it('summaryReview below limit counts', () => {
    expect(evaluateQuota({ ...base, kind: 'summaryReview', record: record({ summaryReview: 14 }) }))
      .toEqual({ ok: true, countsNew: true })
  })

  it('judges counts only', () => {
    // Spend is the relay ledger's job: the input has no spend fields and the answer never names spend.
    const decision = evaluateQuota({ ...base, kind: 'draft', matterId: 'new', record: record({ draftMatterIds: matters(limits.draftsPerMonth) }) })
    expect(decision).toEqual({ ok: false, reason: 'quota_exceeded' })
  })
})

describe('ikSpendCheck', () => {
  it('ik cap', () => {
    expect(ikSpendCheck(record({ ikSpendMicroUsd: 1_900_000 }), limits, 200_000))
      .toEqual({ ok: false, reason: 'ik_cap_reached' })
  })

  it('cap 0 refuses everything, also an amount of 0', () => {
    const off = { ...limits, ikSpendCapMicroUsdPerAccount: 0 }
    expect(ikSpendCheck(record({ ikSpendMicroUsd: 0 }), off, 0)).toEqual({ ok: false, reason: 'ik_cap_reached' })
    expect(ikSpendCheck(record({ ikSpendMicroUsd: 0 }), off, 1)).toEqual({ ok: false, reason: 'ik_cap_reached' })
  })

  it('spent + amount may reach the cap but not pass it', () => {
    const cap = { ...limits, ikSpendCapMicroUsdPerAccount: 10_000 }
    expect(ikSpendCheck(record({ ikSpendMicroUsd: 6_000 }), cap, 4_000).ok).toBe(true)
    expect(ikSpendCheck(record({ ikSpendMicroUsd: 6_000 }), cap, 4_001).ok).toBe(false)
    expect(ikSpendCheck(record({ ikSpendMicroUsd: 10_000 }), cap, 0).ok).toBe(true)
  })
})

describe('costMicroUsd', () => {
  it('cost', () => {
    expect(costMicroUsd({ inputTokens: 1000, outputTokens: 1000 }, { inputUsdPerMTok: 3, outputUsdPerMTok: 15 })).toBe(18000)
  })

  it('cost rounds up', () => {
    expect(costMicroUsd({ inputTokens: 1, outputTokens: 0 }, { inputUsdPerMTok: 0.5, outputUsdPerMTok: 0.5 })).toBe(1)
  })

  it('never rounds a cost down', () => {
    // A computed cost of 1.0000001 is past one micro-USD, so the upper bound is 2.
    expect(costMicroUsd({ inputTokens: 1, outputTokens: 0 }, { inputUsdPerMTok: 1.0000001, outputUsdPerMTok: 0 })).toBe(2)
    // An exact whole number is not rounded up further.
    expect(costMicroUsd({ inputTokens: 1, outputTokens: 0 }, { inputUsdPerMTok: 2, outputUsdPerMTok: 0 })).toBe(2)
  })

  it('counts exactly, with no float noise in either direction', () => {
    // 100 tokens at 0.07 USD per million is exactly 7 micro-USD, not 7.000000000000001.
    expect(costMicroUsd({ inputTokens: 100, outputTokens: 0 }, { inputUsdPerMTok: 0.07, outputUsdPerMTok: 0 })).toBe(7)
    // The finest a price is given in: six decimals.
    expect(costMicroUsd({ inputTokens: 1_000_000, outputTokens: 0 }, { inputUsdPerMTok: 0.000003, outputUsdPerMTok: 0 })).toBe(3)
    expect(costMicroUsd({ inputTokens: 3, outputTokens: 0 }, { inputUsdPerMTok: 0.333333, outputUsdPerMTok: 0 })).toBe(1)
    // The two sides are added before the single rounding up.
    expect(costMicroUsd({ inputTokens: 4, outputTokens: 4 }, { inputUsdPerMTok: 0.1, outputUsdPerMTok: 0.1 })).toBe(1)
  })

  it('bad cost input throws', () => {
    expect(() => costMicroUsd({ inputTokens: -1, outputTokens: 0 }, { inputUsdPerMTok: 1, outputUsdPerMTok: 1 }))
      .toThrow('invalid cost input')
    expect(() => costMicroUsd({ inputTokens: 1.5, outputTokens: 0 }, { inputUsdPerMTok: 1, outputUsdPerMTok: 1 }))
      .toThrow('invalid cost input')
    expect(() => costMicroUsd({ inputTokens: 1, outputTokens: 0 }, { inputUsdPerMTok: Number.NaN, outputUsdPerMTok: 0 }))
      .toThrow('invalid cost input')
    expect(() => costMicroUsd({ inputTokens: 1, outputTokens: 0 }, { inputUsdPerMTok: -0.5, outputUsdPerMTok: 0 }))
      .toThrow('invalid cost input')
    // A cost past the exactly countable whole numbers is refused, not rounded to something.
    expect(() => costMicroUsd({ inputTokens: Number.MAX_SAFE_INTEGER, outputTokens: 0 }, { inputUsdPerMTok: 1000, outputUsdPerMTok: 0 }))
      .toThrow(/largest exact whole number/)
  })
})
