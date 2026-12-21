// Admin page shared limits, piece S4: the setSharedLimit act and the claims through the real Durable Object
// (UsageLedgerDO) and its one-at-a-time queue: one atomic ledger step, so a claim cannot slip between the used amount
// being read and the new limit being written. The fakeState harness is copied from ledgerDoAdminLater.test.ts.
//
// The claims read the stored limits only once worker LA's piece (S2/S3: ledger.ts, ledgerDoc.ts, ledgerDictation.ts
// apply withSharedLimits and load admin:sharedLimits) is in the tree; the tests marked "needs LA" below fail on a
// tree without it and pass with it.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { DictationLimits } from '@arzi/core/apiDictation'
import type { AdminSessionClaim } from './signaturesAdmin'
import type { UsageNeed } from './signatures'
import { LEDGER_OBJECT_NAME, UsageLedgerDO, createDictationLedger, createDoLedger } from './ledgerDo'
import { createAdminLaterLedger } from './ledgerAdminLater'
import { SHARED_LIMITS_KEY } from './ledgerShared'

const NOW = Date.UTC(2030, 0, 15, 10, 0, 0)
const MONTH = '2030-01'
const DAY = '2030-01-15'
const ACC = 'sub-1001'
const ADMIN_EMAIL = ('admin' + '@' + 'example.com')
const MATTER_1 = 'aaaaaaaa-0000-4000-8000-000000000001'
const MATTER_2 = 'aaaaaaaa-0000-4000-8000-000000000002'
const session: AdminSessionClaim = {
  email: ADMIN_EMAIL, sub: 'sub-admin', nonceHash: 'hash-1', tokenHash: 'token-1',
  iatSec: Math.floor(NOW / 1000), expMs: NOW + 3_600_000, issuedAtMs: NOW, pinSub: false,
}
const limits: Limits = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 10_000_000, ikSpendCapMicroUsdPerAccount: 1_000_000,
  ikSpendCapMicroUsdTotal: 3_000_000,
}
const dictationLimits: DictationLimits = { secondsPerDayPerAccount: 600, secondsPerDayTotal: 3600 }
const adminLimits = { month: MONTH, day: DAY, limits, dictationLimits }
const draft = (matterId: string, maxCostMicroUsd: number): UsageNeed => ({ kind: 'draft', matterId, maxCostMicroUsd })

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

/** One ledger object over a fake storage, with the three clients the routes use against it. */
function object() {
  const data = new Map<string, string>()
  const instance = new UsageLedgerDO(fakeState(data), {})
  const ns = {
    idFromName: (name: string) => ({ name }),
    get: (id: { name: string }) => ({
      id,
      async fetch(input: RequestInfo | URL, init?: RequestInit) {
        const request = input instanceof Request ? input : new Request(input, init)
        return instance.fetch(request)
      },
    }),
  } as unknown as DurableObjectNamespace
  return {
    data,
    ledger: createDoLedger(ns),
    dictation: createDictationLedger(ns),
    later: createAdminLaterLedger(ns),
    stored: (): unknown => (data.has(SHARED_LIMITS_KEY) ? JSON.parse(data.get(SHARED_LIMITS_KEY) as string) : undefined),
  }
}

const setLimit = (limit: 'drafting' | 'ik' | 'dictation', value: number | null, aboveOwnerAmount = false) =>
  ({ act: 'setSharedLimit' as const, limit, value, aboveOwnerAmount, ...adminLimits })

describe('setSharedLimit through UsageLedgerDO', () => {
  it('needs LA: a claim reserves 5 dollars: set-limit to 4.99 is refused, to 5 is applied, the next claim refused', async () => {
    const o = object()
    const claim = await o.ledger.claim(ACC, MONTH, draft(MATTER_1, 5_000_000), limits)
    expect(claim.ok).toBe(true)
    expect(await o.later.act(session, NOW, 'id-lim-1', setLimit('drafting', 4_990_000), 'h-1'))
      .toEqual({ ok: false, reason: 'limit_below_used' })
    expect(await o.later.act(session, NOW, 'id-lim-2', setLimit('drafting', 5_000_000), 'h-2')).toMatchObject({
      ok: true, value: { result: 'applied', after: { value: 5_000_000, stored: true } },
    })
    expect(o.stored()).toEqual({ drafting: 5_000_000 })
    // needs LA (S2): the claim reads admin:sharedLimits as the drafting ceiling.
    expect(await o.ledger.claim(ACC, MONTH, draft(MATTER_2, 1), limits))
      .toMatchObject({ ok: false, reason: 'spend_ceiling_reached' })
  })

  it('needs LA: set-limit 5 dollars with nothing used: a claim above it is refused, one at it is allowed', async () => {
    const o = object()
    expect(await o.later.act(session, NOW, 'id-lim-3', setLimit('drafting', 5_000_000), 'h-3'))
      .toMatchObject({ ok: true, value: { result: 'applied' } })
    expect(await o.ledger.claim(ACC, MONTH, draft(MATTER_1, 5_000_001), limits))
      .toMatchObject({ ok: false, reason: 'spend_ceiling_reached' })
    const at = await o.ledger.claim(ACC, MONTH, draft(MATTER_1, 5_000_000), limits)
    expect(at.ok).toBe(true)
  })

  it('needs LA: dictation claim 400, set-limit 300 refused, 400 applied, next claim refused (both orders)', async () => {
    // Order 1: the claim first, the lower total after.
    const first = object()
    expect(await first.dictation.claimDictation(ACC, DAY, 400, dictationLimits)).toMatchObject({ ok: true })
    expect(await first.later.act(session, NOW, 'id-lim-4', setLimit('dictation', 300), 'h-4'))
      .toEqual({ ok: false, reason: 'limit_below_used' })
    expect(await first.later.act(session, NOW, 'id-lim-5', setLimit('dictation', 400), 'h-5')).toMatchObject({
      ok: true, value: { result: 'applied', after: { value: 400, stored: true } },
    })
    // needs LA (S3): the claim's total comes from admin:sharedLimits.
    expect(await first.dictation.claimDictation(ACC, DAY, 1, dictationLimits)).toMatchObject({ ok: false, secondsLeft: 0 })
    // Order 2: the lower total first, the claim after.
    const second = object()
    expect(await second.later.act(session, NOW, 'id-lim-6', setLimit('dictation', 500), 'h-6'))
      .toMatchObject({ ok: true, value: { result: 'applied', after: { value: 500, stored: true } } })
    // needs LA (S3): a claim of 600 against the stored total of 500 leaves 500.
    expect(await second.dictation.claimDictation(ACC, DAY, 600, dictationLimits))
      .toMatchObject({ ok: false, secondsLeft: 500 })
  })

  it('needs LA: an ik claim reserves, set-limit ik 0 is refused; ik 0 with nothing used refuses the next lookup', async () => {
    const first = object()
    expect(await first.ledger.claimIk(ACC, MONTH, 100_000, limits)).toMatchObject({ ok: true })
    expect(await first.later.act(session, NOW, 'id-lim-7', setLimit('ik', 0), 'h-7'))
      .toEqual({ ok: false, reason: 'limit_below_used' })
    expect(await first.later.act(session, NOW, 'id-lim-8', setLimit('ik', 100_000), 'h-8')).toMatchObject({
      ok: true, value: { result: 'applied', after: { value: 100_000, stored: true } },
    })
    // A fresh ledger: ik 0 stored with nothing used, then every lookup is refused.
    const second = object()
    expect(await second.later.act(session, NOW, 'id-lim-9', setLimit('ik', 0), 'h-9'))
      .toMatchObject({ ok: true, value: { result: 'applied', after: { value: 0, stored: true } } })
    // needs LA (S2): claimIk reads admin:sharedLimits as the Indian Kanoon total; 0 turns lookups off.
    expect(await second.ledger.claimIk(ACC, MONTH, 1, limits)).toMatchObject({ ok: false, reason: 'ik_cap_reached' })
  })

  it('a damaged stored key refuses the act with an unreadable storage error and writes nothing', async () => {
    const o = object()
    o.data.set(SHARED_LIMITS_KEY, JSON.stringify({ drafting: -1 }))
    const before = new Map(o.data)
    await expect(o.later.act(session, NOW, 'id-lim-10', setLimit('drafting', 1_000_000), 'h-10')).rejects.toThrow()
    expect(o.data).toEqual(before)
  })
})
