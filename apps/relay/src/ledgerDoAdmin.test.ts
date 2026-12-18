// Piece P4: the admin ops through the Durable Object and createAdminLedger. This file uses the real ledgerBonus.ts
// (P1) and ledgerAdminGate.ts (P3); in this clone their stubs throw 'not built yet', so the file goes green after P1
// and P3 land (APLAN section (c), P4: "The DO test goes green after P3").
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
const limits: Limits = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 600_000, ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
}
const dictationLimits: DictationLimits = { secondsPerDayPerAccount: 600, secondsPerDayTotal: 3600 }
const adminLimits = { month: MONTH, day: DAY, limits, dictationLimits }
const session: AdminSessionClaim = {
  email: ('admin' + '@' + 'example.com'), sub: 'sub-admin', nonceHash: 'hash-1', tokenHash: 'token-1',
  iatSec: Math.floor(NOW / 1000), expMs: NOW + 3_600_000,
}

/** Fake DurableObjectState: async storage with list, alarms and a transaction that restores on a failed write. */
function fakeState(data: Map<string, string>, options: { failPut?: boolean }): DurableObjectState {
  const raw = (v: unknown) => JSON.parse(JSON.stringify(v)) as unknown
  const storage = {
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
    setFailPut: (value: boolean) => { failPut = value },
  }
}

const advocate = { email: EMAIL, account: ACC, allowed: true, bound: true }

describe('createAdminLedger and the admin ops in UsageLedgerDO', () => {
  it('issueNonce, then an overview with counts only; the same idempotencyId repeats', async () => {
    const fake = fakeNamespace()
    const admin = createAdminLedger(fake.ns)
    const nonce = await admin.issueNonce('hash-1', NOW)
    expect(nonce.ok).toBe(true)
    const read: AdminRead = { view: 'overview', advocates: [advocate], ...adminLimits }
    const overview = await admin.read(session, NOW, read)
    expect(overview.ok).toBe(true)
    if (!overview.ok) return
    const value = overview.value as AdminOverviewResponse
    expect(value.advocates[0]!.counts.drafts).toEqual({ used: 0, limit: 10, bonus: 0 })
    expect(JSON.stringify(value)).not.toContain(ACC)
    const act: AdminAct = { act: 'giveBonus', advocate: { ...advocate, account: ACC }, kind: 'drafts', amount: 3, ...adminLimits }
    const first = await admin.act(session, NOW, 'id-1', act)
    expect(first).toMatchObject({ ok: true, value: { result: 'applied', before: 10, after: 13 } })
    const second = await admin.act(session, NOW, 'id-1', act)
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
    await admin.issueNonce('hash-1', NOW)
    fake.setFailPut(true)
    const act: AdminAct = { act: 'giveBonus', advocate: { ...advocate, account: ACC }, kind: 'drafts', amount: 3, ...adminLimits }
    await expect(admin.act(session, NOW, 'id-fail', act)).rejects.toThrow()
    fake.setFailPut(false)
    const data = fake.dataFor(LEDGER_OBJECT_NAME)
    expect(data.has(`bonus:${MONTH}:${ACC}`)).toBe(false)
    expect([...data.keys()].some((key) => key.startsWith(`audit:${MONTH}:`))).toBe(false)
    expect(data.has('adminDone:id-fail')).toBe(false)
  })

  it('the alarm sweeps audit rows older than 12 months and adminDone keys past the window', async () => {
    // The alarm reads the real clock, so the months are taken around Date.now().
    const nowMs = Date.now()
    const now = new Date(nowMs)
    const monthOf = (back: number): string =>
      new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1)).toISOString().slice(0, 7)
    const kept = monthOf(0)
    const stale = monthOf(13)
    const old = nowMs - 400 * 24 * 3_600_000
    const data = new Map<string, string>()
    data.set(`audit:${stale}:1`, JSON.stringify({ id: `${stale}:1` }))
    data.set(`audit:${kept}:2`, JSON.stringify({ id: `${kept}:2` }))
    data.set('adminDone:old', JSON.stringify({ response: {}, kvStep: null, outcome: 'applied', atMs: old }))
    data.set('adminDone:new', JSON.stringify({ response: {}, kvStep: null, outcome: 'applied', atMs: nowMs }))
    // Decision (admin page v1, AWR): an old record without atMs is treated as fresh and kept.
    data.set('adminDone:legacy', JSON.stringify({ response: {}, kvStep: null, outcome: 'applied' }))
    const instance = new UsageLedgerDO(fakeState(data, {}), {})
    await instance.alarm()
    expect(data.has(`audit:${stale}:1`)).toBe(false)
    expect(data.has(`audit:${kept}:2`)).toBe(true)
    expect(data.has('adminDone:old')).toBe(false)
    expect(data.has('adminDone:new')).toBe(true)
    expect(data.has('adminDone:legacy')).toBe(true)
  })
})
