// S2-1: attacks on the mock and the memory ledger. The point of this file is the money: a lookup must never be sent
// before its bound is reserved, and every reservation must be settled or released afterwards, once.
import { describe, expect, it, vi } from 'vitest'
import type { IkOperation } from '@arzi/core/api'
import { ikCost } from '@arzi/core/prices'
import type { Limits, Prices } from '@arzi/core/types'
import type { Env } from '../env'
import type { AuthorizeResult, IkRouteDeps, Reservation, UsageLedger } from '../signatures'
import { handleIk } from '../routes/ik'
import { createIkApi } from '../upstream/indianKanoon'
import { MOCK_DOCS, MOCK_IK_CONFIG, MOCK_IK_TOKEN, createMemoryLedger, createMockIk } from './ikMock'
import type { MockIk } from './ikMock'

const ACCOUNT = 'sub-adv-0002'
const MONTH = '2026-12'
const prices: Prices = { models: {}, ik: { searchMicroUsd: 100, docMicroUsd: 200, fragmentMicroUsd: 300, metaMicroUsd: 50 } }
const limitsWith = (cap: number): Limits => ({ draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40,
  followUpsPerDocument: 10, followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: cap,
  ikSpendCapMicroUsdTotal: 10_000_000 })
const env = { RELEASE_VERSION: 't' } as unknown as Env

/** What the relay saw of the ledger while the mock was answering: the open reservations at fetch time. */
function setup(cap: number, mock: MockIk = createMockIk()) {
  const ledger = createMemoryLedger()
  const openAtFetch: number[] = []
  const claims: number[] = []
  const pending: Promise<unknown>[] = []
  const counting: UsageLedger = {
    ...ledger,
    claimIk: (...args: Parameters<UsageLedger['claimIk']>) => { claims.push(1); return ledger.claimIk(...args) },
  }
  const deps: IkRouteDeps = {
    verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) }, ledger: counting,
    now: () => new Date('2026-12-13T00:00:00Z'),
    authorize: vi.fn(async (): Promise<AuthorizeResult> => ({ ok: true, email: 'advocate@example.com', account: ACCOUNT,
      month: MONTH, record: await ledger.getUsage(ACCOUNT, MONTH), limits: limitsWith(cap), countsNew: false, reservation: null })),
    waitUntil: (p) => { pending.push(p) },
    respond: (status, body) => new Response(JSON.stringify(body), { status }),
    ik: createIkApi({ token: MOCK_IK_TOKEN, config: MOCK_IK_CONFIG, fetchImpl: (input, init) => {
      openAtFetch.push(ledger.reservationsOpen())
      return mock.fetch(input, init)
    } }),
    config: MOCK_IK_CONFIG, prices, ikCost,
  }
  const call = async (op: IkOperation, body: unknown) => {
    const res = await handleIk(new Request(`https://relay.example/v1/ik/${op}`, { method: 'POST',
      headers: { authorization: 'Bearer t', 'content-type': 'application/json' }, body: JSON.stringify(body) }), env, deps, op)
    return { status: res.status, body: (await res.json()) as Record<string, unknown> }
  }
  return { mock, ledger, call, openAtFetch, claims, spent: () => ledger.getUsage(ACCOUNT, MONTH).then((r) => r.ikSpendMicroUsd),
    settled: () => Promise.all(pending) }
}

describe('money: reserved before the call, settled or released after it', () => {
  it('the bound is already reserved when the mock is first asked, and nothing is left open', async () => {
    const s = setup(10_000)
    expect((await s.call('search', { query: 'x', page: 0 })).status).toBe(200)
    expect((await s.call('doc', { docId: MOCK_DOCS.plain })).status).toBe(200)
    expect((await s.call('meta', { docId: MOCK_DOCS.plain })).status).toBe(200)
    expect((await s.call('fragment', { docId: MOCK_DOCS.plain, query: 'notice' })).status).toBe(200)
    await s.settled()
    // Exactly one reservation was live at each of the four lookups: reserved first, never a call on credit.
    expect(s.openAtFetch).toEqual([1, 1, 1, 1])
    expect(s.mock.calls).toHaveLength(4)
    expect(s.ledger.reservationsOpen()).toBe(0)
    expect(await s.spent()).toBe(ikCost('search', prices.ik) + ikCost('doc', prices.ik) + ikCost('meta', prices.ik) +
      ikCost('fragment', prices.ik))
  })

  it('a refusal claims nothing and asks the mock nothing', async () => {
    const s = setup(0)
    for (const [op, body] of [['search', { query: 'x', page: 0 }], ['doc', { docId: MOCK_DOCS.plain }],
      ['meta', { docId: MOCK_DOCS.plain }], ['fragment', { docId: MOCK_DOCS.plain, query: 'x' }]] as const) {
      expect((await s.call(op, body)).status).toBe(429)
    }
    expect(s.claims).toHaveLength(4)
    expect(s.openAtFetch).toEqual([])
    expect(s.ledger.reservationsOpen()).toBe(0)
    expect(await s.spent()).toBe(0)
  })

  it('a body that does not parse never reaches the ledger', async () => {
    const s = setup(10_000)
    expect((await s.call('search', { query: '', page: 0 })).status).toBe(400)
    expect((await s.call('doc', { docId: 'not-a-doc-id' })).status).toBe(400)
    expect((await s.call('fragment', { docId: MOCK_DOCS.plain })).status).toBe(400)
    expect(s.claims).toEqual([])
    expect(s.mock.calls).toEqual([])
    expect(s.ledger.reservationsOpen()).toBe(0)
  })

  it('an answer the adapter cannot read is still settled, and the reservation is closed', async () => {
    const s = setup(10_000)
    s.mock.set('wrong_json')
    expect((await s.call('doc', { docId: MOCK_DOCS.plain })).status).toBe(502)
    await s.settled()
    expect(s.ledger.reservationsOpen()).toBe(0)
    expect(await s.spent()).toBe(ikCost('doc', prices.ik))
  })

  it('a reservation handed back with one wrong field changes nothing', async () => {
    const ledger = createMemoryLedger()
    const claim = await ledger.claimIk(ACCOUNT, MONTH, 200, limitsWith(10_000))
    if (!claim.ok) throw new Error('the claim was refused')
    const wrong: Reservation = { ...claim.reservation, microUsd: claim.reservation.microUsd + 1 }
    await ledger.settle(wrong, 200)
    expect((await ledger.getUsage(ACCOUNT, MONTH)).ikSpendMicroUsd).toBe(200)
    expect(ledger.reservationsOpen()).toBe(1)
    await ledger.settle(claim.reservation, 90)
    expect((await ledger.getUsage(ACCOUNT, MONTH)).ikSpendMicroUsd).toBe(90)
    expect(ledger.reservationsOpen()).toBe(0)
  })

  it('settling twice counts once, and a settle after a release gives nothing back', async () => {
    const ledger = createMemoryLedger()
    const first = await ledger.claimIk(ACCOUNT, MONTH, 200, limitsWith(10_000))
    const second = await ledger.claimIk(ACCOUNT, MONTH, 300, limitsWith(10_000))
    if (!first.ok || !second.ok) throw new Error('a claim was refused')
    await ledger.settle(first.reservation, 200)
    await ledger.settle(first.reservation, 200)
    expect((await ledger.getUsage(ACCOUNT, MONTH)).ikSpendMicroUsd).toBe(500)
    await ledger.release(second.reservation)
    expect((await ledger.getUsage(ACCOUNT, MONTH)).ikSpendMicroUsd).toBe(200)
    await ledger.settle(second.reservation, 300)
    expect((await ledger.getUsage(ACCOUNT, MONTH)).ikSpendMicroUsd).toBe(200)
    expect(ledger.reservationsOpen()).toBe(0)
  })

  it('a bad amount rejects and leaves the reservation open and the spend alone', async () => {
    const ledger = createMemoryLedger()
    const claim = await ledger.claimIk(ACCOUNT, MONTH, 200, limitsWith(10_000))
    if (!claim.ok) throw new Error('the claim was refused')
    await expect(ledger.settle(claim.reservation, -1)).rejects.toBeInstanceOf(RangeError)
    await expect(ledger.settle(claim.reservation, 1.5)).rejects.toBeInstanceOf(RangeError)
    expect((await ledger.getUsage(ACCOUNT, MONTH)).ikSpendMicroUsd).toBe(200)
    expect(ledger.reservationsOpen()).toBe(1)
  })

  it('concurrent claims hand out the cap exactly, one at a time', async () => {
    const ledger = createMemoryLedger()
    const results = await Promise.all(Array.from({ length: 40 }, () => ledger.claimIk(ACCOUNT, MONTH, 1, limitsWith(5))))
    expect(results.filter((r) => r.ok)).toHaveLength(5)
    const ids = new Set(results.filter((r) => r.ok).map((r) => r.reservation.id))
    expect(ids.size).toBe(5)
    expect((await ledger.getUsage(ACCOUNT, MONTH)).ikSpendMicroUsd).toBe(5)
    expect(ledger.reservationsOpen()).toBe(5)
  })

  it('an unknown account is an empty month, never a refusal of the wrong shape', async () => {
    const ledger = createMemoryLedger()
    expect(await ledger.getUsage('sub-never-seen', '2027-01')).toEqual({
      month: '2027-01', draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 0,
    })
  })
})

describe('the mock answers as the service would, and keeps nothing it was sent', () => {
  it('refuses a wrong or missing token on every path and stores no body', async () => {
    const mock = createMockIk()
    for (const path of ['/search/', '/docmeta/1001/', '/doc/1001/', '/docfragment/1001/']) {
      const res = await mock.fetch(MOCK_IK_CONFIG.baseUrl + path, { method: 'POST',
        headers: { authorization: 'Token wrong', 'content-type': 'application/x-www-form-urlencoded' },
        body: 'formInput=Quillmere' })
      expect(res.status).toBe(401)
    }
    expect(mock.calls).toHaveLength(4)
    for (const call of mock.calls) {
      expect(call.authorised).toBe(false)
      // The shape of a recorded call is the whole record: no body, no field, no query ever joins it.
      expect(Object.keys(call).sort()).toEqual(['authorised', 'method', 'path'])
    }
  })

  it('cannot reach a document path without a token', async () => {
    const mock = createMockIk()
    const res = await mock.fetch(MOCK_IK_CONFIG.baseUrl + '/doc/1001/', { method: 'POST' })
    expect(res.status).toBe(401)
    const text = await res.text()
    expect(text).not.toMatch(/<script|<html|Quillmere/i)
  })

  it('slow lets go the moment the caller aborts, so no timer outlives the call', async () => {
    const mock = createMockIk({ slowMs: 5000 })
    mock.set('slow')
    const controller = new AbortController()
    const started = Date.now()
    const pending = mock.fetch(MOCK_IK_CONFIG.baseUrl + '/search/', { method: 'POST',
      headers: { authorization: 'Token ' + MOCK_IK_TOKEN }, signal: controller.signal })
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(Date.now() - started).toBeLessThan(500)
  })

  it('a slow answer that is never aborted still arrives, so the case is not silently a failure', async () => {
    const mock = createMockIk({ slowMs: 20 })
    mock.set('slow')
    const res = await mock.fetch(MOCK_IK_CONFIG.baseUrl + '/search/', { method: 'POST',
      headers: { authorization: 'Token ' + MOCK_IK_TOKEN } })
    expect(res.status).toBe(200)
  })

  it('cut_off is a 200 whose JSON really stops halfway and wrong_json is really valid JSON of the wrong shape', async () => {
    const cut = createMockIk()
    cut.set('cut_off')
    const cutRes = await cut.fetch(MOCK_IK_CONFIG.baseUrl + '/doc/1001/', { method: 'POST',
      headers: { authorization: 'Token ' + MOCK_IK_TOKEN } })
    expect(cutRes.status).toBe(200)
    const cutText = await cutRes.text()
    expect(cutText.length).toBeGreaterThan(0)
    expect(() => JSON.parse(cutText)).toThrow()

    const wrong = createMockIk()
    wrong.set('wrong_json')
    const wrongRes = await wrong.fetch(MOCK_IK_CONFIG.baseUrl + '/search/', { method: 'POST',
      headers: { authorization: 'Token ' + MOCK_IK_TOKEN } })
    expect(wrongRes.status).toBe(200)
    const parsed = JSON.parse(await wrongRes.text()) as Record<string, unknown>
    expect(Array.isArray(parsed.docs)).toBe(false)
  })

  it('an unknown document id is a 404, and no scripted page is echoed for it', async () => {
    const mock = createMockIk()
    const res = await mock.fetch(MOCK_IK_CONFIG.baseUrl + '/doc/999999/', { method: 'POST',
      headers: { authorization: 'Token ' + MOCK_IK_TOKEN } })
    expect(res.status).toBe(404)
    expect(await res.text()).not.toMatch(/<script|Quillmere/i)
  })

  it('the long document is over 400000 characters and is not the same literal twice', () => {
    const mock = createMockIk()
    const first = mock.textOf(MOCK_DOCS.long)
    expect(first.length).toBeGreaterThan(400000)
    // Built at call time from a loop: a second read produces the same text, not a stored string object.
    expect(mock.textOf(MOCK_DOCS.long)).toBe(first)
    expect(() => mock.textOf('424242')).toThrow(RangeError)
  })

  it('a query with no matching paragraph yields no made up passage', async () => {
    const mock = createMockIk()
    const res = await mock.fetch(MOCK_IK_CONFIG.baseUrl + '/docfragment/1001/', { method: 'POST',
      headers: { authorization: 'Token ' + MOCK_IK_TOKEN, 'content-type': 'application/x-www-form-urlencoded' },
      body: 'formInput=nonexistentphrase' })
    expect(res.status).toBe(200)
    const body = (await res.json()) as { headline: string[] }
    expect(body.headline).toEqual([])
  })
})
