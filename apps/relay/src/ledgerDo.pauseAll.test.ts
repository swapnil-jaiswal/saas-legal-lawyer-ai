// T2 tests for "Pause all AI" through the real object queue (UsageLedgerDO + createDoLedger + createAdminLaterLedger):
// a drafting claim before and after the pause-all act. The act itself is ledgerAdminPauseAll.ts.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { UsageNeed } from './signatures'
import type { AdminSessionClaim } from './signaturesAdmin'
import { LEDGER_OBJECT_NAME, UsageLedgerDO, createDoLedger } from './ledgerDo'
import { createAdminLaterLedger } from './ledgerAdminLater'
import { PAUSE_BEFORE_KEY } from './ledgerAdminPauseAll'

const NOW = Date.UTC(2030, 0, 15, 10, 0, 0)
const MONTH = '2030-01'
const ACC = 'sub-1001'
const M1 = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const M2 = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
const ADMIN_EMAIL = 'admin' + '@' + 'example.com'
const PAUSE_KEY = 'admin:pause'
const limits: Limits = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 600_000, ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
}
const session: AdminSessionClaim = {
  email: ADMIN_EMAIL, sub: 'sub-admin', nonceHash: 'hash-1', tokenHash: 'token-1',
  iatSec: Math.floor(NOW / 1000), expMs: NOW + 3_600_000, issuedAtMs: NOW, pinSub: false,
}
const draft = (matterId: string): UsageNeed => ({ kind: 'draft', matterId, maxCostMicroUsd: 100_000 })

/** Fake DurableObjectState: async storage with list and a transaction that restores on a failed write. */
function fakeState(data: Map<string, string>): DurableObjectState {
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
          for (const [k, v] of Object.entries(entries)) data.set(k, JSON.stringify(raw(v)))
        },
        delete: (keys: string | string[]) => {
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
  const dataFor = (name: string) => {
    let data = storages.get(name)
    if (!data) storages.set(name, (data = new Map()))
    return data
  }
  const ns = {
    idFromName(name: string) { return { name, toString: () => 'id-' + name } },
    get(id: { name: string }) {
      return {
        id,
        async fetch(input: RequestInfo | URL, init?: RequestInit) {
          let instance = instances.get(id.name)
          if (!instance) {
            instance = new UsageLedgerDO(fakeState(dataFor(id.name)), {})
            instances.set(id.name, instance)
          }
          const req = input instanceof Request ? input : new Request(input, init)
          return instance.fetch(req)
        },
      }
    },
  }
  return { ns: ns as unknown as DurableObjectNamespace, dataFor }
}

const PAUSE_ALL = { drafting: true, ik: true, dictation: true }

/** The ledger keys a claim writes: reservation, month spend and the account's usage record. */
function claimState(data: Map<string, string>) {
  const reservations = [...data].filter(([key]) => key.startsWith('reservation:'))
  return {
    reservations: reservations.map(([, value]) => JSON.parse(value) as Record<string, unknown>),
    spend: data.has('spend:' + MONTH) ? JSON.parse(data.get('spend:' + MONTH) as string) as number : null,
    usage: data.has(`usage:${MONTH}:${ACC}`) ? JSON.parse(data.get(`usage:${MONTH}:${ACC}`) as string) as
      Record<string, unknown> : null,
  }
}

describe('pause all through the real object queue', () => {
  it('a claim that arrives first finishes with its reservation and money; the pause all lands after it', async () => {
    const fake = fakeNamespace()
    const ledger = createDoLedger(fake.ns)
    const later = createAdminLaterLedger(fake.ns)
    // Both requests are in flight at once in this arrival order: the claim is queued first, the pause all second.
    const pendingClaim = ledger.claim(ACC, MONTH, draft(M1), limits)
    const pendingPause = later.act(session, NOW, 'id-pause-claim-first', { act: 'pauseAll', paused: true }, 'hash-1')
    const [claim, act] = await Promise.all([pendingClaim, pendingPause])
    expect(claim.ok).toBe(true)
    expect(act).toMatchObject({ ok: true, value: { result: 'applied' } })
    const data = fake.dataFor(LEDGER_OBJECT_NAME)
    // The pause is on.
    expect(JSON.parse(data.get(PAUSE_KEY) as string)).toEqual(PAUSE_ALL)
    expect(JSON.parse(data.get(PAUSE_BEFORE_KEY) as string)).toEqual({ drafting: false, ik: false, dictation: false })
    // The reservation and the money are there.
    const state = claimState(data)
    expect(state.reservations).toHaveLength(1)
    expect(state.reservations[0]).toMatchObject({
      state: 'reserved', kind: 'model', account: ACC, month: MONTH, microUsd: 100_000, matterId: M1,
    })
    expect(state.spend).toBe(100_000)
    expect((state.usage?.openClaims as Record<string, unknown>)[M1]).toBe(1)
  })

  it('a pause all that arrives first refuses the claim: no reservation and no money are written', async () => {
    const fake = fakeNamespace()
    const ledger = createDoLedger(fake.ns)
    const later = createAdminLaterLedger(fake.ns)
    // Both requests are in flight at once in the other arrival order: the pause all is queued first.
    const pendingPause = later.act(session, NOW, 'id-pause-pause-first', { act: 'pauseAll', paused: true }, 'hash-2')
    const pendingClaim = ledger.claim(ACC, MONTH, draft(M2), limits)
    const [act, claim] = await Promise.all([pendingPause, pendingClaim])
    expect(act).toMatchObject({ ok: true, value: { result: 'applied' } })
    expect(claim).toMatchObject({ ok: false, reason: 'service_paused' })
    const data = fake.dataFor(LEDGER_OBJECT_NAME)
    // The pause is on, and the refused claim wrote no reservation, no spend and no usage record.
    expect(JSON.parse(data.get(PAUSE_KEY) as string)).toEqual(PAUSE_ALL)
    expect([...data.keys()].filter((key) => key.startsWith('reservation:'))).toEqual([])
    const state = claimState(data)
    expect(state.reservations).toEqual([])
    expect(state.spend).toBeNull()
    expect(state.usage).toBeNull()
  })
})
