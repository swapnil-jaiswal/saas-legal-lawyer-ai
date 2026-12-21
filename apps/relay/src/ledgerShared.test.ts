import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { DictationLimits } from '@arzi/core/apiDictation'
import { applyOverride, withAdminSwitch } from './ledgerOverride'
import { SHARED_LIMITS_KEY, applyStoredShared, readSharedLimits, sharedLimitInfo, withSharedLimits } from './ledgerShared'

const LIMITS: Limits = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 150, followUpsPerDocument: 15,
  followUpWarnRemaining: 3, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 1_000_000,
  ikSpendCapMicroUsdTotal: 3_000_000,
}
const DICTATION: DictationLimits = { secondsPerDayPerAccount: 600, secondsPerDayTotal: 1200 }
const kept = (value: unknown) => new Map<string, unknown>([[SHARED_LIMITS_KEY, value]])

describe('readSharedLimits', () => {
  it('missing reads as nothing set, and each field reads back', () => {
    expect(readSharedLimits(new Map())).toEqual({})
    expect(readSharedLimits(kept({ drafting: 0, ik: 5, dictation: 1 }))).toEqual({ drafting: 0, ik: 5, dictation: 1 })
  })

  it('a damaged value throws and never lifts a limit', () => {
    const damaged = [null, 'x', 5, [], [1], { drafting: -1 }, { drafting: 1.5 }, { ik: '5' }, { ik: Number.NaN },
      { dictation: 0 }, { other: 5 }, { drafting: null }, { drafting: Number.MAX_SAFE_INTEGER + 1 }]
    for (const value of damaged) {
      expect(() => readSharedLimits(kept(value)), JSON.stringify(value)).toThrow('unreadable: admin:sharedLimits')
    }
  })
})

describe('withSharedLimits', () => {
  it('nothing stored leaves the limits alone', () => {
    expect(withSharedLimits(LIMITS, new Map())).toEqual(LIMITS)
    expect(withSharedLimits(DICTATION, new Map())).toEqual(DICTATION)
  })

  it('replaces only the shared limits, up or down', () => {
    const values = kept({ drafting: 45_000_000, ik: 0, dictation: 60 })
    expect(withSharedLimits(LIMITS, values)).toEqual({
      ...LIMITS, modelSpendCeilingMicroUsd: 45_000_000, ikSpendCapMicroUsdTotal: 0,
    })
    expect(withSharedLimits(DICTATION, values)).toEqual({ ...DICTATION, secondsPerDayTotal: 60 })
  })

  it('a value above the highest allowed now is read as that highest', () => {
    const values = kept({ drafting: 900_000_000, ik: 900_000_000, dictation: 90_000 })
    expect(withSharedLimits(LIMITS, values).modelSpendCeilingMicroUsd).toBe(100_000_000)
    expect(withSharedLimits(LIMITS, values).ikSpendCapMicroUsdTotal).toBe(12_000_000)
    expect(withSharedLimits(DICTATION, values).secondsPerDayTotal).toBe(4800)
  })

  it('does not apply while the admin is off, and the flag still reaches applyOverride', () => {
    const off = withAdminSwitch(LIMITS, false)
    expect(withSharedLimits(off, kept({ drafting: 1 }))).toBe(off)
    // Not even a damaged value matters while the admin is off.
    expect(withSharedLimits(off, kept('damaged'))).toBe(off)
    expect(applyOverride(withSharedLimits(off, kept({ drafting: 1 })), { draftsPerMonth: 1 })).toEqual(LIMITS)
    expect(applyStoredShared(withAdminSwitch(DICTATION, false), { dictation: 1 }).secondsPerDayTotal).toBe(1200)
  })
})

describe('sharedLimitInfo', () => {
  it('carries the default, the stored value, the lowest and the highest', () => {
    expect(sharedLimitInfo('drafting', {}, LIMITS, DICTATION, 7)).toEqual({
      default: 20_000_000, stored: null, min: 7, max: 100_000_000, ownerAmount: null, microUsdPerRupee: null, perAccount: null,
    })
    expect(sharedLimitInfo('ik', { ik: 4 }, { ...LIMITS, microUsdPerRupee: 10_000 }, DICTATION, 0)).toEqual({
      default: 3_000_000, stored: 4, min: 0, max: 12_000_000, ownerAmount: 5_000_000, microUsdPerRupee: 10_000,
      perAccount: 1_000_000,
    })
    expect(sharedLimitInfo('dictation', {}, LIMITS, DICTATION, 0)).toMatchObject({ min: 1, max: 4800, perAccount: 600 })
    expect(sharedLimitInfo('dictation', {}, LIMITS, null, 0)).toBeNull()
  })
})
