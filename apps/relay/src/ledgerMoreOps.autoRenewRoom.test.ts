// Allowance read, autoRenew on: the period's dollar room does not apply because the next claim renews it.
import { describe, expect, it } from 'vitest'
import { indiaDay } from '@arzi/core/indiaTime'
import type { Limits } from '@arzi/core/types'
import type { PeriodPlan, PeriodRecord } from '@arzi/core/period'
import { planOf } from '@arzi/core/period'
import { applyMoreOp } from './ledgerMoreOps'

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

  it('still measures the period room without autoRenew', () => {
    const off: Limits = { ...base, draftPeriod: { rule: 'on', ...SETTING, autoRenew: false } }
    const values = new Map<string, unknown>([
      [`period:${ACC}`, period({ settledMicroUsd: 9_500_000, plan: planOf(off.draftPeriod, {}) })],
    ])
    const out = applyMoreOp(values, { op: 'allowance', account: ACC, limits: off, nowMs: NOW })
    expect((out.result as { leftMicroUsd: number | null }).leftMicroUsd).toBe(500_000)
  })
})
