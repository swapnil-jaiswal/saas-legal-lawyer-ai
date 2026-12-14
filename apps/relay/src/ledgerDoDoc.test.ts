// S1-6 LEDGER at the Durable Object: the same object and queue as every other op, so parallel document calls and
// model calls read one spend record and one counter, one at a time. The fake state has asynchronous storage and no
// input gates, like the real object under vitest, so anything not serialised by the object would interleave here.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { DocLedger, DocNeed, DocReservation } from './signaturesReading'
import type { UsageLedger, UsageNeed } from './signatures'
import { LEDGER_OBJECT_NAME, UsageLedgerDO, createDocLedger, createDoLedger } from './ledgerDo'

const A = 'sub-0001'
const M = '2031-05'
const DOC = '11111111-2222-4333-8444-555555555555'
const DOC2 = '66666666-7777-4888-9999-aaaaaaaaaaaa'
const MATTER = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const uuid = (i: number): string => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`

const limits: Limits = {
  draftsPerMonth: 15,
  summaryReviewPerMonth: 15,
  pagesPerDocument: 40,
  followUpsPerDocument: 3,
  followUpWarnRemaining: 1,
  modelSpendCeilingMicroUsd: 1000,
  ikSpendCapMicroUsdPerAccount: 0,
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

/** Asynchronous storage with no gates: a read-then-write not serialised by the object would interleave. */
function fakeState(data: Map<string, string>): DurableObjectState {
  const copy = (v: unknown) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)) as unknown)
  const storage = {
    async get(key: string | string[]) {
      await tick()
      if (Array.isArray(key)) {
        const out = new Map<string, unknown>()
        for (const k of key) {
          const raw = data.get(k)
          if (raw !== undefined) out.set(k, JSON.parse(raw))
        }
        return out
      }
      const raw = data.get(key)
      return raw === undefined ? undefined : JSON.parse(raw)
    },
    async put(key: string | Record<string, unknown>, value?: unknown) {
      await tick()
      if (typeof key === 'string') data.set(key, JSON.stringify(copy(value)))
      else for (const [k, v] of Object.entries(key)) data.set(k, JSON.stringify(copy(v)))
    },
    async delete(key: string | string[]) {
      await tick()
      const keys = Array.isArray(key) ? key : [key]
      let n = 0
      for (const k of keys) if (data.delete(k)) n += 1
      return Array.isArray(key) ? n : n > 0
    },
  }
  return {
    id: { toString: () => 'fake-id', name: LEDGER_OBJECT_NAME },
    storage,
    waitUntil: () => undefined,
    blockConcurrencyWhile: async <T>(fn: () => Promise<T>) => fn(),
  } as unknown as DurableObjectState
}

/** One storage per name and one live instance per name, so both facades really share one object. */
function fakeNamespace() {
  const storages = new Map<string, Map<string, string>>()
  const instances = new Map<string, UsageLedgerDO>()
  const names: string[] = []
  const instance = (name: string) => {
    let inst = instances.get(name)
    if (!inst) {
      let data = storages.get(name)
      if (!data) storages.set(name, (data = new Map()))
      inst = new UsageLedgerDO(fakeState(data), {})
      instances.set(name, inst)
    }
    return inst
  }
  const ns = {
    idFromName(name: string) {
      names.push(name)
      return { name, toString: () => 'id-' + name, equals: (o: { name?: string }) => o.name === name }
    },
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
    names,
    storages,
    restart: () => instances.clear(),
    data: () => storages.get(LEDGER_OBJECT_NAME) ?? new Map<string, string>(),
  }
}

function setup(): { doc: DocLedger; ledger: UsageLedger; fake: ReturnType<typeof fakeNamespace> } {
  const fake = fakeNamespace()
  return { doc: createDocLedger(fake.ns), ledger: createDoLedger(fake.ns), fake }
}

const read = (docId: string, maxCostMicroUsd = 100): DocNeed => ({ docId, purpose: 'read', maxCostMicroUsd })
const followup = (docId: string, maxCostMicroUsd = 100): DocNeed =>
  ({ docId, purpose: 'followup', maxCostMicroUsd })
const summary = (maxCostMicroUsd = 100): UsageNeed => ({ kind: 'summaryReview', maxCostMicroUsd })
const draft = (matterId: string, maxCostMicroUsd = 100): UsageNeed => ({ kind: 'draft', matterId, maxCostMicroUsd })

function reserved(r: { ok: boolean; reservation?: DocReservation }): DocReservation {
  expect(r.ok).toBe(true)
  if (!r.reservation) throw new Error('no reservation')
  return r.reservation
}

describe('one document, one unit, under parallel calls', () => {
  it('two parallel claims of one new document count one unit and reserve the money twice', async () => {
    const { doc, ledger } = setup()
    const results = await Promise.all([doc.claimDoc(A, M, read(DOC), limits), doc.claimDoc(A, M, read(DOC), limits)])
    expect(results.every((r) => r.ok)).toBe(true)
    expect(results.filter((r) => r.ok && r.countsNew)).toHaveLength(1)
    expect((await ledger.getUsage(A, M)).summaryReview).toBe(1)
    expect(await ledger.totalSpend(M)).toBe(200)
  })

  it('twenty parallel claims of one document, parts and follow-ups together, count one unit', async () => {
    const { doc, ledger } = setup()
    const calls = Array.from({ length: 20 }, (_, i) =>
      doc.claimDoc(A, M, i % 2 === 0 ? read(DOC, 10) : followup(DOC, 10), limits))
    const results = await Promise.all(calls)
    // Every call passes (the follow-up limit is 3, so the 10 follow-ups after the first must be refused).
    const counted = results.filter((r) => r.ok && r.countsNew)
    expect(counted).toHaveLength(1)
    expect((await ledger.getUsage(A, M)).summaryReview).toBe(1)
    expect(results.filter((r) => !r.ok && r.reason === 'follow_up_limit')).toHaveLength(7)
    expect(await ledger.totalSpend(M)).toBe(results.filter((r) => r.ok).length * 10)
  })

  it('parallel claims of two new documents over the last unit give exactly one', async () => {
    const { doc, ledger } = setup()
    const tight: Limits = { ...limits, summaryReviewPerMonth: 1 }
    const results = await Promise.all([doc.claimDoc(A, M, read(DOC), tight), doc.claimDoc(A, M, read(DOC2), tight)])
    expect(results.filter((r) => r.ok)).toHaveLength(1)
    expect(results.filter((r) => !r.ok && r.reason === 'quota_exceeded')).toHaveLength(1)
    expect((await ledger.getUsage(A, M)).summaryReview).toBe(1)
    expect(await ledger.totalSpend(M)).toBe(100)
  })
})

describe('documents and model calls share one ceiling, also at the same moment', () => {
  it('a document claim and a model claim at the same moment end in one ceiling total', async () => {
    const { doc, ledger } = setup()
    const [d, m] = await Promise.all([doc.claimDoc(A, M, read(DOC, 400), limits), ledger.claim(A, M, summary(400), limits)])
    expect(d.ok).toBe(true)
    expect(m.ok).toBe(true)
    expect(await ledger.totalSpend(M)).toBe(800)
    // The next call of either kind can only take the 200 that is left.
    expect(await doc.claimDoc(A, M, read(DOC, 201), limits)).toMatchObject({ ok: false, reason: 'spend_ceiling_reached' })
    expect(await ledger.claim(A, M, summary(201), limits)).toMatchObject({ ok: false, reason: 'spend_ceiling_reached' })
    expect(await doc.claimDoc(A, M, read(DOC, 200), limits)).toMatchObject({ ok: true })
    expect(await ledger.totalSpend(M)).toBe(1000)
  })

  it('twenty parallel calls of both kinds against a ceiling that fits six give exactly six', async () => {
    const { doc, ledger } = setup()
    const six: Limits = { ...limits, modelSpendCeilingMicroUsd: 600 }
    const calls = Array.from({ length: 20 }, (_, i) => (i % 2 === 0
      ? doc.claimDoc('sub-' + String(i), M, read(uuid(i), 100), six)
      : ledger.claim('sub-' + String(i), M, draft(uuid(i), 100), six)))
    const results = await Promise.all(calls)
    expect(results.filter((r) => r.ok)).toHaveLength(6)
    expect(results.filter((r) => !r.ok && r.reason === 'spend_ceiling_reached')).toHaveLength(14)
    expect(await ledger.totalSpend(M)).toBe(600)
    // Every document call that got through counted exactly one unit, and every draft call one matter.
    const docsOk = results.filter((r, i) => i % 2 === 0 && r.ok).length
    let units = 0
    for (let i = 0; i < 20; i += 2) units += (await ledger.getUsage('sub-' + String(i), M)).summaryReview
    expect(units).toBe(docsOk)
    // A draft claim counts no matter until an answer comes back: it holds a place instead.
    let matters = 0
    for (let i = 1; i < 20; i += 2) matters += (await ledger.getUsage('sub-' + String(i), M)).draftMatterIds.length
    expect(matters).toBe(0)
    expect(units).toBe(docsOk)
  })

  it('a document settle and a model claim interleave on one spend record', async () => {
    const { doc, ledger } = setup()
    const r = reserved(await doc.claimDoc(A, M, read(DOC, 300), limits))
    const m = await ledger.claim(A, M, summary(300), limits)
    expect(m.ok).toBe(true)
    await Promise.all([doc.settleDoc(r, 120), ledger.claim(A, M, summary(100), limits)])
    // 300 + 300 reserved; the settle brings the document's 300 down to 120 and the last claim adds 100: 520 either
    // way round, because both steps read and write the one spend record in one queue.
    expect(await ledger.totalSpend(M)).toBe(520)
  })
})

describe('release and settle through the object', () => {
  it('release of the first part while the second is settled keeps the unit', async () => {
    const { doc, ledger } = setup()
    const first = reserved(await doc.claimDoc(A, M, read(DOC), limits))
    const second = reserved(await doc.claimDoc(A, M, read(DOC), limits))
    await doc.releaseDoc(first)
    expect((await ledger.getUsage(A, M)).summaryReview).toBe(1)
    await doc.settleDoc(second, 40)
    expect((await ledger.getUsage(A, M)).summaryReview).toBe(1)
    expect(await ledger.totalSpend(M)).toBe(40)
  })

  it('release of every part gives the unit back once', async () => {
    const { doc, ledger } = setup()
    const first = reserved(await doc.claimDoc(A, M, read(DOC), limits))
    const second = reserved(await doc.claimDoc(A, M, read(DOC), limits))
    await Promise.all([doc.releaseDoc(first), doc.releaseDoc(second), doc.releaseDoc(first)])
    expect((await ledger.getUsage(A, M)).summaryReview).toBe(0)
    expect(await ledger.totalSpend(M)).toBe(0)
  })

  it('a document claim then a document settle stay counted after a restart, and a second settle changes nothing', async () => {
    const { doc, ledger, fake } = setup()
    const r = reserved(await doc.claimDoc(A, M, followup(DOC), limits))
    await doc.claimDoc(A, M, read(DOC), limits)
    fake.restart()
    expect((await ledger.getUsage(A, M)).summaryReview).toBe(1)
    await doc.settleDoc(r, 25)
    fake.restart()
    await doc.settleDoc(r, 900)
    await doc.releaseDoc(r)
    expect(await ledger.totalSpend(M)).toBe(125)
    expect((await ledger.getUsage(A, M)).summaryReview).toBe(1)
  })

  it('one instance for documents and model calls', async () => {
    const { doc, ledger, fake } = setup()
    await doc.claimDoc(A, M, read(DOC), limits)
    await ledger.claim(A, M, draft(MATTER), limits)
    await ledger.totalSpend(M)
    expect(new Set(fake.names)).toEqual(new Set([LEDGER_OBJECT_NAME]))
    expect(fake.storages.size).toBe(1)
  })
})

describe('hostile input through the object', () => {
  it('a bad docId or amount rejects with RangeError and changes nothing', async () => {
    const { doc, fake } = setup()
    const before = JSON.stringify([...fake.data()].sort())
    await expect(doc.claimDoc(A, M, read('Sharma v Union'), limits)).rejects.toThrow(RangeError)
    await expect(doc.claimDoc(A, M, read(DOC + ':x'), limits)).rejects.toThrow(RangeError)
    await expect(doc.claimDoc(A, M, read(DOC, -1), limits)).rejects.toThrow(RangeError)
    await expect(doc.claimDoc(A, M, read(DOC, 1.5), limits)).rejects.toThrow(RangeError)
    expect(JSON.stringify([...fake.data()].sort())).toBe(before)
  })

  it('a stored document record that cannot be read rejects with an error that is not a RangeError', async () => {
    const { doc, ledger, fake } = setup()
    reserved(await doc.claimDoc(A, M, read(DOC), limits))
    fake.data().set(`doc:${M}:${A}:${DOC}`, JSON.stringify({ counted: true, open: -1, settled: 0, followUps: 0 }))
    const before = JSON.stringify([...fake.data()].sort())
    await expect(doc.claimDoc(A, M, read(DOC), limits)).rejects.toThrow()
    await expect(doc.claimDoc(A, M, read(DOC), limits)).rejects.not.toThrow(RangeError)
    expect(JSON.stringify([...fake.data()].sort())).toBe(before)
    expect((await ledger.getUsage(A, M)).summaryReview).toBe(1)
  })

  it('the caller cannot choose the document reservation id', async () => {
    const { ledger, fake } = setup()
    const send = async (): Promise<DocReservation> => {
      const res = await fake.ns.get(fake.ns.idFromName(LEDGER_OBJECT_NAME)).fetch('https://ledger.invalid/', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ op: 'claimDoc', account: A, month: M, need: read(DOC), limits, reservationId: 'chosen' }),
      })
      const body = (await res.json()) as { result: { ok: boolean; reservation?: DocReservation } }
      return reserved(body.result)
    }
    const first = await send()
    const second = await send()
    expect(first.id).not.toBe('chosen')
    expect(second.id).not.toBe('chosen')
    expect(first.id).not.toBe(second.id)
    expect(fake.data().has('docReservation:chosen')).toBe(false)
    expect(await ledger.totalSpend(M)).toBe(200)
  })
})
