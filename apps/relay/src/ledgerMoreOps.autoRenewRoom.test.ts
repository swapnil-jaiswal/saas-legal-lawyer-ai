// Allowance read, autoRenew on: the period's dollar room does not apply because the next claim renews it.
import { describe, expect, it } from 'vitest'
import { indiaDay } from '@arzi/core/indiaTime'
import type { Limits } from '@arzi/core/types'
import type { PeriodPlan, PeriodRecord } from '@arzi/core/period'
import { planOf } from '@arzi/core/period'
import { capCheck } from '@arzi/core/capCheck'
import { applyMoreOp } from './ledgerMoreOps'
import { readingEstimateRooms } from './ledgerReadingEstimate'
import { periodOnClaim } from './ledgerPeriod'

const ACC = 'sub-0001'
const NOW = Date.UTC(2030, 0, 15, 6, 0, 0)
const base: Omit<Limits, 'draftPeriod'> = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
}
const SETTING = {
  microUsd: 10_000_000, drafts: 10, days: 10, perDocumentMicroUsd: 3_000_000, perHourMicroUsd: 2_000_000,
  perDayMicroUsd: 4_000_000, draftsPerDay: 5, autoRenew: true,
} as const
const limits: Limits = { ...base, draftPeriod: { rule: 'on', ...SETTING } }
const PLAN: PeriodPlan = planOf(limits.draftPeriod, {})

function period(over: Partial<PeriodRecord> = {}): PeriodRecord {
  return {
    v: 1, n: 1, startMs: NOW, enforced: true, plan: PLAN,
    reservedMicroUsd: 0, settledMicroUsd: 0, calls: 3, drafts: 4,
    draftIds: ['m1', 'm2', 'm3', 'm4'], open: {}, docs: {},
    hour: { startMs: NOW, microUsd: 0 }, day: { day: indiaDay(NOW), microUsd: 0, drafts: 0 },
    papers: {}, usedDays: 2, lastUsedDay: indiaDay(NOW), endedMs: null, endedBy: null, ...over,
  }
}

describe('allowance read with autoRenew on', () => {
  it('leaves the period dollar room out of leftMicroUsd when the period is still running', () => {
    const values = new Map<string, unknown>([
      [`period:${ACC}`, period({ settledMicroUsd: 9_500_000 })],
    ])
    const out = applyMoreOp(values, { op: 'allowance', account: ACC, limits, nowMs: NOW })
    const view = out.result as { leftMicroUsd: number | null; pct: number }
    // The hour limit leaves 2_000_000; the period's own 500_000 renews on the next claim instead of stopping it.
    expect(view.leftMicroUsd).toBe(2_000_000)
  })

  it('autoRenew: the room is the fresh period full amount, joined with the hour limit', () => {
    const oneM = { ...SETTING, microUsd: 1_000_000, drafts: 0, days: 0, perDocumentMicroUsd: 0,
      perHourMicroUsd: 2_000_000, perDayMicroUsd: 0, draftsPerDay: 0, autoRenew: true }
    const l: Limits = { ...base, draftPeriod: { rule: 'on', ...oneM } }
    const plan = planOf(l.draftPeriod, {})
    const values = new Map<string, unknown>([
      [`period:${ACC}`, period({ plan, settledMicroUsd: 400_000 })],
    ])
    const out = applyMoreOp(values, { op: 'allowance', account: ACC, limits: l, nowMs: NOW })
    const view = out.result as { leftMicroUsd: number | null }
    expect(view.leftMicroUsd).toBe(1_000_000)
    // The real claim code accepts a call of exactly that room and refuses one micro-USD more.
    const need = { matterId: 'm5', paper: 'other' as const, max: 1_000_000 }
    const accepted = periodOnClaim(values, ACC, need, l, NOW)
    expect(capCheck({ period: accepted.caps, paper: { reservedMicroUsd: 0, settledMicroUsd: 0 }, slots: [], day: null },
      { maxMicroUsd: need.max, matterId: need.matterId }, accepted.plan, NOW).first).toBeNull()
    const more = { ...need, max: 1_000_001 }
    const refused = periodOnClaim(values, ACC, more, l, NOW)
    expect(capCheck({ period: refused.caps, paper: { reservedMicroUsd: 0, settledMicroUsd: 0 }, slots: [], day: null },
      { maxMicroUsd: more.max, matterId: more.matterId }, refused.plan, NOW).first?.limit).toBe('period_dollars')
  })

  it('autoRenew: with no hour or day limit the room is the fresh period full amount, never null', () => {
    const oneM = { ...SETTING, microUsd: 1_000_000, drafts: 0, days: 0, perDocumentMicroUsd: 0,
      perHourMicroUsd: 0, perDayMicroUsd: 0, draftsPerDay: 0, autoRenew: true }
    const l: Limits = { ...base, draftPeriod: { rule: 'on', ...oneM } }
    const plan = planOf(l.draftPeriod, {})
    const values = new Map<string, unknown>([
      [`period:${ACC}`, period({ plan, settledMicroUsd: 400_000 })],
    ])
    const out = applyMoreOp(values, { op: 'allowance', account: ACC, limits: l, nowMs: NOW })
    expect((out.result as { leftMicroUsd: number | null }).leftMicroUsd).toBe(1_000_000)
  })

  it('still measures the period room without autoRenew', () => {
    const off: Limits = { ...base, draftPeriod: { rule: 'on', ...SETTING, autoRenew: false } }
    const values = new Map<string, unknown>([
      [`period:${ACC}`, period({ settledMicroUsd: 9_500_000, plan: planOf(off.draftPeriod, {}) })],
    ])
    const out = applyMoreOp(values, { op: 'allowance', account: ACC, limits: off, nowMs: NOW })
    expect((out.result as { leftMicroUsd: number | null }).leftMicroUsd).toBe(500_000)
  })

  // Finding 7: a plan changed mid-period under autoRenew. The running cap is 10_000_000 with 9_500_000 spent; the
  // in-force plan may be lowered, raised, unchanged or 0 (no limit). Both reads show the same room the real claim
  // code accepts: a call of exactly that room passes capCheck, one micro-USD more meets period_dollars.
  const RUNNING = planOf({ rule: 'on', ...SETTING, drafts: 0, days: 0, perDocumentMicroUsd: 0,
    perHourMicroUsd: 0, perDayMicroUsd: 0, draftsPerDay: 0, autoRenew: true } as const, {})
  for (const [label, cap, room] of [
    ['lowered', 1_000_000, 1_000_000],
    ['raised', 20_000_000, 20_000_000],
    ['unchanged', 10_000_000, 10_000_000],
  ] as const) {
    it(`autoRenew plan ${label}: both reads show the room the claim accepts to the micro-USD`, () => {
      const l: Limits = { ...base, draftPeriod: { rule: 'on', microUsd: cap, drafts: 0, days: 0,
        perDocumentMicroUsd: 0, perHourMicroUsd: 0, perDayMicroUsd: 0, draftsPerDay: 0, autoRenew: true } }
      const values = new Map<string, unknown>([
        [`period:${ACC}`, period({ plan: RUNNING, settledMicroUsd: 9_500_000 })],
      ])
      const out = applyMoreOp(values, { op: 'allowance', account: ACC, limits: l, nowMs: NOW })
      expect((out.result as { leftMicroUsd: number | null }).leftMicroUsd).toBe(room)
      expect(readingEstimateRooms(values, ACC, l, NOW)).toEqual([{ limit: room, used: 0 }])
      for (const max of [room, room + 1]) {
        const claim = periodOnClaim(values, ACC, { matterId: 'm9', paper: 'other', max }, l, NOW)
        const checked = capCheck({ period: claim.caps, paper: { reservedMicroUsd: 0, settledMicroUsd: 0 },
          slots: [], day: null }, { maxMicroUsd: max, matterId: 'm9' }, claim.plan, NOW)
        expect(checked.first?.limit ?? null).toBe(max === room ? null : 'period_dollars')
      }
    })
  }

  it('autoRenew plan 0: no dollar room in either read, and the claim reads 0 as no limit', () => {
    const l: Limits = { ...base, draftPeriod: { rule: 'on', microUsd: 0, drafts: 0, days: 0,
      perDocumentMicroUsd: 0, perHourMicroUsd: 0, perDayMicroUsd: 0, draftsPerDay: 0, autoRenew: true } }
    const values = new Map<string, unknown>([
      [`period:${ACC}`, period({ plan: RUNNING, settledMicroUsd: 9_500_000 })],
    ])
    const out = applyMoreOp(values, { op: 'allowance', account: ACC, limits: l, nowMs: NOW })
    expect((out.result as { leftMicroUsd: number | null }).leftMicroUsd).toBeNull()
    expect(readingEstimateRooms(values, ACC, l, NOW)).toEqual([])
    for (const max of [50_000_000, 50_000_001]) {
      const claim = periodOnClaim(values, ACC, { matterId: 'm9', paper: 'other', max }, l, NOW)
      const checked = capCheck({ period: claim.caps, paper: { reservedMicroUsd: 0, settledMicroUsd: 0 },
        slots: [], day: null }, { maxMicroUsd: max, matterId: 'm9' }, claim.plan, NOW)
      expect(checked.first).toBeNull()
    }
  })
})
