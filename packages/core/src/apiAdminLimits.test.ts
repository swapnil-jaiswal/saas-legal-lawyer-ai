import { describe, expect, it } from 'vitest'
import { ikOwnerAmountMicroUsd, sharedLimitDefault, sharedLimitMax } from './apiAdminLimits'
import { parseDictationLimits } from './dictationConfig'
import { parseLimits } from './quota'

const BASE = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 150, followUpsPerDocument: 15,
  followUpWarnRemaining: 3, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 0,
  ikSpendCapMicroUsdTotal: 3_000_000, dictationSecondsPerDayPerAccount: 600, dictationSecondsPerDayTotal: 1200,
}
const limits = (extra: Record<string, unknown> = {}) => parseLimits(JSON.stringify({ ...BASE, ...extra }))
const dictation = (extra: Record<string, unknown> = {}) => parseDictationLimits(JSON.stringify({ ...BASE, ...extra }))

describe('LIMITS_JSON fields for the shared limits', () => {
  it('missing fields are left out, so old settings read as before', () => {
    const parsed = limits()
    for (const field of ['modelSpendCeilingMaxMicroUsd', 'ikSpendCapMaxMicroUsdTotal', 'microUsdPerRupee']) {
      expect(field in parsed).toBe(false)
    }
    expect(dictation()).toEqual({ secondsPerDayPerAccount: 600, secondsPerDayTotal: 1200 })
  })

  it('a damaged money field refuses the whole setting', () => {
    for (const field of ['modelSpendCeilingMaxMicroUsd', 'ikSpendCapMaxMicroUsdTotal', 'microUsdPerRupee']) {
      for (const value of [-1, 1.5, '5', null, true]) expect(() => limits({ [field]: value }), field).toThrow(field)
    }
    expect(() => limits({ microUsdPerRupee: 0 })).toThrow('microUsdPerRupee')
  })

  it('a damaged highest dictation total keeps the default and leaves dictation on', () => {
    for (const value of [0, -1, 1.5, '5', null]) {
      expect(sharedLimitMax('dictation', limits(), dictation({ dictationSecondsPerDayTotalMax: value }))).toBe(4800)
    }
  })
})

describe('the default and the highest value', () => {
  it('the default is the LIMITS_JSON value, and none for dictation without limits', () => {
    expect(sharedLimitDefault('drafting', limits(), null)).toBe(20_000_000)
    expect(sharedLimitDefault('ik', limits(), null)).toBe(3_000_000)
    expect(sharedLimitDefault('dictation', limits(), dictation())).toBe(1200)
    expect(sharedLimitDefault('dictation', limits(), null)).toBeNull()
    expect(sharedLimitMax('dictation', limits(), null)).toBeNull()
  })

  it('the highest: the built-in one, the one that is set, and never below the default', () => {
    expect(sharedLimitMax('drafting', limits(), null)).toBe(50_000_000)
    expect(sharedLimitMax('drafting', limits({ modelSpendCeilingMaxMicroUsd: 50_000_000 }), null)).toBe(50_000_000)
    expect(sharedLimitMax('drafting', limits({ modelSpendCeilingMaxMicroUsd: 1 }), null)).toBe(20_000_000)
    expect(sharedLimitMax('ik', limits(), null)).toBe(12_000_000)
    expect(sharedLimitMax('ik', limits({ ikSpendCapMicroUsdTotal: 0 }), null)).toBe(10_000_000)
    expect(sharedLimitMax('ik', limits({ ikSpendCapMaxMicroUsdTotal: 4_000_000 }), null)).toBe(4_000_000)
    expect(sharedLimitMax('dictation', limits(), dictation())).toBe(4800)
    expect(sharedLimitMax('dictation', limits(), dictation({ dictationSecondsPerDayTotal: 80_000 }))).toBe(320_000)
    expect(sharedLimitMax('dictation', limits(), dictation({ dictationSecondsPerDayTotalMax: 2000 }))).toBe(2000)
  })

  it('the built-in highest for dictation is four times the default, above one day too', () => {
    // The day total is for all advocates together, so its highest is not cut at the 86,400 seconds of one day.
    expect(sharedLimitMax('dictation', limits(), dictation({ dictationSecondsPerDayTotal: 90_000 }))).toBe(360_000)
  })

  it("the owner's amount is 500 rupees at the rate, or the default without a rate", () => {
    expect(ikOwnerAmountMicroUsd(limits({ microUsdPerRupee: 10_000 }))).toBe(5_000_000)
    expect(ikOwnerAmountMicroUsd(limits())).toBe(3_000_000)
  })
})
