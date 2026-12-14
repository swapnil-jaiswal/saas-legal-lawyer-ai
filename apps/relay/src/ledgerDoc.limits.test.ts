// S1-FIX: the limits of one document, proved against the REAL document ledger object (UsageLedgerDO over
// asynchronous storage with no input gates, the same object the relay runs): its parts and its join, and as many calls
// again while the earlier ones fail; a read after the reading is complete; the pages of the document it can see; and
// the follow-ups. Invented ids only.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { DocClaimResult, DocLedger, DocNeed } from './signaturesReading'
import type { AccountId } from './signatures'
import { LEDGER_OBJECT_NAME, UsageLedgerDO, createDocLedger } from './ledgerDo'
import { READING_MAX_PARTS } from '@arzi/core/reading/contract'

const ACCOUNT = 'sub-fix-1'
const MONTH = '2026-03'
const DOC = '11111111-2222-4333-8444-555555555555'
const DOC2 = '66666666-7777-4888-9999-aaaaaaaaaaaa'
const MAX = 100

const limitsWith = (o: Partial<Limits> = {}): Limits => ({ draftsPerMonth: 15, summaryReviewPerMonth: 5,
  pagesPerDocument: 150, followUpsPerDocument: 15, followUpWarnRemaining: 3,
  modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 0, ...o })

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

/** The Durable Object's storage as the real runtime gives it: asynchronous, one call at a time, JSON copied. */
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
      const copy = (v: unknown): unknown => JSON.parse(JSON.stringify(v)) as unknown
      if (typeof key === 'string') data.set(key, JSON.stringify(copy(value)))
      else for (const [k, v] of Object.entries(key)) data.set(k, JSON.stringify(copy(v)))
    },
    async delete(key: string | string[]) {
      await tick()
      const keys = Array.isArray(key) ? key : [key]
      for (const k of keys) data.delete(k)
      return true
    },
  }
  return { id: { toString: () => 'fake-id', name: LEDGER_OBJECT_NAME }, storage, waitUntil: () => undefined,
    blockConcurrencyWhile: async <T>(fn: () => Promise<T>) => fn() } as unknown as DurableObjectState
}

/** One ledger object, as the worker makes it: the same instance for every account and month. */
function ledger() {
  const data = new Map<string, string>()
  const instance = new UsageLedgerDO(fakeState(data), {})
  const ns = {
    idFromName: (name: string) => ({ name }),
    get: (id: { name: string }) => ({ id,
      async fetch(input: RequestInfo | URL, init?: RequestInit) {
        const request = input instanceof Request ? input : new Request(input, init)
        return instance.fetch(request)
      } }),
  }
  const doc: DocLedger = createDocLedger(ns as unknown as DurableObjectNamespace)
  // The need as the route sends it: the pages of the call go beside the contract's own fields.
  type NeedWithPages = DocNeed & { pages: number[] }
  const claim = async (docId: string, purpose: 'read' | 'followup', pages: number[] = [], l: Limits = limitsWith()):
    Promise<DocClaimResult> => doc.claimDoc(ACCOUNT as AccountId, MONTH, { docId, purpose, maxCostMicroUsd: MAX, pages } as NeedWithPages, l)
  const settle = async (result: DocClaimResult, actual = 1): Promise<void> => {
    if (result.ok) await doc.settleDoc(result.reservation, actual)
  }
  const readOnce = async (docId: string, pages: number[], l: Limits = limitsWith()): Promise<DocClaimResult> => {
    const claimed = await claim(docId, 'read', pages, l)
    await settle(claimed)
    return claimed
  }
  const record = (docId: string): Record<string, unknown> | undefined => {
    const raw = data.get(`doc:${MONTH}:${ACCOUNT}:${docId}`)
    return raw === undefined ? undefined : JSON.parse(raw) as Record<string, unknown>
  }
  return { doc, data, claim, settle, readOnce, record }
}

const reasons = (results: readonly DocClaimResult[]): string[] =>
  results.map((result) => (result.ok ? 'ok' : result.reason))

describe('the calls of one document', () => {
  it('takes its parts and its join, and refuses every read after the reading is complete', async () => {
    const s = ledger()
    const results: DocClaimResult[] = []
    // 40 calls of one document, as a modified client would send them, each settled as a real part is.
    for (let n = 0; n < 40; n += 1) results.push(await s.readOnce(DOC, [n + 1]))
    const granted = results.filter((result) => result.ok).length
    expect(granted).toBe(READING_MAX_PARTS + 1)
    expect(reasons(results.slice(granted)).every((reason) => reason === 'document_used_up')).toBe(true)
    // And the month was charged for one document.
    expect(s.record(DOC)).toMatchObject({ counted: true, reads: READING_MAX_PARTS + 1 })
  })

  it('lets the parts come out of order, and the join after them, inside the one count', async () => {
    const s = ledger()
    const order = [3, 0, 7, 1, 5, 2, 6, 4]
    const results = []
    for (const index of order) results.push(await s.readOnce(DOC, [index * 10 + 1]))
    expect(reasons(results).every((reason) => reason === 'ok')).toBe(true)
    // The join is the ninth call of the document, and the tenth is refused.
    expect((await s.readOnce(DOC, [])).ok).toBe(true)
    expect(await s.claim(DOC, 'read', [])).toMatchObject({ ok: false, reason: 'document_used_up' })
    expect(s.record(DOC)).toMatchObject({ counted: true, reads: READING_MAX_PARTS + 1 })
  })

  it('gives the attempt of a failed call back, so a part that failed can be sent again', async () => {
    const s = ledger()
    for (let n = 0; n < READING_MAX_PARTS; n += 1) await s.readOnce(DOC, [n + 1])
    // A part that fails: claimed, then released because the model could not answer.
    const failed = await s.claim(DOC, 'read', [99])
    if (!failed.ok) throw new Error('expected the failed part to be claimed')
    await s.doc.releaseDoc(failed.reservation)
    // The attempt is given back, so the same part can be sent again and settled.
    const again = await s.readOnce(DOC, [99])
    expect(again.ok).toBe(true)
    // The reading is complete, and one more attempt does not open it again.
    expect(await s.claim(DOC, 'read', [100])).toMatchObject({ ok: false, reason: 'document_used_up' })
  })

  it('counts a summary and a review of one id as one document, and still caps the reads', async () => {
    const s = ledger()
    const summary = await s.readOnce(DOC, [1])
    const review = await s.readOnce(DOC, [1, 2])
    expect(summary).toMatchObject({ ok: true, countsNew: true })
    expect(review).toMatchObject({ ok: true, countsNew: false })
    expect(s.record(DOC)).toMatchObject({ counted: true, reads: 2 })
  })

  it('refuses two kinds of document that ride on one id past the count of the reading', async () => {
    const s = ledger()
    for (let n = 0; n < READING_MAX_PARTS + 1; n += 1) await s.readOnce(DOC, [n + 1])
    // A different document under the same id looks exactly like this: another read of a finished reading.
    expect(await s.claim(DOC, 'read', [1, 2, 3])).toMatchObject({ ok: false, reason: 'document_used_up' })
  })

  it('refuses a document whose pages, taken together, are more than the plan allows', async () => {
    const s = ledger()
    const many = (from: number, count: number): number[] => Array.from({ length: count }, (_, i) => from + i)
    const first = await s.readOnce(DOC, many(1, 100), limitsWith({ pagesPerDocument: 150 }))
    expect(first.ok).toBe(true)
    // The pages already seen are counted again without cost: a repeat of a part is no new page.
    expect((await s.readOnce(DOC, many(1, 100), limitsWith({ pagesPerDocument: 150 }))).ok).toBe(true)
    // But a hundred and fifty one pages under one id is a second document.
    expect(await s.claim(DOC, 'read', many(101, 51), limitsWith({ pagesPerDocument: 150 })))
      .toMatchObject({ ok: false, reason: 'quota_exceeded' })
    // One more page on another document is still fine.
    expect((await s.readOnce(DOC2, many(1, 150))).ok).toBe(true)
  })

  it('turns away a crowd of calls at the same moment without opening the reading further', async () => {
    const s = ledger()
    // Forty claims at once, as many clients on one id would send them.
    const results: DocClaimResult[] = await Promise.all(Array.from({ length: 40 }, (_, n) => s.claim(DOC, 'read', [n + 1])))
    const granted = results.filter((result) => result.ok).length
    // One at a time inside the object: the open attempts are bounded (the parts and the join, and as many again), the
    // month is charged once, and not one call more is let through.
    expect(granted).toBeGreaterThan(0)
    expect(granted).toBeLessThanOrEqual((READING_MAX_PARTS + 1) * 2)
    expect(await s.claim(DOC, 'read', [])).toMatchObject({ ok: false, reason: 'document_used_up' })
    const record = s.record(DOC) as { counted: boolean; tries: number; open: number }
    expect(record.counted).toBe(true)
    expect(record.tries).toBe(granted)
    expect(record.open).toBe(granted)
  })
})

describe('the follow-ups of one document', () => {
  it('allows fifteen and refuses the sixteenth, and never lets a summary stand in for one', async () => {
    const s = ledger()
    await s.readOnce(DOC, [1])
    const results: DocClaimResult[] = []
    for (let n = 0; n < 20; n += 1) {
      const claimed = await s.claim(DOC, 'followup')
      await s.settle(claimed)
      results.push(claimed)
    }
    expect(results.filter((result) => result.ok)).toHaveLength(15)
    expect(results[15]).toMatchObject({ ok: false, reason: 'follow_up_limit' })
    // A question sent as a summary is a read, and a document may be read its parts and its join and no more: eight
    // more reads complete the reading of this one-part document, and the tenth is refused.
    for (let n = 0; n < READING_MAX_PARTS; n += 1) expect((await s.readOnce(DOC, [1])).ok).toBe(true)
    expect(await s.claim(DOC, 'read', [1])).toMatchObject({ ok: false, reason: 'document_used_up' })
    expect(s.record(DOC)).toMatchObject({ counted: true, followUps: 15, reads: READING_MAX_PARTS + 1 })
  })
})

describe('a record written before this change', () => {
  it('still reads, and a claim on it goes through', async () => {
    const s = ledger()
    s.data.set(`doc:${MONTH}:${ACCOUNT}:${DOC}`, JSON.stringify({ counted: true, open: 0, settled: 1, followUps: 2 }))
    s.data.set(`usage:${MONTH}:${ACCOUNT}`,
      JSON.stringify({ month: MONTH, draftMatterIds: [], summaryReview: 1, ikSpendMicroUsd: 0, openClaims: {} }))
    expect(await s.claim(DOC, 'read', [1])).toMatchObject({ ok: true, countsNew: false })
    expect(s.record(DOC)).toMatchObject({ counted: true, reads: 0, tries: 1, pages: [1] })
  })

  it('refuses a record of the old shape whose counters are damaged rather than reading it as fresh', async () => {
    const s = ledger()
    s.data.set(`doc:${MONTH}:${ACCOUNT}:${DOC}`, JSON.stringify({ counted: true, open: 0, settled: 1, followUps: 2,
      reads: -1 }))
    await expect(s.claim(DOC, 'read', [1])).rejects.toThrow()
  })
})
