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
  const noSession = { result: { ok: false, reason: 'no_session' }, writes: new Map<string, unknown>() }
  return {
    adminNonceKey,
    ADMIN_NONCE_INDEX: 'adminNonces',
    auditKey: (month: string, seq: number) => `audit:${month}:${seq}`,
    AUDIT_SEQ,
    adminDoneKey: (id: string) => `adminDone:${id}`,
    adminRateKey: (sub: string, hour: string) => `adminRate:${sub}:${hour}`,
    adminAddsKey: (sub: string, day: string) => `adminAdds:${sub}:${day}`,
    issueNonce: (values: ReadonlyMap<string, unknown>, input: { nonceHash: string; nowMs: number }) => ({
      result: { ok: true, expiresAtMs: input.nowMs + 600_000 },
      writes: new Map<string, unknown>([[adminNonceKey(input.nonceHash), { state: 'issued', atMs: input.nowMs }]]),
    }),
    gateCheck: (values: ReadonlyMap<string, unknown>, input: { session: AdminSessionClaim; nowMs: number; use: string }) => {
      const key = adminNonceKey(input.session.nonceHash)
      const raw = values.get(key)
      if (raw === undefined) return noSession
      const rec = raw as Record<string, unknown>
      if (rec.state !== 'issued' && rec.tokenHash !== input.session.tokenHash) return noSession
      const writes = new Map<string, unknown>()
      if (rec.state === 'issued') {
        writes.set(key, { sub: input.session.sub, tokenHash: input.session.tokenHash, expMs: input.session.expMs })
      }
      return { result: { ok: true }, writes }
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
  iatSec: Math.floor(NOW / 1000), expMs: NOW + 3_600_000,
}

/** Applies an op to the map and stores its writes (null deletes), like the Durable Object does. */
function apply<O extends AdminOp>(values: Map<string, unknown>, op: O) {
  const outcome = applyAdminOp(values, op) as { result: AdminResults[O['op']]; writes: Map<string, unknown> }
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
  apply(values, { op: 'adminNonceIssue', nonceHash: 'hash-1', nowMs: NOW })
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
      drafting: { used: 100_000, ceiling: 600_000 },
      ik: { used: 150_000, ceiling: 10_000_000 },
      dictation: { used: 300, ceiling: 3600 },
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
      op: 'adminRead', nowMs: NOW, read, session: { ...session, nonceHash: 'unknown-hash' },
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
    const done = apply(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-1', act })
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
    const done = apply(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-d', act })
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
    const outcome = applyAdminOp(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-cap', act })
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
    expect(apply(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-a', act: five }).result.ok).toBe(true)
    const four: AdminAct = { ...act, amount: 4 }
    expect(apply(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-b', act: four }).result.ok).toBe(true)
    const one: AdminAct = { ...act, amount: 1 }
    expect(applyAdminOp(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-c', act: one }).result)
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
    const outcome = applyAdminOp(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-26', act })
    expect(outcome.result).toEqual({ ok: false, reason: 'bonus_cap_reached' })
    expect(outcome.writes.size).toBe(0)
    // An account already in the list still gets its bonus.
    const listed = accounts[0] as string
    const allowed: AdminAct = { ...act, advocate: { ...newcomer, account: listed } }
    expect(apply(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-27', act: allowed }).result.ok).toBe(true)
  })

  it('a repeated idempotencyId repeats the first answer and appends no second audit row', () => {
    const values = seeded()
    const act: AdminAct = {
      act: 'giveBonus', advocate: { ...advocate, account: ACC }, kind: 'ikMicroUsd', amount: 500_000, ...adminLimits,
    }
    const first = apply(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-same', act })
    expect(first.result).toEqual({ ok: true, kvStep: null, value: { result: 'applied', before: 2_000_000, after: 2_500_000 } })
    const seqAfterFirst = values.get('auditSeq')
    const second = apply(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-same', act })
    expect(second.result).toEqual({ ok: true, kvStep: null, value: { result: 'repeat', before: 2_000_000, after: 2_500_000 } })
    expect(values.get('auditSeq')).toBe(seqAfterFirst)
    expect(values.get(`bonus:${MONTH}:${ACC}`)).toEqual({ drafts: 0, summaryReview: 0, ikMicroUsd: 500_000 })
  })
})

describe('ledgerAdmin: pause, allow-list, getBonus and removeAccess', () => {
  it('pause writes the flags and an audit row; a second pause of another service keeps the first', () => {
    const values = seeded()
    const act: AdminAct = { act: 'pause', service: 'ik', paused: true }
    const done = apply(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-p1', act })
    expect(done.result).toEqual({ ok: true, kvStep: null, value: { result: 'applied', before: false, after: true } })
    expect(values.get('admin:pause')).toEqual({ drafting: false, ik: true, dictation: false })
    const again: AdminAct = { act: 'pause', service: 'drafting', paused: true }
    apply(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-p2', act: again })
    expect(values.get('admin:pause')).toEqual({ drafting: true, ik: true, dictation: false })
    expect(values.get(`audit:${MONTH}:1`)).toMatchObject({
      action: 'pause', outcome: 'applied', by: ('admin' + '@' + 'example.com'), service: 'ik', paused: true, email: null,
    })
    expect(values.get(`audit:${MONTH}:2`)).toMatchObject({ service: 'drafting', paused: true })
  })

  it('allow-add: started then ok; a retry repeats and asks for the same KV step only until it is ok', () => {
    const values = seeded()
    const start: AdminAct = { act: 'allowStart', change: 'add', email: EMAIL, account: ACC }
    const started = apply(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-add', act: start })
    expect(started.result).toEqual({ ok: true, kvStep: 'put', value: { result: 'applied', before: false, after: true } })
    expect(values.get(`audit:${MONTH}:1`)).toMatchObject({ action: 'allow-add', outcome: 'started', email: EMAIL })
    const repeat = apply(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-add', act: start })
    expect(repeat.result).toEqual({ ok: true, kvStep: 'put', value: { result: 'repeat', before: false, after: true } })
    const failed: AdminAct = { act: 'allowFinish', change: 'add', email: EMAIL, outcome: 'kv_failed' }
    const kvFailed = apply(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-add', act: failed })
    expect(kvFailed.result).toEqual({ ok: true, kvStep: 'put', value: { result: 'applied', before: false, after: true } })
    expect(values.get(`audit:${MONTH}:2`)).toMatchObject({ action: 'allow-add', outcome: 'kv_failed' })
    const retry = apply(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-add', act: start })
    expect(retry.result).toEqual({ ok: true, kvStep: 'put', value: { result: 'repeat', before: false, after: true } })
    const ok: AdminAct = { act: 'allowFinish', change: 'add', email: EMAIL, outcome: 'ok' }
    const finished = apply(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-add', act: ok })
    expect(finished.result).toEqual({ ok: true, kvStep: null, value: { result: 'applied', before: false, after: true } })
    expect(values.get(`audit:${MONTH}:3`)).toMatchObject({ action: 'allow-add', outcome: 'ok' })
    const repeatOk = apply(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-add', act: start })
    expect(repeatOk.result).toEqual({ ok: true, kvStep: null, value: { result: 'repeat', before: false, after: true } })
    expect(values.get('auditSeq')).toBe(3)
  })

  it('allow-remove asks for the KV delete; an unknown finish is bad_request', () => {
    const values = seeded()
    const start: AdminAct = { act: 'allowStart', change: 'remove', email: EMAIL, account: ACC }
    const started = apply(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-rm', act: start })
    expect(started.result).toEqual({ ok: true, kvStep: 'delete', value: { result: 'applied', before: true, after: false } })
    const orphan = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW, idempotencyId: 'no-such-id',
      act: { act: 'allowFinish', change: 'remove', email: EMAIL, outcome: 'ok' },
    })
    expect(orphan.result).toEqual({ ok: false, reason: 'bad_request' })
    expect(orphan.writes.size).toBe(0)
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
    expect(() => applyAdminOp(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-bad', act }))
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
    expect(() => applyAdminOp(values, { op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-zero', act }))
      .toThrow(RangeError)
  })
})
