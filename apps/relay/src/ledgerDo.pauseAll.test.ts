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

const TEST_NAME = 'a claim before and after pause all: the claim either finished or is refused service_paused'

describe('pause all through the real object queue', () => {
  it(TEST_NAME, async () => {
    const fake = fakeNamespace()
    const ledger = createDoLedger(fake.ns)
    const later = createAdminLaterLedger(fake.ns)
    // 1. A claim before pause all finishes.
    const first = await ledger.claim(ACC, MONTH, draft(M1), limits)
    expect(first.ok).toBe(true)
    // 2. Pause all: the three flags become true and the mix they stood in is remembered in the same step.
    const paused = await later.act(session, NOW + 1000, 'id-pause-all', { act: 'pauseAll', paused: true }, 'hash-pause-all')
    expect(paused).toMatchObject({ ok: true, value: { result: 'applied' } })
    const data = fake.dataFor(LEDGER_OBJECT_NAME)
    expect(JSON.parse(data.get(PAUSE_KEY) as string)).toEqual({ drafting: true, ik: true, dictation: true })
    expect(JSON.parse(data.get(PAUSE_BEFORE_KEY) as string)).toEqual({ drafting: false, ik: false, dictation: false })
    // 3. A claim after pause all is refused service_paused and writes nothing at all (not even a reservation).
    const snapshot = new Map(data)
    const second = await ledger.claim(ACC, MONTH, draft(M2), limits)
    expect(second).toMatchObject({ ok: false, reason: 'service_paused' })
    expect(data).toEqual(snapshot)

    // 4. A claim racing pause all on a fresh ledger: the queue runs one op at a time, so the claim either
    //    finished before the pause (ok) or ran after it (refused service_paused) - never half a claim.
    const race = fakeNamespace()
    const raceLedger = createDoLedger(race.ns)
    const raceLater = createAdminLaterLedger(race.ns)
    const [claim, act] = await Promise.all([
      raceLedger.claim(ACC, MONTH, draft(M1), limits),
      raceLater.act(session, NOW, 'id-pause-race', { act: 'pauseAll', paused: true }, 'hash-pause-race'),
    ])
    expect(act).toMatchObject({ ok: true, value: { result: 'applied' } })
    if (claim.ok) {
      // It ran first: the reservation exists in storage and the pause came after it.
      const raceData = race.dataFor(LEDGER_OBJECT_NAME)
      expect(JSON.parse(raceData.get(PAUSE_KEY) as string)).toEqual({ drafting: true, ik: true, dictation: true })
    } else {
      expect(claim).toMatchObject({ ok: false, reason: 'service_paused' })
    }
  })
})
