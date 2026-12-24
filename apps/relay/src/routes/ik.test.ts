// Expects ./ik to export handleIk: HandleIk (POST /v1/ik/{search,meta,doc,fragment}).
import { describe, expect, it, vi } from 'vitest'
import { MAX_IK_QUERY_CHARS } from '@arzi/core/api'
import type { IkOperation } from '@arzi/core/api'
import type { Limits, Prices, UsageRecord } from '@arzi/core/types'
import type { Env } from '../env'
import type { AuthorizeResult, HandleIk, IkApi, IkClaimResult, IkConfig, IkRouteDeps, IkUpstream, UsageLedger } from '../signatures'
import { handleIk as impl } from './ik'
import { isNotTallied } from '../admin/tally'

const handleIk: HandleIk = impl

const QUERY = 'Quillfeather eviction notice'
const LEAK = 'UPSTREAM-' + 'TEXT-Zorvan'
const ACCOUNT = 'sub-1'
const MONTH = '2026-12'
const limits: Limits = { draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000 }
const prices: Prices = { models: {}, ik: { searchMicroUsd: 11, docMicroUsd: 22, fragmentMicroUsd: 33, metaMicroUsd: 44 } }
const config: IkConfig = { baseUrl: 'https://ik.example', timeoutMs: 2000,
  paths: { search: '/s/', meta: '/m/{docId}/', doc: '/d/{docId}/', fragment: '/f/{docId}/' },
  attribution: { text: 'Source: IK', url: 'https://ik.example/' }, terms: { approved: true, allowModelTransfer: false, allowSessionCache: true } }
const env = { ARZI_KV: { put: vi.fn() }, USAGE_LEDGER: {}, GOOGLE_CLIENT_ID: 'c', ALLOWED_ORIGINS: 'https://app.example',
  LIMITS_JSON: JSON.stringify(limits), RELEASE_VERSION: 't', INDIAN_KANOON_API_TOKEN: 'ik-' + 'tok' } as unknown as Env
const record = (): UsageRecord => ({ month: MONTH, draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 0 })
const meta = { docId: '4521', title: 'Mirel Tandakar v. Board', court: 'Allahabad High Court', date: null, citations: [] }
const bodies: Record<IkOperation, unknown> = { search: { query: QUERY, page: 0 }, meta: { docId: '4521' }, doc: { docId: '4521' },
  fragment: { docId: '4521', query: QUERY } }
const PRICE: Record<IkOperation, number> = { search: 11, meta: 44, doc: 22, fragment: 33 }

function fakeIk(r?: IkUpstream<unknown>): IkApi & Record<string, ReturnType<typeof vi.fn>> {
  return {
    search: vi.fn(async () => r ?? { kind: 'found', value: [{ docId: '4521', title: 't', court: 'c', date: null, citation: null, snippet: 's' }] }),
    meta: vi.fn(async () => r ?? { kind: 'found', value: meta }),
    doc: vi.fn(async () => r ?? { kind: 'found', value: { meta, text: 'First\n\nSecond' } }),
    fragment: vi.fn(async () => r ?? { kind: 'found', value: ['frag one'] }),
  } as unknown as IkApi & Record<string, ReturnType<typeof vi.fn>>
}

function setup(o: { upstream?: IkUpstream<unknown>; claim?: IkClaimResult | Error; settle?: () => Promise<void>; deps?: Partial<IkRouteDeps>; auth?: AuthorizeResult } = {}) {
  const claimIk = vi.fn(async (account: string, month: string, microUsd: number): Promise<IkClaimResult> => {
    if (o.claim instanceof Error) throw o.claim
    return o.claim ?? { ok: true, record: record(), reservation: { id: 'ik-1', kind: 'ik', account, month, microUsd } }
  })
  const ledger = { getUsage: vi.fn(async () => record()), claim: vi.fn(), claimIk, settle: vi.fn(o.settle ?? (async () => undefined)),
    release: vi.fn(async () => undefined), totalSpend: vi.fn(async () => 0) }
  const ik = fakeIk(o.upstream)
  const authorize = vi.fn(async (..._a: Parameters<IkRouteDeps['authorize']>): Promise<AuthorizeResult> => o.auth ?? { ok: true,
    email: 'advocate@example.com', account: ACCOUNT, month: MONTH, record: record(), limits, countsNew: false, reservation: null })
  const deps: IkRouteDeps = {
    verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) }, ledger: ledger as unknown as UsageLedger,
    now: () => new Date('2026-12-13T00:00:00Z'), authorize, waitUntil: vi.fn(),
    respond: vi.fn((status: number, body: unknown) => new Response(JSON.stringify(body), { status })),
    ik, config, prices, ikCost: vi.fn((op: IkOperation) => PRICE[op]), ...o.deps,
  }
  return { deps, ledger, ik, authorize }
}
const req = (op: IkOperation, body: unknown, method = 'POST') => new Request(`https://relay.example/v1/ik/${op}`, { method,
  headers: { authorization: 'Bearer t', 'content-type': 'application/json' }, body: method === 'GET' ? undefined : JSON.stringify(body) })
const run = async (s: ReturnType<typeof setup>, op: IkOperation = 'search', body: unknown = bodies[op], method = 'POST') => {
  const res = await handleIk(req(op, body, method), env, s.deps, op)
  const text = await res.text()
  expect(text).not.toContain(LEAK)
  if (res.status !== 200) expect(text).not.toContain('Quillfeather')
  return { status: res.status, json: JSON.parse(text) as Record<string, unknown> & { error?: { code: string } } }
}
const nothingSpent = (s: ReturnType<typeof setup>) => {
  expect(s.ledger.claimIk).not.toHaveBeenCalled()
  for (const f of Object.values(s.ik)) expect(f).not.toHaveBeenCalled()
}

describe('handleIk: refusals before any lookup', () => {
  it('GET is 405', async () => { const s = setup(); expect((await run(s, 'search', undefined, 'GET')).status).toBe(405); nothingSpent(s) })

  it('a body over 8 KB is 413 payload_too_large before the ledger', async () => {
    const s = setup()
    const r = await run(s, 'search', { query: 'q'.repeat(9_000), page: 0 })
    expect(r.status).toBe(413)
    expect(r.json.error?.code).toBe('payload_too_large')
    nothingSpent(s)
  })

  it('stops a chunked body as soon as it passes the limit and does not wait for a cancel that never ends', async () => {
    const s = setup()
    let pulled = 0
    const chunk = new Uint8Array(1024).fill(0x41)
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += chunk.byteLength
        controller.enqueue(chunk)
      },
      cancel() {
        return new Promise<void>(() => undefined)
      },
    })
    const request = new Request('https://relay.example/v1/ik/search', {
      method: 'POST',
      headers: { authorization: 'Bearer t', 'content-type': 'application/json' },
      body,
      duplex: 'half',
    } as RequestInit)
    const answer = await Promise.race([
      handleIk(request, env, s.deps, 'search'),
      new Promise<'held'>((resolve) => {
        setTimeout(() => resolve('held'), 100)
      }),
    ])
    expect(answer).not.toBe('held')
    expect(answer instanceof Response && answer.status).toBe(413)
    expect(pulled).toBeLessThan(30_000)
    nothingSpent(s)
  })

  it.each([
    ['search', { query: 'x'.repeat(MAX_IK_QUERY_CHARS + 1), page: 0 }], ['search', { query: '', page: 0 }], ['search', { query: QUERY, page: -1 }],
    ['search', { query: QUERY, page: 1.5 }], ['meta', { docId: 'abc' }], ['doc', { docId: '12/../3' }], ['doc', { docId: 4521 }],
    ['fragment', { docId: '4521', query: 'x'.repeat(MAX_IK_QUERY_CHARS + 1) }], ['fragment', { docId: 'Zorvan', query: QUERY }],
  ] as [IkOperation, unknown][])('%s %j is 400 before the ledger', async (op, body) => {
    const s = setup(); const r = await run(s, op, body)
    expect(r.status).toBe(400); expect(r.json.error?.code).toBe('bad_request'); nothingSpent(s)
  })

  it('accepts a query of exactly the limit', async () => {
    const s = setup(); expect((await run(s, 'search', { query: 'q'.repeat(MAX_IK_QUERY_CHARS), page: 2 })).status).toBe(200)
    expect(s.ik.search).toHaveBeenCalledWith('q'.repeat(MAX_IK_QUERY_CHARS), 2)
  })

  it('signs in without a need and returns its refusal unchanged', async () => {
    const refusal = new Response('{"error":{"code":"not_allowed","message":"m"}}', { status: 403 })
    const s = setup({ auth: { ok: false, response: refusal } })
    expect(await handleIk(req('doc', bodies.doc), env, s.deps, 'doc')).toBe(refusal)
    expect(s.authorize.mock.calls[0]?.[3]).toBeUndefined(); nothingSpent(s)
  })

  it.each([['config', { config: null }], ['api', { ik: null }], ['prices', { prices: null }],
    ['unapproved terms', { config: { ...config, terms: { ...config.terms, approved: false } } }],
    ['price bound', { ikCost: vi.fn(() => { throw new Error('no price') }) }]] as [string, Partial<IkRouteDeps>][])(
    'missing %s is 503 not_configured with no claim', async (_n, deps) => {
      const s = setup({ deps }); const r = await run(s, 'doc')
      expect(r.status).toBe(503); expect(r.json.error?.code).toBe('not_configured')
      expect(s.ledger.claimIk).not.toHaveBeenCalled()
    })

  it('cap refusal is 429 ik_cap_reached and no upstream call', async () => {
    const s = setup({ claim: { ok: false, reason: 'ik_cap_reached', record: record() } }); const r = await run(s, 'doc')
    expect(r.status).toBe(429); expect(r.json.error?.code).toBe('ik_cap_reached'); expect(s.ik.doc).not.toHaveBeenCalled()
  })

  // A price of 0 with the cap above 0 would charge nothing for every lookup: the cap could never be reached. That is a
  // configuration slip, so the route refuses it as not_configured before any claim, like the other missing values.
  it('a lookup price of 0 with a cap above 0 is 503 not_configured and claims nothing', async () => {
    const s = setup({ deps: { ikCost: vi.fn(() => 0) } }); const r = await run(s, 'doc')
    expect(r.status).toBe(503); expect(r.json.error?.code).toBe('not_configured')
    expect(s.ledger.claimIk).not.toHaveBeenCalled(); expect(s.ik.doc).not.toHaveBeenCalled(); expect(s.deps.waitUntil).not.toHaveBeenCalled()
  })

  it('a lookup price of 0 with the cap at 0 is left to the ledger, not refused as a price error', async () => {
    const off = { ...limits, ikSpendCapMicroUsdPerAccount: 0, ikSpendCapMicroUsdTotal: 0 }
    const s = setup({ deps: { ikCost: vi.fn(() => 0) }, auth: { ok: true, email: 'advocate@example.com', account: ACCOUNT,
      month: MONTH, record: record(), limits: off, countsNew: false, reservation: null } })
    const r = await run(s, 'doc')
    // Cap 0 refuses every lookup inside claimIk (the real ledger answers 429 ik_cap_reached); the price rule is for a
    // cap above 0 only, so here the claim is made.
    expect(r.status).not.toBe(503); expect(s.ledger.claimIk).toHaveBeenCalledWith(ACCOUNT, MONTH, 0, off)
  })

  it('a null ledger is 503 upstream_unavailable, a rejected claimIk is 502 upstream_error, and no upstream call', async () => {
    const t = setup(); t.deps.ledger = null
    const r1 = await run(t, 'meta')
    expect(r1.status).toBe(503); expect(r1.json.error?.code).toBe('upstream_unavailable'); expect(t.ik.meta).not.toHaveBeenCalled()
    // Decision: a lost claim answer may have counted the bound, so it cannot promise nothing counted.
    const s = setup({ claim: new Error('down') }); const r2 = await run(s, 'meta')
    expect(r2.status).toBe(502); expect(r2.json.error?.code).toBe('upstream_error'); expect(s.ik.meta).not.toHaveBeenCalled()
    // The ledger claim failed, so the answer adds no tally request to the ledger.
    expect(isNotTallied(await handleIk(req('meta', bodies.meta), env, s.deps, 'meta'))).toBe(true)
  })
})

describe('handleIk: lookup and settlement', () => {
  it.each(['search', 'meta', 'doc', 'fragment'] as IkOperation[])('%s claims once at the price bound, then settles it in full', async (op) => {
    const s = setup(); const r = await run(s, op)
    expect(r.status).toBe(200)
    expect(s.deps.ikCost).toHaveBeenCalledWith(op, prices.ik)
    expect(s.ledger.claimIk).toHaveBeenCalledTimes(1)
    expect(s.ledger.claimIk).toHaveBeenCalledWith(ACCOUNT, MONTH, PRICE[op], limits)
    expect(s.ledger.settle).toHaveBeenCalledWith({ id: 'ik-1', kind: 'ik', account: ACCOUNT, month: MONTH, microUsd: PRICE[op] }, PRICE[op])
    expect(r.json).toMatchObject({ attribution: config.attribution, costMicroUsd: PRICE[op], permissions: { allowModelTransfer: false, allowSessionCache: true } })
    expect(JSON.stringify(s.ledger.claimIk.mock.calls)).not.toContain('Quillfeather')
    expect(s.deps.waitUntil).toHaveBeenCalledTimes(1)
  })

  it('passes the validated values to the api', async () => {
    const s = setup(); await run(s, 'fragment'); await run(s, 'search', { query: QUERY, page: 3 })
    expect(s.ik.fragment).toHaveBeenCalledWith('4521', QUERY); expect(s.ik.search).toHaveBeenCalledWith(QUERY, 3)
  })

  it('answers the mapped values', async () => {
    expect((await run(setup(), 'doc')).json).toMatchObject({ found: true, meta, text: 'First\n\nSecond' })
    expect((await run(setup(), 'fragment')).json).toMatchObject({ found: true, fragments: ['frag one'] })
    expect((await run(setup(), 'search')).json.hits).toHaveLength(1)
  })

  it('a free definite miss is 200 found:false and settles at zero', async () => {
    const s = setup({ upstream: { kind: 'not_found', charged: false } }); const r = await run(s, 'doc')
    expect(r.status).toBe(200); expect(r.json).toMatchObject({ found: false, attribution: config.attribution })
    expect(s.ledger.settle).toHaveBeenCalledWith(expect.objectContaining({ id: 'ik-1' }), 0)
  })

  it('a search miss is 200 with empty hits', async () => {
    const r = await run(setup({ upstream: { kind: 'not_found', charged: false } }), 'search')
    expect(r.status).toBe(200); expect(r.json.hits).toEqual([])
  })

  it.each([true, 'unknown'] as const)('a miss with charged %s settles in full', async (charged) => {
    const s = setup({ upstream: { kind: 'not_found', charged } }); await run(s, 'meta')
    expect(s.ledger.settle).toHaveBeenCalledWith(expect.anything(), PRICE.meta)
  })

  it.each(['http_error', 'network', 'bad_response', 'timeout'] as const)('failed %s is an upstream error, never found:false, settled in full', async (reason) => {
    const s = setup({ upstream: { kind: 'failed', reason, charged: 'unknown' } }); const r = await run(s, 'doc')
    expect([502, 504]).toContain(r.status)
    expect(r.json.found).toBeUndefined()
    expect(s.ledger.settle).toHaveBeenCalledWith(expect.anything(), PRICE.doc); expect(s.ledger.release).not.toHaveBeenCalled()
  })

  it('a failure known to be free settles at zero', async () => {
    const s = setup({ upstream: { kind: 'failed', reason: 'http_error', charged: false } }); await run(s, 'doc')
    expect(s.ledger.settle).toHaveBeenCalledWith(expect.anything(), 0)
  })

  it('a rejected settle still returns the result', async () => {
    const s = setup({ settle: async () => { throw new Error('down') } }); const r = await run(s, 'doc')
    expect(r.status).toBe(200); expect(r.json.text).toBe('First\n\nSecond')
    await vi.mocked(s.deps.waitUntil).mock.calls[0]?.[0]   // must not reject
  })

  it('writes nothing to KV', async () => {
    await run(setup(), 'search'); expect(vi.mocked(env.ARZI_KV.put)).not.toHaveBeenCalled()
  })

  // The lookup and its settlement are one bounded promise, registered with waitUntil BEFORE it is awaited, so a client
  // that goes away cannot stop the settlement (Cloudflare may cancel outstanding work on disconnect).
  it('registers the paid operation with waitUntil before the lookup finishes', async () => {
    let open = (): void => undefined
    const gate = new Promise<void>((r) => { open = r })
    const ik = fakeIk()
    ik.doc = vi.fn(async (): Promise<IkUpstream<{ meta: typeof meta; text: string }>> =>
      { await gate; return { kind: 'found', value: { meta, text: 'First' } } })
    const s = setup({ deps: { ik } })
    const answered = handleIk(req('doc', bodies.doc), env, s.deps, 'doc')
    await vi.waitFor(() => expect(ik.doc).toHaveBeenCalled())
    expect(s.deps.waitUntil).toHaveBeenCalledTimes(1)   // registered while the lookup is still in flight
    expect(s.ledger.settle).not.toHaveBeenCalled()
    open()
    expect((await answered).status).toBe(200)
    expect(s.deps.waitUntil).toHaveBeenCalledTimes(1)   // exactly one registration on the whole path
    expect(s.ledger.settle).toHaveBeenCalledTimes(1)
  })
})
