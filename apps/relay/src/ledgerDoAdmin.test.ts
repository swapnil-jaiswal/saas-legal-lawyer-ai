// Piece P4: the admin ops through the Durable Object and createAdminLedger, plus the fix round AF2 DO checks
// (audit sequence through the real DO, first-use owner pin, sign-out, body hash, alarm arming and sweep).
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { DictationLimits } from '@arzi/core/apiDictation'
import type { AdminOverviewResponse } from '@arzi/core/apiAdmin'
import type { AdminAct, AdminRead, AdminSessionClaim } from './signaturesAdmin'
import { LEDGER_OBJECT_NAME, UsageLedgerDO, createAdminLedger } from './ledgerDo'
import { GRANT_OBJECT_NAME } from './grantStore'

const NOW = Date.UTC(2030, 0, 15, 10, 0, 0)
const MONTH = '2030-01'
const DAY = '2030-01-15'
const ACC = 'sub-1001'
const EMAIL = 'advocate@example.com'
const ADMIN_EMAIL = ('admin' + '@' + 'example.com')
const DAY_MS = 24 * 60 * 60 * 1000
const limits: Limits = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 600_000, ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
}
const dictationLimits: DictationLimits = { secondsPerDayPerAccount: 600, secondsPerDayTotal: 3600 }
const adminLimits = { month: MONTH, day: DAY, limits, dictationLimits }
const session: AdminSessionClaim = {
  email: ADMIN_EMAIL, sub: 'sub-admin', nonceHash: 'hash-1', tokenHash: 'token-1',
  iatSec: Math.floor(NOW / 1000), expMs: NOW + 3_600_000, issuedAtMs: NOW, pinSub: false,
}

interface AlarmBox { at: number | null; sets: number[] }

/** Fake DurableObjectState: async storage with list, alarms and a transaction that restores on a failed write. */
function fakeState(data: Map<string, string>, options: { failPut?: boolean; alarms?: AlarmBox } = {}): DurableObjectState {
  const raw = (v: unknown) => JSON.parse(JSON.stringify(v)) as unknown
  const storage: Record<string, unknown> = {
    async get(key: string | string[]) {
      if (Array.isArray(key)) {
        const out = new Map<string, unknown>()
        for (const k of key) if (data.has(k)) out.set(k, JSON.parse(data.get(k) as string))
        return out
      }
      return data.has(key) ? JSON.parse(data.get(key) as string) : undefined
    },
    async put(key: string | Record<string, unknown>, value?: unknown) {
      if (options.failPut) throw new Error('storage write failed')
      if (typeof key === 'string') data.set(key, JSON.stringify(raw(value)))
      else for (const [k, v] of Object.entries(key)) data.set(k, JSON.stringify(raw(v)))
    },
    async delete(key: string | string[]) {
      for (const k of Array.isArray(key) ? key : [key]) data.delete(k)
    },
    async list(opts: { prefix: string }) {
      const out = new Map<string, unknown>()
      for (const [k, v] of data) if (k.startsWith(opts.prefix)) out.set(k, JSON.parse(v))
      return out
    },
    async transaction<T>(fn: (txn: unknown) => Promise<T>): Promise<T> {
      const snapshot = new Map(data)
      const txn = {
        put: (entries: Record<string, unknown>) => {
          if (options.failPut) throw new Error('storage write failed')
          for (const [k, v] of Object.entries(entries)) data.set(k, JSON.stringify(raw(v)))
        },
        delete: (keys: string | string[]) => {
          if (options.failPut) throw new Error('storage write failed')
          for (const k of Array.isArray(keys) ? keys : [keys]) data.delete(k)
        },
      }
      try {
        return await fn(txn)
      } catch (error) {
        data.clear()
        for (const [k, v] of snapshot) data.set(k, v)
        throw error
      }
    },
  }
  if (options.alarms !== undefined) {
    const alarms = options.alarms
    storage.getAlarm = async () => alarms.at
    storage.setAlarm = async (at: number) => {
      alarms.at = at
      alarms.sets.push(at)
    }
  }
  return {
    id: { toString: () => 'fake-id', name: LEDGER_OBJECT_NAME },
    storage,
    waitUntil: () => undefined,
    blockConcurrencyWhile: async <T>(fn: () => Promise<T>) => fn(),
  } as unknown as DurableObjectState
}

function fakeNamespace() {
  const storages = new Map<string, Map<string, string>>()
  const instances = new Map<string, UsageLedgerDO>()
  let failPut = false
  const alarms: AlarmBox = { at: null, sets: [] }
  const dataFor = (name: string) => {
    let data = storages.get(name)
    if (!data) storages.set(name, (data = new Map()))
    return data
  }
  const instance = (name: string) => {
    let inst = instances.get(name)
    if (!inst) {
      inst = new UsageLedgerDO(fakeState(dataFor(name), {
        get failPut() { return failPut },
        alarms,
      }), {})
      instances.set(name, inst)
    }
    return inst
  }
  const ns = {
    idFromName(name: string) { return { name, toString: () => 'id-' + name } },
    get(id: { name: string }) {
      return {
        id,
        async fetch(input: RequestInfo | URL, init?: RequestInit) {
          const req = input instanceof Request ? input : new Request(input, init)
          return instance(id.name).fetch(req)
        },
      }
    },
  }
  return {
    ns: ns as unknown as DurableObjectNamespace,
    dataFor,
    alarms,
    setFailPut: (value: boolean) => { failPut = value },
  }
}

const advocate = { email: EMAIL, account: ACC, allowed: true, bound: true }

describe('createAdminLedger and the admin ops in UsageLedgerDO', () => {
  it('an overview with counts only; the same idempotencyId repeats', async () => {
    const fake = fakeNamespace()
    const admin = createAdminLedger(fake.ns)
    const read: AdminRead = { view: 'overview', advocates: [advocate], ...adminLimits }
    const overview = await admin.read(session, NOW, read)
    expect(overview.ok).toBe(true)
    if (!overview.ok) return
    const value = overview.value as AdminOverviewResponse
    expect(value.advocates[0]!.counts.drafts).toEqual({ used: 0, limit: 10, bonus: 0 })
    expect(JSON.stringify(value)).not.toContain(ACC)
    const act: AdminAct = { act: 'giveBonus', advocate: { ...advocate, account: ACC }, kind: 'drafts', amount: 3, ...adminLimits }
    const first = await admin.act(session, NOW, 'id-1', act, 'hash-1')
    expect(first).toMatchObject({ ok: true, value: { result: 'applied', before: 10, after: 13 } })
    const second = await admin.act(session, NOW, 'id-1', act, 'hash-1')
    expect(second).toMatchObject({ ok: true, value: { result: 'repeat', before: 10, after: 13 } })
    const data = fake.dataFor(LEDGER_OBJECT_NAME)
    expect(JSON.parse(data.get(`bonus:${MONTH}:${ACC}`) as string)).toEqual({ drafts: 3, summaryReview: 0, ikMicroUsd: 0 })
    expect(await admin.getBonus(ACC, MONTH, DAY)).toEqual({ drafts: 3, summaryReview: 0, ikMicroUsd: 0, dictationSeconds: 0 })
  })

  it('removeAccess deletes the sessions and the grant on the google-grants instance', async () => {
    const fake = fakeNamespace()
    const admin = createAdminLedger(fake.ns)
    const grants = fake.dataFor(GRANT_OBJECT_NAME)
    grants.set(`sessions:${ACC}`, JSON.stringify({ v: 1, list: [] }))
    grants.set(`grant:${ACC}`, JSON.stringify({ v: 1, id: 'g', iv: 'i', data: 'd', savedAt: 's' }))
    await admin.removeAccess(ACC)
    expect(grants.has(`sessions:${ACC}`)).toBe(false)
    expect(grants.has(`grant:${ACC}`)).toBe(false)
  })

  it('a failed write leaves neither the change nor its audit row', async () => {
    const fake = fakeNamespace()
    const admin = createAdminLedger(fake.ns)
    fake.setFailPut(true)
    const act: AdminAct = { act: 'giveBonus', advocate: { ...advocate, account: ACC }, kind: 'drafts', amount: 3, ...adminLimits }
    await expect(admin.act(session, NOW, 'id-fail', act, 'hash-fail')).rejects.toThrow()
    fake.setFailPut(false)
    const data = fake.dataFor(LEDGER_OBJECT_NAME)
    expect(data.has(`bonus:${MONTH}:${ACC}`)).toBe(false)
    expect([...data.keys()].some((key) => key.startsWith(`audit:${MONTH}:`))).toBe(false)
    expect(data.has('adminDone:id-fail')).toBe(false)
  })

  // DeepSeek H1: every act through the real DO gets its own audit sequence; two ids in one month are rows 1 and 2.
  it('two admin acts with two ids in one month give audit rows 1 and 2 and auditSeq 2 through the real DO', async () => {
    const fake = fakeNamespace()
    const admin = createAdminLedger(fake.ns)
    const first = await admin.act(session, NOW, 'id-a1', { act: 'pause', service: 'ik', paused: true }, 'hash-a1')
    expect(first.ok).toBe(true)
    const second = await admin.act(session, NOW + 1000, 'id-a2', { act: 'pause', service: 'drafting', paused: true }, 'hash-a2')
    expect(second.ok).toBe(true)
    const data = fake.dataFor(LEDGER_OBJECT_NAME)
    const row1 = JSON.parse(data.get(`audit:${MONTH}:1`) as string) as Record<string, unknown>
    const row2 = JSON.parse(data.get(`audit:${MONTH}:2`) as string) as Record<string, unknown>
    expect(row1.id).toBe(`${MONTH}:1`)
    expect(row1.service).toBe('ik')
    expect(row2.id).toBe(`${MONTH}:2`)
    expect(row2.service).toBe('drafting')
    expect(JSON.parse(data.get('auditSeq') as string)).toBe(2)
  })

  // Fable H1 / Opus H1 / DeepSeek H2: the first-use pin happens inside the DO; a later other sub is refused.
  it('two subs with the same email under {"sub":null}: the first pins the owner, the second is refused', async () => {
    const fake = fakeNamespace()
    const admin = createAdminLedger(fake.ns)
    const pinSub = true
    const firstSession: AdminSessionClaim = { ...session, sub: 'sub-admin-a', pinSub }
    const secondSession: AdminSessionClaim = {
      ...session, sub: 'sub-admin-b', pinSub, nonceHash: 'hash-2', tokenHash: 'token-2',
    }
    const read: AdminRead = { view: 'audit', cursor: null }
    const first = await admin.read(firstSession, NOW, read)
    expect(first.ok).toBe(true)
    // Fix AF5 (ARV3 M1): the DO says pinnedNow true only on the call that wrote adminOwner:<email>.
    expect(first).toMatchObject({ ok: true, pinnedNow: true })
    const data = fake.dataFor(LEDGER_OBJECT_NAME)
    expect(JSON.parse(data.get(`adminOwner:${ADMIN_EMAIL}`) as string)).toBe('sub-admin-a')
    const second = await admin.read(secondSession, NOW + 1000, read)
    expect(second).toEqual({ ok: false, reason: 'no_session' })
    expect(data.has('adminNonce:hash-2')).toBe(false)
    // The same sub passes with a fresh nonce, and that later ok answer carries no pinnedNow.
    const same = await admin.read({ ...firstSession, nonceHash: 'hash-3', tokenHash: 'token-3' }, NOW + 2000, read)
    expect(same.ok).toBe(true)
    expect((same as { pinnedNow?: boolean }).pinnedNow).toBeUndefined()
  })

  // Fable M3 / Opus M6 / Fable L2: the done record carries the body hash; a repeat with another body is bad_request.
  it('a repeat with another body hash is bad_request and writes nothing; the same hash repeats', async () => {
    const fake = fakeNamespace()
    const admin = createAdminLedger(fake.ns)
    const act: AdminAct = { act: 'pause', service: 'ik', paused: true }
    expect((await admin.act(session, NOW, 'id-bh', act, 'hash-a')).ok).toBe(true)
    const data = fake.dataFor(LEDGER_OBJECT_NAME)
    const snapshot = new Map(data)
    const wrong = await admin.act(session, NOW, 'id-bh', { act: 'pause', service: 'drafting', paused: false }, 'hash-b')
    expect(wrong).toEqual({ ok: false, reason: 'bad_request' })
    expect(data).toEqual(snapshot)
    const again = await admin.act(session, NOW, 'id-bh', act, 'hash-a')
    expect(again).toMatchObject({ ok: true, value: { result: 'repeat' } })
  })

  it('an adminSignOut op ends the session: later calls with that token are no_session', async () => {
    const fake = fakeNamespace()
    const admin = createAdminLedger(fake.ns)
    const read: AdminRead = { view: 'audit', cursor: null }
    expect((await admin.read(session, NOW, read)).ok).toBe(true)
    expect(await admin.signOut(session, NOW + 1000)).toEqual({ ok: true })
    expect(await admin.read(session, NOW + 2000, read)).toEqual({ ok: false, reason: 'no_session' })
    // A nonce older than 10 minutes cannot sign in or sign out: no_session and nothing is bound.
    expect(await admin.signOut({ ...session, nonceHash: 'old', issuedAtMs: NOW - 11 * 60 * 1000 }, NOW))
      .toEqual({ ok: false, reason: 'no_session' })
    expect(fake.dataFor(LEDGER_OBJECT_NAME).has('adminNonce:old')).toBe(false)
  })

  // Opus M2 / Fable M2: an admin write arms the daily alarm, and the alarm sweeps the admin prefixes only.
  it('an admin write on a fresh ledger arms the daily alarm once', async () => {
    const fake = fakeNamespace()
    const admin = createAdminLedger(fake.ns)
    expect(fake.alarms.at).toBeNull()
    await admin.act(session, NOW, 'id-alarm', { act: 'pause', service: 'ik', paused: true }, 'hash-alarm')
    expect(fake.alarms.at).toBe(NOW + DAY_MS)
    expect(fake.alarms.sets).toEqual([NOW + DAY_MS])
  })

  it('the alarm sweeps adminNonce:, adminRate: and adminAdds: older than a day, audit: and adminDone: past 12 months, never a usage key', async () => {
    const nowMs = Date.now()
    const now = new Date(nowMs)
    const monthOf = (back: number): string =>
      new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1)).toISOString().slice(0, 7)
    const kept = monthOf(0)
    const stale = monthOf(13)
    const old = nowMs - 400 * 24 * 3_600_000
    const hourOf = (ms: number): string => new Date(ms).toISOString().slice(0, 13)
    const dayOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10)
    const data = new Map<string, string>()
    data.set(`audit:${stale}:1`, JSON.stringify({ id: `${stale}:1` }))
    data.set(`audit:${kept}:2`, JSON.stringify({ id: `${kept}:2` }))
    const done = { result: 'applied', before: 0, after: 1 }
    data.set('adminDone:old', JSON.stringify({ response: done, kvStep: null, outcome: 'applied', atMs: old, bodyHash: 'b' }))
    data.set('adminDone:new', JSON.stringify({ response: done, kvStep: null, outcome: 'applied', atMs: nowMs, bodyHash: 'b' }))
    data.set('adminDone:legacy', JSON.stringify({ response: done, kvStep: null, outcome: 'applied' }))
    data.set('adminNonce:expired', JSON.stringify({
      issuedAtMs: old, sub: 'sub-a', tokenHash: 'tok-a', expMs: nowMs - 1000,
    }))
    data.set('adminNonce:live', JSON.stringify({
      issuedAtMs: nowMs, sub: 'sub-a', tokenHash: 'tok-b', expMs: nowMs + 3_600_000,
    }))
    data.set(`adminRate:sub-a:${hourOf(nowMs - 2 * DAY_MS)}`, JSON.stringify(2))
    data.set(`adminRate:sub-a:${hourOf(nowMs)}`, JSON.stringify(1))
    data.set(`adminAdds:sub-a:${dayOf(nowMs - 3 * DAY_MS)}`, JSON.stringify(1))
    data.set(`adminAdds:sub-a:${dayOf(nowMs)}`, JSON.stringify(1))
    data.set(`usage:${kept}:${ACC}`, JSON.stringify({ month: kept }))
    data.set(`spend:${kept}`, JSON.stringify(1))
    const instance = new UsageLedgerDO(fakeState(data, { alarms: { at: null, sets: [] } }), {})
    await instance.alarm()
    expect(data.has(`audit:${stale}:1`)).toBe(false)
    expect(data.has(`audit:${kept}:2`)).toBe(true)
    expect(data.has('adminDone:old')).toBe(false)
    expect(data.has('adminDone:new')).toBe(true)
    expect(data.has('adminDone:legacy')).toBe(true)
    expect(data.has('adminNonce:expired')).toBe(false)
    expect(data.has('adminNonce:live')).toBe(true)
    expect(data.has(`adminRate:sub-a:${hourOf(nowMs - 2 * DAY_MS)}`)).toBe(false)
    expect(data.has(`adminRate:sub-a:${hourOf(nowMs)}`)).toBe(true)
    expect(data.has(`adminAdds:sub-a:${dayOf(nowMs - 3 * DAY_MS)}`)).toBe(false)
    expect(data.has(`adminAdds:sub-a:${dayOf(nowMs)}`)).toBe(true)
    // Usage keys are never listed or deleted.
    expect(data.has(`usage:${kept}:${ACC}`)).toBe(true)
    expect(data.has(`spend:${kept}`)).toBe(true)
  })
})
