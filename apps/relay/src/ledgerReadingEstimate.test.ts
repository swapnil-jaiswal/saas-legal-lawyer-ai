// PLAN3 3b/3c review fix H2: with draftPeriod.rule off a counted window must answer no room left, so the cost
// notice never warns of a limit that is not enforced. Pure: values in, rooms out, nowMs an argument.
import { describe, expect, it } from 'vitest'
import { indiaDay } from '@arzi/core/indiaTime'
import type { Limits } from '@arzi/core/types'
import type { PeriodPlan, PeriodRecord } from '@arzi/core/period'
import { planOf } from '@arzi/core/period'
import { readingEstimateRooms } from './ledgerReadingEstimate'

const ACC = 'sub-0001'
const NOW = Date.UTC(2030, 0, 15, 6, 0, 0)
const DAY_MS = 86_400_000

const base: Omit<Limits, 'draftPeriod'> = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
}
const SETTING = {
  microUsd: 10_000_000, drafts: 10, days: 10, perDocumentMicroUsd: 3_000_000, perHourMicroUsd: 2_000_000,
  perDayMicroUsd: 4_000_000, draftsPerDay: 5, autoRenew: false,
} as const
const limitsOf = (rule: 'off' | 'on'): Limits => ({ ...base, draftPeriod: { rule, ...SETTING } })
const PLAN: PeriodPlan = planOf(limitsOf('on').draftPeriod, {})

const period = (over: Partial<PeriodRecord> = {}): PeriodRecord => ({
  v: 1, n: 1, startMs: NOW, enforced: false, plan: PLAN,
  reservedMicroUsd: 0, settledMicroUsd: 1_000_000, calls: 1, drafts: 1, draftIds: ['m1'], open: {}, docs: {},
  hour: { startMs: NOW, microUsd: 0 }, day: { day: indiaDay(NOW), microUsd: 0, drafts: 0 },
  papers: {}, usedDays: 1, lastUsedDay: indiaDay(NOW), endedMs: null, endedBy: null, ...over,
})

describe('readingEstimateRooms', () => {
  it('H2: rule off answers null even while a counted window runs (no fake limit in the cost notice)', () => {
    const values = new Map<string, unknown>([['period:' + ACC, period()]])
    expect(readingEstimateRooms(values, ACC, limitsOf('off'), NOW)).toBeNull()
    // An old window under rule off too.
    const old = new Map<string, unknown>([['period:' + ACC, period({ startMs: NOW - 40 * DAY_MS })]])
    expect(readingEstimateRooms(old, ACC, limitsOf('off'), NOW)).toBeNull()
  })

  it('rule on still answers the allowance, day and document rooms of an enforced in-force period', () => {
    // Finding 1: an enforced period in force is the one whose spend counts.
    const values = new Map<string, unknown>([['period:' + ACC, period({ enforced: true })]])
    expect(readingEstimateRooms(values, ACC, limitsOf('on'), NOW)).toEqual([
      { limit: 10_000_000, used: 1_000_000 },
      { limit: 4_000_000, used: 0 },
      { limit: 3_000_000, used: 0 },
    ])
  })

  it('finding 1: rule on does not count old spend in an unenforced window (the claim starts a fresh period)', () => {
    const old = new Map<string, unknown>([
      ['period:' + ACC, period({ enforced: false, startMs: NOW - 40 * DAY_MS, settledMicroUsd: 9_000_000 })],
    ])
    expect(readingEstimateRooms(old, ACC, limitsOf('on'), NOW)).toEqual([
      { limit: 10_000_000, used: 0 },
      { limit: 4_000_000, used: 0 },
      { limit: 3_000_000, used: 0 },
    ])
  })

  it('finding 1: rule on gives no allowance room entry for a removed ended period (a document call is outside it)', () => {
    // capCheck skips period dollars for a document call with no period (core capCheck.ts:44).
    const removed = new Map<string, unknown>([
      ['period:' + ACC, period({
        enforced: true, endedMs: NOW - DAY_MS, endedBy: 'removed', settledMicroUsd: 10_000_000,
      })],
    ])
    expect(readingEstimateRooms(removed, ACC, limitsOf('on'), NOW)).toEqual([
      { limit: 4_000_000, used: 0 },
      { limit: 3_000_000, used: 0 },
    ])
  })

  it('rule on gives no allowance room entry with no period either: the same as a removed period', () => {
    expect(readingEstimateRooms(new Map(), ACC, limitsOf('on'), NOW)).toEqual([
      { limit: 4_000_000, used: 0 },
      { limit: 3_000_000, used: 0 },
    ])
  })

  it('rule on, autoRenew on: an ended enforced window is renewed, so the room is the in-force plan full allowance', () => {
    const autoPlan = new Map<string, unknown>([['advPlan:' + ACC, { v: 1, autoRenew: true }]])
    const ended = new Map(autoPlan)
    ended.set('period:' + ACC, period({
      enforced: true, startMs: NOW - 40 * DAY_MS, settledMicroUsd: 10_000_000,
    }))
    expect(readingEstimateRooms(ended, ACC, limitsOf('on'), NOW)).toEqual([
      { limit: 10_000_000, used: 0 },
      { limit: 4_000_000, used: 0 },
      { limit: 3_000_000, used: 0 },
    ])
    // A window still running with autoRenew on renews on the next claim, so the room is the fresh full allowance.
    const running = new Map(autoPlan)
    running.set('period:' + ACC, period({ enforced: true, settledMicroUsd: 1_000_000 }))
    expect(readingEstimateRooms(running, ACC, limitsOf('on'), NOW)).toEqual([
      { limit: 10_000_000, used: 0 },
      { limit: 4_000_000, used: 0 },
      { limit: 3_000_000, used: 0 },
    ])
  })

  it('rule on, autoRenew off: an ended enforced window keeps its spend as the allowance room used', () => {
    const ended = new Map<string, unknown>([
      ['period:' + ACC, period({ enforced: true, startMs: NOW - 40 * DAY_MS, settledMicroUsd: 9_000_000 })],
    ])
    expect(readingEstimateRooms(ended, ACC, limitsOf('on'), NOW)).toEqual([
      { limit: 10_000_000, used: 9_000_000 },
      { limit: 4_000_000, used: 0 },
      { limit: 3_000_000, used: 0 },
    ])
  })

  it('rule off: nothing changes with no period, a removed period or an autoRenew-ended window', () => {
    expect(readingEstimateRooms(new Map(), ACC, limitsOf('off'), NOW)).toBeNull()
    const removed = new Map<string, unknown>([
      ['period:' + ACC, period({ enforced: true, endedMs: NOW - DAY_MS, endedBy: 'removed' })],
    ])
    expect(readingEstimateRooms(removed, ACC, limitsOf('off'), NOW)).toBeNull()
    const auto = new Map<string, unknown>([
      ['advPlan:' + ACC, { v: 1, autoRenew: true }],
      ['period:' + ACC, period({ enforced: true, startMs: NOW - 40 * DAY_MS })],
    ])
    expect(readingEstimateRooms(auto, ACC, limitsOf('off'), NOW)).toBeNull()
  })
})
