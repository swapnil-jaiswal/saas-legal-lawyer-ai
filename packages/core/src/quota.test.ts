import { describe, expect, it } from 'vitest'
import type { Limits, UsageRecord } from './types'
import { costMicroUsd, emptyUsage, evaluateQuota, ikSpendCheck, ikTotalSpendFits, monthKey, parseLimits,
  rupeesToMicroUsd, usageSnapshot } from './quota'

const limits: Limits = {
  draftsPerMonth: 10,
  summaryReviewPerMonth: 15,
  pagesPerDocument: 40,
  followUpsPerDocument: 10,
  followUpWarnRemaining: 2,
  modelSpendCeilingMicroUsd: 20_000_000,
  ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 2_000_000,
  overrideMaxFactor: 4,
  overrideAccountsMax: 25,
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

describe('parseLimits override settings (overrideMaxFactor, overrideAccountsMax)', () => {
  const base = {
    draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
    followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 2_000_000,
    ikSpendCapMicroUsdTotal: 2_000_000,
  }

  it('missing fields keep the defaults 4 and 25', () => {
    const parsed = parseLimits(JSON.stringify(base))
    expect(parsed.overrideMaxFactor).toBe(4)
    expect(parsed.overrideAccountsMax).toBe(25)
  })

  it('valid values are read as written, at every edge', () => {
    for (const factor of [1, 2, 6, 20]) {
      expect(parseLimits(JSON.stringify({ ...base, overrideMaxFactor: factor })).overrideMaxFactor).toBe(factor)
    }
    for (const max of [1, 3, 500]) {
      expect(parseLimits(JSON.stringify({ ...base, overrideAccountsMax: max })).overrideAccountsMax).toBe(max)
    }
  })

  it.each([0, 21, -1, 1.5, 2.0000001, '4', null, true, {}, [], 'NaN'])(
    'a bad overrideMaxFactor %j refuses the whole limits JSON', (bad) => {
      expect(() => parseLimits(JSON.stringify({ ...base, overrideMaxFactor: bad })))
        .toThrow('invalid limits: overrideMaxFactor')
    })

  it.each([0, 501, -1, 2.5, '25', null, false, {}, [], 'NaN'])(
    'a bad overrideAccountsMax %j refuses the whole limits JSON', (bad) => {
      expect(() => parseLimits(JSON.stringify({ ...base, overrideAccountsMax: bad })))
        .toThrow('invalid limits: overrideAccountsMax')
    })
})

describe('parseLimits and the owner s total amount', () => {
  it('a missing total is 0: no lookups at all, and the other limits read as before', () => {
    const { ikSpendCapMicroUsdTotal: _omit, ...rest } = limits
    const parsed = parseLimits(JSON.stringify(rest))
    expect(parsed.ikSpendCapMicroUsdTotal).toBe(0)
    // The other seven limits are the ones in the JSON, not defaults.
    const { ikSpendCapMicroUsdTotal: _zero, ...others } = parsed
    expect(others).toEqual(rest)
  })

  it('a total of its own is read as written', () => {
    expect(parseLimits(JSON.stringify({ ...limits, ikSpendCapMicroUsdTotal: 0 })).ikSpendCapMicroUsdTotal).toBe(0)
    expect(parseLimits(JSON.stringify({ ...limits, ikSpendCapMicroUsdTotal: 1 })).ikSpendCapMicroUsdTotal).toBe(1)
  })

  it('a damaged total is refused like every other limit', () => {
    // The same rule the other limits use: a whole, non-negative number. Nothing else is read as an amount.
    for (const bad of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, '5', null, true, {}, []]) {
      expect(() => parseLimits(JSON.stringify({ ...limits, ikSpendCapMicroUsdTotal: bad })), JSON.stringify(bad))
        .toThrow('invalid limits: ikSpendCapMicroUsdTotal')
    }
  })
})

describe('ikTotalSpendFits', () => {
  const total = (n: number | undefined): Limits => {
    const next: Limits = { ...limits }
    if (n === undefined) delete next.ikSpendCapMicroUsdTotal
    else next.ikSpendCapMicroUsdTotal = n
    return next
  }

  it('0 and a missing field refuse everything, also a free lookup', () => {
    expect(ikTotalSpendFits(0, total(0), 0)).toBe(false)
    expect(ikTotalSpendFits(0, total(0), 1)).toBe(false)
    expect(ikTotalSpendFits(0, total(undefined), 0)).toBe(false)
    expect(ikTotalSpendFits(0, total(undefined), 1)).toBe(false)
  })

  it('spent and amount may reach the amount but not pass it', () => {
    expect(ikTotalSpendFits(6_000, total(10_000), 4_000)).toBe(true)
    expect(ikTotalSpendFits(6_000, total(10_000), 4_001)).toBe(false)
    expect(ikTotalSpendFits(10_000, total(10_000), 0)).toBe(true) // free is still free once it is spent
  })

  it('a sum past the exactly countable whole numbers is past any amount', () => {
    expect(ikTotalSpendFits(Number.MAX_SAFE_INTEGER, total(Number.MAX_SAFE_INTEGER), 1)).toBe(false)
    expect(ikTotalSpendFits(Number.MAX_SAFE_INTEGER, total(Number.MAX_SAFE_INTEGER), 0)).toBe(true)
  })
})

describe('rupeesToMicroUsd', () => {
  // Made-up amounts and one made-up rate: the owner's own rate and prices live on his machine, never here.
  const RATE = 12.5

  it('a whole amount at a whole rate is exact', () => {
    expect(rupeesToMicroUsd(400, 25, 'limit')).toBe(10_000)
    expect(rupeesToMicroUsd(400, 25, 'price')).toBe(10_000)
  })

  it('a limit rounds down and a price rounds up, so the limit is never more rupees than the owner named', () => {
    // 1 rupee at 0.5 micro-USD is half a micro-USD: a limit of it is nothing, a price of it is one.
    expect(rupeesToMicroUsd(1, 0.5, 'limit')).toBe(0)
    expect(rupeesToMicroUsd(1, 0.5, 'price')).toBe(1)
    // 0.1 rupee at 10.1 micro-USD is 1.01: down to 1, up to 2.
    expect(rupeesToMicroUsd(0.1, 10.1, 'limit')).toBe(1)
    expect(rupeesToMicroUsd(0.1, 10.1, 'price')).toBe(2)
    // And the two only ever differ by less than one micro-USD.
    for (const rupees of [0.05, 0.37, 1, 3, 19.99, 250.5]) {
      const down = rupeesToMicroUsd(rupees, RATE, 'limit')
      const up = rupeesToMicroUsd(rupees, RATE, 'price')
      expect(up).toBeGreaterThanOrEqual(down)
      expect(up - down).toBeLessThanOrEqual(1)
    }
  })

  it('counts exactly on the decimals as written, with no float noise', () => {
    // 1000000 rupees at 0.07 micro-USD is exactly 70000, not 70000.00000000001.
    expect(rupeesToMicroUsd(1_000_000, 0.07, 'limit')).toBe(70_000)
    expect(rupeesToMicroUsd(1_000_000, 0.07, 'price')).toBe(70_000)
    // 3 rupees at 0.333333 is 0.999999 micro-USD: nothing at a limit, one at a price.
    expect(rupeesToMicroUsd(3, 0.333333, 'limit')).toBe(0)
    expect(rupeesToMicroUsd(3, 0.333333, 'price')).toBe(1)
  })

  it('calls adding up to the limit in micro-USD cost no more rupees than the limit names', () => {
    const rupeesLimit = 10
    const limitMicro = rupeesToMicroUsd(rupeesLimit, RATE, 'limit')
    const priceMicro = rupeesToMicroUsd(0.4, RATE, 'price')
    expect(priceMicro).toBeGreaterThan(0)
    let spent = 0
    let calls = 0
    while (spent + priceMicro <= limitMicro) {
      spent += priceMicro
      calls += 1
    }
    expect(calls).toBeGreaterThan(0)
    // What those calls really cost, at the same rate, is at most the rupees the owner named.
    expect(spent / RATE).toBeLessThanOrEqual(rupeesLimit)
  })

  it('a bad amount, rate or rounding throws', () => {
    for (const bad of [-1, Number.NaN, Number.POSITIVE_INFINITY, '5', null]) {
      expect(() => rupeesToMicroUsd(bad as number, RATE, 'limit')).toThrow('invalid rupees')
      expect(() => rupeesToMicroUsd(1, bad as number, 'price')).toThrow('invalid rate')
    }
    expect(() => rupeesToMicroUsd(1, RATE, 'round' as 'limit')).toThrow('invalid rounding')
    expect(() => rupeesToMicroUsd(Number.MAX_SAFE_INTEGER, 1_000_000, 'price')).toThrow(/largest exact whole number/)
  })
})
