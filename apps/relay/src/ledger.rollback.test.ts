// Rollback safety (PLAN3 3b): states written by the new code must keep the shape the earlier build reads.
// What can be checked with the new code alone: current period records carry exactly the old field set (no
// renewedBy), the only extra key is the optional renewedBy on a history row, advPlan lives under its own key,
// new audit actions are appended in the stored AuditRow shape, and the sweep/claim readers do not throw on
// any of it. Invented amounts, accounts and matter ids only.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import { planOf } from '@arzi/core/period'
import { periodHistKey, periodKey, periodOnClaim, periodOnRelease, periodOnSettle, periodPlanKey, readPeriod, readPeriodHist, readPeriodPlan } from './ledgerPeriod'
import type { PeriodNeed, StoredPeriodRecord } from './ledgerPeriod'
import { advPlanKey } from './ledgerAdvPlan'
import { applyRenew, applySetAdvocatePlan, closeMoreRequest } from './ledgerAdminPeriod'
import { auditKey, adminDoneKey, sweepAdmin } from './ledgerAdminGate'
import { appendLaterAudit } from './ledgerAdminLimits'
import { capsOnSettle, capsOnRelease, readLimitHits, limitHitsKey } from './ledgerCaps'

const A = 'sub-0001'
const NOW = Date.UTC(2030, 0, 15, 2, 0, 0)
const DAY = 86_400_000
const M = (n: number) => `3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e${String(n).padStart(2, '0')}`
const base: Limits = {
  draftsPerMonth: 10, summaryReviewPerMonth: 2, pagesPerDocument: 40, followUpsPerDocument: 2,
  followUpWarnRemaining: 1, modelSpendCeilingMicroUsd: 10_000, ikSpendCapMicroUsdPerAccount: 5_000,
  ikSpendCapMicroUsdTotal: 12_000,
}
const limits = (rule: 'on' | 'off', over: Partial<NonNullable<Limits['draftPeriod']>> = {}): Limits =>
  ({ ...base, draftPeriod: { rule, ...over } })
const need = (matterId: string | null, max: number, paper = 'petition'): PeriodNeed => ({ matterId, paper, max })
/** The fields a build before 3b requires exactly (no renewedBy). */
const OLD_RECORD_FIELDS = ['v', 'n', 'startMs', 'enforced', 'plan', 'reservedMicroUsd', 'settledMicroUsd', 'calls',
  'drafts', 'draftIds', 'open', 'docs', 'hour', 'day', 'papers', 'usedDays', 'lastUsedDay', 'endedMs', 'endedBy']
const apply = (values: Map<string, unknown>, writes: Map<string, unknown>): Map<string, unknown> => {
  const next = new Map(values)
  for (const [key, value] of writes) next.set(key, value)
  return next
}
const setting = {
  rule: 'on' as const, microUsd: 2_000_000, drafts: 5, days: 30, autoRenew: true,
  perDocumentMicroUsd: 3_000_000, perHourMicroUsd: 2_000_000, perDayMicroUsd: 6_000_000, draftsPerDay: 10,
}

describe('rollback shape: periods written by the new code', () => {
  it('rule off: the current record holds exactly the old fields; claim, settle and release read it back', () => {
    const off = limits('off')
    const out = periodOnClaim(new Map(), A, need(M(1), 100), off, NOW)
    expect(out.n).toBe(1)
    const record = out.writes.get(periodKey(A)) as StoredPeriodRecord
    expect(Object.keys(record).sort()).toEqual([...OLD_RECORD_FIELDS].sort())
    const values = apply(new Map(), out.writes)
    const settled = apply(values, periodOnSettle(values, { account: A, period: 1, paper: 'petition', microUsd: 100, matterId: M(1) }, 80, false, NOW + 1000))
    expect(readPeriod(settled, A)).toMatchObject({ drafts: 1, settledMicroUsd: 80, reservedMicroUsd: 0 })
    const released = apply(values, periodOnRelease(values, { account: A, period: 1, paper: 'petition', microUsd: 100, matterId: M(1) }, NOW + 1000))
    expect(readPeriod(released, A)).toMatchObject({ drafts: 0, reservedMicroUsd: 0 })
  })

  it('rule on: the first enforced current record and a switch-over history row have the old field set', () => {
    const on = limits('on')
    const window = periodOnClaim(new Map(), A, need(M(1), 100), limits('off'), NOW)
    const values = apply(new Map(), window.writes)
    const out = periodOnClaim(values, A, need(M(2), 100), on, NOW + DAY, { draftsPerMonth: 10, drafted: 3 })
    const hist = out.writes.get(periodHistKey(A, 1)) as Record<string, unknown>
    const current = out.writes.get(periodKey(A)) as Record<string, unknown>
    expect(Object.keys(hist).sort()).toEqual([...OLD_RECORD_FIELDS].sort())
    expect(Object.keys(current).sort()).toEqual([...OLD_RECORD_FIELDS].sort())
    expect(current.enforced).toBe(true)
    expect(hist.endedBy).toBe('switch')
  })

  it('auto-renew history is the only record with renewedBy; the new current record has none', () => {
    const on = limits('on', { drafts: 1, autoRenew: true })
    const first = periodOnClaim(new Map(), A, need(M(1), 100), on, NOW)
    const values = apply(new Map(), first.writes)
    // The single draft is used (settled counts it); a new matter then meets the drafts end and autoRenew rolls.
    const settled = apply(values, periodOnSettle(values, { account: A, period: 1, paper: 'petition', microUsd: 100, matterId: M(1) }, 80, false, NOW + 1000))
    expect(readPeriod(settled, A)).toMatchObject({ drafts: 1 })
    const third = periodOnClaim(settled, A, need(M(2), 100), on, NOW + DAY)
    expect(third.n).toBe(2)
    expect(third.writes.has(periodHistKey(A, 1))).toBe(true)
    const hist = third.writes.get(periodHistKey(A, 1)) as Record<string, unknown>
    expect(Object.keys(hist)).toContain('renewedBy')
    expect(hist.renewedBy).toBe('auto')
    expect(readPeriodHist(third.writes, A, 1)).toMatchObject({ n: 1, renewedBy: 'auto' })
    const current = third.writes.get(periodKey(A)) as Record<string, unknown>
    expect(Object.keys(current).sort()).toEqual([...OLD_RECORD_FIELDS].sort())
    expect(Object.keys(current)).not.toContain('renewedBy')
  })

  it('an admin renewal keeps the history row in the old field set and the new current row readable', () => {
    const first = periodOnClaim(new Map(), A, need(M(1), 100), limits('on'), NOW)
    const values = apply(new Map(), first.writes)
    const out = applyRenew(values, A, { seenN: 1, plan: { drafts: 7 } }, setting, NOW + 1000)
    expect(out.ok).toBe(true)
    if (!out.ok) return
    const hist = out.writes.get(periodHistKey(A, 1)) as Record<string, unknown>
    // An admin renewal now writes renewedBy 'admin' on the history row; every other field is the old set.
    expect(Object.keys(hist).sort()).toEqual([...OLD_RECORD_FIELDS, 'renewedBy'].sort())
    expect(hist.renewedBy).toBe('admin')
    const next = apply(values, out.writes)
    expect(readPeriod(next, A)).toMatchObject({ n: 2, endedBy: null })
    expect(readPeriodHist(next, A, 1)).toMatchObject({ n: 1, endedBy: 'renewed', endedMs: NOW + 1000 })
  })

  it('set-advocate-plan stores under advPlan:<account>, never periodPlan:<account>, and the old key is ignored', () => {
    const res = applySetAdvocatePlan(new Map(), A, { drafts: 8 }, setting)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect([...res.writes.keys()]).toEqual([advPlanKey(A)])
    expect(advPlanKey(A)).toBe(`advPlan:${A}`)
    expect(res.writes.has(`periodPlan:${A}`)).toBe(false)
    const values = apply(new Map(), res.writes)
    expect(readPeriodPlan(values, A, limits('off'))).toMatchObject({ drafts: 8 })
    // An old-build periodPlan value is not read by the new code (the advocate's own plan is the advPlan key).
    const oldOnly = new Map<string, unknown>([[`periodPlan:${A}`, { v: 1, drafts: 3 }]])
    expect(readPeriodPlan(oldOnly, A, limits('off'))).toEqual(planOf(undefined, undefined))
    expect(periodPlanKey(A)).toBe(advPlanKey(A))
  })

  it('close-request keeps a request readable and caps settlement of a reservation with paperId/atMs', () => {
    const values = new Map<string, unknown>([
      [`moreReq:${A}`, { v: 1, askedMs: NOW - 1000, limit: null, note: 'Please more.', state: 'open' }],
    ])
    const closed = closeMoreRequest(values, A)
    expect(closed.writes.get(`moreReq:${A}`)).toMatchObject({ state: 'done', v: 1, askedMs: NOW - 1000 })
    // No cap keys are written before the rule is wired; a reservation with the new optional fields settles cleanly.
    const res = { account: A, microUsd: 100, matterId: null, paperId: M(1), atMs: NOW }
    expect(capsOnSettle(values, res, 80, false, NOW + 1).size).toBe(0)
    expect(capsOnRelease(values, res, NOW + 1).size).toBe(0)
    expect(readLimitHits(values, A)).toEqual({})
    expect(values.has(limitHitsKey(A))).toBe(false)
  })

  it('new audit actions are stored in the AuditRow shape and the admin sweep keeps new done records', () => {
    const values = new Map<string, unknown>()
    for (const action of ['renew-period', 'set-advocate-plan', 'close-request', 'reset-counter'] as const) {
      const step = new Map<string, unknown>()
      appendLaterAudit(values, step, { atMs: NOW, by: 'admin' + '@' + 'example.com', action, outcome: 'applied',
        email: 'advocate@example.com' })
      for (const [key, value] of step) values.set(key, value)
    }
    const auditRows = [...values].filter(([key]) => key.startsWith('audit:'))
    expect(auditRows.length).toBe(4)
    for (const [key, row] of auditRows) {
      expect(key).toBe(auditKey('2030-01', Number(key.split(':')[2])))
      expect(Object.keys(row as Record<string, unknown>).sort()).toEqual(
        ['action', 'amount', 'atMs', 'by', 'email', 'id', 'kind', 'outcome', 'paused', 'service'].sort())
    }
    expect(values.has(auditKey('2030-01', 4))).toBe(true)
    const done = new Map<string, unknown>([
      ...values,
      [adminDoneKey('id-1'), { op: 'renewPeriod', response: { result: 'applied', before: null,
        after: { n: 1, startMs: NOW } }, kvStep: null, outcome: 'applied', atMs: NOW, bodyHash: 'h' }],
    ])
    expect(() => sweepAdmin(done, NOW + 1000)).not.toThrow()
    expect(sweepAdmin(done, NOW + 1000).has(adminDoneKey('id-1'))).toBe(false)
  })

  it('a plan with 0 in one end (no limit of that kind) is still a record the new capCheck allows', () => {
    const on = limits('on', { microUsd: 0 })
    const out = periodOnClaim(new Map(), A, need(M(1), 100), on, NOW)
    const record = out.writes.get(periodKey(A)) as StoredPeriodRecord
    expect(record.plan.microUsd).toBe(0)
    expect(Object.keys(record).sort()).toEqual([...OLD_RECORD_FIELDS].sort())
    expect(readPeriod(out.writes, A)).toEqual(record)
  })
})
