// Piece P4 tests for ledgerAdmin.ts. The P1 (ledgerBonus) and P3 (ledgerAdminGate) stubs throw 'not built yet' in
// this tree, so this file runs against reference implementations of their signatures; the contract functions are
// called through the same names the real modules export. ledgerDoAdmin.test.ts uses the real modules and goes green
// once P1 and P3 land.
import { describe, expect, it, vi } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { DictationLimits } from '@arzi/core/apiDictation'
import type { AdminAct, AdminOp, AdminRead, AdminResults, AdminSessionClaim } from './signaturesAdmin'

vi.mock('./ledgerBonus', () => {
  const PAUSE_KEY = 'admin:pause'
  const isAmt = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
  const bad = (key: string) => new Error('usage ledger storage is unreadable: ' + key)
  const readMonth = (values: ReadonlyMap<string, unknown>, key: string) => {
    const raw = values.get(key)
    if (raw === undefined) return { drafts: 0, summaryReview: 0, ikMicroUsd: 0 }
    if (typeof raw !== 'object' || raw === null) throw bad(key)
    const r = raw as Record<string, unknown>
    if (!isAmt(r.drafts) || !isAmt(r.summaryReview) || !isAmt(r.ikMicroUsd)) throw bad(key)
    return { drafts: r.drafts, summaryReview: r.summaryReview, ikMicroUsd: r.ikMicroUsd }
  }
  const readDay = (values: ReadonlyMap<string, unknown>, key: string) => {
    const raw = values.get(key)
    if (raw === undefined) return 0
    if (!isAmt(raw)) throw bad(key)
    return raw
  }
  return {
    bonusKey: (month: string, account: string) => `bonus:${month}:${account}`,
    dictationBonusKey: (day: string, account: string) => `dictation:${day}:bonus:${account}`,
    bonusAccountsKey: (month: string) => `bonusAccounts:${month}`,
    PAUSE_KEY,
    effectiveLimits: (limits: Record<string, number | undefined>, bonus: Record<string, number | undefined>) => {
      const n = (value: number | undefined): number => value ?? 0
      if ('secondsPerDayPerAccount' in limits) {
        return { ...limits, secondsPerDayPerAccount: n(limits.secondsPerDayPerAccount) + n(bonus.dictationSeconds) }
      }
      return {
        ...limits,
        draftsPerMonth: n(limits.draftsPerMonth) + n(bonus.drafts),
        summaryReviewPerMonth: n(limits.summaryReviewPerMonth) + n(bonus.summaryReview),
        ikSpendCapMicroUsdPerAccount: n(limits.ikSpendCapMicroUsdPerAccount) + n(bonus.ikMicroUsd),
      }
    },
    pausedFor: (values: ReadonlyMap<string, unknown>, service: string) => {
      const raw = values.get(PAUSE_KEY)
      if (raw === undefined) return false
      if (typeof raw !== 'object' || raw === null) throw bad(PAUSE_KEY)
      const flag = (raw as Record<string, unknown>)[service]
      if (typeof flag !== 'boolean') throw bad(PAUSE_KEY)
      return flag
    },
    readBonus: (values: ReadonlyMap<string, unknown>, account: string, month: string, day: string) => ({
      ...readMonth(values, `bonus:${month}:${account}`),
      dictationSeconds: readDay(values, `dictation:${day}:bonus:${account}`),
    }),
  }
})

vi.mock('./ledgerAdminGate', () => {
  const adminNonceKey = (hash: string) => `adminNonce:${hash}`
  const AUDIT_SEQ = 'auditSeq'
  const noSession = { result: { ok: false, reason: 'no_session' as const }, writes: new Map<string, unknown>() }
  return {
    ALLOW_BUSY_MS: 60_000,
    adminNonceKey,
    adminOwnerKey: (email: string) => `adminOwner:${email}`,
    auditKey: (month: string, seq: number) => `audit:${month}:${seq}`,
    AUDIT_SEQ,
    adminDoneKey: (id: string) => `adminDone:${id}`,
    adminRateKey: (sub: string, hour: string) => `adminRate:${sub}:${hour}`,
    adminAddsKey: (sub: string, day: string) => `adminAdds:${sub}:${day}`,
    adminAllowLatestKey: (email: string) => `adminAllowLatest:${email}`,
    adminAllowSeqKey: (email: string) => `adminAllowSeq:${email}`,
    adminAllowBusyKey: (email: string) => `adminAllowBusy:${email}`,
    findAllowBusy: (values: ReadonlyMap<string, unknown>, email: string) => {
      const key = `adminAllowBusy:${email}`
      const raw = values.get(key)
      if (raw === undefined) return null
      const isAmt = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
      if (typeof raw !== 'object' || raw === null) throw new Error('usage ledger storage is unreadable: ' + key)
      const rec = raw as Record<string, unknown>
      if (typeof rec.idempotencyId !== 'string' || rec.idempotencyId === '' || rec.idempotencyId.includes(':')
        || !isAmt(rec.seq) || rec.seq < 1 || !isAmt(rec.atMs)
        || typeof rec.token !== 'string' || rec.token === '' || rec.token.includes(':')) {
        throw new Error('usage ledger storage is unreadable: ' + key)
      }
      return { idempotencyId: rec.idempotencyId, seq: rec.seq, atMs: rec.atMs, token: rec.token }
    },
    findLatestAllowChange: (values: ReadonlyMap<string, unknown>, email: string) => {
      const raw = values.get(`adminAllowLatest:${email}`)
      if (raw === undefined) return null
      const key = `adminAllowLatest:${email}`
      const isAmt = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
      if (typeof raw !== 'object' || raw === null) throw new Error('usage ledger storage is unreadable: ' + key)
      const rec = raw as Record<string, unknown>
      if (typeof rec.idempotencyId !== 'string' || rec.idempotencyId === ''
        || (rec.change !== 'add' && rec.change !== 'remove') || !isAmt(rec.atMs)
        || typeof rec.seq !== 'number' || !Number.isSafeInteger(rec.seq) || rec.seq < 1) {
        throw new Error('usage ledger storage is unreadable: ' + key)
      }
      return { idempotencyId: rec.idempotencyId, change: rec.change, atMs: rec.atMs, seq: rec.seq }
    },
    DONE_AT_MS_UNKNOWN: 0,
    DONE_BODY_HASH_UNKNOWN: '',
    gateCheck: (values: ReadonlyMap<string, unknown>, input: { session: AdminSessionClaim; nowMs: number }) => {
      const key = adminNonceKey(input.session.nonceHash)
      const raw = values.get(key)
      const writes = new Map<string, unknown>()
      if (raw !== undefined) {
        const rec = raw as Record<string, unknown>
        if (rec.ended === true) return noSession
        if (rec.tokenHash !== input.session.tokenHash || rec.sub !== input.session.sub) return noSession
        return { result: { ok: true as const }, writes }
      }
      if (input.session.nonceHash.startsWith('bad-')) return noSession
      if (input.nowMs > input.session.issuedAtMs + 600_000) return noSession
      writes.set(key, {
        issuedAtMs: input.session.issuedAtMs, sub: input.session.sub, tokenHash: input.session.tokenHash,
        expMs: input.session.expMs,
      })
      return { result: { ok: true as const }, writes }
    },
    rateCheck: (values: ReadonlyMap<string, unknown>,
      input: { sub: string; nowMs: number; use: 'read' | 'act' | 'add' }) => {
      if (input.use === 'read') return { result: { ok: true as const }, writes: new Map<string, unknown>() }
      const hour = new Date(input.nowMs).toISOString().slice(0, 13)
      const key = `adminRate:${input.sub}:${hour}`
      const count = (values.get(key) as number | undefined) ?? 0
      if (count >= 20) return { result: { ok: false as const, reason: 'rate_limited' as const }, writes: new Map<string, unknown>() }
      const writes = new Map<string, unknown>([[key, count + 1]])
      if (input.use === 'add') {
        const day = new Date(input.nowMs).toISOString().slice(0, 10)
        const dayKey = `adminAdds:${input.sub}:${day}`
        const adds = (values.get(dayKey) as number | undefined) ?? 0
        if (adds >= 5) return { result: { ok: false as const, reason: 'rate_limited' as const }, writes: new Map<string, unknown>() }
        writes.set(dayKey, adds + 1)
      }
      return { result: { ok: true as const }, writes }
    },
    appendAudit: (values: ReadonlyMap<string, unknown>, row: Record<string, unknown>) => {
      const last = values.get(AUDIT_SEQ)
      const seq = (typeof last === 'number' ? last : 0) + 1
      const month = new Date(row.atMs as number).toISOString().slice(0, 7)
      const writes = new Map<string, unknown>()
      writes.set(`audit:${month}:${seq}`, { id: `${month}:${seq}`, ...row })
      writes.set(AUDIT_SEQ, seq)
      return { id: `${month}:${seq}`, writes }
    },
    findDone: (values: ReadonlyMap<string, unknown>, idempotencyId: string) => {
      const raw = values.get(`adminDone:${idempotencyId}`)
      return raw === undefined ? null : raw
    },
  }
})

import { adminKeys, applyAdminOp } from './ledgerAdmin'
import { overrideKey } from './ledgerOverride'

const NOW = Date.UTC(2030, 0, 15, 10, 0, 0)
const MONTH = '2030-01'
const DAY = '2030-01-15'
const ACC = 'sub-1001'
const EMAIL = 'advocate@example.com'
const M1 = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const M2 = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'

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
  email: ('admin' + '@' + 'example.com'), sub: 'sub-admin', nonceHash: 'hash-1', tokenHash: 'token-1',
  iatSec: Math.floor(NOW / 1000), expMs: NOW + 3_600_000, issuedAtMs: NOW, pinSub: false,
}

/** Applies an op to the map and stores its writes (null deletes), like the Durable Object does. */
function apply<O extends AdminOp>(values: Map<string, unknown>, op: O) {
  // SG9: older tests call allowFinish / allowRepairDone without a token. When the act carries none, this test
  // helper supplies the current lock's token for the same idempotencyId (the route always carries the real token);
  // the SG9 tests pass their tokens explicitly.
  let used: AdminOp = op
  if (op.op === 'adminAct') {
    const raw = op.act as unknown as { act?: unknown; token?: unknown; email?: unknown }
    if ((raw.act === 'allowFinish' || raw.act === 'allowRepairDone') && raw.token === undefined) {
      const lock = values.get(`adminAllowBusy:${String(raw.email)}`) as
        { idempotencyId?: unknown; token?: unknown } | undefined
      if (lock !== undefined && lock.idempotencyId === op.idempotencyId && typeof lock.token === 'string') {
        used = { ...op, act: { ...(op.act as object), token: lock.token } as unknown as AdminAct }
      }
    }
  }
  const outcome = applyAdminOp(values, used) as { result: AdminResults[O['op']]; writes: Map<string, unknown> }
  for (const [key, value] of outcome.writes) {
    if (value === null) values.delete(key)
    else values.set(key, value)
  }
  return outcome
}

function seeded(): Map<string, unknown> {
  const values = new Map<string, unknown>()
  values.set(`usage:${MONTH}:${ACC}`, {
    month: MONTH, draftMatterIds: [M1, M2], summaryReview: 3, ikSpendMicroUsd: 150_000, openClaims: {},
  })
  values.set(`spend:${MONTH}`, 100_000)
  values.set(`ikSpend:${MONTH}`, 150_000)
  values.set(`dictation:${DAY}:account:${ACC}`, 120)
  values.set(`dictation:${DAY}:total`, 300)
  return values
}

const advocate = { email: EMAIL, account: ACC, allowed: true, bound: true }

describe('ledgerAdmin: overview and counts', () => {
  it('overview answers counts and meters only: no matter id, document id or grant in the answer', () => {
    const values = seeded()
    const read: AdminRead = { view: 'overview', advocates: [advocate], ...adminLimits }
    const { result } = apply(values, { op: 'adminRead', session, nowMs: NOW, read })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const text = JSON.stringify(result.value)
    expect(text).not.toContain(M1)
    expect(text).not.toContain(M2)
    expect(text).not.toContain('draftMatterIds')
    const value = result.value as import('@arzi/core/apiAdmin').AdminOverviewResponse
    expect(value.advocates[0]!.counts.drafts).toEqual({ used: 2, limit: 10, bonus: 0 })
    expect(value.advocates[0]!.counts.summaryReview).toEqual({ used: 3, limit: 15, bonus: 0 })
    expect(value.advocates[0]!.counts.ikMicroUsd).toEqual({ used: 150_000, limit: 2_000_000, bonus: 0 })
    expect(value.advocates[0]!.counts.dictationSeconds).toEqual({ used: 120, limit: 600, bonus: 0 })
    expect(value.meters).toEqual({
      drafting: {
        used: 100_000, ceiling: 600_000,
        limit: { default: 600_000, stored: null, min: 100_000, max: 50_000_000, ownerAmount: null, microUsdPerRupee: null,
          perAccount: null },
      },
      ik: {
        used: 150_000, ceiling: 10_000_000,
        limit: { default: 10_000_000, stored: null, min: 150_000, max: 40_000_000, ownerAmount: 10_000_000,
          microUsdPerRupee: null, perAccount: 2_000_000 },
      },
      dictation: {
        used: 300, ceiling: 3600,
        limit: { default: 3600, stored: null, min: 300, max: 14_400, ownerAmount: null, microUsdPerRupee: null,
          perAccount: 600 },
      },
    })
    expect(value.paused).toEqual({ drafting: false, ik: false, dictation: false })
    expect(value.advocates[0]!.refusedBy).toEqual({ drafting: null, ik: null, dictation: null })
  })

  it('an advocate who is not allowed reads not_allowed and an unbound one counts 0', () => {
    const values = seeded()
    const read: AdminRead = {
      view: 'overview', ...adminLimits,
      advocates: [{ email: ('new' + '@' + 'example.com'), account: null, allowed: true, bound: false },
        { email: ('off' + '@' + 'example.com'), account: null, allowed: false, bound: false }],
    }
    const { result } = apply(values, { op: 'adminRead', session, nowMs: NOW, read })
    if (!result.ok) throw new Error('refused')
    const value = result.value as import('@arzi/core/apiAdmin').AdminOverviewResponse
    expect(value.advocates[0]!.counts.drafts).toEqual({ used: 0, limit: 10, bonus: 0 })
    expect(value.advocates[0]!.refusedBy).toEqual({ drafting: null, ik: null, dictation: null })
    expect(value.advocates[1]!.refusedBy).toEqual({ drafting: 'not_allowed', ik: 'not_allowed', dictation: 'not_allowed' })
  })

  it('the overview carries the last five audit rows, the audit page fifty with a cursor', () => {
    const values = seeded()
    for (let seq = 1; seq <= 60; seq += 1) {
      values.set(`audit:${MONTH}:${seq}`, {
        id: `${MONTH}:${seq}`, atMs: NOW + seq, by: ('admin' + '@' + 'example.com'), action: 'pause', outcome: 'applied',
        email: null, service: 'ik', kind: null, amount: null, paused: seq % 2 === 0,
      })
    }
    values.set('auditSeq', 60)
    const overview = apply(values, {
      op: 'adminRead', session, nowMs: NOW, read: { view: 'overview', advocates: [], ...adminLimits },
    })
    if (!overview.result.ok) throw new Error('refused')
    const o = overview.result.value as import('@arzi/core/apiAdmin').AdminOverviewResponse
    expect(o.audit.map((row) => row.id)).toEqual(['2030-01:60', '2030-01:59', '2030-01:58', '2030-01:57', '2030-01:56'])
    const page1 = apply(values, { op: 'adminRead', session, nowMs: NOW, read: { view: 'audit', cursor: null } })
    if (!page1.result.ok) throw new Error('refused')
    const first = page1.result.value as import('@arzi/core/apiAdmin').AdminAuditResponse
    expect(first.rows).toHaveLength(50)
    expect(first.rows[0]!.id).toBe('2030-01:60')
    expect(first.rows[49]!.id).toBe('2030-01:11')
    expect(first.next).toBe('10')
    const page2 = apply(values, { op: 'adminRead', session, nowMs: NOW, read: { view: 'audit', cursor: '10' } })
    if (!page2.result.ok) throw new Error('refused')
    const second = page2.result.value as import('@arzi/core/apiAdmin').AdminAuditResponse
    expect(second.rows).toHaveLength(10)
    expect(second.next).toBeNull()
  })

  it('a gate failure is no_session and writes nothing', () => {
    const values = seeded()
    const read: AdminRead = { view: 'overview', advocates: [advocate], ...adminLimits }
    const outcome = applyAdminOp(values, {
      op: 'adminRead', nowMs: NOW, read, session: { ...session, issuedAtMs: NOW - 11 * 60 * 1000 },
    })
    expect(outcome.result).toEqual({ ok: false, reason: 'no_session' })
    expect(outcome.writes.size).toBe(0)
  })

  it('adminKeys names the keys the overview reads, and the audit candidates after auditSeq is known', () => {
    const op: AdminOp = { op: 'adminRead', session, nowMs: NOW, read: { view: 'overview', advocates: [advocate], ...adminLimits } }
    const first = adminKeys(op)
    expect(first).toContain(`usage:${MONTH}:${ACC}`)
    expect(first).toContain(`bonus:${MONTH}:${ACC}`)
    expect(first).toContain(`spend:${MONTH}`)
    expect(first).toContain('auditSeq')
    const second = adminKeys(op, new Map<string, unknown>([['auditSeq', 7], [`audit:${MONTH}:7`, {}]]))
    expect(second).toContain(`audit:${MONTH}:7`)
    expect(second).toContain(`audit:${MONTH}:3`)
  })
})

describe('ledgerAdmin: bonus, preview and the caps', () => {
  it('preview equals what give-bonus does: before, after and the raised limit', () => {
    const values = seeded()
    const preview = apply(values, {
      op: 'adminRead', session, nowMs: NOW,
      read: { view: 'preview', advocate, kind: 'drafts', amount: 4, ...adminLimits },
    })
    expect(preview.result.ok).toBe(true)
    if (!preview.result.ok) return
    const p = preview.result.value as import('@arzi/core/apiAdmin').AdminPreviewBonusResponse
    expect(p).toEqual({
      before: 10, after: 14, cap: 10, refusedByAfter: null, endsAt: Date.UTC(2030, 1, 1),
    })
    const act: AdminAct = {
      act: 'giveBonus', advocate: { ...advocate, account: ACC }, kind: 'drafts', amount: 4, ...adminLimits,
    }
    const done = apply(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-1', bodyHash: 'hash-id-1', act })
    expect(done.result).toEqual({ ok: true, kvStep: null, value: { result: 'applied', before: p.before, after: p.after } })
    expect(values.get(`bonus:${MONTH}:${ACC}`)).toEqual({ drafts: 4, summaryReview: 0, ikMicroUsd: 0 })
    expect(values.get(`bonusAccounts:${MONTH}`)).toEqual([ACC])
    // The overview now reads the raised limit.
    const overview = apply(values, { op: 'adminRead', session, nowMs: NOW, read: { view: 'overview', advocates: [advocate], ...adminLimits } })
    if (!overview.result.ok) throw new Error('refused')
    const o = overview.result.value as import('@arzi/core/apiAdmin').AdminOverviewResponse
    expect(o.advocates[0]!.counts.drafts).toEqual({ used: 2, limit: 14, bonus: 4 })
  })

  it('a dictation bonus ends at the UTC day end and is not listed in bonusAccounts', () => {
    const values = seeded()
    const preview = apply(values, {
      op: 'adminRead', session, nowMs: NOW,
      read: { view: 'preview', advocate, kind: 'dictationSeconds', amount: 300, ...adminLimits },
    })
    if (!preview.result.ok) throw new Error('refused')
    const p = preview.result.value as import('@arzi/core/apiAdmin').AdminPreviewBonusResponse
    expect(p.before).toBe(600)
    expect(p.after).toBe(900)
    expect(p.cap).toBe(600)
    expect(p.endsAt).toBe(Date.UTC(2030, 0, 16))
    const act: AdminAct = {
      act: 'giveBonus', advocate: { ...advocate, account: ACC }, kind: 'dictationSeconds', amount: 300, ...adminLimits,
    }
    const done = apply(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-d', bodyHash: 'hash-id-d', act })
    expect(done.result.ok).toBe(true)
    expect(values.get(`dictation:${DAY}:bonus:${ACC}`)).toBe(300)
    expect(values.has(`bonusAccounts:${MONTH}`)).toBe(false)
  })

  it('the cap is one month of the base limit: over it is bonus_cap_reached, nothing written', () => {
    const values = seeded()
    const act: AdminAct = {
      act: 'giveBonus', advocate: { ...advocate, account: ACC }, kind: 'drafts', amount: 11, ...adminLimits,
    }
    const before = new Map(values)
    const outcome = applyAdminOp(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-cap', bodyHash: 'hash-id-cap', act })
    expect(outcome.result).toEqual({ ok: false, reason: 'bonus_cap_reached' })
    expect(outcome.writes.size).toBe(0)
    expect(values).toEqual(before)
    const preview = applyAdminOp(values, {
      op: 'adminRead', session, nowMs: NOW,
      read: { view: 'preview', advocate, kind: 'drafts', amount: 11, ...adminLimits },
    })
    expect(preview.result).toEqual({ ok: false, reason: 'bonus_cap_reached' })
    // Adding 6 then 4 reaches the cap of 10 and is allowed; one more is refused.
    const five: AdminAct = { ...act, amount: 6 }
    expect(apply(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-a', bodyHash: 'hash-id-a', act: five }).result.ok).toBe(true)
    const four: AdminAct = { ...act, amount: 4 }
    expect(apply(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-b', bodyHash: 'hash-id-b', act: four }).result.ok).toBe(true)
    const one: AdminAct = { ...act, amount: 1 }
    expect(applyAdminOp(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-c', bodyHash: 'hash-id-c', act: one }).result)
      .toEqual({ ok: false, reason: 'bonus_cap_reached' })
  })

  it('at most 25 accounts in a month: a 26th account is refused on both preview and give-bonus', () => {
    const values = seeded()
    const accounts = Array.from({ length: 25 }, (_, i) => `sub-${String(i + 2000)}`)
    values.set(`bonusAccounts:${MONTH}`, accounts)
    const newcomer = { email: ('new' + '@' + 'example.com'), account: 'sub-9001', allowed: true, bound: true }
    const preview = applyAdminOp(values, {
      op: 'adminRead', session, nowMs: NOW,
      read: { view: 'preview', advocate: newcomer, kind: 'summaryReview', amount: 1, ...adminLimits },
    })
    expect(preview.result).toEqual({ ok: false, reason: 'bonus_cap_reached' })
    const act: AdminAct = {
      act: 'giveBonus', advocate: { ...newcomer, account: 'sub-9001' }, kind: 'summaryReview', amount: 1, ...adminLimits,
    }
    const outcome = applyAdminOp(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-26', bodyHash: 'hash-id-26', act })
    expect(outcome.result).toEqual({ ok: false, reason: 'bonus_cap_reached' })
    expect(outcome.writes.size).toBe(0)
    // An account already in the list still gets its bonus.
    const listed = accounts[0] as string
    const allowed: AdminAct = { ...act, advocate: { ...newcomer, account: listed } }
    expect(apply(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-27', bodyHash: 'hash-id-27', act: allowed }).result.ok).toBe(true)
  })

  it('a repeated idempotencyId repeats the first answer and appends no second audit row', () => {
    const values = seeded()
    const act: AdminAct = {
      act: 'giveBonus', advocate: { ...advocate, account: ACC }, kind: 'ikMicroUsd', amount: 500_000, ...adminLimits,
    }
    const first = apply(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-same', bodyHash: 'hash-id-same', act })
    expect(first.result).toEqual({ ok: true, kvStep: null, value: { result: 'applied', before: 2_000_000, after: 2_500_000 } })
    const seqAfterFirst = values.get('auditSeq')
    const second = apply(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-same', bodyHash: 'hash-id-same', act })
    expect(second.result).toEqual({ ok: true, kvStep: null, value: { result: 'repeat', before: 2_000_000, after: 2_500_000 } })
    expect(values.get('auditSeq')).toBe(seqAfterFirst)
    expect(values.get(`bonus:${MONTH}:${ACC}`)).toEqual({ drafts: 0, summaryReview: 0, ikMicroUsd: 500_000 })
  })
})

describe('ledgerAdmin: pause, allow-list, getBonus and removeAccess', () => {
  it('pause writes the flags and an audit row; a second pause of another service keeps the first', () => {
    const values = seeded()
    const act: AdminAct = { act: 'pause', service: 'ik', paused: true }
    const done = apply(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-p1', bodyHash: 'hash-id-p1', act })
    expect(done.result).toEqual({ ok: true, kvStep: null, value: { result: 'applied', before: false, after: true } })
    expect(values.get('admin:pause')).toEqual({ drafting: false, ik: true, dictation: false })
    const again: AdminAct = { act: 'pause', service: 'drafting', paused: true }
    apply(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-p2', bodyHash: 'hash-id-p2', act: again })
    expect(values.get('admin:pause')).toEqual({ drafting: true, ik: true, dictation: false })
    expect(values.get(`audit:${MONTH}:1`)).toMatchObject({
      action: 'pause', outcome: 'applied', by: ('admin' + '@' + 'example.com'), service: 'ik', paused: true, email: null,
    })
    expect(values.get(`audit:${MONTH}:2`)).toMatchObject({ service: 'drafting', paused: true })
  })

  it('allow-add: started then ok; a retry repeats and asks for the same KV step only until it is ok', () => {
    const values = seeded()
    const start: AdminAct = { act: 'allowStart', change: 'add', email: EMAIL, account: ACC }
    const started = apply(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-add', bodyHash: 'hash-id-add', act: start })
    expect(started.result).toEqual({
      ok: true, kvStep: 'put', value: { result: 'applied', before: false, after: true }, lockToken: expect.any(String),
    })
    expect(values.get(`audit:${MONTH}:1`)).toMatchObject({ action: 'allow-add', outcome: 'started', email: EMAIL })
    // SG9: the lock belongs to this request. A same-id copy arriving while its lock is fresh is refused busy,
    // writing nothing.
    const blocked = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW + 1, idempotencyId: 'id-add', bodyHash: 'hash-id-add', act: start,
    })
    expect(blocked.result).toEqual({ ok: false, reason: 'busy' })
    expect(blocked.writes.size).toBe(0)
    // At 61 s the lock is stale: the retry takes a new token and asks for the same KV step.
    const repeat = apply(values, { op: 'adminAct', session, nowMs: NOW + 61_000, idempotencyId: 'id-add', bodyHash: 'hash-id-add', act: start })
    expect(repeat.result).toEqual({
      ok: true, kvStep: 'put', value: { result: 'repeat', before: false, after: true }, lockToken: expect.any(String),
    })
    expect((repeat.result as { lockToken?: string }).lockToken).not.toBe((started.result as { lockToken?: string }).lockToken)
    const failed: AdminAct = { act: 'allowFinish', change: 'add', email: EMAIL, outcome: 'kv_failed' }
    const kvFailed = apply(values, { op: 'adminAct', session, nowMs: NOW + 61_001, idempotencyId: 'id-add', bodyHash: 'hash-id-add', act: failed })
    expect(kvFailed.result).toEqual({ ok: true, kvStep: 'put', value: { result: 'applied', before: false, after: true } })
    expect(values.get(`audit:${MONTH}:2`)).toMatchObject({ action: 'allow-add', outcome: 'kv_failed' })
    const retry = apply(values, { op: 'adminAct', session, nowMs: NOW + 61_002, idempotencyId: 'id-add', bodyHash: 'hash-id-add', act: start })
    expect(retry.result).toEqual({
      ok: true, kvStep: 'put', value: { result: 'repeat', before: false, after: true }, lockToken: expect.any(String),
    })
    const ok: AdminAct = { act: 'allowFinish', change: 'add', email: EMAIL, outcome: 'ok' }
    const finished = apply(values, { op: 'adminAct', session, nowMs: NOW + 61_003, idempotencyId: 'id-add', bodyHash: 'hash-id-add', act: ok })
    expect(finished.result).toEqual({ ok: true, kvStep: null, value: { result: 'applied', before: false, after: true } })
    expect(values.get(`audit:${MONTH}:3`)).toMatchObject({ action: 'allow-add', outcome: 'ok' })
    const repeatOk = apply(values, { op: 'adminAct', session, nowMs: NOW + 61_004, idempotencyId: 'id-add', bodyHash: 'hash-id-add', act: start })
    expect(repeatOk.result).toEqual({ ok: true, kvStep: null, value: { result: 'repeat', before: false, after: true } })
    expect(values.get('auditSeq')).toBe(3)
  })

  it('allow-remove asks for the KV delete; an unknown finish is bad_request', () => {
    const values = seeded()
    const start: AdminAct = { act: 'allowStart', change: 'remove', email: EMAIL, account: ACC }
    const started = apply(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-rm', bodyHash: 'hash-id-rm', act: start })
    expect(started.result).toEqual({
      ok: true, kvStep: 'delete', value: { result: 'applied', before: true, after: false }, lockToken: expect.any(String),
    })
    const orphan = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW, idempotencyId: 'no-such-id', bodyHash: 'hash-no-such-id',
      act: { act: 'allowFinish', change: 'remove', email: EMAIL, outcome: 'ok' },
    })
    expect(orphan.result).toEqual({ ok: false, reason: 'bad_request' })
    expect(orphan.writes.size).toBe(0)
  })

  it('a finished remove closes the advocate open request for more and its keys are read', () => {
    const values = seeded()
    values.set(`moreReq:${ACC}`, { v: 1, askedMs: NOW - 1000, limit: null, note: 'Please more.', state: 'open' })
    apply(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-rm2', bodyHash: 'hash-id-rm2',
      act: { act: 'allowStart', change: 'remove', email: EMAIL, account: ACC } })
    apply(values, { op: 'adminAct', session, nowMs: NOW + 1, idempotencyId: 'id-rm2', bodyHash: 'hash-id-rm2',
      act: { act: 'allowFinish', change: 'remove', email: EMAIL, outcome: 'ok' } })
    expect(values.get(`moreReq:${ACC}`)).toMatchObject({ state: 'done', note: 'Please more.' })
    const done = new Map<string, unknown>([['adminDone:id-rm2', values.get('adminDone:id-rm2')]])
    const keys = adminKeys({ op: 'adminAct', session, nowMs: NOW + 2, idempotencyId: 'id-rm2',
      bodyHash: 'hash-id-rm2', act: { act: 'allowFinish', change: 'remove', email: EMAIL, outcome: 'ok' } } as AdminOp, done)
    expect(keys).toContain(`moreReq:${ACC}`)
  })

  it('getBonus reads the month bonus and the day dictation bonus', () => {
    const values = seeded()
    values.set(`bonus:${MONTH}:${ACC}`, { drafts: 5, summaryReview: 2, ikMicroUsd: 0 })
    values.set(`dictation:${DAY}:bonus:${ACC}`, 60)
    const outcome = applyAdminOp(values, { op: 'getBonus', account: ACC, month: MONTH, day: DAY })
    expect(outcome.result).toEqual({ drafts: 5, summaryReview: 2, ikMicroUsd: 0, dictationSeconds: 60 })
    expect(outcome.writes.size).toBe(0)
  })

  it('removeAccess deletes the sessions and the grant in one step, never reading the grant', () => {
    const values = new Map<string, unknown>([
      [`sessions:${ACC}`, { v: 1, list: [] }],
      [`grant:${ACC}`, { v: 1, id: 'g', iv: 'i', data: 'd', savedAt: 's' }],
    ])
    const outcome = applyAdminOp(values, { op: 'removeAccess', account: ACC })
    expect(outcome.result).toBeNull()
    expect(outcome.writes.get(`sessions:${ACC}`)).toBeNull()
    expect(outcome.writes.get(`grant:${ACC}`)).toBeNull()
    expect(adminKeys({ op: 'removeAccess', account: ACC })).toEqual([`sessions:${ACC}`, `grant:${ACC}`])
  })

  it('a stored value that cannot be read throws and writes nothing: no audit row, no bonus', () => {
    const values = seeded()
    values.set(`bonus:${MONTH}:${ACC}`, 'not a record')
    const act: AdminAct = {
      act: 'giveBonus', advocate: { ...advocate, account: ACC }, kind: 'drafts', amount: 2, ...adminLimits,
    }
    expect(() => applyAdminOp(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-bad', bodyHash: 'hash-id-bad', act }))
      .toThrow(/unreadable/)
    expect(values.has(`audit:${MONTH}:1`)).toBe(false)
    expect(values.get('auditSeq')).toBeUndefined()
    expect(values.has('adminDone:id-bad')).toBe(false)
  })

  it('a bonus amount that is not a positive safe integer is a RangeError', () => {
    const values = seeded()
    const act: AdminAct = {
      act: 'giveBonus', advocate: { ...advocate, account: ACC }, kind: 'drafts', amount: 0, ...adminLimits,
    }
    expect(() => applyAdminOp(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-zero', bodyHash: 'hash-id-zero', act }))
      .toThrow(RangeError)
  })
})

describe('ledgerAdmin: fix round AF2 (audit keys, body hash, done before rate, preview refusal, sign-out)', () => {
  it('adminKeys for an act reads auditSeq so the durable object numbers the audit rows', () => {
    const act: AdminAct = { act: 'pause', service: 'ik', paused: true }
    const keys = adminKeys({ op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-k', bodyHash: 'hash-k', act })
    expect(keys).toContain('auditSeq')
  })

  it('a repeat with another body hash is bad_request and writes nothing; the same hash repeats', () => {
    const values = seeded()
    const act: AdminAct = {
      act: 'giveBonus', advocate: { ...advocate, account: ACC }, kind: 'drafts', amount: 3, ...adminLimits,
    }
    const first = apply(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-body', bodyHash: 'hash-a', act })
    expect(first.result).toMatchObject({ ok: true, value: { result: 'applied' } })
    const before = new Map(values)
    const wrong = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-body', bodyHash: 'hash-b', act,
    })
    expect(wrong.result).toEqual({ ok: false, reason: 'bad_request' })
    expect(wrong.writes.size).toBe(0)
    expect(values).toEqual(before)
    const again = apply(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-body', bodyHash: 'hash-a', act })
    expect(again.result).toMatchObject({ ok: true, value: { result: 'repeat', before: 10, after: 13 } })
  })

  it('the done lookup runs before the rate counters: a repeat at the hour cap is repeat, not 429, and costs no slot', () => {
    const values = seeded()
    const act: AdminAct = { act: 'pause', service: 'ik', paused: true }
    apply(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-r', bodyHash: 'hash-r', act })
    const hour = `${DAY}T10`
    values.set(`adminRate:sub-admin:${hour}`, 20)
    const repeat = apply(values, {
      op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-r', bodyHash: 'hash-r', act,
    })
    expect(repeat.result).toMatchObject({ ok: true, value: { result: 'repeat' } })
    expect(values.get(`adminRate:sub-admin:${hour}`)).toBe(20)
    const fresh = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-r2', bodyHash: 'hash-r2',
      act: { act: 'pause', service: 'drafting', paused: true },
    })
    expect(fresh.result).toEqual({ ok: false, reason: 'rate_limited' })
    expect(fresh.writes.size).toBe(0)
  })

  it('preview refuses an unbound advocate as bad_request, like give-bonus', () => {
    const values = seeded()
    const unbound = { email: ('new' + '@' + 'example.com'), account: null, allowed: true, bound: false }
    const preview = applyAdminOp(values, {
      op: 'adminRead', session, nowMs: NOW,
      read: { view: 'preview', advocate: unbound, kind: 'drafts', amount: 2, ...adminLimits },
    })
    expect(preview.result).toEqual({ ok: false, reason: 'bad_request' })
    expect(preview.writes.size).toBe(0)
  })

  it('preview judges only the kind being given: drafts does not look at summaryReview and the reverse', () => {
    const values = seeded()
    // 10 of 10 drafts and 15 of 15 summary reviews already used.
    values.set(`usage:${MONTH}:${ACC}`, {
      month: MONTH, draftMatterIds: Array.from({ length: 10 }, (_, i) => `m-${String(i)}`), summaryReview: 15,
      ikSpendMicroUsd: 0, openClaims: {},
    })
    const drafts = applyAdminOp(values, {
      op: 'adminRead', session, nowMs: NOW,
      read: { view: 'preview', advocate, kind: 'drafts', amount: 1, ...adminLimits },
    })
    expect(drafts.result.ok).toBe(true)
    if (drafts.result.ok) {
      expect((drafts.result.value as import('@arzi/core/apiAdmin').AdminPreviewBonusResponse).refusedByAfter).toBeNull()
    }
    const summary = applyAdminOp(values, {
      op: 'adminRead', session, nowMs: NOW,
      read: { view: 'preview', advocate, kind: 'summaryReview', amount: 1, ...adminLimits },
    })
    expect(summary.result.ok).toBe(true)
    if (summary.result.ok) {
      expect((summary.result.value as import('@arzi/core/apiAdmin').AdminPreviewBonusResponse).refusedByAfter).toBeNull()
    }
    // The model ceiling still refuses either kind after the bonus.
    values.set(`spend:${MONTH}`, 600_000)
    const spent = applyAdminOp(values, {
      op: 'adminRead', session, nowMs: NOW,
      read: { view: 'preview', advocate, kind: 'summaryReview', amount: 1, ...adminLimits },
    })
    expect(spent.result.ok).toBe(true)
    if (spent.result.ok) {
      expect((spent.result.value as import('@arzi/core/apiAdmin').AdminPreviewBonusResponse).refusedByAfter).toBe('modelSpend')
    }
    // And a paused drafting service refuses both before the limits.
    values.set('admin:pause', { drafting: true, ik: false, dictation: false })
    values.set(`spend:${MONTH}`, 0)
    const paused = applyAdminOp(values, {
      op: 'adminRead', session, nowMs: NOW,
      read: { view: 'preview', advocate, kind: 'drafts', amount: 1, ...adminLimits },
    })
    if (!paused.result.ok) throw new Error('refused')
    expect((paused.result.value as import('@arzi/core/apiAdmin').AdminPreviewBonusResponse).refusedByAfter).toBe('paused')
  })

  it('adminSignOut marks the bound nonce ended, answers ok, and later calls with that token are no_session', () => {
    const values = seeded()
    const read: AdminRead = { view: 'audit', cursor: null }
    expect(apply(values, { op: 'adminRead', session, nowMs: NOW, read }).result.ok).toBe(true)
    const out = apply(values, { op: 'adminSignOut', session, nowMs: NOW + 1000 })
    expect(out.result).toEqual({ ok: true })
    const ended = values.get('adminNonce:hash-1') as Record<string, unknown>
    expect(ended.ended).toBe(true)
    const later = applyAdminOp(values, { op: 'adminRead', session, nowMs: NOW + 2000, read })
    expect(later.result).toEqual({ ok: false, reason: 'no_session' })
    expect(later.writes.size).toBe(0)
  })

  it('adminSignOut of an unknown session is no_session and writes nothing', () => {
    const values = seeded()
    const out = applyAdminOp(values, {
      op: 'adminSignOut', session: { ...session, issuedAtMs: NOW - 11 * 60 * 1000 }, nowMs: NOW,
    })
    expect(out.result).toEqual({ ok: false, reason: 'no_session' })
    expect(out.writes.size).toBe(0)
  })

  it('adminKeys names the owner pin key and the nonce key for a session', () => {
    const pinned = { ...session, pinSub: true }
    const keys = adminKeys({ op: 'adminSignOut', session: pinned, nowMs: NOW })
    expect(keys).toContain('adminNonce:hash-1')
    expect(keys).toContain(`adminOwner:${('admin' + '@' + 'example.com')}`)
  })
})

describe('ledgerAdmin: allow-list ordering (SOLC PR 46 MEDIUM)', () => {
  const OTHER_EMAIL = ('other-advocate' + '@' + 'example.com')

  /** Applies one allow-list step and returns its outcome; the stored map is updated like the DO does. */
  function step(values: Map<string, unknown>, id: string, hash: string, act: AdminAct, nowMs: number) {
    return apply(values, { op: 'adminAct', session, nowMs, idempotencyId: id, bodyHash: hash, act })
  }

  it('an add whose KV write was lost is not restored after a later remove for the same email completed', () => {
    const values = seeded()
    const addStart: AdminAct = { act: 'allowStart', change: 'add', email: EMAIL, account: ACC }
    const addLost: AdminAct = { act: 'allowFinish', change: 'add', email: EMAIL, outcome: 'kv_failed' }
    const removeStart: AdminAct = { act: 'allowStart', change: 'remove', email: EMAIL, account: ACC }
    const removeOk: AdminAct = { act: 'allowFinish', change: 'remove', email: EMAIL, outcome: 'ok' }

    expect(step(values, 'id-add', 'hash-add', addStart, NOW).result).toEqual({
      ok: true, kvStep: 'put', value: { result: 'applied', before: false, after: true }, lockToken: expect.any(String),
    })
    // The KV put is lost: the finish records kv_failed and the KV step stays owed.
    expect(step(values, 'id-add', 'hash-add', addLost, NOW + 1).result).toMatchObject({ ok: true, kvStep: 'put' })
    expect(values.has(`adminAllowLatest:${EMAIL}`)).toBe(false)

    expect(step(values, 'id-rm', 'hash-rm', removeStart, NOW + 2).result).toEqual({
      ok: true, kvStep: 'delete', value: { result: 'applied', before: true, after: false }, lockToken: expect.any(String),
    })
    expect(step(values, 'id-rm', 'hash-rm', removeOk, NOW + 3).result).toEqual({
      ok: true, kvStep: null, value: { result: 'applied', before: true, after: false },
    })
    expect(values.get(`adminAllowLatest:${EMAIL}`)).toEqual({
      idempotencyId: 'id-rm', change: 'remove', atMs: NOW + 3, seq: 2,
    })

    const beforeRetry = new Map(values)
    const retry = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW + 4, idempotencyId: 'id-add', bodyHash: 'hash-add', act: addStart,
    })
    // Decision (SFR N1): a conflict refusal carries the latest completed change so the route can re-apply its KV step.
    // Decision (SG8/SG9): the repair must hold the email's lock, so the conflict also takes the lock under the
    // superseded request's own id with a new random token (the lock was free here); the route releases it with
    // allowRepairDone carrying that token.
    const latest = { idempotencyId: 'id-rm', change: 'remove', atMs: NOW + 3, seq: 2 }
    expect(retry.result).toEqual({ ok: false, reason: 'conflict', latest, lockToken: expect.any(String) })
    const retryToken = (retry.result as { lockToken?: string }).lockToken as string
    expect(retry.writes.size).toBe(1)
    expect(retry.writes.get(`adminAllowBusy:${EMAIL}`)).toEqual({
      idempotencyId: 'id-add', seq: 1, atMs: NOW + 4, token: retryToken,
    })
    for (const [key, value] of retry.writes) {
      if (value === null) values.delete(key)
      else values.set(key, value)
    }
    // Only the lock was added: every other key still holds what it held before the retry.
    expect([...values.keys()].sort()).toEqual([...beforeRetry.keys(), `adminAllowBusy:${EMAIL}`].sort())
    for (const [key, value] of beforeRetry) {
      if (key !== `adminAllowBusy:${EMAIL}`) expect(values.get(key)).toEqual(value)
    }
    // The finished older add's finish is refused too, carrying the token its own retry already holds (no write).
    const beforeFinish = new Map(values)
    const retryFinish = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW + 4, idempotencyId: 'id-add', bodyHash: 'hash-add',
      act: { act: 'allowFinish', change: 'add', email: EMAIL, outcome: 'ok', token: retryToken } as unknown as AdminAct,
    })
    expect(retryFinish.result).toEqual({ ok: false, reason: 'conflict', latest, lockToken: retryToken })
    expect(retryFinish.writes.size).toBe(0)
    expect(values).toEqual(beforeFinish)
    expect(values.get(`adminDone:id-add`)).toMatchObject({ outcome: 'kv_failed', kvStep: 'put' })
    expect(values.get('auditSeq')).toBe(beforeRetry.get('auditSeq'))
  })

  it('an older started add (finish never recorded) is also refused after a later remove completed', () => {
    const values = seeded()
    step(values, 'id-add', 'hash-add', { act: 'allowStart', change: 'add', email: EMAIL, account: ACC }, NOW)
    // No finish at all: the done record is still 'started'.
    expect(values.get('adminDone:id-add')).toMatchObject({ outcome: 'started', kvStep: 'put' })
    // SG7: the add's lock is held for 60 s; the later remove may start once the lock is stale (61 s).
    step(values, 'id-rm', 'hash-rm', { act: 'allowStart', change: 'remove', email: EMAIL, account: ACC }, NOW + 61_000)
    step(values, 'id-rm', 'hash-rm', { act: 'allowFinish', change: 'remove', email: EMAIL, outcome: 'ok' }, NOW + 61_002)

    const before = new Map(values)
    const retry = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW + 61_003, idempotencyId: 'id-add', bodyHash: 'hash-add',
      act: { act: 'allowStart', change: 'add', email: EMAIL, account: ACC },
    })
    expect(retry.result).toEqual({
      ok: false, reason: 'conflict', latest: { idempotencyId: 'id-rm', change: 'remove', atMs: NOW + 61_002, seq: 2 },
      lockToken: expect.any(String),
    })
    // SG8/SG9: the repair conflict takes the lock under the superseded request's own id with a new token (the
    // remove released it).
    expect(retry.writes.size).toBe(1)
    expect(retry.writes.get(`adminAllowBusy:${EMAIL}`)).toEqual({
      idempotencyId: 'id-add', seq: 1, atMs: NOW + 61_003, token: (retry.result as { lockToken?: string }).lockToken,
    })
    expect(values).toEqual(before)
  })

  it('the plain retry of the latest change still completes and records it as the latest', () => {
    const values = seeded()
    const addStart: AdminAct = { act: 'allowStart', change: 'add', email: EMAIL, account: ACC }
    const addLost: AdminAct = { act: 'allowFinish', change: 'add', email: EMAIL, outcome: 'kv_failed' }
    step(values, 'id-add', 'hash-add', addStart, NOW)
    step(values, 'id-add', 'hash-add', addLost, NOW + 1)

    // Nothing later completed for this email, so the retry still asks for the KV put.
    const retry = step(values, 'id-add', 'hash-add', addStart, NOW + 2)
    expect(retry.result).toEqual({
      ok: true, kvStep: 'put', value: { result: 'repeat', before: false, after: true }, lockToken: expect.any(String),
    })
    expect(values.get('adminDone:id-add')).toMatchObject({ outcome: 'kv_failed', kvStep: 'put' })
    const ok: AdminAct = { act: 'allowFinish', change: 'add', email: EMAIL, outcome: 'ok' }
    expect(step(values, 'id-add', 'hash-add', ok, NOW + 3).result).toEqual({
      ok: true, kvStep: null, value: { result: 'applied', before: false, after: true },
    })
    expect(values.get(`adminAllowLatest:${EMAIL}`)).toEqual({
      idempotencyId: 'id-add', change: 'add', atMs: NOW + 3, seq: 1,
    })
    // Changing the latest email leaves other emails' outstanding changes alone.
    step(values, 'id-other', 'hash-other', { act: 'allowStart', change: 'add', email: OTHER_EMAIL, account: null }, NOW + 4)
    expect(values.get('adminDone:id-other')).toMatchObject({ outcome: 'started' })
    expect(values.get(`adminAllowLatest:${OTHER_EMAIL}`)).toBeUndefined()
  })

  it('a later completed change for another email does not block the retry', () => {
    const values = seeded()
    const addStart: AdminAct = { act: 'allowStart', change: 'add', email: EMAIL, account: ACC }
    step(values, 'id-add', 'hash-add', addStart, NOW)
    step(values, 'id-other', 'hash-other', { act: 'allowStart', change: 'remove', email: OTHER_EMAIL, account: null }, NOW + 1)
    step(values, 'id-other', 'hash-other',
      { act: 'allowFinish', change: 'remove', email: OTHER_EMAIL, outcome: 'ok' }, NOW + 2)
    expect(values.get(`adminAllowLatest:${OTHER_EMAIL}`)).toMatchObject({ idempotencyId: 'id-other' })
    // SG9: the add's lock is still fresh at NOW + 3 (a same-id copy gets busy); at 61 s the retry takes a new token.
    const blocked = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW + 3, idempotencyId: 'id-add', bodyHash: 'hash-add', act: addStart,
    })
    expect(blocked.result).toEqual({ ok: false, reason: 'busy' })
    const retry = step(values, 'id-add', 'hash-add', addStart, NOW + 61_000)
    expect(retry.result).toEqual({
      ok: true, kvStep: 'put', value: { result: 'repeat', before: false, after: true }, lockToken: expect.any(String),
    })
  })

  it('adminKeys reads the latest completed change of the email for allowStart and allowFinish', () => {
    for (const act of [
      { act: 'allowStart', change: 'add', email: EMAIL, account: ACC },
      { act: 'allowFinish', change: 'add', email: EMAIL, outcome: 'ok' },
    ] as AdminAct[]) {
      const keys = adminKeys({ op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-k', bodyHash: 'hash-k', act })
      expect(keys).toContain(`adminAllowLatest:${EMAIL}`)
    }
  })

  it('the allowLatest read view answers the latest completed change and adminKeys names its key (SG5 fence)', () => {
    const read = { view: 'allowLatest', email: EMAIL } as unknown as AdminRead
    const values = seeded()
    expect(apply(values, { op: 'adminRead', session, nowMs: NOW, read }).result)
      .toEqual({ ok: true, value: { latest: null } })
    const latest = { idempotencyId: 'id-rm', change: 'remove', atMs: NOW + 3, seq: 1 }
    values.set(`adminAllowLatest:${EMAIL}`, latest)
    expect(apply(values, { op: 'adminRead', session, nowMs: NOW + 4, read }).result)
      .toEqual({ ok: true, value: { latest } })
    const keys = adminKeys({ op: 'adminRead', session, nowMs: NOW + 4, read })
    expect(keys).toContain(`adminAllowLatest:${EMAIL}`)
    expect(keys).toContain('adminNonce:hash-1')
  })
})

describe('ledgerAdmin: per-email allow-list order (SG6)', () => {
  const OTHER_EMAIL = ('other-advocate' + '@' + 'example.com')

  function step(values: Map<string, unknown>, id: string, hash: string, act: AdminAct, nowMs: number) {
    return apply(values, { op: 'adminAct', session, nowMs, idempotencyId: id, bodyHash: hash, act })
  }

  it('a new remove after a completed add starts, finishes ok and becomes the latest change', () => {
    const values = seeded()
    step(values, 'id-a', 'hash-a', { act: 'allowStart', change: 'add', email: EMAIL, account: ACC }, NOW)
    step(values, 'id-a', 'hash-a', { act: 'allowFinish', change: 'add', email: EMAIL, outcome: 'ok' }, NOW + 1)
    expect(values.get('adminAllowSeq:' + EMAIL)).toBe(1)
    expect(values.get('adminDone:id-a')).toMatchObject({ outcome: 'ok', seq: 1 })
    expect(values.get('adminAllowLatest:' + EMAIL)).toEqual({
      idempotencyId: 'id-a', change: 'add', atMs: NOW + 1, seq: 1,
    })

    const bStart = step(values, 'id-b', 'hash-b',
      { act: 'allowStart', change: 'remove', email: EMAIL, account: ACC }, NOW + 2)
    expect(bStart.result).toEqual({
      ok: true, kvStep: 'delete', value: { result: 'applied', before: true, after: false }, lockToken: expect.any(String),
    })
    expect(values.get('adminAllowSeq:' + EMAIL)).toBe(2)
    expect(values.get('adminDone:id-b')).toMatchObject({ outcome: 'started', kvStep: 'delete', seq: 2 })
    const bFinish = step(values, 'id-b', 'hash-b',
      { act: 'allowFinish', change: 'remove', email: EMAIL, outcome: 'ok' }, NOW + 3)
    expect(bFinish.result).toEqual({
      ok: true, kvStep: null, value: { result: 'applied', before: true, after: false },
    })
    expect(values.get('adminAllowLatest:' + EMAIL)).toEqual({
      idempotencyId: 'id-b', change: 'remove', atMs: NOW + 3, seq: 2,
    })

    step(values, 'id-c', 'hash-c', { act: 'allowStart', change: 'add', email: EMAIL, account: ACC }, NOW + 4)
    expect(values.get('adminAllowSeq:' + EMAIL)).toBe(3)
    const cFinish = step(values, 'id-c', 'hash-c',
      { act: 'allowFinish', change: 'add', email: EMAIL, outcome: 'ok' }, NOW + 5)
    expect(cFinish.result).toEqual({
      ok: true, kvStep: null, value: { result: 'applied', before: false, after: true },
    })
    expect(values.get('adminAllowLatest:' + EMAIL)).toEqual({
      idempotencyId: 'id-c', change: 'add', atMs: NOW + 5, seq: 3,
    })
  })

  it('an older unfinished change retried after a newer one completed is still 409 with the repair', () => {
    const values = seeded()
    step(values, 'id-a', 'hash-a', { act: 'allowStart', change: 'add', email: EMAIL, account: ACC }, NOW)
    step(values, 'id-a', 'hash-a', { act: 'allowFinish', change: 'add', email: EMAIL, outcome: 'kv_failed' }, NOW + 1)
    step(values, 'id-b', 'hash-b', { act: 'allowStart', change: 'remove', email: EMAIL, account: ACC }, NOW + 2)
    step(values, 'id-b', 'hash-b', { act: 'allowFinish', change: 'remove', email: EMAIL, outcome: 'ok' }, NOW + 3)

    const before = new Map(values)
    const retry = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW + 4, idempotencyId: 'id-a', bodyHash: 'hash-a',
      act: { act: 'allowStart', change: 'add', email: EMAIL, account: ACC } as AdminAct,
    })
    expect(retry.result).toEqual({
      ok: false, reason: 'conflict', latest: { idempotencyId: 'id-b', change: 'remove', atMs: NOW + 3, seq: 2 },
      lockToken: expect.any(String),
    })
    // SG8/SG9: the repair conflict takes the lock under the superseded request's own id with a new token; nothing
    // else is written.
    const retryToken = (retry.result as { lockToken?: string }).lockToken as string
    expect(retry.writes.size).toBe(1)
    expect(retry.writes.get(`adminAllowBusy:${EMAIL}`)).toEqual({
      idempotencyId: 'id-a', seq: 1, atMs: NOW + 4, token: retryToken,
    })
    expect(values).toEqual(before)
    for (const [key, value] of retry.writes) {
      if (value === null) values.delete(key)
      else values.set(key, value)
    }
    // The older change's finish is refused too, never overwriting the newer latest; it already holds the lock.
    const retryFinish = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW + 4, idempotencyId: 'id-a', bodyHash: 'hash-a',
      act: { act: 'allowFinish', change: 'add', email: EMAIL, outcome: 'ok', token: retryToken } as unknown as AdminAct,
    })
    expect(retryFinish.result).toEqual({
      ok: false, reason: 'conflict', latest: { idempotencyId: 'id-b', change: 'remove', atMs: NOW + 3, seq: 2 },
      lockToken: retryToken,
    })
    expect(retryFinish.writes.size).toBe(0)
  })

  it('adminKeys names the per-email seq key for allowStart', () => {
    const keys = adminKeys({
      op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-k', bodyHash: 'hash-k',
      act: { act: 'allowStart', change: 'add', email: EMAIL, account: ACC },
    })
    expect(keys).toContain('adminAllowSeq:' + EMAIL)
    // Another email's seq is never read for this one.
    const other = adminKeys({
      op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-k', bodyHash: 'hash-k',
      act: { act: 'allowStart', change: 'add', email: OTHER_EMAIL, account: null },
    })
    expect(other).toContain('adminAllowSeq:' + OTHER_EMAIL)
    expect(other).not.toContain('adminAllowSeq:' + EMAIL)
  })
})

describe('ledgerAdmin: one allow change in flight per email (SG7)', () => {
  const OTHER_EMAIL = ('other-advocate' + '@' + 'example.com')

  function step(values: Map<string, unknown>, id: string, hash: string, act: AdminAct, nowMs: number) {
    return apply(values, { op: 'adminAct', session, nowMs, idempotencyId: id, bodyHash: hash, act })
  }

  it('a first allowStart takes the lock; a second change is refused busy and writes nothing', () => {
    const values = seeded()
    const started = step(values, 'id-a', 'hash-a', { act: 'allowStart', change: 'add', email: EMAIL, account: ACC }, NOW)
    expect(started.result.ok).toBe(true)
    expect(values.get('adminAllowBusy:' + EMAIL)).toEqual({
      idempotencyId: 'id-a', seq: 1, atMs: NOW, token: (started.result as { lockToken?: string }).lockToken,
    })

    const before = new Map(values)
    const busy = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW + 1000, idempotencyId: 'id-b', bodyHash: 'hash-b',
      act: { act: 'allowStart', change: 'remove', email: EMAIL, account: ACC },
    })
    expect(busy.result).toEqual({ ok: false, reason: 'busy' })
    expect(busy.writes.size).toBe(0)
    expect(values).toEqual(before)
    // Nothing was given to the refused change: no order number, no audit row, no done record.
    expect(values.get('adminAllowSeq:' + EMAIL)).toBe(1)
    expect(values.has('adminDone:id-b')).toBe(false)
    expect(values.get('auditSeq')).toBe(1)

    // Another email's change is not blocked by this email's lock.
    const other = step(values, 'id-o', 'hash-o',
      { act: 'allowStart', change: 'add', email: OTHER_EMAIL, account: null }, NOW + 1000)
    expect(other.result.ok).toBe(true)
    expect(values.get('adminAllowBusy:' + OTHER_EMAIL)).toEqual({
      idempotencyId: 'id-o', seq: 1, atMs: NOW + 1000, token: (other.result as { lockToken?: string }).lockToken,
    })
  })

  it('a lost finish retried after 61 s takes a new token and completes; finish ok releases the lock', () => {
    const values = seeded()
    const start: AdminAct = { act: 'allowStart', change: 'add', email: EMAIL, account: ACC }
    const first = step(values, 'id-a', 'hash-a', start, NOW)
    const firstToken = (first.result as { lockToken?: string }).lockToken as string
    // The finish never reached the DO. SG9: while the lock is fresh, a same-id copy of the request is busy and
    // writes nothing (the lock belongs to the first request's token).
    const busy = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW + 1000, idempotencyId: 'id-a', bodyHash: 'hash-a', act: start,
    })
    expect(busy.result).toEqual({ ok: false, reason: 'busy' })
    expect(busy.writes.size).toBe(0)
    // At 61 s the lock is stale: the retry takes a NEW token (a new lock note at its own time) and repeats the step.
    const retry = step(values, 'id-a', 'hash-a', start, NOW + 61_000)
    expect(retry.result).toEqual({
      ok: true, kvStep: 'put', value: { result: 'repeat', before: false, after: true }, lockToken: expect.any(String),
    })
    const retryToken = (retry.result as { lockToken?: string }).lockToken as string
    expect(retryToken).not.toBe(firstToken)
    expect(values.get('adminAllowBusy:' + EMAIL)).toEqual({
      idempotencyId: 'id-a', seq: 1, atMs: NOW + 61_000, token: retryToken,
    })
    // The finish carrying the OLD token does not match the new lock: busy, nothing written.
    const staleFinish = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW + 61_500, idempotencyId: 'id-a', bodyHash: 'hash-a',
      act: { act: 'allowFinish', change: 'add', email: EMAIL, outcome: 'ok', token: firstToken } as unknown as AdminAct,
    })
    expect(staleFinish.result).toEqual({ ok: false, reason: 'busy' })
    expect(staleFinish.writes.size).toBe(0)
    expect(values.get('adminAllowBusy:' + EMAIL)).toEqual({
      idempotencyId: 'id-a', seq: 1, atMs: NOW + 61_000, token: retryToken,
    })
    // The finish carrying the new token completes the change and releases the lock.
    const finished = step(values, 'id-a', 'hash-a',
      { act: 'allowFinish', change: 'add', email: EMAIL, outcome: 'ok' }, NOW + 62_000)
    expect(finished.result).toEqual({ ok: true, kvStep: null, value: { result: 'applied', before: false, after: true } })
    expect(values.has('adminAllowBusy:' + EMAIL)).toBe(false)
    expect(values.get('adminAllowLatest:' + EMAIL)).toEqual({
      idempotencyId: 'id-a', change: 'add', atMs: NOW + 62_000, seq: 1,
    })
  })

  it('allowFinish kv_failed releases the lock so a new change may start', () => {
    const values = seeded()
    const start: AdminAct = { act: 'allowStart', change: 'remove', email: EMAIL, account: ACC }
    step(values, 'id-a', 'hash-a', start, NOW)
    const failed = step(values, 'id-a', 'hash-a', { act: 'allowFinish', change: 'remove', email: EMAIL, outcome: 'kv_failed' }, NOW + 1000)
    expect(failed.result.ok).toBe(true)
    expect(values.has('adminAllowBusy:' + EMAIL)).toBe(false)
    // A new change may start once the lock is released.
    const other = step(values, 'id-b', 'hash-b', { act: 'allowStart', change: 'add', email: EMAIL, account: ACC }, NOW + 2000)
    expect(other.result.ok).toBe(true)
    expect(values.get('adminAllowBusy:' + EMAIL)).toEqual({
      idempotencyId: 'id-b', seq: 2, atMs: NOW + 2000, token: (other.result as { lockToken?: string }).lockToken,
    })
    // Finishing that change releases the lock again.
    const done = step(values, 'id-b', 'hash-b', { act: 'allowFinish', change: 'add', email: EMAIL, outcome: 'ok' }, NOW + 3000)
    expect(done.result.ok).toBe(true)
    expect(values.has('adminAllowBusy:' + EMAIL)).toBe(false)
  })

  it('after 60 s the lock is stale and a new change may start', () => {
    const values = seeded()
    step(values, 'id-a', 'hash-a', { act: 'allowStart', change: 'add', email: EMAIL, account: ACC }, NOW)
    // One millisecond short of 60 s is still busy.
    const blocked = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW + 59_999, idempotencyId: 'id-b', bodyHash: 'hash-b',
      act: { act: 'allowStart', change: 'remove', email: EMAIL, account: ACC },
    })
    expect(blocked.result).toEqual({ ok: false, reason: 'busy' })
    expect(blocked.writes.size).toBe(0)
    // At 61 s the lock is stale: the new change starts, takes the lock and the next order number.
    const started = step(values, 'id-b', 'hash-b',
      { act: 'allowStart', change: 'remove', email: EMAIL, account: ACC }, NOW + 61_000)
    expect(started.result.ok).toBe(true)
    expect(values.get('adminAllowBusy:' + EMAIL)).toEqual({
      idempotencyId: 'id-b', seq: 2, atMs: NOW + 61_000, token: (started.result as { lockToken?: string }).lockToken,
    })
    expect(values.get('adminAllowSeq:' + EMAIL)).toBe(2)
  })

  it('a retry of a change whose lock another fresh change holds is refused busy, writing nothing', () => {
    const values = seeded()
    step(values, 'id-a', 'hash-a', { act: 'allowStart', change: 'add', email: EMAIL, account: ACC }, NOW)
    step(values, 'id-a', 'hash-a', { act: 'allowFinish', change: 'add', email: EMAIL, outcome: 'kv_failed' }, NOW + 1000)
    step(values, 'id-b', 'hash-b', { act: 'allowStart', change: 'remove', email: EMAIL, account: ACC }, NOW + 2000)
    const before = new Map(values)
    const retry = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW + 3000, idempotencyId: 'id-a', bodyHash: 'hash-a',
      act: { act: 'allowStart', change: 'add', email: EMAIL, account: ACC },
    })
    expect(retry.result).toEqual({ ok: false, reason: 'busy' })
    expect(retry.writes.size).toBe(0)
    expect(values).toEqual(before)
  })

  it('adminKeys names the busy lock key for allowStart and allowFinish', () => {
    for (const act of [
      { act: 'allowStart', change: 'add', email: EMAIL, account: ACC },
      { act: 'allowFinish', change: 'add', email: EMAIL, outcome: 'ok' },
    ] as AdminAct[]) {
      const keys = adminKeys({ op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-k', bodyHash: 'hash-k', act })
      expect(keys).toContain('adminAllowBusy:' + EMAIL)
    }
  })
})

describe('ledgerAdmin: every allow KV write under the lock (SG8)', () => {
  function step(values: Map<string, unknown>, id: string, hash: string, act: AdminAct, nowMs: number) {
    return apply(values, { op: 'adminAct', session, nowMs, idempotencyId: id, bodyHash: hash, act })
  }
  const repairDone = (email: string): AdminAct => ({ act: 'allowRepairDone', email } as unknown as AdminAct)
  const lockKey = 'adminAllowBusy:' + EMAIL

  /** add a lost its KV write (done outstanding seq 1), remove b completed (latest b seq 2); lock free. */
  function superseded(values: Map<string, unknown>) {
    step(values, 'id-a', 'hash-a', { act: 'allowStart', change: 'add', email: EMAIL, account: ACC }, NOW)
    step(values, 'id-a', 'hash-a', { act: 'allowFinish', change: 'add', email: EMAIL, outcome: 'kv_failed' }, NOW + 1)
    step(values, 'id-b', 'hash-b', { act: 'allowStart', change: 'remove', email: EMAIL, account: ACC }, NOW + 2)
    step(values, 'id-b', 'hash-b', { act: 'allowFinish', change: 'remove', email: EMAIL, outcome: 'ok' }, NOW + 3)
    expect(values.has(lockKey)).toBe(false)
  }

  it('a superseded retry takes the lock under its own id with a new token and answers conflict with latest', () => {
    const values = seeded()
    superseded(values)
    const before = new Map(values)
    // SG9: allowFinish can no longer take a free lock (it needs the token of the lock it was granted): the
    // superseded retry's allowStart is the path that takes the lock, under the superseded request's own id.
    const retry = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW + 4, idempotencyId: 'id-a', bodyHash: 'hash-a',
      act: { act: 'allowStart', change: 'add', email: EMAIL, account: ACC },
    })
    expect(retry.result).toEqual({
      ok: false, reason: 'conflict', latest: { idempotencyId: 'id-b', change: 'remove', atMs: NOW + 3, seq: 2 },
      lockToken: expect.any(String),
    })
    const token = (retry.result as { lockToken?: string }).lockToken as string
    expect(retry.writes.size).toBe(1)
    expect(retry.writes.get(lockKey)).toEqual({ idempotencyId: 'id-a', seq: 1, atMs: NOW + 4, token })
    expect(values).toEqual(before)
    for (const [key, value] of retry.writes) {
      if (value === null) values.delete(key)
      else values.set(key, value)
    }
    // An allowFinish carrying that same token keeps the lock and reports the same conflict, writing nothing.
    const finish = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW + 5, idempotencyId: 'id-a', bodyHash: 'hash-a',
      act: { act: 'allowFinish', change: 'add', email: EMAIL, outcome: 'ok', token } as unknown as AdminAct,
    })
    expect(finish.result).toEqual({
      ok: false, reason: 'conflict', latest: { idempotencyId: 'id-b', change: 'remove', atMs: NOW + 3, seq: 2 },
      lockToken: token,
    })
    expect(finish.writes.size).toBe(0)
  })

  it('a stale lock held by another is taken over by the conflict under the superseded id', () => {
    const values = seeded()
    superseded(values)
    // Another change holds a stale lock (the DO accepted a takeover at 61 s but never finished).
    values.set(lockKey, { idempotencyId: 'id-other', seq: 3, atMs: NOW + 10, token: 'lock-of-other' })
    const retry = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW + 70_001, idempotencyId: 'id-a', bodyHash: 'hash-a',
      act: { act: 'allowStart', change: 'add', email: EMAIL, account: ACC },
    })
    expect(retry.result).toEqual({
      ok: false, reason: 'conflict', latest: { idempotencyId: 'id-b', change: 'remove', atMs: NOW + 3, seq: 2 },
      lockToken: expect.any(String),
    })
    expect(retry.writes.size).toBe(1)
    expect(retry.writes.get(lockKey)).toEqual({
      idempotencyId: 'id-a', seq: 1, atMs: NOW + 70_001, token: (retry.result as { lockToken?: string }).lockToken,
    })
    expect((retry.result as { lockToken?: string }).lockToken).not.toBe('lock-of-other')
  })

  it('a conflict is refused busy with nothing written while another fresh change holds the lock', () => {
    const values = seeded()
    superseded(values)
    // A fresh change holds the lock (started at NOW + 4, seq 3); latest is still the remove.
    step(values, 'id-c', 'hash-c', { act: 'allowStart', change: 'add', email: EMAIL, account: ACC }, NOW + 4)
    const before = new Map(values)
    const startRetry = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW + 5, idempotencyId: 'id-a', bodyHash: 'hash-a',
      act: { act: 'allowStart', change: 'add', email: EMAIL, account: ACC },
    })
    expect(startRetry.result).toEqual({ ok: false, reason: 'busy' })
    expect(startRetry.writes.size).toBe(0)
    const finishRetry = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW + 5, idempotencyId: 'id-a', bodyHash: 'hash-a',
      act: { act: 'allowFinish', change: 'add', email: EMAIL, outcome: 'ok' } as AdminAct,
    })
    expect(finishRetry.result).toEqual({ ok: false, reason: 'busy' })
    expect(finishRetry.writes.size).toBe(0)
    expect(values).toEqual(before)
    // After 60 s the holder's lock is stale, so the conflict takes it over and returns latest.
    const staleRetry = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW + 4 + 60_000, idempotencyId: 'id-a', bodyHash: 'hash-a',
      act: { act: 'allowStart', change: 'add', email: EMAIL, account: ACC },
    })
    expect(staleRetry.result).toEqual({
      ok: false, reason: 'conflict', latest: { idempotencyId: 'id-b', change: 'remove', atMs: NOW + 3, seq: 2 },
      lockToken: expect.any(String),
    })
    expect(staleRetry.writes.get(lockKey)).toEqual({
      idempotencyId: 'id-a', seq: 1, atMs: NOW + 60_004, token: (staleRetry.result as { lockToken?: string }).lockToken,
    })
  })

  it('allowRepairDone releases only a lock whose token it carries and writes nothing else', () => {
    const values = seeded()
    superseded(values)
    const conflict = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW + 4, idempotencyId: 'id-a', bodyHash: 'hash-a',
      act: { act: 'allowStart', change: 'add', email: EMAIL, account: ACC },
    })
    const token = (conflict.result as { lockToken?: string }).lockToken as string
    for (const [key, value] of conflict.writes) {
      if (value === null) values.delete(key)
      else values.set(key, value)
    }
    const beforeOther = new Map(values)
    // Another id's done record asks without the token: busy, nothing written, the lock stays.
    const other = apply(values, {
      op: 'adminAct', session, nowMs: NOW + 5, idempotencyId: 'id-b', bodyHash: 'hash-b', act: repairDone(EMAIL),
    })
    expect(other.result).toEqual({ ok: false, reason: 'busy' })
    expect(other.writes.size).toBe(0)
    expect(values).toEqual(beforeOther)
    // The same id with a token that is not the lock's token: busy too, nothing written.
    const wrong = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW + 5, idempotencyId: 'id-a', bodyHash: 'hash-a',
      act: { act: 'allowRepairDone', email: EMAIL, token: 'lock-of-nobody' } as unknown as AdminAct,
    })
    expect(wrong.result).toEqual({ ok: false, reason: 'busy' })
    expect(wrong.writes.size).toBe(0)
    expect(values).toEqual(beforeOther)
    // The request carrying the lock's own token releases it; nothing else is written (no audit row, no done change,
    // no latest).
    const auditBefore = values.get('auditSeq')
    const doneBefore = values.get('adminDone:id-a')
    const latestBefore = values.get('adminAllowLatest:' + EMAIL)
    const released = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW + 6, idempotencyId: 'id-a', bodyHash: 'hash-a',
      act: { act: 'allowRepairDone', email: EMAIL, token } as unknown as AdminAct,
    })
    expect(released.result).toMatchObject({ ok: true })
    expect(released.writes.size).toBe(1)
    expect(released.writes.get(lockKey)).toBeNull()
    for (const [key, value] of released.writes) {
      if (value === null) values.delete(key)
      else values.set(key, value)
    }
    expect(values.has(lockKey)).toBe(false)
    expect(values.get('auditSeq')).toBe(auditBefore)
    expect(values.get('adminDone:id-a')).toEqual(doneBefore)
    expect(values.get('adminAllowLatest:' + EMAIL)).toEqual(latestBefore)
  })

  it('a lock taken by a lost repair release goes stale after 60 s and a new change may start', () => {
    const values = seeded()
    superseded(values)
    const conflict = apply(values, {
      op: 'adminAct', session, nowMs: NOW + 4, idempotencyId: 'id-a', bodyHash: 'hash-a',
      act: { act: 'allowStart', change: 'add', email: EMAIL, account: ACC },
    })
    expect(conflict.result).toMatchObject({ ok: false, reason: 'conflict' })
    expect(values.get(lockKey)).toEqual({
      idempotencyId: 'id-a', seq: 1, atMs: NOW + 4, token: (conflict.result as { lockToken?: string }).lockToken,
    })
    // The release never reached the DO: one millisecond short of 60 s the lock is still busy.
    const blocked = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW + 4 + 59_999, idempotencyId: 'id-d', bodyHash: 'hash-d',
      act: { act: 'allowStart', change: 'add', email: EMAIL, account: ACC },
    })
    expect(blocked.result).toEqual({ ok: false, reason: 'busy' })
    expect(blocked.writes.size).toBe(0)
    // At 60 s it is stale: a new change starts under the next order number with its own new token.
    const started = step(values, 'id-d', 'hash-d',
      { act: 'allowStart', change: 'add', email: EMAIL, account: ACC }, NOW + 4 + 60_000)
    expect(started.result).toMatchObject({ ok: true, kvStep: 'put' })
    expect(values.get(lockKey)).toEqual({
      idempotencyId: 'id-d', seq: 3, atMs: NOW + 60_004, token: (started.result as { lockToken?: string }).lockToken,
    })
  })

  it('adminKeys names the busy lock key for allowRepairDone', () => {
    const keys = adminKeys({
      op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-k', bodyHash: 'hash-k', act: repairDone(EMAIL),
    })
    expect(keys).toContain(lockKey)
    expect(keys).toContain('adminDone:id-k')
  })
})

describe('ledgerAdmin: the stored override on the admin screens (AF-3, Opus M1 / DeepSeek MEDIUM 1)', () => {
  it('overview shows the override base with the bonus on top, and names the override key', () => {
    const values = seeded()
    values.set(overrideKey(ACC), { draftsPerMonth: 40 })
    values.set(`bonus:${MONTH}:${ACC}`, { drafts: 2, summaryReview: 0, ikMicroUsd: 0 })
    const read: AdminRead = { view: 'overview', advocates: [advocate], ...adminLimits }
    const { result } = apply(values, { op: 'adminRead', session, nowMs: NOW, read })
    if (!result.ok) throw new Error('refused')
    const o = result.value as import('@arzi/core/apiAdmin').AdminOverviewResponse
    expect(o.advocates[0]!.counts.drafts).toEqual({ used: 2, limit: 42, bonus: 2 })
    expect(o.advocates[0]!.counts.summaryReview).toEqual({ used: 3, limit: 15, bonus: 0 })
    expect(adminKeys({ op: 'adminRead', session, nowMs: NOW, read })).toContain(overrideKey(ACC))
  })

  it('preview-bonus and give-bonus use the overridden base: before, after, cap and the raised limit agree', () => {
    const values = seeded()
    values.set(overrideKey(ACC), { draftsPerMonth: 40 })
    const read: AdminRead = { view: 'preview', advocate, kind: 'drafts', amount: 4, ...adminLimits }
    const preview = apply(values, { op: 'adminRead', session, nowMs: NOW, read })
    if (!preview.result.ok) throw new Error('refused')
    const p = preview.result.value as import('@arzi/core/apiAdmin').AdminPreviewBonusResponse
    expect(p).toEqual({ before: 40, after: 44, cap: 40, refusedByAfter: null, endsAt: Date.UTC(2030, 1, 1) })
    expect(adminKeys({ op: 'adminRead', session, nowMs: NOW, read })).toContain(overrideKey(ACC))
    const act: AdminAct = { act: 'giveBonus', advocate: { ...advocate, account: ACC }, kind: 'drafts', amount: 4, ...adminLimits }
    const op = { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-ov', bodyHash: 'hash-id-ov', act } as const
    expect(adminKeys(op)).toContain(overrideKey(ACC))
    const done = apply(values, op)
    expect(done.result).toMatchObject({ ok: true, value: { result: 'applied', before: 40, after: 44 } })
    const overview = apply(values, {
      op: 'adminRead', session, nowMs: NOW, read: { view: 'overview', advocates: [advocate], ...adminLimits },
    })
    if (!overview.result.ok) throw new Error('refused')
    const o = overview.result.value as import('@arzi/core/apiAdmin').AdminOverviewResponse
    expect(o.advocates[0]!.counts.drafts).toEqual({ used: 2, limit: 44, bonus: 4 })
  })
})

describe('ledgerAdmin: removing an advocate clears the override on finish ok (AF-3, Opus L1; LW-1 N3)', () => {
  const OTHER = 'sub-2002'
  function seededOverride() {
    const values = seeded()
    values.set(overrideKey(ACC), { draftsPerMonth: 20 })
    values.set(overrideKey(OTHER), { draftsPerMonth: 30 })
    values.set('overrideAccounts', [ACC, OTHER])
    return values
  }
  const removeStart: AdminAct = { act: 'allowStart', change: 'remove', email: EMAIL, account: ACC }
  const startOp = {
    op: 'adminAct' as const, session, nowMs: NOW, idempotencyId: 'id-rm-ov', bodyHash: 'hash-id-rm-ov', act: removeStart,
  }

  it('a remove that ends kv_failed leaves the override and its slot in place', () => {
    const values = seededOverride()
    const outcome = apply(values, startOp)
    expect(outcome.result).toMatchObject({ ok: true, kvStep: 'delete' })
    // The start writes no override change: the override survives a failed KV delete.
    expect(outcome.writes.has(overrideKey(ACC))).toBe(false)
    expect(outcome.writes.has('overrideAccounts')).toBe(false)
    expect(values.get(overrideKey(ACC))).toEqual({ draftsPerMonth: 20 })
    expect(values.get('overrideAccounts')).toEqual([ACC, OTHER])
    const failed = apply(values, {
      op: 'adminAct', session, nowMs: NOW + 1, idempotencyId: 'id-rm-ov', bodyHash: 'hash-id-rm-ov',
      act: { act: 'allowFinish', change: 'remove', email: EMAIL, outcome: 'kv_failed' },
    })
    expect(failed.result).toMatchObject({ ok: true })
    expect(values.get(overrideKey(ACC))).toEqual({ draftsPerMonth: 20 })
    expect(values.get('overrideAccounts')).toEqual([ACC, OTHER])
  })

  it('a remove that ends ok deletes the override and frees the slot with its finish audit row and latest', () => {
    const values = seededOverride()
    const outcome = apply(values, startOp)
    expect(outcome.result).toMatchObject({ ok: true, kvStep: 'delete' })
    const finished = apply(values, {
      op: 'adminAct', session, nowMs: NOW + 1, idempotencyId: 'id-rm-ov', bodyHash: 'hash-id-rm-ov',
      act: { act: 'allowFinish', change: 'remove', email: EMAIL, outcome: 'ok' },
    })
    expect(finished.result).toMatchObject({ ok: true, kvStep: null })
    expect(finished.writes.get(overrideKey(ACC))).toBeNull()
    expect(finished.writes.get('overrideAccounts')).toEqual([OTHER])
    expect(finished.writes.has(`audit:${MONTH}:2`)).toBe(true)
    expect(values.has(overrideKey(ACC))).toBe(false)
    expect(values.get(overrideKey(OTHER))).toEqual({ draftsPerMonth: 30 })
    expect(values.get('overrideAccounts')).toEqual([OTHER])
    // A start no longer reads the override keys; the finish reads them for the account in its done record.
    expect(adminKeys(startOp)).not.toContain(overrideKey(ACC))
    const done = new Map<string, unknown>([['adminDone:id-rm-ov', values.get('adminDone:id-rm-ov')]])
    const finishKeys = adminKeys({
      op: 'adminAct', session, nowMs: NOW + 1, idempotencyId: 'id-rm-ov', bodyHash: 'hash-id-rm-ov',
      act: { act: 'allowFinish', change: 'remove', email: EMAIL, outcome: 'ok' },
    }, done)
    expect(finishKeys).toContain(overrideKey(ACC))
    expect(finishKeys).toContain('overrideAccounts')
  })

  it('kv_failed then retry then ok still clears the override', () => {
    const values = seededOverride()
    apply(values, startOp)
    apply(values, {
      op: 'adminAct', session, nowMs: NOW + 1, idempotencyId: 'id-rm-ov', bodyHash: 'hash-id-rm-ov',
      act: { act: 'allowFinish', change: 'remove', email: EMAIL, outcome: 'kv_failed' },
    })
    const retry = apply(values, { ...startOp, nowMs: NOW + 2 })
    expect(retry.result).toMatchObject({ ok: true, value: { result: 'repeat' } })
    expect(values.get(overrideKey(ACC))).toEqual({ draftsPerMonth: 20 })
    apply(values, {
      op: 'adminAct', session, nowMs: NOW + 3, idempotencyId: 'id-rm-ov', bodyHash: 'hash-id-rm-ov',
      act: { act: 'allowFinish', change: 'remove', email: EMAIL, outcome: 'ok' },
    })
    expect(values.has(overrideKey(ACC))).toBe(false)
    expect(values.get('overrideAccounts')).toEqual([OTHER])
  })
})

describe('ledgerAdmin: a later done record replayed on a v1 act (AF-3, Opus L3 / DeepSeek LOW 2)', () => {
  it('answers bad_request and writes nothing, never 503 and never the later act\'s answer', () => {
    const values = seeded()
    // Bind the session first, so a refusal that dropped the gate's nonce write is visible as "writes nothing".
    apply(values, { op: 'adminRead', session, nowMs: NOW, read: { view: 'audit', cursor: null } })
    values.set('adminDone:id-later', {
      op: 'announce', response: { result: 'applied', before: '', after: 'Short notice.' }, kvStep: null,
      outcome: 'applied', atMs: NOW, bodyHash: 'hash-later',
    })
    const before = new Map(values)
    const pause: AdminAct = { act: 'pause', service: 'ik', paused: true }
    const outcome = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-later', bodyHash: 'hash-later', act: pause,
    })
    expect(outcome.result).toEqual({ ok: false, reason: 'bad_request' })
    expect(outcome.writes.size).toBe(0)
    expect(values).toEqual(before)
    // A set-override record (object before/after) is refused the same way.
    values.set('adminDone:id-ovr', {
      op: 'setOverride', response: { result: 'applied', before: {}, after: { draftsPerMonth: 20 } }, kvStep: null,
      outcome: 'applied', atMs: NOW, bodyHash: 'hash-ovr',
    })
    const bonus: AdminAct = {
      act: 'giveBonus', advocate: { ...advocate, account: ACC }, kind: 'drafts', amount: 2, ...adminLimits,
    }
    const second = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-ovr', bodyHash: 'hash-ovr', act: bonus,
    })
    expect(second.result).toEqual({ ok: false, reason: 'bad_request' })
    expect(second.writes.size).toBe(0)
  })
})
