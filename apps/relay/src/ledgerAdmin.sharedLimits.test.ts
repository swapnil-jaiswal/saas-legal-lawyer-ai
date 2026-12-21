// Piece S5 tests for ledgerAdmin.ts: the admin overview and the bonus preview judge the shared limits set on the admin
// page (LIMITS_JSON replaced by the stored value, risk R7). The real gate, bonus, ledger and shared-limit modules run
// here; a read goes through the same two key passes the Durable Object makes (adminKeys) so the read keys are tested.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { DictationLimits } from '@arzi/core/apiDictation'
import type { AdminAuditResponse, AdminOverviewResponse, AdminPreviewBonusResponse } from '@arzi/core/apiAdmin'
import type { AdminOp, AdminRead, AdminResults, AdminSessionClaim } from './signaturesAdmin'
import { adminKeys, applyAdminOp } from './ledgerAdmin'
import { SHARED_LIMITS_KEY, withSharedLimits } from './ledgerShared'

const NOW = Date.UTC(2030, 0, 15, 10, 0, 0)
const MONTH = '2030-01'
const DAY = '2030-01-15'
const ACC = 'sub-1001'
const EMAIL = 'advocate@example.com'
const ADMIN_EMAIL = 'admin' + '@' + 'example.com'
const UNKNOWN_KEY = 'future-action'
const limits: Limits = {
  draftsPerMonth: 10,
  summaryReviewPerMonth: 15,
  pagesPerDocument: 40,
  followUpsPerDocument: 10,
  followUpWarnRemaining: 2,
  modelSpendCeilingMicroUsd: 600_000,
  ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
}
const dictationLimits: DictationLimits = { secondsPerDayPerAccount: 600, secondsPerDayTotal: 3600 }
const adminLimits = { month: MONTH, day: DAY, limits, dictationLimits }
const session: AdminSessionClaim = {
  email: ADMIN_EMAIL, sub: 'sub-admin', nonceHash: 'hash-1', tokenHash: 'token-1',
  iatSec: Math.floor(NOW / 1000), expMs: NOW + 3_600_000, issuedAtMs: NOW, pinSub: false,
}
const advocate = { email: EMAIL, account: ACC, allowed: true, bound: true }

/** Applies an op to the map and stores its writes (null deletes), like the Durable Object does. */
function apply<O extends AdminOp>(values: Map<string, unknown>, op: O) {
  const outcome = applyAdminOp(values, op) as { result: AdminResults[O['op']]; writes: Map<string, unknown> }
  for (const [key, value] of outcome.writes) {
    if (value === null) values.delete(key)
    else values.set(key, value)
  }
  return outcome
}

/** A read as the Durable Object runs it: only the keys adminKeys names reach the op, first pass then second pass. */
function runRead(values: Map<string, unknown>, read: AdminRead): AdminResults['adminRead'] {
  const op: AdminOp = { op: 'adminRead', session, nowMs: NOW, read }
  const first = new Map<string, unknown>()
  for (const key of adminKeys(op)) if (values.has(key)) first.set(key, values.get(key))
  const seen = new Map(first)
  for (const key of adminKeys(op, first)) if (values.has(key)) seen.set(key, values.get(key))
  return apply(seen, op).result
}

function overview(values: Map<string, unknown>, read: Partial<Extract<AdminRead, { view: 'overview' }>> = {}) {
  const result = runRead(values, { view: 'overview', advocates: [advocate], ...adminLimits, ...read })
  if (!result.ok) throw new Error('overview refused: ' + result.reason)
  return result.value as AdminOverviewResponse
}

function seeded(): Map<string, unknown> {
  const values = new Map<string, unknown>()
  values.set(`usage:${MONTH}:${ACC}`, {
    month: MONTH, draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 150_000, openClaims: {},
  })
  values.set(`spend:${MONTH}`, 100_000)
  values.set(`ikSpend:${MONTH}`, 150_000)
  values.set(`dictation:${DAY}:account:${ACC}`, 120)
  values.set(`dictation:${DAY}:total`, 300)
  return values
}

const auditRow = (seq: number, action: string, extra: Record<string, unknown> = {}) => ({
  id: `${MONTH}:${seq}`, atMs: NOW + seq, by: ADMIN_EMAIL, action, outcome: 'applied',
  email: null, service: 'ik', kind: null, amount: null, paused: null, ...extra,
})

describe('ledgerAdmin overview: shared limits', () => {
  it('meters carry the effective ceiling and the limit details; no stored value shows the defaults', () => {
    const values = seeded()
    const o = overview(values)
    expect(o.meters.drafting).toEqual({
      used: 100_000, ceiling: 600_000,
      limit: { default: 600_000, stored: null, min: 100_000, max: 50_000_000, ownerAmount: null, microUsdPerRupee: null,
        perAccount: null },
    })
    expect(o.meters.ik).toEqual({
      used: 150_000, ceiling: 10_000_000,
      limit: { default: 10_000_000, stored: null, min: 150_000, max: 40_000_000, ownerAmount: 10_000_000,
        microUsdPerRupee: null, perAccount: 2_000_000 },
    })
    expect(o.meters.dictation).toEqual({
      used: 300, ceiling: 3600,
      limit: { default: 3600, stored: null, min: 300, max: 14_400, ownerAmount: null, microUsdPerRupee: null,
        perAccount: 600 },
    })
  })

  it('a stored limit moves the meter ceiling and equals the ceiling the claim reads', () => {
    const values = seeded()
    values.set(SHARED_LIMITS_KEY, { drafting: 250_000, ik: 5_000_000, dictation: 900 })
    const o = overview(values)
    expect(o.meters.drafting.ceiling).toBe(250_000)
    expect(o.meters.ik.ceiling).toBe(5_000_000)
    expect(o.meters.dictation.ceiling).toBe(900)
    // The claim wraps the same LIMITS_JSON limits with the same stored value (ledgerShared).
    expect(o.meters.drafting.ceiling).toBe(withSharedLimits(limits, values).modelSpendCeilingMicroUsd)
    expect(o.meters.ik.ceiling).toBe(withSharedLimits(limits, values).ikSpendCapMicroUsdTotal)
    expect(o.meters.dictation.ceiling).toBe(withSharedLimits(dictationLimits, values).secondsPerDayTotal)
    expect(o.meters.drafting.limit?.stored).toBe(250_000)
    expect(o.meters.ik.limit?.stored).toBe(5_000_000)
    expect(o.meters.dictation.limit?.stored).toBe(900)
    // default stays LIMITS_JSON, the lowest is what is used now.
    expect(o.meters.ik.limit).toMatchObject({ default: 10_000_000, min: 150_000, max: 40_000_000 })
    expect(o.meters.dictation.limit).toMatchObject({ default: 3600, min: 300, max: 14_400 })
  })

  it('a stored value above the highest allowed is read as the highest, and stored keeps what was set', () => {
    const values = seeded()
    values.set(SHARED_LIMITS_KEY, { drafting: 900_000_000 })
    const o = overview(values)
    expect(o.meters.drafting.ceiling).toBe(50_000_000)
    expect(o.meters.drafting.limit).toMatchObject({ stored: 900_000_000, max: 50_000_000 })
  })

  it('refusedBy modelSpend, ikTotal and dictationTotal flip with a stored limit', () => {
    const values = seeded()
    expect(overview(values).advocates[0]!.refusedBy).toEqual({ drafting: null, ik: null, dictation: null })
    values.set(SHARED_LIMITS_KEY, { drafting: 50_000, ik: 100_000, dictation: 200 })
    const o = overview(values)
    expect(o.advocates[0]!.refusedBy).toEqual({ drafting: 'modelSpend', ik: 'ikTotal', dictation: 'dictationTotal' })
    expect(o.advocates[0]!.counts.drafts).toEqual({ used: 0, limit: 10, bonus: 0 })
    expect(o.advocates[0]!.counts.ikMicroUsd).toEqual({ used: 150_000, limit: 2_000_000, bonus: 0 })
  })

  it('the ownerAmount and rate on the ik meter follow the LIMITS_JSON rate when one is set', () => {
    const values = seeded()
    const withRate: Limits = { ...limits, microUsdPerRupee: 10_000 }
    const o = overview(values, { limits: withRate })
    expect(o.meters.ik.limit).toMatchObject({ ownerAmount: 5_000_000, microUsdPerRupee: 10_000 })
  })

  it('dictation with no limits configured has a ceiling of 0 and no limit on its meter', () => {
    const values = seeded()
    const o = overview(values, { dictationLimits: null })
    expect(o.meters.dictation).toEqual({ used: 300, ceiling: 0 })
    expect(o.meters.dictation).not.toHaveProperty('limit')
    expect(o.meters.drafting.limit).toBeDefined()
    expect(o.meters.ik.limit).toBeDefined()
  })

  it('a damaged stored limit refuses the overview and the preview, as a damaged pause does', () => {
    const damaged = ['broken', 5, [], null, { drafting: -1 }, { drafting: 1.5 }, { ik: '5' }, { dictation: 0 },
      { other: 5 }]
    for (const value of damaged) {
      const values = seeded()
      values.set(SHARED_LIMITS_KEY, value)
      expect(() => applyAdminOp(values, { op: 'adminRead', session, nowMs: NOW, read: { view: 'overview', advocates: [], ...adminLimits } }))
        .toThrow('usage ledger storage is unreadable: admin:sharedLimits')
      expect(() => applyAdminOp(values, {
        op: 'adminRead', session, nowMs: NOW,
        read: { view: 'preview', advocate, kind: 'drafts', amount: 4, ...adminLimits },
      })).toThrow('usage ledger storage is unreadable: admin:sharedLimits')
    }
    const values = seeded()
    values.set('admin:pause', 'broken')
    expect(() => applyAdminOp(values, { op: 'adminRead', session, nowMs: NOW, read: { view: 'overview', advocates: [], ...adminLimits } }))
      .toThrow('usage ledger storage is unreadable: admin:pause')
  })

  it('the overview and preview read keys include the shared limits key', () => {
    const overviewOp: AdminOp = {
      op: 'adminRead', session, nowMs: NOW, read: { view: 'overview', advocates: [advocate], ...adminLimits },
    }
    expect(adminKeys(overviewOp)).toContain(SHARED_LIMITS_KEY)
    const previewOp: AdminOp = {
      op: 'adminRead', session, nowMs: NOW, read: { view: 'preview', advocate, kind: 'drafts', amount: 4, ...adminLimits },
    }
    expect(adminKeys(previewOp)).toContain(SHARED_LIMITS_KEY)
  })
})

describe('ledgerAdmin preview: shared limits', () => {
  it('the preview judges the effective limits (modelSpend, ikTotal, dictationTotal)', () => {
    const values = seeded()
    values.set(SHARED_LIMITS_KEY, { drafting: 50_000, ik: 100_000, dictation: 200 })
    const drafts = runRead(values, { view: 'preview', advocate, kind: 'drafts', amount: 4, ...adminLimits })
    if (!drafts.ok) throw new Error('refused')
    expect((drafts.value as AdminPreviewBonusResponse).refusedByAfter).toBe('modelSpend')
    const ik = runRead(values, { view: 'preview', advocate, kind: 'ikMicroUsd', amount: 10, ...adminLimits })
    if (!ik.ok) throw new Error('refused')
    expect((ik.value as AdminPreviewBonusResponse).refusedByAfter).toBe('ikTotal')
    const dictation = runRead(values, { view: 'preview', advocate, kind: 'dictationSeconds', amount: 10, ...adminLimits })
    if (!dictation.ok) throw new Error('refused')
    expect((dictation.value as AdminPreviewBonusResponse).refusedByAfter).toBe('dictationTotal')
  })

  it('without a stored value the same previews pass', () => {
    const values = seeded()
    for (const kind of ['drafts', 'ikMicroUsd', 'dictationSeconds'] as const) {
      const result = runRead(values, { view: 'preview', advocate, kind, amount: 10, ...adminLimits })
      if (!result.ok) throw new Error('refused')
      expect((result.value as AdminPreviewBonusResponse).refusedByAfter).toBeNull()
    }
  })
})

describe('ledgerAdmin audit: set-limit rows and unknown actions', () => {
  it('a set-limit audit row reads back on the overview and on the audit page', () => {
    const values = seeded()
    values.set(`audit:${MONTH}:1`, auditRow(1, 'set-limit', { service: 'ik', amount: 5_000_000 }))
    values.set('auditSeq', 1)
    const o = overview(values)
    expect(o.audit).toHaveLength(1)
    expect(o.audit[0]).toMatchObject({ action: 'set-limit', service: 'ik', amount: 5_000_000, email: null, kind: null,
      paused: null })
    const page = runRead(values, { view: 'audit', cursor: null })
    if (!page.ok) throw new Error('refused')
    expect((page.value as AdminAuditResponse).rows).toEqual(o.audit)
  })

  it('an unknown action is skipped among the last five rows and never fails the overview', () => {
    const values = seeded()
    for (let seq = 1; seq <= 6; seq += 1) {
      values.set(`audit:${MONTH}:${seq}`, seq === 3 ? auditRow(seq, UNKNOWN_KEY) : auditRow(seq, 'pause', { service: 'ik' }))
    }
    values.set('auditSeq', 6)
    const o = overview(values)
    // The top five seqs are 6..2; seq 3 is skipped, so the four known rows of that window are shown and seq 1 is not read.
    expect(o.audit.map((row) => row.id)).toEqual(['2030-01:6', '2030-01:5', '2030-01:4', '2030-01:2'])
    expect(o.audit.every((row) => row.action === 'pause')).toBe(true)
  })

  it('an unknown action with a shape this build does not know is skipped, not refused', () => {
    const values = seeded()
    values.set(`audit:${MONTH}:2`, { id: `${MONTH}:2`, atMs: NOW + 2, by: ADMIN_EMAIL, action: UNKNOWN_KEY })
    values.set(`audit:${MONTH}:1`, auditRow(1, 'pause', { paused: true }))
    values.set('auditSeq', 2)
    const o = overview(values)
    expect(o.audit.map((row) => row.id)).toEqual(['2030-01:1'])
  })

  it('unknown actions at a page border are skipped and the cursor keeps every known row', () => {
    const values = seeded()
    const unknown = new Set([60, 30, 11])
    for (let seq = 1; seq <= 60; seq += 1) {
      values.set(`audit:${MONTH}:${seq}`, unknown.has(seq) ? auditRow(seq, UNKNOWN_KEY) : auditRow(seq, 'pause'))
    }
    values.set('auditSeq', 60)
    const first = runRead(values, { view: 'audit', cursor: null })
    if (!first.ok) throw new Error('refused')
    const page1 = first.value as AdminAuditResponse
    expect(page1.rows).toHaveLength(47)
    expect(page1.rows[0]!.id).toBe('2030-01:59')
    expect(page1.rows[page1.rows.length - 1]!.id).toBe('2030-01:12')
    expect(page1.rows.every((row) => row.action === 'pause')).toBe(true)
    expect(page1.next).toBe('10')
    const second = runRead(values, { view: 'audit', cursor: page1.next })
    if (!second.ok) throw new Error('refused')
    const page2 = second.value as AdminAuditResponse
    expect(page2.rows).toHaveLength(10)
    expect(page2.rows[page2.rows.length - 1]!.id).toBe('2030-01:1')
    expect(page2.next).toBeNull()
    expect(page2.rows.every((row) => row.action === 'pause')).toBe(true)
  })

  it('a damaged row with a known action still refuses the read', () => {
    const values = seeded()
    values.set(`audit:${MONTH}:1`, { ...auditRow(1, 'pause'), amount: 'bad' })
    values.set('auditSeq', 1)
    expect(() => applyAdminOp(values, { op: 'adminRead', session, nowMs: NOW, read: { view: 'overview', advocates: [], ...adminLimits } }))
      .toThrow('usage ledger storage is unreadable: audit:2030-01:1')
  })
})

describe('ledgerAdmin: setSharedLimit done records are never v1 repeats', () => {
  it('a done record naming the setSharedLimit act is refused bad_request, not replayed', () => {
    const values = seeded()
    values.set('adminDone:id-limit', {
      op: 'setSharedLimit', response: { result: 'applied', before: { value: 1, stored: false }, after: { value: 2, stored: true } },
      kvStep: null, outcome: 'applied', atMs: NOW, bodyHash: 'hash',
    })
    const outcome = apply(values, {
      op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-limit', bodyHash: 'hash',
      act: { act: 'pause', service: 'ik', paused: true, ...adminLimits },
    })
    expect(outcome.result).toEqual({ ok: false, reason: 'bad_request' })
    expect(outcome.writes.size).toBe(0)
  })
})
