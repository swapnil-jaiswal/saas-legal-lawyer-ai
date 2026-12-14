// S2-1: the relay end to end against the mock Indian Kanoon: search, open, read a passage, with the real adapter, the
// real price bound and a ledger with the Durable Object's semantics. Spend is reserved before each call and settled or
// released after it; a cap of 0 refuses everything; concurrent calls cannot pass the cap.
import { describe, expect, it, vi } from 'vitest'
import type { IkOperation } from '@arzi/core/api'
import { ikCost } from '@arzi/core/prices'
import type { Limits, Prices } from '@arzi/core/types'
import type { Env } from '../env'
import type { AuthorizeResult, IkRouteDeps, UsageLedger } from '../signatures'
import { handleIk } from '../routes/ik'
import { createIkApi } from '../upstream/indianKanoon'
import { MOCK_DOCS, MOCK_IK_CONFIG, MOCK_IK_TOKEN, createMemoryLedger, createMockIk } from './ikMock'

const ACCOUNT = 'sub-e2e-0001'
const MONTH = '2026-12'
const prices: Prices = { models: {}, ik: { searchMicroUsd: 100, docMicroUsd: 200, fragmentMicroUsd: 300, metaMicroUsd: 50 } }
const limitsWith = (cap: number): Limits => ({ draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40,
  followUpsPerDocument: 10, followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: cap,
  ikSpendCapMicroUsdTotal: 10_000_000 })
const env = { RELEASE_VERSION: 't' } as unknown as Env

function setup(cap: number, mock = createMockIk(), ledger = createMemoryLedger()) {
  const limits = limitsWith(cap)
  const pending: Promise<unknown>[] = []
  const deps: IkRouteDeps = {
    verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) }, ledger: ledger as UsageLedger,
    now: () => new Date('2026-12-13T00:00:00Z'),
    authorize: vi.fn(async (): Promise<AuthorizeResult> => ({ ok: true, email: 'advocate@example.com', account: ACCOUNT,
      month: MONTH, record: await ledger.getUsage(ACCOUNT, MONTH), limits, countsNew: false, reservation: null })),
    waitUntil: (p) => { pending.push(p) },
    respond: (status, body) => new Response(JSON.stringify(body), { status }),
    ik: createIkApi({ token: MOCK_IK_TOKEN, config: MOCK_IK_CONFIG, fetchImpl: mock.fetch }),
    config: MOCK_IK_CONFIG, prices, ikCost,
  }
  const call = async (op: IkOperation, body: unknown) => {
    const res = await handleIk(new Request(`https://relay.example/v1/ik/${op}`, { method: 'POST',
      headers: { authorization: 'Bearer t', 'content-type': 'application/json' }, body: JSON.stringify(body) }), env, deps, op)
    return { status: res.status, body: (await res.json()) as Record<string, unknown> }
  }
  const spent = async () => (await ledger.getUsage(ACCOUNT, MONTH)).ikSpendMicroUsd
  return { mock, ledger, call, spent, settled: () => Promise.all(pending) }
}

describe('relay and mock Indian Kanoon, end to end', () => {
  it('search, open, read a passage: each call reserved then settled at its bound, with the credit', async () => {
    const s = setup(10_000)
    const search = await s.call('search', { query: 'Quillmere tenancy', page: 0 })
    expect(search.status).toBe(200)
    expect(search.body.attribution).toEqual(MOCK_IK_CONFIG.attribution)
    const doc = await s.call('doc', { docId: MOCK_DOCS.plain })
    expect(doc.status).toBe(200)
    expect(doc.body.text).toBe(s.mock.textOf(MOCK_DOCS.plain))
    const frag = await s.call('fragment', { docId: MOCK_DOCS.plain, query: 'notice' })
    expect(frag.status).toBe(200)
    await s.settled()
    expect(await s.spent()).toBe(ikCost('search', prices.ik) + ikCost('doc', prices.ik) + ikCost('fragment', prices.ik))
    expect(s.ledger.reservationsOpen()).toBe(0)
  })

  it('an empty search is an answer and is settled, never refused', async () => {
    const s = setup(10_000)
    s.mock.set('empty_search')
    const r = await s.call('search', { query: 'nothing', page: 0 })
    expect(r).toMatchObject({ status: 200, body: { hits: [] } })
    await s.settled()
    expect(s.ledger.reservationsOpen()).toBe(0)
  })

  it.each([['status_401'], ['status_403'], ['status_429'], ['status_500'], ['wrong_json'], ['cut_off']] as const)(
    '%s: the advocate gets a fixed refusal, no upstream text, and the money is settled in full (charge unknown)', async (scenario) => {
      const s = setup(10_000)
      s.mock.set(scenario)
      const r = await s.call('doc', { docId: MOCK_DOCS.plain })
      expect(r.status).toBe(502)
      expect(JSON.stringify(r.body)).not.toMatch(/mock|Quillmere|html|token/i)
      await s.settled()
      expect(await s.spent()).toBe(ikCost('doc', prices.ik))
      expect(s.ledger.reservationsOpen()).toBe(0)
    })

  it('a slow service times out with 504 and never leaves a reservation open', async () => {
    const s = setup(10_000, createMockIk({ slowMs: 2000 }))
    s.mock.set('slow')
    const r = await s.call('search', { query: 'x', page: 0 })
    expect(r.status).toBe(504)
    await s.settled()
    expect(s.ledger.reservationsOpen()).toBe(0)
  })

  it('a cap of 0 refuses everything and the mock sees no request', async () => {
    const s = setup(0)
    for (const [op, body] of [['search', { query: 'x', page: 0 }], ['doc', { docId: MOCK_DOCS.plain }],
      ['meta', { docId: MOCK_DOCS.plain }], ['fragment', { docId: MOCK_DOCS.plain, query: 'x' }]] as const) {
      const r = await s.call(op, body)
      expect(r.status).toBe(429)
    }
    expect(s.mock.calls).toEqual([])
    expect(await s.spent()).toBe(0)
  })

  it('twenty concurrent calls never pass the cap', async () => {
    const bound = ikCost('doc', prices.ik)
    const s = setup(bound * 3)
    const results = await Promise.all(Array.from({ length: 20 }, () => s.call('doc', { docId: MOCK_DOCS.plain })))
    await s.settled()
    expect(results.filter((r) => r.status === 200)).toHaveLength(3)
    expect(results.filter((r) => r.status === 429)).toHaveLength(17)
    expect(await s.spent()).toBeLessThanOrEqual(bound * 3)
    expect(s.mock.calls.length).toBe(3)
  })

  it('a Hindi, an unnumbered and a very long judgment pass through whole', async () => {
    const s = setup(10_000)
    for (const id of [MOCK_DOCS.hindi, MOCK_DOCS.unnumbered, MOCK_DOCS.long]) {
      const r = await s.call('doc', { docId: id })
      expect(r.status).toBe(200)
      expect(r.body.text).toBe(s.mock.textOf(id))
    }
  })
})
