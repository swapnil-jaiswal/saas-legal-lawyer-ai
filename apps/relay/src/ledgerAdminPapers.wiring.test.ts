// S-2 LEDGER WIRING: the switch through the real ledger steps, reading only the keys that each step names.
// Every it.fails case waits for its piece, which takes each `.fails` away
// (docs/REFERENCE_PAPERS.md, part S).
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { AdminOp, AdminSessionClaim } from './signaturesAdmin'
import type { AdminLaterOp } from './signaturesAdminLater'
import { adminKeys, applyAdminOp } from './ledgerAdmin'
import { adminLaterKeys, applyAdminLaterOp } from './ledgerAdminLater'
import { adminDoneKey, sweepAdmin } from './ledgerAdminGate'

const NOW = Date.UTC(2030, 0, 15, 10, 0, 0)
const ACC = 'sub-1001'
const EMAIL = 'advocate@example.com'
const KEY = `papersOn:${ACC}`
const ON = { v: 1, on: true }
const session: AdminSessionClaim = {
  email: 'admin' + '@' + 'example.com', sub: 'sub-admin', nonceHash: 'n-1', tokenHash: 't-1', iatSec: NOW / 1000,
  expMs: NOW + 3_600_000, issuedAtMs: NOW, pinSub: false,
}
const limits: Limits = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10, followUpWarnRemaining: 2,
  modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 2_000_000, ikSpendCapMicroUsdTotal: 10_000_000,
}

const store = (seed: Record<string, unknown> = {}) => {
  const data = new Map<string, unknown>(Object.entries(seed))
  const pick = (keys: string[], into = new Map<string, unknown>()) => {
    for (const key of keys) if (data.has(key)) into.set(key, data.get(key))
    return into
  }
  const save = (writes: ReadonlyMap<string, unknown>) => {
    for (const [key, value] of writes) if (value === null) data.delete(key); else data.set(key, value)
  }
  const later = <O extends AdminLaterOp>(op: O) => {
    const first = pick(adminLaterKeys(op))
    const applied = applyAdminLaterOp(pick(adminLaterKeys(op, first), new Map(first)), op)
    save(applied.writes)
    return applied.result
  }
  const admin = (op: AdminOp): unknown => {
    const first = pick(adminKeys(op))
    const applied = applyAdminOp(pick(adminKeys(op, first), new Map(first)), op)
    save(applied.writes)
    return applied.result
  }
  return { data, later, admin }
}
const setOp = (id: string, on: boolean) => ({ op: 'adminLaterAct' as const, session, nowMs: NOW, idempotencyId: id,
  bodyHash: `h-${id}`, act: { act: 'setPapers' as const, email: EMAIL, account: ACC, on } })
const meOp = { op: 'getMeAdmin' as const, account: ACC, month: '2030-01', day: '2030-01-15' }
const drawerOp = (account: string | null) => ({ op: 'adminLaterRead' as const, session, nowMs: NOW,
  read: { view: 'refusals' as const, advocate: { email: EMAIL, account, allowed: true, bound: account !== null },
    month: '2030-01', day: '2030-01-15', limits, dictationLimits: null } })
const remove = (s: ReturnType<typeof store>, outcome: 'ok' | 'kv_failed') => {
  const head = { op: 'adminAct' as const, session, nowMs: NOW, idempotencyId: 'id-rm', bodyHash: 'h-rm' }
  const start = s.admin({ ...head, act: { act: 'allowStart', change: 'remove', email: EMAIL, account: ACC } }) as { lockToken: string }
  return s.admin({ ...head, act: { act: 'allowFinish', change: 'remove', email: EMAIL, outcome, token: start.lockToken } } as AdminOp)
}

describe('the switch in the ledger', () => {
  it('an advocate nobody switched on: nothing about papers in the /v1/me answer', () => {
    expect(store().later(meOp)).not.toHaveProperty('referencePapers')
  })

  it.fails('on, a repeat of the same change, then off', () => {
    const s = store()
    expect(s.later(setOp('id-1', true))).toMatchObject({ ok: true, value: { result: 'applied', after: { on: true } } })
    expect(s.later(meOp)).toMatchObject({ referencePapers: true })
    expect(s.later(drawerOp(ACC))).toMatchObject({ ok: true, value: { referencePapers: true } })
    expect(s.later(setOp('id-1', true))).toMatchObject({ ok: true, value: { result: 'repeat', after: { on: true } } })
    expect(s.data.get('auditSeq')).toBe(1)
    expect(s.later(setOp('id-2', false))).toMatchObject({ ok: true, value: { before: { on: true }, after: { on: false } } })
    expect(s.data.has(KEY)).toBe(false)
    expect(s.later(meOp)).not.toHaveProperty('referencePapers')
  })

  it.fails('the drawer always gets a boolean, also before the first sign-in and for a damaged value', () => {
    expect(store().later(drawerOp(null))).toMatchObject({ ok: true, value: { referencePapers: false } })
    const damaged = store({ [KEY]: 'on' })
    expect(damaged.later(drawerOp(ACC))).toMatchObject({ ok: true, value: { referencePapers: false } })
    expect(damaged.later(meOp)).not.toHaveProperty('referencePapers')
  })

  it.fails('both changes are in the action log', () => {
    const s = store()
    s.later(setOp('id-1', true))
    s.later(setOp('id-2', false))
    const log = s.admin({ op: 'adminRead', session, nowMs: NOW, read: { view: 'audit', cursor: null } }) as { value: { rows: unknown[] } }
    expect(log.value.rows).toMatchObject([{ action: 'papers-off', email: EMAIL }, { action: 'papers-on', email: EMAIL }])
  })

  it.fails('a finished removal turns it off', () => {
    const s = store({ [KEY]: ON })
    expect(remove(s, 'ok')).toMatchObject({ ok: true })
    expect(s.data.has(KEY)).toBe(false)
  })

  it('a removal that failed leaves it as it was', () => {
    const s = store({ [KEY]: ON })
    remove(s, 'kv_failed')
    expect(s.data.get(KEY)).toEqual(ON)
  })

  it.fails('the yearly clean-up also takes its done records', () => {
    const done = { op: 'setPapers', response: { result: 'applied', before: { on: false }, after: { on: true } },
      kvStep: null, outcome: 'applied', atMs: NOW, bodyHash: 'h' }
    expect(sweepAdmin(new Map([[adminDoneKey('id-1'), done]]), Date.UTC(2031, 2, 1)).get(adminDoneKey('id-1'))).toBeNull()
  })
})
