// PLAN3 piece A5/A6: the Durable Object stamps its own clock (nowMs) on every claim, settle and release, the
// ledger and document ops never name more than 100 keys in one storage call, and a settled dictation marks the
// day as used. The pure ledger/document steps are wrapped here so the op the object hands them is what is checked;
// ledgerSpendBy is replaced by a small stand-in because piece A2 lands beside this one.
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { Reservation, UsageLedger, UsageNeed } from './signatures'
import type { DocLedger, DocNeed } from './signaturesReading'
import { LEDGER_OBJECT_NAME, UsageLedgerDO, createDictationLedger, createDoLedger, createDocLedger } from './ledgerDo'

const seen = vi.hoisted(() => ({
  ledger: [] as Record<string, unknown>[],
  doc: [] as Record<string, unknown>[],
  marks: [] as Record<string, unknown>[],
  damaged: false,
}))

vi.mock('./ledger', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./ledger')>()
  return {
    ...actual,
    applyLedgerOp: (values: ReadonlyMap<string, unknown>, op: Parameters<typeof actual.applyLedgerOp>[1]) => {
      seen.ledger.push(op as unknown as Record<string, unknown>)
      return actual.applyLedgerOp(values, op)
    },
  }
})

vi.mock('./ledgerDoc', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./ledgerDoc')>()
  return {
    ...actual,
    applyDocLedgerOp: (values: ReadonlyMap<string, unknown>, op: Parameters<typeof actual.applyDocLedgerOp>[1]) => {
      seen.doc.push(op as unknown as Record<string, unknown>)
      return actual.applyDocLedgerOp(values, op)
    },
  }
})

vi.mock('./ledgerSpendBy', () => ({
  daysUsedKey: (month: string, account: string) => `daysUsed:${month}:${account}`,
  markDayUsed: (values: ReadonlyMap<string, unknown>, account: string, month: string, counter: string, nowMs: number) => {
    const key = `daysUsed:${month}:${account}`
    if (seen.damaged) throw new Error('unreadable ' + key)
    seen.marks.push({ account, month, counter, nowMs })
    return new Map([[key, { [counter]: { n: 1, last: '2030-01-16' } }]])
  },
}))

const A = 'sub-0001'
const JAN = '2030-01'
const FEB = '2030-02'
const M1 = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const DOC = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
const DICT = { secondsPerDayPerAccount: 100, secondsPerDayTotal: 200 }
const T1 = Date.UTC(2030, 0, 15, 12, 0, 0)
const T2 = Date.UTC(2030, 0, 16, 12, 0, 0)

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
const draft = (matterId: string, maxCostMicroUsd = 100_000): UsageNeed => ({ kind: 'draft', matterId, maxCostMicroUsd })
const docNeed = (docId: string, maxCostMicroUsd = 100_000): DocNeed => ({ docId, purpose: 'read', maxCostMicroUsd })

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

/** Storage sizes of every get/put/delete call, so one op's key count can be asserted. */
type SizeLog = number[]

function fakeState(data: Map<string, string>, sizes?: SizeLog): DurableObjectState {
  const copy = (v: unknown) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)) as unknown)
  const storage = {
    async get(key: string | string[]) {
      await tick()
      if (Array.isArray(key)) {
        sizes?.push(key.length)
        const out = new Map<string, unknown>()
        for (const k of key) {
          const raw = data.get(k)
          if (raw !== undefined) out.set(k, JSON.parse(raw))
        }
        return out
      }
      sizes?.push(1)
      const raw = data.get(key)
      return raw === undefined ? undefined : JSON.parse(raw)
    },
    async put(key: string | Record<string, unknown>, value?: unknown) {
      await tick()
      if (typeof key === 'string') {
        sizes?.push(1)
        data.set(key, JSON.stringify(copy(value)))
      } else {
        const entries = Object.entries(key)
        sizes?.push(entries.length)
        for (const [k, v] of entries) data.set(k, JSON.stringify(copy(v)))
      }
    },
    async delete(key: string | string[]) {
      await tick()
      const keys = Array.isArray(key) ? key : [key]
      sizes?.push(keys.length)
      let n = 0
      for (const k of keys) if (data.delete(k)) n += 1
      return Array.isArray(key) ? n : n > 0
    },
  }
  const state = {
    id: { toString: () => 'fake-id', name: LEDGER_OBJECT_NAME },
    storage,
    waitUntil: () => undefined,
    blockConcurrencyWhile: async <T>(fn: () => Promise<T>) => fn(),
  }
  return state as unknown as DurableObjectState
}

function fakeNamespace(sizes?: SizeLog) {
  const storages = new Map<string, Map<string, string>>()
  const instances = new Map<string, UsageLedgerDO>()
  const instance = (name: string) => {
    let inst = instances.get(name)
    if (!inst) {
      let data = storages.get(name)
      if (!data) storages.set(name, (data = new Map()))
      inst = new UsageLedgerDO(fakeState(data, sizes), {})
      instances.set(name, inst)
    }
    return inst
  }
  const ns = {
    idFromName: (name: string) => ({ name }),
    get: (id: { name: string }) => ({
      async fetch(input: RequestInfo | URL, init?: RequestInit) {
        const req = input instanceof Request ? input : new Request(input, init)
        return instance(id.name).fetch(req)
      },
    }),
  }
  return { ns: ns as unknown as DurableObjectNamespace, storages }
}

const lastOf = (list: Record<string, unknown>[], op: string): Record<string, unknown> | undefined =>
  [...list].reverse().find((item) => item.op === op)

afterEach(() => {
  vi.restoreAllMocks()
  seen.ledger.length = 0
  seen.doc.length = 0
  seen.marks.length = 0
  seen.damaged = false
})

describe('the object stamps its own clock on every claim, settle and release', () => {
  it('ledger claim, claimIk, settle and release all carry the object clock, never the caller s', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(T1)
    const fake = fakeNamespace()
    const ledger: UsageLedger = createDoLedger(fake.ns)

    const claimed = await ledger.claim(A, JAN, draft(M1, 100_000), limits)
    if (!claimed.ok) throw new Error('expected a claim')
    const claimOp = lastOf(seen.ledger, 'claim')
    expect(claimOp?.nowMs).toBe(T1)
    expect(typeof claimOp?.reservationId).toBe('string')
    expect(claimOp?.reservationId).not.toBe('')
    // A caller that writes its own clock is ignored: the object replaces it.
    await ledger.settle({ ...claimed.reservation, nowMs: 1 } as unknown as Reservation, 50_000)
    expect(lastOf(seen.ledger, 'settle')?.nowMs).toBe(T1)
    if (typeof lastOf(seen.ledger, 'settle')?.nowMs !== 'number') throw new Error('no clock on settle')

    const second = await ledger.claim(A, JAN, draft(M1, 100_000), limits)
    if (!second.ok) throw new Error('expected a claim')
    await ledger.release(second.reservation)
    expect(lastOf(seen.ledger, 'release')?.nowMs).toBe(T1)

    vi.spyOn(Date, 'now').mockReturnValue(T2)
    const ik = await ledger.claimIk(A, JAN, 1_000, limits)
    expect(ik.ok).toBe(true)
    const ikOp = lastOf(seen.ledger, 'claimIk')
    expect(ikOp?.nowMs).toBe(T2)
    expect(typeof ikOp?.reservationId).toBe('string')
    if (ik.ok) {
      await ledger.settle(ik.reservation, 100)
      expect(lastOf(seen.ledger, 'settle')?.nowMs).toBe(T2)
      await ledger.release(ik.reservation)
      expect(lastOf(seen.ledger, 'release')?.nowMs).toBe(T2)
    }
  })

  it('document claimDoc, settleDoc and releaseDoc carry the same clock', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(T1)
    const fake = fakeNamespace()
    const docLedger: DocLedger = createDocLedger(fake.ns)

    const claimed = await docLedger.claimDoc(A, JAN, docNeed(DOC), limits)
    if (!claimed.ok) throw new Error('expected a document claim')
    const claimOp = lastOf(seen.doc, 'claimDoc')
    expect(claimOp?.nowMs).toBe(T1)
    expect(typeof claimOp?.reservationId).toBe('string')
    await docLedger.settleDoc({ ...claimed.reservation, nowMs: 1 } as unknown as typeof claimed.reservation, 50_000)
    expect(lastOf(seen.doc, 'settleDoc')?.nowMs).toBe(T1)

    const second = await docLedger.claimDoc(A, JAN, docNeed(DOC), limits)
    if (!second.ok) throw new Error('expected a document claim')
    await docLedger.releaseDoc(second.reservation)
    expect(lastOf(seen.doc, 'releaseDoc')?.nowMs).toBe(T1)
  })

  it('a settled dictation arrives with the object clock and marks the day as used once', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(T1)
    const fake = fakeNamespace()
    const dict = createDictationLedger(fake.ns)
    const day = '2030-01-15'
    const claim = await dict.claimDictation(A, day, 4, DICT, 'piece-1')
    if (!claim.ok) throw new Error('expected a dictation claim')
    await dict.settleDictation(A, day, claim.claimId, 'piece-1', 10)
    expect(seen.marks).toEqual([{ account: A, month: '2030-01', counter: 'dictation', nowMs: T1 }])
    const data = fake.storages.get(LEDGER_OBJECT_NAME)
    expect(data?.has(`daysUsed:2030-01:${A}`)).toBe(true)
    // Settling the same claim again changes nothing and does not mark a second time.
    await dict.settleDictation(A, day, claim.claimId, 'piece-1', 10)
    expect(seen.marks).toHaveLength(1)
    // A released dictation never marks the day.
    const second = await dict.claimDictation(A, day, 4, DICT, 'piece-2')
    if (!second.ok) throw new Error('expected a dictation claim')
    await dict.releaseDictation(A, day, second.claimId, 'piece-2')
    expect(seen.marks).toHaveLength(1)
  })

  it('a damaged daysUsed value is left alone and the dictation settle still goes through', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(T1)
    const fake = fakeNamespace()
    const dict = createDictationLedger(fake.ns)
    const day = '2030-01-15'
    const claim = await dict.claimDictation(A, day, 4, DICT, 'piece-d')
    if (!claim.ok) throw new Error('expected a dictation claim')
    const data = fake.storages.get(LEDGER_OBJECT_NAME)
    if (!data) throw new Error('no storage')
    data.set(`daysUsed:2030-01:${A}`, JSON.stringify('damaged'))
    seen.damaged = true
    await dict.settleDictation(A, day, claim.claimId, 'piece-d', 10)
    // The claim is settled and its piece kept; the damaged counting key is still there, untouched.
    expect(data.has(`dictation:${day}:claim:${claim.claimId}`)).toBe(false)
    expect(data.get(`dictation:${day}:piece:${A}:piece-d`)).toContain('settled')
    expect(data.get(`daysUsed:2030-01:${A}`)).toBe(JSON.stringify('damaged'))
  })
})

describe('one storage call of one op names at most 100 keys', () => {
  it('every get, put and delete of a full claim and settle flow stays at or below 100 keys', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(T1)
    const sizes: SizeLog = []
    const fake = fakeNamespace(sizes)
    const ledger = createDoLedger(fake.ns)
    const docLedger = createDocLedger(fake.ns)
    const dict = createDictationLedger(fake.ns)

    const c = await ledger.claim(A, JAN, draft(M1, 100_000), limits)
    if (!c.ok) throw new Error('expected a claim')
    await ledger.settle(c.reservation, 50_000)
    const c2 = await ledger.claim(A, JAN, draft(M1, 100_000), limits)
    if (!c2.ok) throw new Error('expected a claim')
    await ledger.release(c2.reservation)
    await ledger.claimIk(A, JAN, 1_000, limits)
    const d = await docLedger.claimDoc(A, JAN, docNeed(DOC), limits)
    if (!d.ok) throw new Error('expected a document claim')
    await docLedger.settleDoc(d.reservation, 50_000)
    const d2 = await docLedger.claimDoc(A, JAN, { ...docNeed(DOC), purpose: 'followup' } as DocNeed, limits)
    if (d2.ok) await docLedger.releaseDoc(d2.reservation)
    const day = '2030-01-15'
    const dc = await dict.claimDictation(A, day, 4, DICT, 'piece-s')
    if (!dc.ok) throw new Error('expected a dictation claim')
    await dict.settleDictation(A, day, dc.claimId, 'piece-s', 10)

    expect(sizes.length).toBeGreaterThan(0)
    expect(Math.max(...sizes)).toBeLessThanOrEqual(100)
  })

  it('the key list of a claim, settle and release op is at most 100', async () => {
    const { ledgerKeys } = await import('./ledger')
    const { docLedgerKeys } = await import('./ledgerDoc')
    const { dictationLedgerKeys } = await import('./ledgerDictation')
    const res: Reservation = { id: 'r1', kind: 'model', account: A, month: JAN, microUsd: 100_000 }
    const ops = [
      ledgerKeys({ op: 'claim', account: A, month: JAN, need: draft(M1), limits, reservationId: 'r1' }),
      ledgerKeys({ op: 'claimIk', account: A, month: JAN, microUsd: 1_000, limits, reservationId: 'r1' }),
      ledgerKeys({ op: 'settle', reservation: res, actualMicroUsd: 1 }),
      ledgerKeys({ op: 'release', reservation: res }),
      docLedgerKeys({ op: 'claimDoc', account: A, month: JAN, need: docNeed(DOC), limits, reservationId: 'r1' }),
      docLedgerKeys({ op: 'settleDoc', reservation: { id: 'r1', account: A, month: JAN, microUsd: 1, docId: DOC,
        purpose: 'read' }, actualMicroUsd: 1 }),
      docLedgerKeys({ op: 'releaseDoc', reservation: { id: 'r1', account: A, month: JAN, microUsd: 1, docId: DOC,
        purpose: 'read' } }),
      dictationLedgerKeys({ op: 'settleDictation', account: A, day: '2030-01-15', claimId: 'c1', nowMs: T1 }),
    ]
    for (const keys of ops) expect(keys.length).toBeLessThanOrEqual(100)
  })
})

describe('through the real queue', () => {
  it('two claims for the last dollar give exactly one and leave the month at its ceiling', async () => {
    const fake = fakeNamespace()
    const ledger = createDoLedger(fake.ns)
    const tight: Limits = { ...limits, modelSpendCeilingMicroUsd: 300_000 }
    const first = await ledger.claim(A, JAN, draft(M1, 200_000), tight)
    expect(first.ok).toBe(true)
    const [x, y] = await Promise.all([
      ledger.claim(A, JAN, draft(M1, 100_000), tight),
      ledger.claim('sub-0002', JAN, draft(M1, 100_000), tight),
    ])
    expect([x.ok, y.ok].filter(Boolean)).toHaveLength(1)
    expect([x, y].some((r) => !r.ok && r.reason === 'spend_ceiling_reached')).toBe(true)
    expect(await ledger.totalSpend(JAN)).toBe(300_000)
  })

  it('a settle made after the month turned still lands in the month of its claim, on the object clock', async () => {
    const fake = fakeNamespace()
    const ledger = createDoLedger(fake.ns)
    vi.spyOn(Date, 'now').mockReturnValue(Date.UTC(2030, 0, 31, 23, 59, 0))
    const claimed = await ledger.claim(A, JAN, draft(M1, 100_000), limits)
    if (!claimed.ok) throw new Error('expected a claim')
    vi.spyOn(Date, 'now').mockReturnValue(T1 + 86_400_000)
    await ledger.settle(claimed.reservation, 42_000)
    expect(lastOf(seen.ledger, 'settle')?.nowMs).toBe(T1 + 86_400_000)
    expect(await ledger.totalSpend(JAN)).toBe(42_000)
    expect(await ledger.totalSpend(FEB)).toBe(0)
  })
})
