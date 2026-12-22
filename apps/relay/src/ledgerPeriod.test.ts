// PLAN3 piece A1: period records (ledgerPeriod.ts). Pure tests: invented amounts, advocate ids and matter ids only.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import { PERIOD_DEFAULTS, PERIOD_DRAFT_IDS_MAX, PERIOD_OPEN_MAX, PAPER_KEYS_MAX } from '@arzi/core/period'
import type { PeriodRecord } from '@arzi/core/period'
import { planOf } from '@arzi/core/period'
import { capCheck } from '@arzi/core/capCheck'
import { averageCostPerDraft } from '@arzi/core/periodFigures'
import {
  capsOf,
  periodHistKey,
  periodKey,
  periodOnClaim,
  periodOnRelease,
  periodOnSettle,
  periodPlanKey,
  readPeriod,
  readPeriodHist,
  readPeriodPlan,
} from './ledgerPeriod'
import type { PeriodNeed, PeriodResRef } from './ledgerPeriod'

const A = 'sub-0001'
const T0 = Date.UTC(2030, 0, 15, 2, 0, 0) // 2030-01-15 07:30 IST
const HOUR = 3_600_000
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
const withPeriod = (draftPeriod: Partial<NonNullable<Limits['draftPeriod']>>): Limits => ({
  ...baseLimits,
  draftPeriod: { rule: 'off', ...draftPeriod },
})
const draft = (matterId: string | null, max: number, paper = 'petition'): PeriodNeed => ({ matterId, paper, max })
const res = (over: Partial<PeriodResRef> = {}): PeriodResRef => ({
  account: A, period: 1, paper: 'petition', microUsd: 100, matterId: M(1), atMs: T0, ...over,
})

function record(over: Partial<PeriodRecord> = {}): PeriodRecord {
  return {
    v: 1, n: 1, startMs: T0, enforced: false,
    plan: planOf(undefined, undefined),
    reservedMicroUsd: 0, settledMicroUsd: 0, calls: 0, drafts: 0, draftIds: [], open: {}, docs: {},
    hour: { startMs: T0, microUsd: 0 }, day: { day: '2030-01-15', microUsd: 0, drafts: 0 },
    papers: {}, usedDays: 0, lastUsedDay: null, endedMs: null, endedBy: null,
    ...over,
  }
}
const store = (entries: Record<string, unknown> = {}): Map<string, unknown> => new Map(Object.entries(entries))

describe('keys and readers', () => {
  it('names the three keys', () => {
    expect(periodKey(A)).toBe(`period:${A}`)
    expect(periodHistKey(A, 3)).toBe(`periodHist:${A}:3`)
    expect(periodPlanKey(A)).toBe(`advPlan:${A}`)
  })

  it('a missing record reads as null and a stored one reads back field for field', () => {
    expect(readPeriod(store(), A)).toBeNull()
    expect(readPeriodHist(store(), A, 1)).toBeNull()
    const r = record({ drafts: 2, draftIds: [M(1), M(2)], reservedMicroUsd: 40, papers: { petition: { calls: 2, microUsd: 40, drafts: 2 } } })
    expect(readPeriod(store({ [periodKey(A)]: r }), A)).toEqual(r)
    expect(readPeriodHist(store({ [periodHistKey(A, 2)]: { ...r, n: 2 } }), A, 2)).toEqual({ ...r, n: 2 })
  })

  it('renewedBy reads when present and is absent on older records', () => {
    const plain = readPeriod(store({ [periodKey(A)]: record() }), A)
    expect(plain?.renewedBy).toBeUndefined()
    const admin = readPeriod(store({ [periodKey(A)]: record({ endedBy: 'renewed', renewedBy: 'admin' }) }), A)
    expect(admin?.renewedBy).toBe('admin')
    const auto = readPeriodHist(store({ [periodHistKey(A, 1)]: record({ renewedBy: 'auto' }) }), A, 1)
    expect(auto?.renewedBy).toBe('auto')
  })

  it('a damaged record throws unreadable naming its key', () => {
    const bad = (value: unknown) => () => readPeriod(store({ [periodKey(A)]: value }), A)
    expect(bad([])).toThrow(`usage ledger storage is unreadable: ${periodKey(A)}`)
    expect(bad({ ...record(), reservedMicroUsd: -1 })).toThrow(/unreadable/)
    expect(bad({ ...record(), settledMicroUsd: 1.5 })).toThrow(/unreadable/)
    expect(bad({ ...record(), surprise: 1 })).toThrow(/unreadable/)
    expect(bad({ ...record(), enforced: 'no' })).toThrow(/unreadable/)
    expect(bad({ ...record(), draftIds: [1, 2] })).toThrow(/unreadable/)
    expect(bad({ ...record(), v: 2 })).toThrow(/unreadable/)
    expect(bad({ ...record(), endedBy: 'elsewhere' })).toThrow(/unreadable/)
    expect(bad({ ...record(), hour: { startMs: T0 } })).toThrow(/unreadable/)
    expect(bad({ ...record(), papers: { petition: { calls: 1, microUsd: 1 } } })).toThrow(/unreadable/)
    expect(() => readPeriodHist(store({ [periodHistKey(A, 1)]: 'nope' }), A, 1)).toThrow(/unreadable/)
  })
})

describe('period plan', () => {
  it('reads the defaults, the setting over them, and the advocate own values over the setting', () => {
    expect(readPeriodPlan(store(), A, baseLimits)).toEqual(planOf(undefined, undefined))
    expect(readPeriodPlan(store(), A, withPeriod({ drafts: 7 })).drafts).toBe(7)
    const own = store({ [periodPlanKey(A)]: { v: 1, drafts: 9, perHourMicroUsd: 500 } })
    const plan = readPeriodPlan(own, A, withPeriod({ drafts: 7, days: 12 }))
    expect(plan.drafts).toBe(9)
    expect(plan.perHourMicroUsd).toBe(500)
    expect(plan.days).toBe(12)
    expect(plan.microUsd).toBe(PERIOD_DEFAULTS.microUsd)
  })

  it('a damaged own plan throws unreadable; the claim goes on with the setting and leaves the key alone', () => {
    const values = store({ [periodPlanKey(A)]: { drafts: -3 } })
    expect(() => readPeriodPlan(values, A, baseLimits)).toThrow(`usage ledger storage is unreadable: ${periodPlanKey(A)}`)
    const step = periodOnClaim(values, A, draft(M(1), 100), withPeriod({ drafts: 7 }), T0)
    expect(step.n).toBe(1)
    expect(step.writes.has(periodPlanKey(A))).toBe(false)
    expect((step.writes.get(periodKey(A)) as PeriodRecord).plan.drafts).toBe(7)
  })
})

describe('periodOnClaim: when a period starts', () => {
  it('starts on the first draft claim with n 1 and the plan in force', () => {
    const step = periodOnClaim(store(), A, draft(M(1), 250, 'petition'), withPeriod({ microUsd: 5_000, drafts: 6, days: 14 }), T0)
    expect(step.refusal).toBeNull()
    expect(step.n).toBe(1)
    expect([...step.writes.keys()]).toEqual([periodKey(A)])
    expect(step.writes.get(periodKey(A))).toEqual(record({
      plan: planOf(withPeriod({ microUsd: 5_000, drafts: 6, days: 14 }).draftPeriod, undefined),
      reservedMicroUsd: 250, open: { [M(1)]: 1 }, docs: { [M(1)]: 250 },
      hour: { startMs: T0, microUsd: 250 }, day: { day: '2030-01-15', microUsd: 250, drafts: 0 },
    }))
  })

  it('a document call before any draft starts no period and writes nothing', () => {
    const values = store()
    const step = periodOnClaim(values, A, draft(null, 300, 'summary'), baseLimits, T0)
    expect(step).toEqual({ n: null, refusal: null, caps: null, plan: planOf(undefined, undefined), writes: new Map() })
    expect(values.size).toBe(0)
  })

  it('a document call inside a period counts its money, the hour and the day, and no open place; a claim adds no paper money', () => {
    const first = periodOnClaim(store(), A, draft(M(1), 250), baseLimits, T0)
    const values = step(store(), periodKey(A), first.writes)
    const step2 = periodOnClaim(values, A, draft(null, 120, 'review'), baseLimits, T0 + 1000)
    expect(step2.n).toBe(1)
    expect(step2.refusal).toBeNull()
    const r = step2.writes.get(periodKey(A)) as PeriodRecord
    expect(r.n).toBe(1)
    expect(r.reservedMicroUsd).toBe(370)
    expect(r.open).toEqual({ [M(1)]: 1 })
    expect(r.docs).toEqual({ [M(1)]: 250 })
    expect(r.papers).toEqual({})
    expect(r.hour).toEqual({ startMs: T0, microUsd: 370 })
    expect(r.day).toEqual({ day: '2030-01-15', microUsd: 370, drafts: 0 })
  })

  it('a second call on the same matter holds a second place and adds to docs, counting one draft at settle', () => {
    let values = store()
    const one = periodOnClaim(values, A, draft(M(1), 100), baseLimits, T0)
    values = step(values, periodKey(A), one.writes)
    const two = periodOnClaim(values, A, draft(M(1), 80), baseLimits, T0 + 1000)
    const r = two.writes.get(periodKey(A)) as PeriodRecord
    expect(r.open).toEqual({ [M(1)]: 2 })
    expect(r.docs).toEqual({ [M(1)]: 180 })
    expect(r.reservedMicroUsd).toBe(180)
  })

  it('a damaged period key never stops the claim: n null, no writes, no throw', () => {
    const values = store({ [periodKey(A)]: { v: 1, n: 1 } })
    const out = periodOnClaim(values, A, draft(M(1), 100), baseLimits, T0)
    expect(out).toEqual({ n: null, refusal: null, caps: null, plan: planOf(undefined, undefined), writes: new Map() })
    expect(values.get(periodKey(A))).toEqual({ v: 1, n: 1 })
  })

  it('does not mutate the values given', () => {
    const r = record({ reservedMicroUsd: 10, draftIds: [M(9)], open: { [M(9)]: 1 }, docs: { [M(9)]: 10 } })
    const values = store({ [periodKey(A)]: r })
    periodOnClaim(values, A, draft(M(1), 100), baseLimits, T0 + 1000)
    expect(r.reservedMicroUsd).toBe(10)
    expect(r.open).toEqual({ [M(9)]: 1 })
    expect(r.draftIds).toEqual([M(9)])
    expect((values.get(periodKey(A)) as PeriodRecord).reservedMicroUsd).toBe(10)
  })

  it('a closed record still in the current slot starts n + 1 on the next draft claim; a document call stays out', () => {
    const closed = record({ endedMs: T0, endedBy: 'renewed', enforced: true })
    const values = store({ [periodKey(A)]: closed })
    expect(periodOnClaim(values, A, draft(null, 50, 'summary'), baseLimits, T0 + DAY)).toEqual({ n: null, refusal: null, caps: null, plan: planOf(undefined, undefined),
      writes: new Map() })
    const step2 = periodOnClaim(values, A, draft(M(1), 100), baseLimits, T0 + DAY)
    expect(step2.n).toBe(2)
    expect([...step2.writes.keys()].sort()).toEqual([periodHistKey(A, 1), periodKey(A)].sort())
    expect((step2.writes.get(periodHistKey(A, 1)) as PeriodRecord)).toMatchObject({ n: 1, endedMs: T0, endedBy: 'renewed' })
    expect((step2.writes.get(periodKey(A)) as PeriodRecord).startMs).toBe(T0 + DAY)
  })

  it('a removed record stays current (late settle finds it) until the next draft claim moves it to history n and starts n + 1', () => {
    const removed = record({ endedMs: T0 + 500, endedBy: 'removed', settledMicroUsd: 300 })
    const values = store({ [periodKey(A)]: removed })
    // A document call stays out and leaves the removed record alone.
    const doc = periodOnClaim(values, A, draft(null, 50, 'summary'), baseLimits, T0 + 1000)
    expect(doc.n).toBeNull()
    expect(doc.writes.size).toBe(0)
    // A late settle of the old period still finds it under period:<account>.
    const settleWrites = periodOnSettle(values, res({ microUsd: 100 }), 100, false, T0 + 1000)
    const settled = settleWrites.get(periodKey(A)) as PeriodRecord
    expect(settled.n).toBe(1)
    expect(settled.endedBy).toBe('removed')
    expect(settled.settledMicroUsd).toBe(400)
    // After a re-add the next draft claim moves it to history 1 as it stands and starts 2 in the same step.
    const out = periodOnClaim(values, A, draft(M(1), 100), baseLimits, T0 + 2000)
    expect(out.n).toBe(2)
    expect([...out.writes.keys()].sort()).toEqual([periodHistKey(A, 1), periodKey(A)].sort())
    expect(out.writes.get(periodHistKey(A, 1))).toMatchObject({ n: 1, endedMs: T0 + 500, endedBy: 'removed' })
    expect(out.writes.get(periodKey(A))).toMatchObject({ n: 2, endedMs: null, endedBy: null })
  })

  it('a removed record with 120 history rows behind it: the claim moves n 121 to history and starts 122, deleting nothing', () => {
    const values = store()
    for (let n = 1; n <= 120; n += 1) {
      values.set(periodHistKey(A, n), record({ n, endedMs: T0 - 1, endedBy: 'renewed' }))
    }
    values.set(periodKey(A), record({ n: 121, endedMs: T0, endedBy: 'removed' }))
    const out = periodOnClaim(values, A, draft(M(1), 100), baseLimits, T0 + 10)
    expect(out.n).toBe(122)
    expect(out.writes.size).toBe(2)
    expect(out.writes.get(periodHistKey(A, 121))).toMatchObject({ n: 121, endedBy: 'removed', endedMs: T0 })
    expect((out.writes.get(periodKey(A)) as PeriodRecord).n).toBe(122)
  })
})

describe('rule-off windows roll (M3)', () => {
  const run = (values: Map<string, unknown>, need: PeriodNeed, limits: Limits, now: number) => {
    const out = periodOnClaim(values, A, need, limits, now)
    for (const [key, value] of out.writes) values.set(key, value)
    return out
  }
  const settle = (values: Map<string, unknown>, reservation: PeriodResRef, actual: number, now: number) => {
    for (const [key, value] of periodOnSettle(values, reservation, actual, false, now)) values.set(key, value)
  }

  it('rolls on the dollar end into history with endedBy dollars and starts n 2 in the same step', () => {
    const limits = withPeriod({ microUsd: 1_000, drafts: 50, days: 30 })
    const values = store()
    expect(run(values, draft(M(1), 600), limits, T0).n).toBe(1)
    settle(values, res({ microUsd: 600, matterId: M(1) }), 600, T0 + 1000)
    const rolled = run(values, draft(M(2), 600), limits, T0 + 2000)
    expect(rolled.n).toBe(2)
    expect([...rolled.writes.keys()].sort()).toEqual([periodHistKey(A, 1), periodKey(A)].sort())
    const hist = rolled.writes.get(periodHistKey(A, 1)) as PeriodRecord
    expect(hist.n).toBe(1)
    expect(hist.endedMs).toBe(T0 + 2000)
    expect(hist.endedBy).toBe('dollars')
    expect(hist.settledMicroUsd).toBe(600)
    const fresh = rolled.writes.get(periodKey(A)) as PeriodRecord
    expect(fresh.n).toBe(2)
    expect(fresh.startMs).toBe(T0 + 2000)
    expect(fresh.reservedMicroUsd).toBe(600)
    expect(fresh.settledMicroUsd).toBe(0)
    expect(fresh.calls).toBe(0)
    expect(fresh.endedMs).toBeNull()
  })

  it('rolls on the draft end when a new matter would pass the plan drafts', () => {
    const limits = withPeriod({ microUsd: 1_000_000, drafts: 2, days: 30 })
    const values = store()
    run(values, draft(M(1), 100), limits, T0)
    settle(values, res({ microUsd: 100, matterId: M(1) }), 100, T0 + 1000)
    run(values, draft(M(2), 100), limits, T0 + 2000)
    settle(values, res({ microUsd: 100, matterId: M(2) }), 100, T0 + 3000)
    expect((values.get(periodKey(A)) as PeriodRecord).drafts).toBe(2)

    // The third draft does not fit: the window closes and n 2 takes it.
    const rolled = run(values, draft(M(3), 100), limits, T0 + 4000)
    expect(rolled.n).toBe(2)
    const hist = rolled.writes.get(periodHistKey(A, 1)) as PeriodRecord
    expect(hist.endedBy).toBe('drafts')
    expect(hist.drafts).toBe(2)
    expect(hist.endedMs).toBe(T0 + 4000)
    expect((rolled.writes.get(periodKey(A)) as PeriodRecord).open).toEqual({ [M(3)]: 1 })
  })

  it('does not roll on a further call of a matter already counted', () => {
    const limits = withPeriod({ microUsd: 1_000_000, drafts: 1, days: 30 })
    const values = store()
    run(values, draft(M(1), 100), limits, T0)
    settle(values, res({ microUsd: 100, matterId: M(1) }), 100, T0 + 1000)
    const again = run(values, draft(M(1), 100), limits, T0 + 2000)
    expect(again.n).toBe(1)
    expect(again.writes.has(periodHistKey(A, 1))).toBe(false)
  })

  it('rolls on the day end at exactly startMs + days x 86_400_000, not one ms before', () => {
    const limits = withPeriod({ microUsd: 1_000_000, drafts: 50, days: 3 })
    const values = store()
    run(values, draft(M(1), 100), limits, T0)
    settle(values, res({ microUsd: 100, matterId: M(1) }), 100, T0 + 1000)
    const before = run(values, draft(M(1), 100), limits, T0 + 3 * DAY - 1)
    expect(before.n).toBe(1)
    const after = run(values, draft(M(2), 100), limits, T0 + 3 * DAY)
    expect(after.n).toBe(2)
    expect((after.writes.get(periodHistKey(A, 1)) as PeriodRecord).endedBy).toBe('days')
  })

  it('a period number continues after the history records the values hold', () => {
    const values = store({ [periodHistKey(A, 1)]: record(), [periodHistKey(A, 4)]: record({ n: 4 }) })
    expect(periodOnClaim(values, A, draft(M(1), 100), baseLimits, T0).n).toBe(5)
  })
})

describe('bounds of the record', () => {
  it('39 papers keep their own key; the next ones go under other and never pass 40 keys', () => {
    let values = step(store(), periodKey(A), periodOnClaim(store(), A, draft(M(1), 0), baseLimits, T0).writes)
    values = step(values, periodKey(A), periodOnSettle(values, res({ microUsd: 0, matterId: M(1) }), 0, false, T0 + 1))
    for (let i = 0; i < 41; i++) {
      const out = periodOnClaim(values, A, draft(null, 1, `paper-${i}`), baseLimits, T0)
      values = step(values, periodKey(A), out.writes)
      const settled = periodOnSettle(values, res({ microUsd: 1, matterId: null, paper: `paper-${i}` }), 1, false, T0)
      values = step(values, periodKey(A), settled)
    }
    const r: PeriodRecord = values.get(periodKey(A)) as PeriodRecord
    expect(Object.keys(r.papers).length).toBe(PAPER_KEYS_MAX)
    expect(r.papers['paper-0']?.microUsd).toBe(1)
    expect(r.papers['paper-37']?.microUsd).toBe(1)
    // petition + paper-0..37 hold the 39 real slots; paper-38, paper-39 and paper-40 land under 'other'.
    expect(r.papers['paper-37']).toBeDefined()
    expect(r.papers['paper-38']).toBeUndefined()
    expect(r.papers.other?.microUsd).toBe(3)
  })

  it('a 51st open matter is not added; its money and its draft are counted', () => {
    // Decision (unreviewed log: drafts per paper and per day read too low above 50 open matters): a matter
    // counted at claim counts in drafts, the paper's drafts and the day's drafts, once, and money stays as it was.
    const open: Record<string, number> = {}
    for (let i = 0; i < PERIOD_OPEN_MAX; i++) open[M(i)] = 1
    const values = store({ [periodKey(A)]: record({ open, docs: {}, reservedMicroUsd: 0 }) })
    const out = periodOnClaim(values, A, draft(M(999), 300), baseLimits, T0)
    const r = out.writes.get(periodKey(A)) as PeriodRecord
    expect(r.n).toBe(1)
    expect(Object.keys(r.open).length).toBe(PERIOD_OPEN_MAX)
    expect(r.open[M(999)]).toBeUndefined()
    expect(r.reservedMicroUsd).toBe(300)
    expect(r.settledMicroUsd).toBe(0)
    expect(r.docs[M(999)]).toBe(300)
    expect(r.drafts).toBe(1)
    expect(r.draftIds).toEqual([M(999)])
    expect(r.papers).toEqual({ petition: { calls: 0, microUsd: 0, drafts: 1 } })
    expect(r.day).toEqual({ day: '2030-01-15', microUsd: 300, drafts: 1 })
  })

  it('above 50 open matters a retry, a settle, a failed call and a release count the draft exactly once', () => {
    const open: Record<string, number> = {}
    for (let i = 0; i < PERIOD_OPEN_MAX; i++) open[M(i)] = 1
    const key = periodKey(A)
    const read = (writes: Map<string, unknown>): PeriodRecord => writes.get(key) as PeriodRecord
    let values = store({ [key]: record({ open, papers: {}, docs: {}, reservedMicroUsd: 0 }) })
    values = step(values, key, periodOnClaim(values, A, draft(M(999), 300, 'petition'), baseLimits, T0).writes)
    // A retry (a second call on the same matter) adds no draft in any of the three.
    const retry = periodOnClaim(values, A, draft(M(999), 300, 'petition'), baseLimits, T0 + 1)
    expect(read(retry.writes)).toMatchObject({ drafts: 1, draftIds: [M(999)], reservedMicroUsd: 600,
      papers: { petition: { calls: 0, microUsd: 0, drafts: 1 } }, day: { day: '2030-01-15', microUsd: 600, drafts: 1 } })
    values = step(values, key, retry.writes)
    // One call settles: calls and settled money grow, the draft is not counted a second time.
    values = step(values, key, periodOnSettle(values, res({ microUsd: 300, matterId: M(999), paper: 'petition' }), 120, false, T0 + 2))
    // The other call is cancelled (released): its reserve goes back, the draft stays counted once.
    const released = periodOnRelease(values, res({ microUsd: 300, matterId: M(999), paper: 'petition' }), T0 + 3)
    expect(read(released)).toMatchObject({ drafts: 1, draftIds: [M(999)], reservedMicroUsd: 0, settledMicroUsd: 120,
      open, papers: { petition: { calls: 1, microUsd: 120, drafts: 1 } },
      day: { day: '2030-01-15', microUsd: 120, drafts: 1 } })
  })

  it('above 50 open matters a failed call keeps the draft counted once in all three and keeps the money', () => {
    const open: Record<string, number> = {}
    for (let i = 0; i < PERIOD_OPEN_MAX; i++) open[M(i)] = 1
    const key = periodKey(A)
    let values = store({ [key]: record({ open, papers: {}, docs: {}, reservedMicroUsd: 0 }) })
    values = step(values, key, periodOnClaim(values, A, draft(M(999), 300, 'petition'), baseLimits, T0).writes)
    const failed = periodOnSettle(values, res({ microUsd: 300, matterId: M(999), paper: 'petition' }), 300, true, T0 + 1)
    expect(failed.get(key)).toMatchObject({ drafts: 1, draftIds: [M(999)], reservedMicroUsd: 0, settledMicroUsd: 300,
      papers: { petition: { calls: 1, microUsd: 300, drafts: 1 } }, day: { day: '2030-01-15', microUsd: 300, drafts: 1 } })
  })

  it('above 50 open matters a period roll keeps the counted draft in the old period only and counts the new one once', () => {
    const open: Record<string, number> = {}
    for (let i = 0; i < PERIOD_OPEN_MAX; i++) open[M(i)] = 1
    const limits = withPeriod({ microUsd: 1_000_000, days: 30 })
    const key = periodKey(A)
    let values = store({ [key]: record({ open, papers: {}, docs: {}, reservedMicroUsd: 0,
      plan: planOf(limits.draftPeriod, undefined) }) })
    values = step(values, key, periodOnClaim(values, A, draft(M(999), 300, 'petition'), limits, T0).writes)
    expect(values.get(key)).toMatchObject({ drafts: 1, draftIds: [M(999)],
      papers: { petition: { calls: 0, microUsd: 0, drafts: 1 } }, day: { day: '2030-01-15', microUsd: 300, drafts: 1 } })
    // The next new matter meets the day end: period 1 goes to history as it stands and period 2 starts.
    const rolled = periodOnClaim(values, A, draft(M(1000), 300, 'review'), limits, T0 + 30 * DAY)
    expect(rolled.n).toBe(2)
    const hist = rolled.writes.get(periodHistKey(A, 1)) as PeriodRecord
    expect(hist).toMatchObject({ drafts: 1, draftIds: [M(999)],
      papers: { petition: { calls: 0, microUsd: 0, drafts: 1 } }, day: { day: '2030-01-15', microUsd: 300, drafts: 1 } })
    const fresh = rolled.writes.get(key) as PeriodRecord
    // The fresh period has room in its open map, so its matter counts at settle as usual.
    expect(fresh).toMatchObject({ n: 2, drafts: 0, draftIds: [], open: { [M(1000)]: 1 }, papers: {},
      day: { day: '2030-02-14', microUsd: 300, drafts: 0 } })
    values = step(values, key, rolled.writes)
    // A late settle of period 1 counts its call and money, not its draft again.
    const late = periodOnSettle(values, res({ period: 1, microUsd: 300, matterId: M(999), paper: 'petition' }), 120, false, T0 + 2000)
    expect(late.get(periodHistKey(A, 1))).toMatchObject({ drafts: 1,
      papers: { petition: { calls: 1, microUsd: 120, drafts: 1 } }, day: { day: '2030-01-15', microUsd: 120, drafts: 1 } })
    values = step(values, periodHistKey(A, 1), late)
    // And the new period's matter counts once in all three when it settles.
    const next = periodOnSettle(values, res({ period: 2, microUsd: 300, matterId: M(1000), paper: 'review',
      atMs: T0 + 30 * DAY }), 100, false, T0 + 30 * DAY + 1000)
    expect(next.get(key)).toMatchObject({ drafts: 1, draftIds: [M(1000)],
      papers: { review: { calls: 1, microUsd: 100, drafts: 1 } }, day: { day: '2030-02-14', microUsd: 100, drafts: 1 } })
  })

  it('above 50 open matters an India day change counts each day draft once, on the day of the claim', () => {
    const open: Record<string, number> = {}
    for (let i = 0; i < PERIOD_OPEN_MAX; i++) open[M(i)] = 1
    const key = periodKey(A)
    const late = Date.UTC(2030, 0, 15, 18, 29, 0) // 2030-01-15 23:59 IST
    const early = late + 2 * 60_000 // 2030-01-16 00:01 IST
    let values = store({ [key]: record({ open, papers: {}, docs: {}, reservedMicroUsd: 0 }) })
    values = step(values, key, periodOnClaim(values, A, draft(M(999), 300, 'petition'), baseLimits, late).writes)
    expect((values.get(key) as PeriodRecord).day).toEqual({ day: '2030-01-15', microUsd: 300, drafts: 1 })
    values = step(values, key, periodOnClaim(values, A, draft(M(1000), 300, 'petition'), baseLimits, early).writes)
    expect((values.get(key) as PeriodRecord).day).toEqual({ day: '2030-01-16', microUsd: 300, drafts: 1 })
    // The first call settles after midnight: its draft stays on the 15th's count and is not counted again.
    const settled = periodOnSettle(values, res({ microUsd: 300, matterId: M(999), atMs: late }), 120, false, early + 60_000)
      .get(key) as PeriodRecord
    expect(settled.drafts).toBe(2)
    expect(settled.draftIds).toEqual([M(999), M(1000)])
    expect(settled.papers.petition).toEqual({ calls: 1, microUsd: 120, drafts: 2 })
    expect(settled.day).toEqual({ day: '2030-01-16', microUsd: 300, drafts: 1 })
  })

  it('above 50 open matters a record stored before the fix is upgraded: its missing draft goes to other, day count untouched', () => {
    // Decision (1.16.0 overflow upgrade): the old build counted the draft in drafts/draftIds but not in papers.
    // readRecord repairs the shortfall onto 'other', leaves a real paper alone, invents no day draft and moves no money.
    const open: Record<string, number> = {}
    for (let i = 0; i < PERIOD_OPEN_MAX; i++) open[M(i)] = 1
    const old = record({ open, drafts: 1, draftIds: [M(999)], papers: {}, docs: { [M(999)]: 300 }, reservedMicroUsd: 300,
      day: { day: '2030-01-15', microUsd: 300, drafts: 0 } })
    const values = store({ [periodKey(A)]: old })
    expect(readPeriod(values, A)).toEqual({
      ...old, papers: { other: { calls: 0, microUsd: 0, drafts: 1 } },
    })
    const r = periodOnSettle(values, res({ microUsd: 300, matterId: M(999), paper: 'petition' }), 120, false, T0 + 1000)
      .get(periodKey(A)) as PeriodRecord
    expect(r).toMatchObject({ drafts: 1, draftIds: [M(999)], settledMicroUsd: 120,
      papers: { other: { calls: 0, microUsd: 0, drafts: 1 }, petition: { calls: 1, microUsd: 120, drafts: 0 } },
      day: { day: '2030-01-15', microUsd: 120, drafts: 0 } })
  })

  it('H1: a new matter above the 50 open map is counted by its id at the claim, once, and leaves no place behind', () => {
    const open: Record<string, number> = {}
    for (let i = 0; i < PERIOD_OPEN_MAX; i++) open[M(i)] = 1
    const key = periodKey(A)
    const read = (writes: Map<string, unknown>): PeriodRecord => writes.get(key) as PeriodRecord
    let values = store({ [key]: record({ open, docs: {}, drafts: 0, draftIds: [], reservedMicroUsd: 0 }) })
    const first = periodOnClaim(values, A, draft(M(999), 300), baseLimits, T0)
    expect(read(first.writes)).toMatchObject({ drafts: 1, draftIds: [M(999)] })
    values = step(values, key, first.writes)
    // A second call on the same matter while the first runs is no new draft.
    const second = periodOnClaim(values, A, draft(M(999), 300), baseLimits, T0)
    expect(read(second.writes)).toMatchObject({ drafts: 1, draftIds: [M(999)] })
    values = step(values, key, second.writes)
    // One answers and one is released: still one draft, every listed place untouched.
    values = step(values, key, periodOnSettle(values, res({ microUsd: 300, matterId: M(999) }), 100, false, T0 + 1))
    const last = periodOnRelease(values, res({ microUsd: 300, matterId: M(999) }), T0 + 2)
    expect(read(last)).toMatchObject({ drafts: 1, draftIds: [M(999)], reservedMicroUsd: 0 })
    expect(Object.keys(read(last).open)).toHaveLength(PERIOD_OPEN_MAX)
    // Only fields the version before this one reads as well.
    expect(Object.keys(read(last)).sort()).toEqual(Object.keys(record({})).sort())
  })

  it('above 1000 stored ids no draft is counted: neither a new matter nor a later call on it', () => {
    // Finding 6: what is counted above PERIOD_DRAFT_IDS_MAX is nothing: drafts and the paper's drafts stop at
    // the 1000 stored ids, so a matter whose id was not stored is never counted again on every later settle.
    const ids = Array.from({ length: PERIOD_DRAFT_IDS_MAX }, (_, i) => M(i))
    const values = store({ [periodKey(A)]: record({ drafts: PERIOD_DRAFT_IDS_MAX, draftIds: ids, open: { [M(5000)]: 1 } }) })
    const first = periodOnSettle(values, res({ microUsd: 100, matterId: M(5000) }), 100, false, T0 + 1000)
    const r = first.get(periodKey(A)) as PeriodRecord
    expect(r.drafts).toBe(PERIOD_DRAFT_IDS_MAX)
    expect(r.draftIds.length).toBe(PERIOD_DRAFT_IDS_MAX)
    expect(r.draftIds.includes(M(5000))).toBe(false)
    expect(r.settledMicroUsd).toBe(100)
    expect(r.papers.petition).toEqual({ calls: 1, microUsd: 100, drafts: 0 })
    // Every later settle of the same matter, and of another matter over the list, leaves the count as it is.
    let after = step(values, periodKey(A), first)
    for (let i = 0; i < 3; i++) {
      const again = periodOnSettle(after, res({ microUsd: 50, matterId: M(5000), atMs: T0 + 2000 }), 40, false, T0 + 2000)
      after = step(after, periodKey(A), again)
    }
    const other = periodOnSettle(after, res({ microUsd: 50, matterId: M(6000), atMs: T0 + 2000 }), 40, false, T0 + 2000)
    after = step(after, periodKey(A), other)
    const held = after.get(periodKey(A)) as PeriodRecord
    expect(held.drafts).toBe(PERIOD_DRAFT_IDS_MAX)
    expect(held.settledMicroUsd).toBe(100 + 4 * 40)
    expect(held.papers.petition?.drafts).toBe(0)
  })

  it('an open map entry with 0 is no open place (finding 7)', () => {
    // A damaged record holding open { m1: 0 } refuses no new draft and is not read as an open matter.
    const r = record({ drafts: 0, draftIds: [], open: { [M(1)]: 0, [M(2)]: 1 } })
    expect(capsOf(r).openMatters).toEqual([M(2)])
    const read = readPeriod(store({ [periodKey(A)]: r }), A)
    expect(read?.open).toEqual({ [M(2)]: 1 })
    const out = periodOnClaim(store({ [periodKey(A)]: r }), A, draft(M(3), 100), withPeriod({ drafts: 1 }), T0)
    expect(out.caps).toEqual({ startMs: T0, reservedMicroUsd: 0, settledMicroUsd: 0, drafts: 0, openMatters: [M(2)], draftIds: [] })
    expect(capCheck({ period: out.caps, paper: { reservedMicroUsd: 0, settledMicroUsd: 0 }, slots: [], day: null },
      { maxMicroUsd: 100, matterId: M(3) }, out.plan, T0).stops.some((s) => s.limit === 'period_drafts')).toBe(false)
    // The next write drops the zero entry for good.
    expect((out.writes.get(periodKey(A)) as PeriodRecord).open).toEqual({ [M(2)]: 1, [M(3)]: 1 })
  })
})

describe('periodOnSettle and periodOnRelease', () => {
  it('settle moves the reserve to the actual, counts the draft once, and marks the day used', () => {
    const values = store({ [periodKey(A)]: record({
      reservedMicroUsd: 100, open: { [M(1)]: 1 }, docs: { [M(1)]: 100 },
      hour: { startMs: T0, microUsd: 100 }, day: { day: '2030-01-15', microUsd: 100, drafts: 0 },
    }) })
    const writes = periodOnSettle(values, res({ microUsd: 100, matterId: M(1) }), 40, false, T0 + 1000)
    expect([...writes.keys()]).toEqual([periodKey(A)])
    const r = writes.get(periodKey(A)) as PeriodRecord
    expect(r.reservedMicroUsd).toBe(0)
    expect(r.settledMicroUsd).toBe(40)
    expect(r.calls).toBe(1)
    expect(r.drafts).toBe(1)
    expect(r.draftIds).toEqual([M(1)])
    expect(r.open).toEqual({})
    expect(r.docs[M(1)]).toBe(40)
    expect(r.papers.petition).toEqual({ calls: 1, microUsd: 40, drafts: 1 })
    expect(r.hour.microUsd).toBe(40)
    expect(r.day).toEqual({ day: '2030-01-15', microUsd: 40, drafts: 1 })
    expect(r.usedDays).toBe(1)
    expect(r.lastUsedDay).toBe('2030-01-15')
  })

  it('an actual above the reserve is recorded in full', () => {
    const values = store({ [periodKey(A)]: record({
      reservedMicroUsd: 100, open: { [M(1)]: 1 }, docs: { [M(1)]: 100 },
      hour: { startMs: T0, microUsd: 100 }, day: { day: '2030-01-15', microUsd: 100, drafts: 0 },
    }) })
    const writes = periodOnSettle(values, res({ microUsd: 100, matterId: M(1) }), 250, false, T0 + 1000)
    const r = writes.get(periodKey(A)) as PeriodRecord
    expect(r.reservedMicroUsd).toBe(0)
    expect(r.settledMicroUsd).toBe(250)
    expect(r.docs[M(1)]).toBe(250)
    expect(r.hour.microUsd).toBe(250)
    expect(r.day.microUsd).toBe(250)
    expect(r.papers.petition?.microUsd).toBe(250)
  })

  it('failed keeps the money, frees the place, counts no draft and is not a day of use (L2)', () => {
    const values = store({ [periodKey(A)]: record({
      reservedMicroUsd: 100, open: { [M(1)]: 1 }, docs: { [M(1)]: 100 },
      hour: { startMs: T0, microUsd: 100 }, day: { day: '2030-01-15', microUsd: 100, drafts: 0 },
    }) })
    const writes = periodOnSettle(values, res({ microUsd: 100, matterId: M(1) }), 100, true, T0 + 1000)
    const r = writes.get(periodKey(A)) as PeriodRecord
    expect(r.reservedMicroUsd).toBe(0)
    expect(r.settledMicroUsd).toBe(100)
    expect(r.calls).toBe(1)
    expect(r.drafts).toBe(0)
    expect(r.draftIds).toEqual([])
    expect(r.open).toEqual({})
    expect(r.papers.petition).toEqual({ calls: 1, microUsd: 100, drafts: 0 })
    expect(r.day).toEqual({ day: '2030-01-15', microUsd: 100, drafts: 0 })
    expect(r.usedDays).toBe(0)
    expect(r.lastUsedDay).toBeNull()
  })

  it('a draft counted once is not counted again by a later settle of the same matter', () => {
    const values = store({ [periodKey(A)]: record({ drafts: 1, draftIds: [M(1)], open: { [M(1)]: 1 }, papers: {} }) })
    const r = periodOnSettle(values, res({ microUsd: 100, matterId: M(1) }), 50, false, T0)?.get(periodKey(A)) as PeriodRecord
    expect(r.drafts).toBe(1)
    expect(r.draftIds).toEqual([M(1)])
    expect(r.papers.petition).toEqual({ calls: 1, microUsd: 50, drafts: 0 })
  })

  it('settles in the history record that holds its n after the window rolled', () => {
    const values = store({
      [periodKey(A)]: record({ n: 2, startMs: T0 + DAY, reservedMicroUsd: 0, papers: {} }),
      [periodHistKey(A, 1)]: record({ n: 1, reservedMicroUsd: 100, open: { [M(1)]: 1 }, docs: { [M(1)]: 100 },
        endedMs: T0 + DAY, endedBy: 'dollars' }),
    })
    const writes = periodOnSettle(values, res({ period: 1, microUsd: 100, matterId: M(1) }), 30, false, T0 + DAY + 1000)
    expect([...writes.keys()]).toEqual([periodHistKey(A, 1)])
    const r = writes.get(periodHistKey(A, 1)) as PeriodRecord
    expect(r.reservedMicroUsd).toBe(0)
    expect(r.settledMicroUsd).toBe(30)
    expect(r.drafts).toBe(1)
    expect(r.endedBy).toBe('dollars')
    expect((values.get(periodKey(A)) as PeriodRecord).reservedMicroUsd).toBe(0)
  })

  it('a settle after IST midnight still moves the day bucket of the day its claim was in, and marks the new day used', () => {
    const values = store({ [periodKey(A)]: record({
      reservedMicroUsd: 100, open: { [M(1)]: 1 }, usedDays: 1, lastUsedDay: '2030-01-15',
      hour: { startMs: T0, microUsd: 100 }, day: { day: '2030-01-15', microUsd: 100, drafts: 0 },
    }) })
    // 2030-01-15 23:59:59 IST = 18:29:59Z on the 15th; the claim was made then and settles one second later.
    const late = Date.UTC(2030, 0, 15, 18, 29, 59)
    const nextDay = late + 1000
    const r = periodOnSettle(values, res({ microUsd: 100, matterId: M(1), atMs: late }), 100, false, nextDay)
      .get(periodKey(A)) as PeriodRecord
    // The day bucket is the claim's day (the 15th), not the settle's: the reserve moves to the actual and the draft counts.
    expect(r.day).toEqual({ day: '2030-01-15', microUsd: 100, drafts: 1 })
    // The claim at 23:59 is not in the hour bucket that began 07:30 IST: the hour bucket is left alone.
    expect(r.hour).toEqual({ startMs: T0, microUsd: 100 })
    expect(r.settledMicroUsd).toBe(100)
    expect(r.drafts).toBe(1)
    expect(r.usedDays).toBe(2)
    expect(r.lastUsedDay).toBe('2030-01-16')
  })

  it('a reservation without atMs moves neither the hour nor the day bucket', () => {
    const values = store({ [periodKey(A)]: record({
      reservedMicroUsd: 100, open: { [M(1)]: 1 }, docs: { [M(1)]: 100 },
      hour: { startMs: T0, microUsd: 100 }, day: { day: '2030-01-15', microUsd: 100, drafts: 0 },
    }) })
    const settled = periodOnSettle(values, res({ microUsd: 100, matterId: M(1), atMs: undefined }), 40, false, T0 + 1000)
      .get(periodKey(A)) as PeriodRecord
    expect(settled.hour).toEqual({ startMs: T0, microUsd: 100 })
    expect(settled.day).toEqual({ day: '2030-01-15', microUsd: 100, drafts: 0 })
    expect(settled.settledMicroUsd).toBe(40)
    const released = periodOnRelease(values, res({ microUsd: 100, matterId: M(1), atMs: undefined }), T0 + 1000)
      .get(periodKey(A)) as PeriodRecord
    expect(released.hour).toEqual({ startMs: T0, microUsd: 100 })
    expect(released.day).toEqual({ day: '2030-01-15', microUsd: 100, drafts: 0 })
    expect(released.reservedMicroUsd).toBe(0)
  })

  it('over an IST midnight, A at 23:59 settles after B at 00:01: B bucket holds 600000 and no draft, release reads 0', () => {
    const late = Date.UTC(2030, 0, 15, 18, 29, 0) // 2030-01-15 23:59 IST
    const early = late + 2 * 60_000 // 2030-01-16 00:01 IST
    const settleAt = early + 5 * 60_000
    const values = store()
    const a = periodOnClaim(values, A, draft(M(1), 600_000), baseLimits, late)
    expect(a.n).toBe(1)
    for (const [k, v] of a.writes) values.set(k, v)
    const b = periodOnClaim(values, A, draft(M(2), 600_000), baseLimits, early)
    for (const [k, v] of b.writes) values.set(k, v)
    expect((values.get(periodKey(A)) as PeriodRecord).day).toEqual({ day: '2030-01-16', microUsd: 600_000, drafts: 0 })
    const afterA = periodOnSettle(values, res({ microUsd: 600_000, matterId: M(1), atMs: late }), 400_000, false, settleAt)
      .get(periodKey(A)) as PeriodRecord
    expect(afterA.day).toEqual({ day: '2030-01-16', microUsd: 600_000, drafts: 0 })
    expect(afterA.reservedMicroUsd).toBe(600_000)
    for (const [k, v] of [[periodKey(A), afterA]] as const) values.set(k, v)
    const afterB = periodOnRelease(values, res({ microUsd: 600_000, matterId: M(2), atMs: early }), settleAt + 1000)
      .get(periodKey(A)) as PeriodRecord
    expect(afterB.day).toEqual({ day: '2030-01-16', microUsd: 0, drafts: 0 })
  })

  it('over an hour end, a release moves the hour bucket only when its claim atMs lies in it', () => {
    const values = store({
      [periodKey(A)]: record({
        hour: { startMs: T0 + HOUR, microUsd: 600 }, day: { day: '2030-01-15', microUsd: 600, drafts: 0 },
        papers: { petition: { calls: 0, microUsd: 600, drafts: 0 } },
      }),
    })
    const earlier = periodOnRelease(values, res({ microUsd: 600, matterId: M(1), atMs: T0 + HOUR - 1 }), T0 + HOUR + 1000)
      .get(periodKey(A)) as PeriodRecord
    expect(earlier.hour).toEqual({ startMs: T0 + HOUR, microUsd: 600 })
    expect(earlier.day).toEqual({ day: '2030-01-15', microUsd: 0, drafts: 0 })
    const inside = periodOnRelease(values, res({ microUsd: 600, matterId: M(1), atMs: T0 + HOUR + 5 }), T0 + HOUR + 1000)
      .get(periodKey(A)) as PeriodRecord
    expect(inside.hour).toEqual({ startMs: T0 + HOUR, microUsd: 0 })
    expect(inside.day).toEqual({ day: '2030-01-15', microUsd: 0, drafts: 0 })
  })

  it('the day bucket rolls at IST midnight and the hour bucket after one hour', () => {
    // A document call never starts a period, so a draft claim starts one first.
    const values = step(store(), periodKey(A), periodOnClaim(store(), A, draft(M(1), 10), baseLimits, T0).writes)
    const same = periodOnClaim(values, A, draft(null, 5, 'summary'), baseLimits, T0 + HOUR - 1)
    expect((same.writes.get(periodKey(A)) as PeriodRecord).hour).toEqual({ startMs: T0, microUsd: 15 })
    expect((same.writes.get(periodKey(A)) as PeriodRecord).day).toEqual({ day: '2030-01-15', microUsd: 15, drafts: 0 })
    const later = periodOnClaim(values, A, draft(null, 5, 'summary'), baseLimits, T0 + HOUR)
    expect((later.writes.get(periodKey(A)) as PeriodRecord).hour).toEqual({ startMs: T0 + HOUR, microUsd: 5 })
    expect((later.writes.get(periodKey(A)) as PeriodRecord).day.microUsd).toBe(15)
    const nextDay = T0 + DAY // 07:30 IST next day
    const rolled = periodOnClaim(values, A, draft(null, 5, 'summary'), baseLimits, nextDay)
    expect((rolled.writes.get(periodKey(A)) as PeriodRecord).day).toEqual({ day: '2030-01-16', microUsd: 5, drafts: 0 })
  })

  it('an old reservation without period, an unknown n or a damaged record writes nothing', () => {
    const values = store({ [periodKey(A)]: record({ reservedMicroUsd: 100 }) })
    expect(periodOnSettle(values, res({ period: undefined }), 50, false, T0).size).toBe(0)
    expect(periodOnRelease(values, res({ period: undefined }), T0).size).toBe(0)
    expect(periodOnSettle(values, res({ period: 9 }), 50, false, T0).size).toBe(0)
    expect(periodOnRelease(values, res({ period: 9 }), T0).size).toBe(0)
    const damaged = store({ [periodKey(A)]: 'torn' })
    expect(periodOnSettle(damaged, res(), 50, false, T0).size).toBe(0)
    expect(periodOnRelease(damaged, res(), T0).size).toBe(0)
  })

  it('a bad amount is a caller error: RangeError', () => {
    const values = store({ [periodKey(A)]: record({ reservedMicroUsd: 100 }) })
    expect(() => periodOnSettle(values, res(), -1, false, T0)).toThrow(RangeError)
    expect(() => periodOnSettle(values, res({ microUsd: 1.5 }), 1, false, T0)).toThrow(RangeError)
    expect(() => periodOnSettle(values, res(), 1, false, -5)).toThrow(RangeError)
    expect(() => periodOnRelease(values, res({ microUsd: -1 }), T0)).toThrow(RangeError)
    expect(() => periodOnRelease(values, res(), -5)).toThrow(RangeError)
    expect(() => periodOnClaim(values, A, draft(M(1), -1), baseLimits, T0)).toThrow(RangeError)
  })

  it('release gives the reserve back and frees the place; settled paper money stays', () => {
    let values = store()
    const claim = periodOnClaim(values, A, draft(M(1), 100), baseLimits, T0)
    values = step(values, periodKey(A), claim.writes)
    const out = periodOnRelease(values, res({ microUsd: 100, matterId: M(1) }), T0 + 1000)
    expect([...out.keys()]).toEqual([periodKey(A)])
    const r = out.get(periodKey(A)) as PeriodRecord
    expect(r).toEqual(record({ startMs: T0, day: { day: '2030-01-15', microUsd: 0, drafts: 0 } }))
  })

  it('release of a second open claim on the same matter keeps the place of the first', () => {
    let values = step(store(), periodKey(A), periodOnClaim(store(), A, draft(M(1), 100), baseLimits, T0).writes)
    const two = periodOnClaim(values, A, draft(M(1), 60), baseLimits, T0 + 1000)
    values = step(values, periodKey(A), two.writes)
    const r = periodOnRelease(values, res({ microUsd: 60, matterId: M(1) }), T0 + 2000)
      .get(periodKey(A)) as PeriodRecord
    expect(r.open).toEqual({ [M(1)]: 1 })
    expect(r.reservedMicroUsd).toBe(100)
    expect(r.docs[M(1)]).toBe(100)
    expect(r.papers).toEqual({})
  })

  it('papers hold settled money only: a claim adds nothing, settle adds the actual, the parts add to settledMicroUsd', () => {
    let values = store()
    values = step(values, periodKey(A), periodOnClaim(values, A, draft(M(1), 600, 'petition'), baseLimits, T0).writes)
    values = step(values, periodKey(A),
      periodOnClaim(values, A, draft(null, 200, 'summary'), baseLimits, T0).writes)
    let r = values.get(periodKey(A)) as PeriodRecord
    // In-flight reserves are in reservedMicroUsd (and the hour/day/docs buckets) but in no paper tally.
    expect(r.reservedMicroUsd).toBe(800)
    expect(r.papers).toEqual({})
    expect(averageCostPerDraft(r)).toBeNull()
    values = step(values, periodKey(A),
      periodOnSettle(values, res({ microUsd: 600, matterId: M(1), paper: 'petition' }), 250, false, T0 + 1000))
    r = values.get(periodKey(A)) as PeriodRecord
    expect(r.reservedMicroUsd).toBe(200)
    expect(r.settledMicroUsd).toBe(250)
    expect(r.papers).toEqual({ petition: { calls: 1, microUsd: 250, drafts: 1 } })
    expect(Object.values(r.papers).reduce((sum, tally) => sum + tally.microUsd, 0)).toBe(r.settledMicroUsd)
    // The average per draft is settled money only (250 / 1), never the reserve.
    expect(averageCostPerDraft(r)).toBe(250)
    // A release of the other call gives its reserve back and leaves the settled paper figures alone.
    values = step(values, periodKey(A),
      periodOnRelease(values, res({ microUsd: 200, matterId: null, paper: 'summary' }), T0 + 2000))
    r = values.get(periodKey(A)) as PeriodRecord
    expect(r.reservedMicroUsd).toBe(0)
    expect(r.settledMicroUsd).toBe(250)
    expect(r.papers).toEqual({ petition: { calls: 1, microUsd: 250, drafts: 1 } })
    expect(Object.values(r.papers).reduce((sum, tally) => sum + tally.microUsd, 0)).toBe(r.settledMicroUsd)
  })

  it('release takes the reserve out of the hour and day buckets only when its claim atMs still falls in them', () => {
    const base = record({
      reservedMicroUsd: 100, open: { [M(1)]: 1 }, docs: { [M(1)]: 100 },
      hour: { startMs: T0, microUsd: 100 }, day: { day: '2030-01-15', microUsd: 100, drafts: 0 },
    })
    // Two hours later a new call has reset the hour bucket: the release of the earlier claim leaves it alone.
    const reset = store({ [periodKey(A)]: { ...base, hour: { startMs: T0 + 2 * HOUR, microUsd: 100 } } })
    const sameDay = periodOnRelease(reset, res({ microUsd: 100, matterId: M(1), atMs: T0 }), T0 + 2 * HOUR)
      .get(periodKey(A)) as PeriodRecord
    expect(sameDay.reservedMicroUsd).toBe(0)
    expect(sameDay.hour).toEqual({ startMs: T0 + 2 * HOUR, microUsd: 100 })
    expect(sameDay.day).toEqual({ day: '2030-01-15', microUsd: 0, drafts: 0 })
    // The next IST day: the day bucket has rolled too; neither bucket is emptied.
    const next = store({ [periodKey(A)]: { ...base, hour: { startMs: T0 + DAY, microUsd: 100 },
      day: { day: '2030-01-16', microUsd: 100, drafts: 0 } } })
    const nextDay = periodOnRelease(next, res({ microUsd: 100, matterId: M(1), atMs: T0 }), T0 + DAY)
      .get(periodKey(A)) as PeriodRecord
    expect(nextDay.reservedMicroUsd).toBe(0)
    expect(nextDay.hour).toEqual({ startMs: T0 + DAY, microUsd: 100 })
    expect(nextDay.day).toEqual({ day: '2030-01-16', microUsd: 100, drafts: 0 })
  })
})

function step(values: Map<string, unknown>, key: string, writes: Map<string, unknown>): Map<string, unknown> {
  const next = new Map(values)
  for (const [k, v] of writes) next.set(k, v)
  return next
}

describe('1.16.0 overflow upgrade in readRecord', () => {
  // A 1.16.0 record: the open map was full at the claim, so the draft was counted in drafts and draftIds but no
  // paper tally was written. No version marker and no 'other' overflow paper exist, so the repair uses the record
  // shape itself: a positive shortfall of drafts over the paper draft tallies with drafts === draftIds.length.
  const overflowRecord = (over: Partial<PeriodRecord> = {}): PeriodRecord => record({
    drafts: 1, draftIds: [M(999)], papers: {},
    reservedMicroUsd: 300, settledMicroUsd: 0, calls: 0,
    day: { day: '2030-01-15', microUsd: 300, drafts: 0 },
    ...over,
  })
  const openWith = (count: number): Record<string, number> => {
    const open: Record<string, number> = {}
    for (let i = 0; i < count; i++) open[M(i)] = 1
    return open
  }

  it('repairs a shortfall even when the open map has since dropped below 50 (49 here)', () => {
    const old = overflowRecord({ open: openWith(PERIOD_OPEN_MAX - 1) })
    const read = readPeriod(store({ [periodKey(A)]: old }), A)
    expect(read?.papers).toEqual({ other: { calls: 0, microUsd: 0, drafts: 1 } })
    expect(read?.drafts).toBe(1)
    expect(read?.draftIds).toEqual([M(999)])
    // day.drafts is a one-day bucket, not a period total: it stays as stored, no day count invented.
    expect(read?.day).toEqual({ day: '2030-01-15', microUsd: 300, drafts: 0 })
  })

  it('repairs history records through readPeriodHist too', () => {
    const old = overflowRecord({ n: 2, endedMs: T0 + DAY, endedBy: 'dollars', open: openWith(0) })
    const read = readPeriodHist(store({ [periodHistKey(A, 2)]: old }), A, 2)
    expect(read?.papers).toEqual({ other: { calls: 0, microUsd: 0, drafts: 1 } })
  })

  it('puts every missing draft on other, keeps an existing other tally and leaves real papers alone', () => {
    const old = overflowRecord({
      drafts: 3, draftIds: [M(1), M(2), M(3)], settledMicroUsd: 450,
      papers: {
        petition: { calls: 2, microUsd: 400, drafts: 0 },
        other: { calls: 1, microUsd: 50, drafts: 0 },
      },
    })
    const read = readPeriod(store({ [periodKey(A)]: old }), A)
    expect(read?.papers.petition).toEqual({ calls: 2, microUsd: 400, drafts: 0 })
    expect(read?.papers.other).toEqual({ calls: 1, microUsd: 50, drafts: 3 })
  })

  it('never charges a real paper for the overflow: a shortfall on a paper whose tally already has drafts', () => {
    const old = overflowRecord({
      drafts: 3, draftIds: [M(1), M(2), M(3)], settledMicroUsd: 400,
      papers: { petition: { calls: 2, microUsd: 400, drafts: 2 } },
    })
    const read = readPeriod(store({ [periodKey(A)]: old }), A)
    expect(read?.papers.petition).toEqual({ calls: 2, microUsd: 400, drafts: 2 })
    expect(read?.papers.other).toEqual({ calls: 0, microUsd: 0, drafts: 1 })
  })

  it('leaves money totals unchanged', () => {
    const old = overflowRecord({
      drafts: 2, draftIds: [M(1), M(2)],
      reservedMicroUsd: 300, settledMicroUsd: 400, calls: 2,
      papers: { petition: { calls: 2, microUsd: 400, drafts: 1 } },
      day: { day: '2030-01-15', microUsd: 700, drafts: 1 },
    })
    const read = readPeriod(store({ [periodKey(A)]: old }), A)
    expect(read?.reservedMicroUsd).toBe(300)
    expect(read?.settledMicroUsd).toBe(400)
    expect(read?.papers.petition?.microUsd).toBe(400)
    expect(read?.papers.other?.microUsd).toBe(0)
    expect(Object.values(read?.papers ?? {}).reduce((sum, tally) => sum + tally.microUsd, 0)).toBe(400)
    expect(read?.day.microUsd).toBe(700)
  })

  it('is idempotent: reading twice, and reading the repaired record back, gives the same record', () => {
    const values = store({ [periodKey(A)]: overflowRecord({ open: openWith(PERIOD_OPEN_MAX - 1) }) })
    const first = readPeriod(values, A)
    expect(readPeriod(values, A)).toEqual(first)
    const stored = store({ [periodKey(A)]: first })
    expect(readPeriod(stored, A)).toEqual(first)
    expect(first?.papers.other?.drafts).toBe(1)
  })

  it('leaves a record with no shortfall unchanged, adding no other paper', () => {
    const fine = record({
      drafts: 1, draftIds: [M(1)], papers: { petition: { calls: 1, microUsd: 40, drafts: 1 } },
    })
    const read = readPeriod(store({ [periodKey(A)]: fine }), A)
    expect(read).toEqual(fine)
    expect(read?.papers.other).toBeUndefined()
  })

  // Decision: main (a1e99310) accepted these records unchanged, so the repair adds no new unreadable case; a record
  // it cannot safely repair is left exactly as stored.
  it('a record whose paper draft totals exceed drafts is left unchanged, not unreadable', () => {
    const damaged = overflowRecord({
      drafts: 1, draftIds: [M(1)],
      papers: { petition: { calls: 2, microUsd: 40, drafts: 2 } },
    })
    expect(readPeriod(store({ [periodKey(A)]: damaged }), A)).toEqual(damaged)
  })

  it('a shortfall whose drafts and draftIds disagree is left unchanged, not unreadable', () => {
    const noIds = overflowRecord({ drafts: 2, draftIds: [], papers: {} })
    expect(readPeriod(store({ [periodKey(A)]: noIds }), A)).toEqual(noIds)
    const tooFewIds = overflowRecord({ drafts: 2, draftIds: [M(1)], papers: {} })
    expect(readPeriod(store({ [periodKey(A)]: tooFewIds }), A)).toEqual(tooFewIds)
    const tooManyIds = overflowRecord({ drafts: 1, draftIds: [M(1), M(2)], papers: {} })
    expect(readPeriod(store({ [periodKey(A)]: tooManyIds }), A)).toEqual(tooManyIds)
  })

  it('a record whose settled money is above the paper tallies is left unchanged, not unreadable', () => {
    const old = overflowRecord({ drafts: 1, draftIds: [M(999)], papers: {}, settledMicroUsd: 50 })
    expect(readPeriod(store({ [periodKey(A)]: old }), A)).toEqual(old)
  })

  // Decision: settledMicroUsd equals the sum of papers[].microUsd in every record periodOnSettle writes (it adds
  // the actual to both in the same step), so money below the paper tallies is a damaged record, not an overflow.
  it('a record whose settled money is below the paper tallies is left unchanged, not unreadable', () => {
    const old = overflowRecord({
      drafts: 2, draftIds: [M(1), M(2)], settledMicroUsd: 1,
      papers: { petition: { calls: 1, microUsd: 2, drafts: 1 } },
    })
    expect(readPeriod(store({ [periodKey(A)]: old }), A)).toEqual(old)
  })

  // Decision: reserveIn's overflow branch and periodOnSettle only push an id absent from draftIds, so a repeated id
  // is not a 1.16.0 overflow record; leave it exactly as stored rather than inventing an 'other' tally.
  it('a duplicate-id record is left unchanged, not unreadable', () => {
    const old = overflowRecord({
      drafts: 2, draftIds: [M(1), M(1)], settledMicroUsd: 1,
      papers: { petition: { calls: 1, microUsd: 1, drafts: 1 } },
    })
    expect(readPeriod(store({ [periodKey(A)]: old }), A)).toEqual(old)
  })

  it('adds other while the paper-key limit allows it, and leaves the record unrepaired when it does not', () => {
    const tallies = (count: number): Record<string, { calls: number; microUsd: number; drafts: number }> => {
      const out: Record<string, { calls: number; microUsd: number; drafts: number }> = {}
      for (let i = 0; i < count; i++) out[`paper-${i}`] = { calls: 0, microUsd: 0, drafts: 0 }
      return out
    }
    const atEdge = overflowRecord({ papers: tallies(PAPER_KEYS_MAX - 1) })
    const repaired = readPeriod(store({ [periodKey(A)]: atEdge }), A)
    expect(Object.keys(repaired?.papers ?? {})).toHaveLength(PAPER_KEYS_MAX)
    expect(repaired?.papers.other).toEqual({ calls: 0, microUsd: 0, drafts: 1 })

    const full = overflowRecord({ papers: tallies(PAPER_KEYS_MAX) })
    const unrepaired = readPeriod(store({ [periodKey(A)]: full }), A)
    expect(Object.keys(unrepaired?.papers ?? {})).toHaveLength(PAPER_KEYS_MAX)
    expect(unrepaired?.papers.other).toBeUndefined()
    expect(Object.values(unrepaired?.papers ?? {}).reduce((sum, tally) => sum + tally.drafts, 0)).toBe(0)
    // Idempotent even when unrepaired: reading it again gives the same record.
    expect(readPeriod(store({ [periodKey(A)]: full }), A)).toEqual(unrepaired)
  })
})

describe('a record a later build wrote', () => {
  it('reads a closed record with renewedBy, and keeps it', () => {
    const closed = record({ endedMs: T0 + DAY, endedBy: 'renewed' })
    const key = periodHistKey(A, 1)
    expect(readPeriodHist(store({ [key]: { ...closed, renewedBy: 'auto' } }), A, 1))
      .toEqual({ ...closed, renewedBy: 'auto' })
    expect(() => readPeriodHist(store({ [key]: { ...closed, somethingElse: 1 } }), A, 1)).toThrow()
  })
})
