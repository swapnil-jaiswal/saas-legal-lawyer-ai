// Y1B BREAK: a document id sent in another case is the SAME document (ledgerDoc.ts says so, and signaturesReading.ts
// promises "one document counted once whatever the number of parts, retries, join or follow-ups"). The pure step
// folds the id with requireDocId, but docLedgerKeys builds the storage key from the id EXACTLY as the caller sent it,
// so the folded id does not find the record that was written under the other case. Invented ids and amounts only.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import { LEDGER_OBJECT_NAME, UsageLedgerDO, createDocLedger, createDoLedger } from './ledgerDo'
import type { DocReservation } from './signaturesReading'

const A = 'sub-case-1'
const B = 'sub-case-2'
const M = '2026-12'
/** Hex letters on purpose: an all digit id reads the same in either case and would hide the fault. */
const DOC = '8c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f'

const limits: Limits = {
  draftsPerMonth: 10,
  summaryReviewPerMonth: 15,
  pagesPerDocument: 150,
  followUpsPerDocument: 15,
  followUpWarnRemaining: 3,
  modelSpendCeilingMicroUsd: 20_000_000,
  ikSpendCapMicroUsdPerAccount: 0,
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

/** Asynchronous storage with no input gates, so a read-then-write that is not serialised would interleave. */
function fakeState(data: Map<string, string>): DurableObjectState {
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
      const copy = (v: unknown) => JSON.parse(JSON.stringify(v)) as unknown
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

/** One live object and one storage, the way the Worker has it: one instance for every account and month. */
function fakeNamespace() {
  const storages = new Map<string, Map<string, string>>()
  const instances = new Map<string, UsageLedgerDO>()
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
    idFromName: (name: string) => ({ name }),
    get: (id: { name: string }) => ({
      id,
      async fetch(input: RequestInfo | URL, init?: RequestInit) {
        const req = input instanceof Request ? input : new Request(input, init)
        return instance(id.name).fetch(req)
      },
    }),
  }
  return { ns: ns as unknown as DurableObjectNamespace, storages }
}

describe('the real document ledger folds the id in its keys, not only in its arithmetic', () => {
  it('counts ONE unit when the same document comes back with its id in another case', async () => {
    // input: claim(doc <lower case>) then claim(doc <SAME id in upper case>) for one account and month
    // result: countsNew true twice, summaryReview 2, two doc records (doc:...:<lower>, doc:...:<UPPER>)
    // expected: countsNew false on the second, summaryReview 1, and one doc record under the folded id
    const fake = fakeNamespace()
    const doc = createDocLedger(fake.ns)
    const usage = createDoLedger(fake.ns)
    const first = await doc.claimDoc(A, M, { docId: DOC, purpose: 'read', maxCostMicroUsd: 1_000 }, limits)
    expect(first).toMatchObject({ ok: true, countsNew: true })
    const again = await doc.claimDoc(A, M, { docId: DOC.toUpperCase(), purpose: 'read', maxCostMicroUsd: 1_000 }, limits)
    expect(again).toMatchObject({ ok: true, countsNew: false })
    expect((await usage.getUsage(A, M)).summaryReview).toBe(1)
    const docKeys = [...(fake.storages.get(LEDGER_OBJECT_NAME) ?? new Map<string, string>()).keys()]
      .filter((k) => k.startsWith('doc:'))
    expect(docKeys).toEqual([`doc:${M}:${A}:${DOC}`])
  })

  it('settles a reservation whose document id is handed back in another case', async () => {
    // input: claim(doc <lower>) then settleDoc({...reservation, docId: <UPPER>}, 400)
    // result: the Durable Object answers 500 (the doc record is read under the key of the case sent) and the money
    //         stays at the reserved 1000
    // expected: the settle is the same reservation (the stored one differs only in case) and lands 400 in the month
    const fake = fakeNamespace()
    const doc = createDocLedger(fake.ns)
    const usage = createDoLedger(fake.ns)
    const claim = await doc.claimDoc(A, M, { docId: DOC, purpose: 'read', maxCostMicroUsd: 1_000 }, limits)
    if (!claim.ok) throw new Error('the first document claim was refused')
    const back: DocReservation = { ...claim.reservation, docId: claim.reservation.docId.toUpperCase() }
    await doc.settleDoc(back, 400)
    expect(await usage.totalSpend(M)).toBe(400)
    expect((await usage.getUsage(A, M)).summaryReview).toBe(1)
  })

  it('two accounts keep one document record each for the same id, whatever its case', async () => {
    // input: the same id from two accounts, one lower case and one upper case
    // result: two units, which is right, but also two records for the second account's id in two cases
    // expected: one unit per account and one record per account
    const fake = fakeNamespace()
    const doc = createDocLedger(fake.ns)
    const usage = createDoLedger(fake.ns)
    await doc.claimDoc(A, M, { docId: DOC, purpose: 'read', maxCostMicroUsd: 10 }, limits)
    await doc.claimDoc(B, M, { docId: DOC.toUpperCase(), purpose: 'read', maxCostMicroUsd: 10 }, limits)
    expect((await usage.getUsage(A, M)).summaryReview).toBe(1)
    expect((await usage.getUsage(B, M)).summaryReview).toBe(1)
    const docKeys = [...(fake.storages.get(LEDGER_OBJECT_NAME) ?? new Map<string, string>()).keys()]
      .filter((k) => k.startsWith('doc:')).sort()
    expect(docKeys).toEqual([`doc:${M}:${A}:${DOC}`, `doc:${M}:${B}:${DOC}`])
  })

  it('releases a reservation whose document id is handed back in another case', async () => {
    // input: claim(doc <lower>) then releaseDoc({...reservation, docId: <UPPER>})
    // result before the fold in docKey: the same 500 as the settle, the unit and the money kept for a call that
    //         produced nothing
    // expected: one document, one unit, given back in full, and ONE record under the folded id
    const fake = fakeNamespace()
    const doc = createDocLedger(fake.ns)
    const usage = createDoLedger(fake.ns)
    const claim = await doc.claimDoc(A, M, { docId: DOC, purpose: 'read', maxCostMicroUsd: 1_000 }, limits)
    if (!claim.ok) throw new Error('the first document claim was refused')
    const back: DocReservation = { ...claim.reservation, docId: claim.reservation.docId.toUpperCase() }
    await doc.releaseDoc(back)
    expect(await usage.totalSpend(M)).toBe(0)
    expect((await usage.getUsage(A, M)).summaryReview).toBe(0)
    const docKeys = [...(fake.storages.get(LEDGER_OBJECT_NAME) ?? new Map<string, string>()).keys()]
      .filter((k) => k.startsWith('doc:'))
    expect(docKeys).toEqual([`doc:${M}:${A}:${DOC}`])
  })

  it('settles and releases only the one record, so two spellings never make two documents', async () => {
    // A claim in one case, a settle in another, then a fresh claim with a third: one unit, one record, and the money
    // of the call that was settled lands on the same month record.
    const fake = fakeNamespace()
    const doc = createDocLedger(fake.ns)
    const usage = createDoLedger(fake.ns)
    const first = await doc.claimDoc(A, M, { docId: DOC, purpose: 'read', maxCostMicroUsd: 1_000 }, limits)
    if (!first.ok) throw new Error('the first document claim was refused')
    await doc.settleDoc({ ...first.reservation, docId: DOC.toUpperCase() }, 400)
    const second = await doc.claimDoc(A, M, { docId: DOC.toUpperCase(), purpose: 'read', maxCostMicroUsd: 1_000 }, limits)
    expect(second).toMatchObject({ ok: true, countsNew: false })
    expect((await usage.getUsage(A, M)).summaryReview).toBe(1)
    expect(await usage.totalSpend(M)).toBe(1_400)
    const docKeys = [...(fake.storages.get(LEDGER_OBJECT_NAME) ?? new Map<string, string>()).keys()]
      .filter((k) => k.startsWith('doc:'))
    expect(docKeys).toEqual([`doc:${M}:${A}:${DOC}`])
  })
})
