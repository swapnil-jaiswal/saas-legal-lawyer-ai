// PLAN3 piece B3 (WIRE3B W2): ledgerPeriod.ts with the rule on: switch-over (C7), auto-renew (C6), refusal only
// through capCheck, caps for ledgerCaps, damaged keys. Invented amounts, advocate ids and matter ids only.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import { capCheck } from '@arzi/core/capCheck'
import type { CapState } from '@arzi/core/capCheck'
import { PERIOD_DEFAULTS, planOf } from '@arzi/core/period'
import type { PeriodPlan, PeriodRecord } from '@arzi/core/period'
import {
  periodHistKey,
  periodKey,
  periodOnClaim,
  periodInForce,
  periodOnSettle,
  periodPlanKey,
  readPeriodHist,
} from './ledgerPeriod'
import type { PeriodClaim, PeriodNeed, StoredPeriodRecord } from './ledgerPeriod'

const A = 'sub-0001'
const T0 = Date.UTC(2030, 0, 15, 2, 0, 0) // 2030-01-15 07:30 IST
const DAY = 86_400_000
const M = (n: number) => `3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e${String(n).padStart(2, '0')}`

const baseLimits: Limits = {
  draftsPerMonth: 2,
  summaryReviewPerMonth: 2,
  pagesPerDocument: 40,
  followUpsPerDocument: 2,
  followUpWarnRemaining: 1,
  modelSpendCeilingMicroUsd: 10_000,
  ikSpendCapMicroUsdPerAccount: 5_000,
  ikSpendCapMicroUsdTotal: 12_000,
}
const on = (draftPeriod: Partial<NonNullable<Limits['draftPeriod']>> = {}): Limits =>
  ({ ...baseLimits, draftPeriod: { rule: 'on', ...draftPeriod } })
const off = (draftPeriod: Partial<NonNullable<Limits['draftPeriod']>> = {}): Limits =>
  ({ ...baseLimits, draftPeriod: { rule: 'off', ...draftPeriod } })
const draft = (matterId: string | null, max: number, paper = 'petition'): PeriodNeed => ({ matterId, paper, max })

function record(over: Partial<StoredPeriodRecord> = {}): StoredPeriodRecord {
  return {
    v: 1, n: 1, startMs: T0, enforced: true,
    plan: planOf(undefined, undefined),
    reservedMicroUsd: 0, settledMicroUsd: 0, calls: 0, drafts: 0, draftIds: [], open: {}, docs: {},
    hour: { startMs: T0, microUsd: 0 }, day: { day: '2030-01-15', microUsd: 0, drafts: 0 },
    papers: {}, usedDays: 0, lastUsedDay: null, endedMs: null, endedBy: null,
    ...over,
  }
}
const store = (entries: Record<string, unknown> = {}): Map<string, unknown> => new Map(Object.entries(entries))
const apply = (values: Map<string, unknown>, writes: Map<string, unknown>): Map<string, unknown> => {
  const next = new Map(values)
  for (const [key, value] of writes) next.set(key, value)
  return next
}
/** What the ledger (W3) does with the answer: capCheck on the period part alone (no paper, hour or day use). */
const check = (out: PeriodClaim, need: PeriodNeed, nowMs: number) => {
  const state: CapState = { period: out.caps, paper: { reservedMicroUsd: 0, settledMicroUsd: 0 }, slots: [], day: null }
  return capCheck(state, { maxMicroUsd: need.max, matterId: need.matterId }, out.plan, nowMs)
}
const plan = (over: Partial<PeriodPlan>): PeriodPlan => ({ ...planOf(undefined, undefined), ...over })

describe('C7 switch-over (rule off -> on)', () => {
  it('30 used of an effective 200 a month gives the first enforced period 170 drafts', () => {
    const window = record({ enforced: false, reservedMicroUsd: 0, settledMicroUsd: 400, drafts: 3, draftIds: [M(1), M(2), M(3)] })
    const values = store({ [periodKey(A)]: window })
    const out = periodOnClaim(values, A, draft(M(4), 100), on(), T0 + DAY, { draftsPerMonth: 200, drafted: 30 })
    expect(out.n).toBe(2)
    expect([...out.writes.keys()].sort()).toEqual([periodHistKey(A, 1), periodKey(A)].sort())
    const hist = out.writes.get(periodHistKey(A, 1)) as StoredPeriodRecord
    expect(hist).toEqual({ ...window, endedMs: T0 + DAY, endedBy: 'switch' })
    const fresh = out.writes.get(periodKey(A)) as PeriodRecord
    expect(fresh.enforced).toBe(true)
    expect(fresh.plan.drafts).toBe(170)
    expect(fresh.plan.microUsd).toBe(PERIOD_DEFAULTS.microUsd)
    expect(fresh.startMs).toBe(T0 + DAY)
    expect(fresh.settledMicroUsd).toBe(0)
    expect(fresh.reservedMicroUsd).toBe(100)
    expect(fresh.drafts).toBe(0)
    expect(out.plan.drafts).toBe(170)
    expect(out.caps).toEqual({ startMs: T0 + DAY, reservedMicroUsd: 0, settledMicroUsd: 0, drafts: 0, openMatters: [], draftIds: [] })
  })

  it('the plan drafts stay when the month leaves fewer; 0 (no limit) stays 0; no month figures = the plan', () => {
    const values = store({ [periodKey(A)]: record({ enforced: false }) })
    const fewer = periodOnClaim(values, A, draft(M(4), 100), on({ drafts: 50 }), T0, { draftsPerMonth: 40, drafted: 30 })
    expect((fewer.writes.get(periodKey(A)) as PeriodRecord).plan.drafts).toBe(50)
    const over = periodOnClaim(values, A, draft(M(4), 100), on({ drafts: 50 }), T0, { draftsPerMonth: 10, drafted: 30 })
    expect((over.writes.get(periodKey(A)) as PeriodRecord).plan.drafts).toBe(50)
    const noLimit = store({ [periodKey(A)]: record({ enforced: false }), [periodPlanKey(A)]: { v: 1, drafts: 0 } })
    const zero = periodOnClaim(noLimit, A, draft(M(4), 100), on(), T0, { draftsPerMonth: 200, drafted: 30 })
    expect((zero.writes.get(periodKey(A)) as PeriodRecord).plan.drafts).toBe(0)
    const none = periodOnClaim(values, A, draft(M(4), 100), on({ drafts: 50 }), T0)
    expect((none.writes.get(periodKey(A)) as PeriodRecord).plan.drafts).toBe(50)
  })

  it('an advocate with no period yet starts an enforced one with the switch-over drafts', () => {
    const out = periodOnClaim(store(), A, draft(M(1), 100), on(), T0, { draftsPerMonth: 200, drafted: 30 })
    expect(out.n).toBe(1)
    expect([...out.writes.keys()]).toEqual([periodKey(A)])
    const fresh = out.writes.get(periodKey(A)) as PeriodRecord
    expect(fresh.enforced).toBe(true)
    expect(fresh.plan.drafts).toBe(170)
  })

  it('a document call also closes the counted window; with no period it starts none', () => {
    const values = store({ [periodKey(A)]: record({ enforced: false }) })
    const out = periodOnClaim(values, A, draft(null, 50, 'summary'), on(), T0, { draftsPerMonth: 200, drafted: 30 })
    expect(out.n).toBe(2)
    expect((out.writes.get(periodHistKey(A, 1)) as PeriodRecord).endedBy).toBe('switch')
    expect((out.writes.get(periodKey(A)) as PeriodRecord).open).toEqual({})
    const none = periodOnClaim(store(), A, draft(null, 50, 'summary'), on(), T0)
    expect(none).toEqual({ n: null, refusal: null, caps: null, plan: planOf(on().draftPeriod, {}), writes: new Map() })
  })

  it('an enforced period is not switched again, and a closed enforced record starts n + 1 with the plan, no boost', () => {
    const running = store({ [periodKey(A)]: record({ settledMicroUsd: 50 }) })
    const join = periodOnClaim(running, A, draft(M(1), 100), on(), T0 + 1000, { draftsPerMonth: 200, drafted: 30 })
    expect(join.n).toBe(1)
    expect([...join.writes.keys()]).toEqual([periodKey(A)])
    expect((join.writes.get(periodKey(A)) as PeriodRecord).reservedMicroUsd).toBe(100)
    const closed = store({ [periodKey(A)]: record({ endedMs: T0, endedBy: 'renewed' }) })
    const next = periodOnClaim(closed, A, draft(M(1), 100), on(), T0 + DAY, { draftsPerMonth: 200, drafted: 30 })
    expect(next.n).toBe(2)
    expect((next.writes.get(periodKey(A)) as PeriodRecord).plan.drafts).toBe(PERIOD_DEFAULTS.drafts)
  })
})

describe('C6 auto-renew', () => {
  const ended = record({ plan: plan({ microUsd: 1_000, drafts: 5, days: 3 }), settledMicroUsd: 400, calls: 2,
    reservedMicroUsd: 100, open: { [M(1)]: 1 }, docs: { [M(1)]: 100 }, papers: { petition: { calls: 2, microUsd: 500, drafts: 1 } },
    drafts: 1, draftIds: [M(2)] })

  it('ON: the claim that finds an ended period moves it to history n (renewedBy auto) and starts n + 1 in one step', () => {
    const values = store({ [periodKey(A)]: ended, [periodPlanKey(A)]: { v: 1, autoRenew: true, microUsd: 2_000 } })
    const now = T0 + 3 * DAY
    const out = periodOnClaim(values, A, draft(M(3), 100), on(), now)
    expect(out.n).toBe(2)
    expect([...out.writes.keys()].sort()).toEqual([periodHistKey(A, 1), periodKey(A)].sort())
    const hist = out.writes.get(periodHistKey(A, 1)) as StoredPeriodRecord
    expect(hist).toEqual({ ...ended, endedMs: now, endedBy: 'days', renewedBy: 'auto' })
    expect(readPeriodHist(apply(values, out.writes), A, 1)?.renewedBy).toBe('auto')
    const fresh = out.writes.get(periodKey(A)) as PeriodRecord
    expect(fresh.n).toBe(2)
    expect(fresh.enforced).toBe(true)
    expect(fresh.startMs).toBe(now)
    expect(fresh.plan).toEqual(planOf(on().draftPeriod, { autoRenew: true, microUsd: 2_000 }))
    expect(fresh.reservedMicroUsd).toBe(100)
    expect(check(out, draft(M(3), 100), now).first).toBeNull()
  })

  it('ON renews on the dollar end and the draft end too; one micro-USD below the end does not renew', () => {
    const values = store({ [periodKey(A)]: ended, [periodPlanKey(A)]: { v: 1, autoRenew: true } })
    // 400 settled + 100 running + 500 = 1_000: at the limit, still fits.
    const fits = periodOnClaim(values, A, draft(M(2), 500), on(), T0 + 1000)
    expect(fits.n).toBe(1)
    expect(fits.writes.has(periodHistKey(A, 1))).toBe(false)
    const dollars = periodOnClaim(values, A, draft(M(2), 501), on(), T0 + 1000)
    expect(dollars.n).toBe(2)
    expect((dollars.writes.get(periodHistKey(A, 1)) as StoredPeriodRecord).endedBy).toBe('dollars')
    const full = store({ [periodKey(A)]: record({ plan: plan({ drafts: 2 }), drafts: 1, draftIds: [M(1)], open: { [M(2)]: 1 } }),
      [periodPlanKey(A)]: { v: 1, autoRenew: true } })
    const drafts = periodOnClaim(full, A, draft(M(3), 100), on(), T0 + 1000)
    expect((drafts.writes.get(periodHistKey(A, 1)) as StoredPeriodRecord).endedBy).toBe('drafts')
  })

  it('OFF: an ended period is kept, and capCheck refuses period_* with untilMs null', () => {
    const values = store({ [periodKey(A)]: ended })
    const days = periodOnClaim(values, A, draft(M(3), 100), on(), T0 + 3 * DAY)
    expect(days.n).toBe(1)
    expect(days.writes.has(periodHistKey(A, 1))).toBe(false)
    expect(check(days, draft(M(3), 100), T0 + 3 * DAY).first).toEqual({ limit: 'period_days', untilMs: null })
    const dollars = periodOnClaim(values, A, draft(null, 501, 'summary'), on(), T0 + 1000)
    expect(check(dollars, draft(null, 501, 'summary'), T0 + 1000).first).toEqual({ limit: 'period_dollars', untilMs: null })
    expect(check(dollars, draft(null, 500, 'summary'), T0 + 1000).first).toBeNull()
    const full = store({ [periodKey(A)]: record({ plan: plan({ drafts: 2 }), drafts: 1, draftIds: [M(1)], open: { [M(2)]: 1 } }) })
    const drafts = periodOnClaim(full, A, draft(M(3), 100), on(), T0 + 1000)
    expect(check(drafts, draft(M(3), 100), T0 + 1000).first).toEqual({ limit: 'period_drafts', untilMs: null })
    // A matter already open or counted is no new draft.
    expect(check(drafts, draft(M(2), 100), T0 + 1000).first).toBeNull()
    expect(check(drafts, draft(M(1), 100), T0 + 1000).first).toBeNull()
  })

  it('settle of a call claimed before the renewal lands in history n; the new period is untouched', () => {
    const values = store({ [periodKey(A)]: ended, [periodPlanKey(A)]: { v: 1, autoRenew: true } })
    const renewed = apply(values, periodOnClaim(values, A, draft(M(3), 100), on(), T0 + 3 * DAY).writes)
    const writes = periodOnSettle(renewed, { account: A, period: 1, paper: 'petition', microUsd: 100, matterId: M(1) }, 70, false,
      T0 + 3 * DAY + 1000)
    expect([...writes.keys()]).toEqual([periodHistKey(A, 1)])
    const hist = writes.get(periodHistKey(A, 1)) as StoredPeriodRecord
    expect(hist.reservedMicroUsd).toBe(0)
    expect(hist.settledMicroUsd).toBe(470)
    expect(hist.drafts).toBe(2)
    expect(hist.open).toEqual({})
    expect(hist.endedBy).toBe('days')
    expect(hist.renewedBy).toBe('auto')
    expect((renewed.get(periodKey(A)) as PeriodRecord).reservedMicroUsd).toBe(100)
  })

  it('ON: an auto-renewal keeps at most 120 history rows: it deletes row n - 120, and not before n 121', () => {
    const values = store({ [periodKey(A)]: { ...ended, n: 120 }, [periodPlanKey(A)]: { v: 1, autoRenew: true } })
    const at120 = periodOnClaim(values, A, draft(M(3), 100), on(), T0 + 3 * DAY)
    expect(at120.writes.has(periodHistKey(A, 120))).toBe(true)
    expect(at120.writes.has(periodHistKey(A, 0))).toBe(false)
    expect([...at120.writes.keys()].sort()).toEqual([periodHistKey(A, 120), periodKey(A)].sort())
    const over = store({ [periodKey(A)]: { ...ended, n: 121 }, [periodPlanKey(A)]: { v: 1, autoRenew: true } })
    const at121 = periodOnClaim(over, A, draft(M(3), 100), on(), T0 + 3 * DAY)
    expect(at121.n).toBe(122)
    expect(at121.writes.get(periodHistKey(A, 121))).toMatchObject({ endedBy: 'days', renewedBy: 'auto' })
    // A null value is a plain delete in the claim step's writes (ledgerDo.ts applyWrites): row 1 goes.
    expect(at121.writes.has(periodHistKey(A, 1))).toBe(true)
    expect(at121.writes.get(periodHistKey(A, 1))).toBeNull()
    expect([...at121.writes.keys()].sort()).toEqual([periodHistKey(A, 1), periodHistKey(A, 121), periodKey(A)].sort())
  })
})

describe('caps and plan for capCheck', () => {
  it('caps are the period before this call; a counted draft with a running call is counted once', () => {
    const r = record({ reservedMicroUsd: 30, settledMicroUsd: 70, drafts: 1, draftIds: [M(1)], open: { [M(1)]: 1, [M(2)]: 2 } })
    const out = periodOnClaim(store({ [periodKey(A)]: r }), A, draft(M(3), 100), on(), T0 + 1000)
    expect(out.caps).toEqual({ startMs: T0, reservedMicroUsd: 30, settledMicroUsd: 70, drafts: 1, openMatters: [M(2)], draftIds: [M(1)] })
    // 1 counted + 1 open + this new one = 3 drafts: fits a plan of 3, not of 2.
    const three = periodOnClaim(store({ [periodKey(A)]: { ...r, plan: plan({ drafts: 3 }) } }), A, draft(M(3), 100), on(), T0)
    expect(check(three, draft(M(3), 100), T0).first).toBeNull()
    const two = periodOnClaim(store({ [periodKey(A)]: { ...r, plan: plan({ drafts: 2 }) } }), A, draft(M(3), 100), on(), T0)
    expect(check(two, draft(M(3), 100), T0).first).toEqual({ limit: 'period_drafts', untilMs: null })
  })

  it('the plan keeps the period ends of the record and takes the window limits from the plan in force', () => {
    const r = record({ plan: plan({ microUsd: 7_000, drafts: 7, days: 7, perHourMicroUsd: 1_000 }) })
    const values = store({ [periodKey(A)]: r, [periodPlanKey(A)]: { v: 1, microUsd: 9_000, perHourMicroUsd: 2_000 } })
    const out = periodOnClaim(values, A, draft(M(1), 100), on(), T0)
    expect(out.plan).toEqual({ ...planOf(on().draftPeriod, { perHourMicroUsd: 2_000 }), microUsd: 7_000, drafts: 7, days: 7 })
  })

  it('rule off: caps (dry run) describe the window as found, before it rolls', () => {
    const r = record({ enforced: false, plan: plan({ microUsd: 1_000 }), settledMicroUsd: 600 })
    const out = periodOnClaim(store({ [periodKey(A)]: r }), A, draft(M(2), 600), off(), T0 + 1000)
    expect(out.n).toBe(2)
    expect(out.caps?.settledMicroUsd).toBe(600)
    expect(check(out, draft(M(2), 600), T0 + 1000).first).toEqual({ limit: 'period_dollars', untilMs: null })
    expect((out.writes.get(periodKey(A)) as PeriodRecord).enforced).toBe(false)
  })

  it('0 is no limit of that kind: a window with dollars and days 0 never ends on them', () => {
    const r = record({ plan: plan({ microUsd: 0, days: 0 }), settledMicroUsd: 99_000_000 })
    const values = store({ [periodKey(A)]: r, [periodPlanKey(A)]: { v: 1, autoRenew: true } })
    const out = periodOnClaim(values, A, draft(M(1), 5_000_000), on(), T0 + 400 * DAY)
    expect(out.n).toBe(1)
    expect(out.writes.has(periodHistKey(A, 1))).toBe(false)
    const offOut = periodOnClaim(store({ [periodKey(A)]: { ...r, enforced: false } }), A, draft(M(1), 5_000_000), off(), T0 + 400 * DAY)
    expect(offOut.n).toBe(1)
  })
})

describe('damaged keys', () => {
  it('rule on: a damaged period refuses (throws unreadable, the claim answers 503) and writes nothing', () => {
    const values = store({ [periodKey(A)]: { v: 1, n: 1 } })
    expect(() => periodOnClaim(values, A, draft(M(1), 100), on(), T0)).toThrow(`usage ledger storage is unreadable: ${periodKey(A)}`)
    expect(() => periodOnClaim(values, A, draft(null, 100, 'summary'), on(), T0)).toThrow(/unreadable/)
    const badRenewed = store({ [periodKey(A)]: { ...record(), renewedBy: 'someone' } })
    expect(() => periodOnClaim(badRenewed, A, draft(M(1), 100), on(), T0)).toThrow(/unreadable/)
  })

  it('rule on: a damaged advPlan refuses; it never lifts a limit', () => {
    const values = store({ [periodKey(A)]: record(), [periodPlanKey(A)]: { v: 1, microUsd: -5 } })
    expect(() => periodOnClaim(values, A, draft(M(1), 100), on(), T0)).toThrow(`usage ledger storage is unreadable: ${periodPlanKey(A)}`)
  })

  it('rule off: the same damaged keys never stop a claim', () => {
    const period = store({ [periodKey(A)]: { v: 1, n: 1 } })
    expect(periodOnClaim(period, A, draft(M(1), 100), off(), T0).n).toBeNull()
    const own = store({ [periodPlanKey(A)]: { v: 1, microUsd: -5 } })
    expect(periodOnClaim(own, A, draft(M(1), 100), off(), T0).n).toBe(1)
  })

  it('ON: a removed record moves to history (endedBy removed) and starts n + 1, whatever autoRenew says', () => {
    const removed = record({ endedMs: T0 + 500, endedBy: 'removed', settledMicroUsd: 300 })
    for (const autoRenew of [false, true]) {
      const values = store({ [periodKey(A)]: removed, [periodPlanKey(A)]: { v: 1, autoRenew } })
      const doc = periodOnClaim(values, A, draft(null, 100, 'summary'), on(), T0 + 1000)
      expect(doc.n).toBeNull()
      const out = periodOnClaim(values, A, draft(M(1), 100), on(), T0 + 2000)
      expect(out.n).toBe(2)
      const hist = out.writes.get(periodHistKey(A, 1)) as StoredPeriodRecord
      expect(hist).toMatchObject({ n: 1, endedMs: T0 + 500, endedBy: 'removed' })
      expect(hist.renewedBy).toBeUndefined()
      const fresh = out.writes.get(periodKey(A)) as PeriodRecord
      expect(fresh).toMatchObject({ n: 2, endedMs: null, endedBy: null })
    }
  })

  it('a bad month figure is a caller error', () => {
    const values = store({ [periodKey(A)]: record({ enforced: false }) })
    expect(() => periodOnClaim(values, A, draft(M(1), 100), on(), T0, { draftsPerMonth: -1, drafted: 0 })).toThrow(RangeError)
  })
})

describe('periodInForce mirrors claimRuleOn fresh-period cases', () => {
  const need: PeriodNeed = { matterId: M(9), paper: 'petition', max: 100 }
  const endedByDays = record({ startMs: T0, plan: plan({ days: 1 }) })
  const auto = plan({ autoRenew: true })

  it('rule on: an enforced window ended by days, dollars or drafts is not in force with autoRenew on', () => {
    expect(periodInForce(endedByDays, 'on', T0 + 2 * DAY, need, auto)).toBeNull()
    const byDollars = record({ plan: plan({ microUsd: 500 }), settledMicroUsd: 500 })
    expect(periodInForce(byDollars, 'on', T0, need, auto)).toBeNull()
    const byDrafts = record({ plan: plan({ drafts: 1 }), drafts: 1, draftIds: [M(1)] })
    expect(periodInForce(byDrafts, 'on', T0, need, auto)).toBeNull()
    // A window still fitting stays in force, and one ended with autoRenew off stays in force for its stop.
    const running = record({ plan: plan({ microUsd: 500, drafts: 1, days: 1 }), settledMicroUsd: 100 })
    expect(periodInForce(running, 'on', T0, need, auto)).toBe(running)
    expect(periodInForce(endedByDays, 'on', T0 + 2 * DAY, need, plan({ autoRenew: false }))).toBe(endedByDays)
  })

  it('rule on: unenforced and ended records are not in force; rule off keeps the record as it stands', () => {
    const unenforced = record({ enforced: false })
    const closed = record({ endedMs: T0, endedBy: 'removed' })
    expect(periodInForce(unenforced, 'on', T0, need, auto)).toBeNull()
    expect(periodInForce(closed, 'on', T0, need, auto)).toBeNull()
    expect(periodInForce(unenforced, 'off', T0, need, auto)).toBe(unenforced)
    expect(periodInForce(closed, 'off', T0, need, auto)).toBe(closed)
    expect(periodInForce(endedByDays, 'off', T0 + 2 * DAY, need, auto)).toBe(endedByDays)
  })
})
