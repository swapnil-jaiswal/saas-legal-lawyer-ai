import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Limits, UsageRecord } from '@arzi/core/types'
import type { Env } from './env'
import type { AllowList, ClaimResult, RouterDeps, UsageLedger, VerifyGoogleIdToken } from './signatures'
import { authorize, handleRequest } from './router'

const BASE = 'https://relay.example'
const ORIGIN = 'https://app.example'
const EMAIL = 'advocate@example.com'
const SUB = '1234'
const GOOD_TOKEN = 'good-' + 'token'
const KEYS_DOWN_TOKEN = 'keys-down-' + 'token'
const MATTER_1 = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const MATTER_7 = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'

const limits: Limits = {
  draftsPerMonth: 10,
  summaryReviewPerMonth: 15,
  pagesPerDocument: 40,
  followUpsPerDocument: 10,
  followUpWarnRemaining: 2,
  modelSpendCeilingMicroUsd: 20_000_000,
  ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
}

const env: Env = {
  ARZI_KV: {} as KVNamespace,
  USAGE_LEDGER: {} as DurableObjectNamespace,
  ARZI_PROMPTS: {} as KVNamespace,
  GOOGLE_CLIENT_ID: 'client-1.apps.example',
  ALLOWED_ORIGINS: ORIGIN,
  LIMITS_JSON: JSON.stringify(limits),
  RELEASE_VERSION: '0.1.0-test',
}

const verify: VerifyGoogleIdToken = async (token) => {
  if (token === null) return { ok: false, reason: 'missing' }
  if (token === GOOD_TOKEN) return { ok: true, identity: { email: EMAIL, sub: SUB } }
  if (token === KEYS_DOWN_TOKEN) return { ok: false, reason: 'keys_unavailable' }
  return { ok: false, reason: 'malformed' }
}

function fakeAllowList(allowed = true) {
  const isAllowed = vi.fn(async (_email: string, _sub: string) => allowed)
  return { isAllowed }
}

/** In-memory ledger: one record for every account, and the ceiling kept the way the real one must. */
function fakeLedger(o: { record?: Partial<UsageRecord>; total?: number } = {}) {
  let total = o.total ?? 0
  let n = 0
  const record = (month: string): UsageRecord => ({ month, draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 0, ...o.record })
  const ledger = {
    getUsage: vi.fn(async (_account: string, month: string) => record(month)),
    claim: vi.fn(async (account: string, month: string, need: Parameters<UsageLedger['claim']>[2], l: Limits): Promise<ClaimResult> => {
      const rec = record(month)
      const known = need.kind === 'draft' && rec.draftMatterIds.includes(need.matterId)
      if (need.kind === 'draft' && !known && rec.draftMatterIds.length >= l.draftsPerMonth) {
        return { ok: false, reason: 'quota_exceeded', record: rec }
      }
      if (total + need.maxCostMicroUsd > l.modelSpendCeilingMicroUsd) return { ok: false, reason: 'spend_ceiling_reached', record: rec }
      total += need.maxCostMicroUsd
      n += 1
      return { ok: true, countsNew: !known, record: rec,
        reservation: { id: 'r' + String(n), kind: 'model', account, month, microUsd: need.maxCostMicroUsd } }
    }),
    claimIk: vi.fn(async () => ({ ok: false as const, reason: 'ik_cap_reached' as const, record: record('2030-01') })),
    settle: vi.fn(async () => undefined),
    release: vi.fn(async () => undefined),
    totalSpend: vi.fn(async (_month: string) => total),
  } satisfies UsageLedger
  return ledger
}

/** A ledger whose every call rejects, as when the Durable Object cannot be reached. */
function throwingLedger(): UsageLedger {
  const fail = vi.fn(async () => {
    throw new Error('durable object unreachable')
  })
  return { getUsage: fail, claim: fail, claimIk: fail, settle: fail, release: fail, totalSpend: fail }
}

const deps = (ledger: UsageLedger | null = fakeLedger(), allowList: AllowList = fakeAllowList()): RouterDeps => ({
  verify,
  fetchJwks: async () => [],
  allowList,
  ledger,
  now: () => new Date('2030-01-15T12:00:00Z'),
})

function req(path: string, o: { method?: string; origin?: string; token?: string; body?: string } = {}): Request {
  const headers: Record<string, string> = { Origin: o.origin ?? ORIGIN }
  if (o.token) headers['Authorization'] = 'Bearer ' + o.token
  if (o.body !== undefined) headers['Content-Type'] = 'application/json'
  return new Request(BASE + path, { method: o.method ?? 'GET', headers, body: o.body })
}

async function errorCode(res: Response): Promise<string> {
  return ((await res.json()) as { error: { code: string } }).error.code
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('handleRequest', () => {
  it('health', async () => {
    const res = await handleRequest(req('/v1/health'), env, deps())
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, version: '0.1.0-test' })
    expect(res.headers.get('Content-Type')).toContain('application/json')
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(res.headers.get('Vary')).toContain('Origin')
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN)
  })

  it('preflight', async () => {
    const res = await handleRequest(req('/v1/me', { method: 'OPTIONS' }), env, deps())
    expect(res.status).toBe(204)
    expect(res.headers.get('Access-Control-Allow-Methods')).toBe('GET, POST, OPTIONS')
    expect(res.headers.get('Access-Control-Allow-Headers')).toBe('Authorization, Content-Type')
    expect(res.headers.get('Access-Control-Max-Age')).toBe('600')
  })

  it('preflight bad origin', async () => {
    const res = await handleRequest(req('/v1/me', { method: 'OPTIONS', origin: 'https://evil.example' }), env, deps())
    expect(res.status).toBe(403)
    expect(await errorCode(res)).toBe('origin_not_allowed')
  })

  it('me without token', async () => {
    const res = await handleRequest(req('/v1/me'), env, deps())
    expect(res.status).toBe(401)
    expect(await errorCode(res)).toBe('unauthenticated')
  })

  it('keys unavailable is 503, not 401', async () => {
    const res = await handleRequest(req('/v1/me', { token: KEYS_DOWN_TOKEN }), env, deps())
    expect(res.status).toBe(503)
    expect(await errorCode(res)).toBe('upstream_unavailable')
  })

  it('me not allowed', async () => {
    const res = await handleRequest(req('/v1/me', { token: GOOD_TOKEN }), env, deps(fakeLedger(), fakeAllowList(false)))
    expect(res.status).toBe(403)
    expect(await errorCode(res)).toBe('not_allowed')
  })

  it('me ok', async () => {
    const res = await handleRequest(req('/v1/me', { token: GOOD_TOKEN }), env, deps())
    expect(res.status).toBe(200)
    const body = (await res.json()) as { email: string; month: string; usage: { drafts: { limit: number } }; limits: unknown }
    expect(body.email).toBe(EMAIL)
    expect(body.month).toBe('2030-01')
    expect(body.usage.drafts.limit).toBe(limits.draftsPerMonth)
    expect(body.limits).toEqual({ pagesPerDocument: 40, followUpsPerDocument: 10, followUpWarnRemaining: 2 })
    expect((body as { dictation?: unknown }).dictation).toEqual({ enabled: false, secondsLeftToday: 0 })
  })

  it('me answers whether Indian Kanoon is set up with one boolean, and nothing of the token or a price', async () => {
    const TOKEN = 'ik-' + 'tok-' + 'secret'
    const connected = { ...env, INDIAN_KANOON_API_TOKEN: TOKEN }
    const yes = await handleRequest(req('/v1/me', { token: GOOD_TOKEN }), connected, deps())
    expect(yes.status).toBe(200)
    const yesText = await yes.text()
    expect((JSON.parse(yesText) as { ikConnected: unknown }).ikConnected).toBe(true)
    // The field is a boolean alone: the token never reaches the answer, and no price or amount is added with it.
    expect(yesText).not.toContain(TOKEN)
    expect(Object.keys(JSON.parse(yesText) as object).sort())
      .toEqual(['dictation', 'email', 'ikConnected', 'limits', 'month', 'usage'])

    // No token: not connected, a false and not a missing field.
    const no = await handleRequest(req('/v1/me', { token: GOOD_TOKEN }), env, deps())
    expect((await no.json() as { ikConnected: unknown }).ikConnected).toBe(false)

    // A token with the account's allowance still at 0 is not connected either: the owner sets the allowance, and 0
    // refuses every lookup on its own.
    const zero = { ...connected, LIMITS_JSON: JSON.stringify({ ...limits, ikSpendCapMicroUsdPerAccount: 0 }) }
    const zeroRes = await handleRequest(req('/v1/me', { token: GOOD_TOKEN }), zero, deps())
    expect(zeroRes.status).toBe(200)
    expect((await zeroRes.json() as { ikConnected: unknown }).ikConnected).toBe(false)

    // The owner's amount for all accounts together has to be above 0 as well: a running relay whose LIMITS_JSON does
    // not carry the field yet is not connected, and the account's own cap alone is not enough.
    const { ikSpendCapMicroUsdTotal: _omit, ...withoutTotal } = limits
    const ikConnectedUnder = async (limitsJson: string): Promise<unknown> => {
      const res = await handleRequest(req('/v1/me', { token: GOOD_TOKEN }), { ...connected, LIMITS_JSON: limitsJson }, deps())
      expect(res.status).toBe(200)
      return ((await res.json()) as { ikConnected: unknown }).ikConnected
    }
    expect(await ikConnectedUnder(JSON.stringify(withoutTotal))).toBe(false)
    expect(await ikConnectedUnder(JSON.stringify({ ...limits, ikSpendCapMicroUsdTotal: 0 }))).toBe(false)
    expect(await ikConnectedUnder(JSON.stringify({ ...limits, ikSpendCapMicroUsdPerAccount: 0 }))).toBe(false)
    expect(await ikConnectedUnder(JSON.stringify(limits))).toBe(true)
  })

  it('me reads usage by sub, never by email', async () => {
    const ledger = fakeLedger()
    await handleRequest(req('/v1/me', { token: GOOD_TOKEN }), env, deps(ledger))
    expect(ledger.getUsage).toHaveBeenCalledWith(SUB, '2030-01')
    expect(JSON.stringify(ledger.getUsage.mock.calls)).not.toContain(EMAIL)
    expect(ledger.claim).not.toHaveBeenCalled()
  })

  it('me not allowed touches no ledger', async () => {
    const ledger = fakeLedger()
    await handleRequest(req('/v1/me', { token: GOOD_TOKEN }), env, deps(ledger, fakeAllowList(false)))
    expect(ledger.getUsage).not.toHaveBeenCalled()
  })

  it('the approved-email list is asked with the email and the Google account', async () => {
    const allowList = fakeAllowList()
    await handleRequest(req('/v1/me', { token: GOOD_TOKEN }), env, deps(fakeLedger(), allowList))
    expect(allowList.isAllowed).toHaveBeenCalledTimes(1)
    expect(allowList.isAllowed).toHaveBeenCalledWith(EMAIL, SUB)
  })

  it('null ledger: /v1/me cannot read usage, so 503', async () => {
    const res = await handleRequest(req('/v1/me', { token: GOOD_TOKEN }), env, deps(null))
    expect(res.status).toBe(503)
    expect(await errorCode(res)).toBe('upstream_unavailable')
  })

  it('throwing ledger: /v1/me is 503, health still 200', async () => {
    const res = await handleRequest(req('/v1/me', { token: GOOD_TOKEN }), env, deps(throwingLedger()))
    expect(res.status).toBe(503)
    expect(await errorCode(res)).toBe('upstream_unavailable')
    expect((await handleRequest(req('/v1/health'), env, deps(throwingLedger()))).status).toBe(200)
    expect((await handleRequest(req('/v1/health'), env, deps(null))).status).toBe(200)
  })

  it('unknown route', async () => {
    const res = await handleRequest(req('/v1/nope'), env, deps())
    expect(res.status).toBe(404)
    expect(await errorCode(res)).toBe('not_found')
  })

  it('wrong method', async () => {
    const res = await handleRequest(req('/v1/health', { method: 'POST', body: '{}' }), env, deps())
    expect(res.status).toBe(405)
    expect(await errorCode(res)).toBe('method_not_allowed')
  })

  it('no body logging', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug', 'trace'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => undefined),
    )
    const body = JSON.stringify({ note: 'placeholder request body' })
    const failing = fakeAllowList()
    failing.isAllowed = vi.fn(async (_email: string, _sub: string): Promise<boolean> => {
      throw new Error('allow-list failure')
    })
    await handleRequest(req('/v1/health'), env, deps())
    await handleRequest(req('/v1/health', { method: 'POST', body }), env, deps())
    await handleRequest(req('/v1/me', { method: 'OPTIONS' }), env, deps())
    await handleRequest(req('/v1/me', { method: 'OPTIONS', origin: 'https://evil.example' }), env, deps())
    await handleRequest(req('/v1/me'), env, deps())
    await handleRequest(req('/v1/me', { token: GOOD_TOKEN }), env, deps())
    await handleRequest(req('/v1/me', { token: GOOD_TOKEN }), env, deps(fakeLedger(), fakeAllowList(false)))
    await handleRequest(req('/v1/me', { token: GOOD_TOKEN }), env, deps(fakeLedger(), failing))
    await handleRequest(req('/v1/me', { token: GOOD_TOKEN }), env, deps(throwingLedger()))
    await handleRequest(req('/v1/me', { token: GOOD_TOKEN }), env, deps(null))
    await handleRequest(req('/v1/nope', { method: 'POST', token: GOOD_TOKEN, body }), env, deps())
    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(0)
  })

  it('an unreachable approved-email list is 503, not 500', async () => {
    const allowList = fakeAllowList()
    allowList.isAllowed = vi.fn(async (_email: string, _sub: string): Promise<boolean> => {
      throw new Error('kv exploded: detail-xyz')
    })
    const res = await handleRequest(req('/v1/me', { token: GOOD_TOKEN }), env, deps(fakeLedger(), allowList))
    expect(res.status).toBe(503)
    const body = (await res.json()) as { error: { code: string; message: string } }
    expect(body.error.code).toBe('upstream_unavailable')
    expect(body.error.message).not.toContain('detail-xyz')
    expect(body.error.message).not.toContain('kv exploded')
  })
})

describe('handleRequest: the stage-2 and stage-3 routes on a stage-1 deployment', () => {
  // env above carries no IK token, no model key, no prices and no configs: every paid route is not configured.
  const ikBodies = { search: { query: 'tenancy notice', page: 0 }, meta: { docId: '4521' }, doc: { docId: '4521' },
    fragment: { docId: '4521', query: 'notice' } } as const
  const modelBody = { task: 'extract', matterId: MATTER_1, requestId: 'req-1', maskedText: 'PARTY_1 let the premises.' }

  it('the four lookups and /v1/model answer 503 not_configured before any claim and call nothing', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('{}'))
    const ledger = fakeLedger()
    for (const [op, body] of Object.entries(ikBodies)) {
      const res = await handleRequest(req('/v1/ik/' + op, { method: 'POST', token: GOOD_TOKEN, body: JSON.stringify(body) }), env, deps(ledger))
      expect(res.status).toBe(503)
      expect(await errorCode(res)).toBe('not_configured')
    }
    const res = await handleRequest(req('/v1/model', { method: 'POST', token: GOOD_TOKEN, body: JSON.stringify(modelBody) }), env, deps(ledger))
    expect(res.status).toBe(503)
    expect(await errorCode(res)).toBe('not_configured')
    expect(ledger.claim).not.toHaveBeenCalled()
    expect(ledger.claimIk).not.toHaveBeenCalled()
    expect(ledger.settle).not.toHaveBeenCalled()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('a null or failing ledger on a paid route is 503, never 500', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('{}'))
    for (const ledger of [null, throwingLedger()]) {
      const ik = await handleRequest(req('/v1/ik/search', { method: 'POST', token: GOOD_TOKEN, body: JSON.stringify(ikBodies.search) }), env, deps(ledger))
      expect(ik.status).toBe(503)
      const model = await handleRequest(req('/v1/model', { method: 'POST', token: GOOD_TOKEN, body: JSON.stringify(modelBody) }), env, deps(ledger))
      expect(model.status).toBe(503)
    }
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('GET on a new route is 405, OPTIONS is 204, and an unknown /v1/ik path is 404', async () => {
    for (const path of ['/v1/ik/search', '/v1/ik/meta', '/v1/ik/doc', '/v1/ik/fragment', '/v1/model']) {
      const get = await handleRequest(req(path, { token: GOOD_TOKEN }), env, deps())
      expect(get.status).toBe(405)
      expect(await errorCode(get)).toBe('method_not_allowed')
      expect((await handleRequest(req(path, { method: 'OPTIONS' }), env, deps())).status).toBe(204)
    }
    for (const path of ['/v1/ik/x', '/v1/ik', '/v1/ik/search/1', '/v1/models']) {
      for (const method of ['GET', 'POST']) {
        const res = await handleRequest(req(path, { method, token: GOOD_TOKEN, body: method === 'POST' ? '{}' : undefined }), env, deps())
        expect(res.status).toBe(404)
        expect(await errorCode(res)).toBe('not_found')
      }
    }
  })

  it('a paid route without sign-in is 401 and touches no ledger', async () => {
    const ledger = fakeLedger()
    const res = await handleRequest(req('/v1/ik/search', { method: 'POST', body: JSON.stringify(ikBodies.search) }), env, deps(ledger))
    expect(res.status).toBe(401)
    expect(ledger.getUsage).not.toHaveBeenCalled()
    expect(ledger.claimIk).not.toHaveBeenCalled()
  })
})

describe('authorize', () => {
  const draftNeed = (matterId: string, maxCostMicroUsd = 200_000) =>
    ({ kind: 'draft', matterId, maxCostMicroUsd }) as const
  const FULL = Array.from({ length: limits.draftsPerMonth }, (_, i) => 'm' + String(i + 1))

  it('authorize quota', async () => {
    const ledger = fakeLedger({ record: { draftMatterIds: FULL } })
    const result = await authorize(req('/v1/me', { token: GOOD_TOKEN }), env, deps(ledger), draftNeed(MATTER_7, 0))
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.response.status).toBe(429)
    expect(await errorCode(result.response)).toBe('quota_exceeded')
  })

  it('quota and ceiling are one ledger.claim, by sub, with the parsed limits', async () => {
    const ledger = fakeLedger()
    await authorize(req('/v1/me', { token: GOOD_TOKEN }), env, deps(ledger), draftNeed(MATTER_1))
    expect(ledger.claim).toHaveBeenCalledTimes(1)
    // Parsed limits carry the override settings (factor 4, accounts 25); with the admin off the claim asks for no overrides.
    expect(ledger.claim).toHaveBeenCalledWith(SUB, '2030-01', draftNeed(MATTER_1),
      { ...limits, overrideMaxFactor: 4, overrideAccountsMax: 25, overridesOff: true })
    expect(ledger.settle).not.toHaveBeenCalled()
    expect(ledger.release).not.toHaveBeenCalled()
  })

  it('authorize spend', async () => {
    const ledger = fakeLedger({ total: 19_900_000 })
    const result = await authorize(req('/v1/me', { token: GOOD_TOKEN }), env, deps(ledger), draftNeed(MATTER_1))
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.response.status).toBe(429)
    expect(await errorCode(result.response)).toBe('spend_ceiling_reached')
    expect(await ledger.totalSpend('2030-01')).toBe(19_900_000)
  })

  it('null ledger refuses with 503', async () => {
    for (const need of [draftNeed(MATTER_1, 0), { kind: 'summaryReview', maxCostMicroUsd: 0 } as const, undefined]) {
      const result = await authorize(req('/v1/me', { token: GOOD_TOKEN }), env, deps(null), need)
      expect(result.ok).toBe(false)
      if (result.ok) return
      expect(result.response.status).toBe(503)
      expect(await errorCode(result.response)).toBe('upstream_unavailable')
    }
  })

  it('a ledger that throws gives 503 and never calls a model', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('{}'))
    for (const need of [draftNeed(MATTER_1), { kind: 'summaryReview', maxCostMicroUsd: 1_000 } as const, undefined]) {
      const result = await authorize(req('/v1/me', { token: GOOD_TOKEN }), env, deps(throwingLedger()), need)
      expect(result.ok).toBe(false)
      if (result.ok) return
      expect(result.response.status).toBe(503)
      expect(await errorCode(result.response)).toBe('upstream_unavailable')
    }
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('countsNew and reservation for a new matter', async () => {
    const result = await authorize(req('/v1/me', { token: GOOD_TOKEN }), env, deps(fakeLedger()), draftNeed(MATTER_1))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.countsNew).toBe(true)
    expect(result.account).toBe(SUB)
    expect(result.email).toBe(EMAIL)
    expect(result.reservation).toEqual({ id: 'r1', kind: 'model', account: SUB, month: '2030-01', microUsd: 200_000 })
  })

  it('countsNew false for a matter already counted this month', async () => {
    const ledger = fakeLedger({ record: { draftMatterIds: [MATTER_1] } })
    const result = await authorize(req('/v1/me', { token: GOOD_TOKEN }), env, deps(ledger), draftNeed(MATTER_1))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.countsNew).toBe(false)
    expect(result.reservation).not.toBeNull()
  })

  it('summaryReview needs no matterId', async () => {
    const result = await authorize(req('/v1/me', { token: GOOD_TOKEN }), env, deps(), { kind: 'summaryReview', maxCostMicroUsd: 1_000 })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.countsNew).toBe(true)
  })

  it('no need: nothing counted or reserved, record from getUsage', async () => {
    const ledger = fakeLedger({ record: { summaryReview: 3 } })
    const result = await authorize(req('/v1/me', { token: GOOD_TOKEN }), env, deps(ledger))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.countsNew).toBe(false)
    expect(result.reservation).toBeNull()
    expect(result.record.summaryReview).toBe(3)
    expect(ledger.getUsage).toHaveBeenCalledWith(SUB, '2030-01')
    expect(ledger.claim).not.toHaveBeenCalled()
  })

  it('not allowed: no claim', async () => {
    const ledger = fakeLedger()
    const result = await authorize(req('/v1/me', { token: GOOD_TOKEN }), env, deps(ledger, fakeAllowList(false)), draftNeed(MATTER_1))
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.response.status).toBe(403)
    expect(ledger.claim).not.toHaveBeenCalled()
  })

  it('non-UUID matterId gives 400', async () => {
    for (const matterId of ['m1', 'Invented v. Invented', '', MATTER_1 + 'x']) {
      const ledger = fakeLedger()
      const result = await authorize(req('/v1/me', { token: GOOD_TOKEN }), env, deps(ledger), draftNeed(matterId))
      expect(result.ok).toBe(false)
      if (result.ok) return
      expect(result.response.status).toBe(400)
      expect(await errorCode(result.response)).toBe('bad_request')
      expect(ledger.claim).not.toHaveBeenCalled()
    }
  })

  it('bad estimated cost gives 400 before the ledger', async () => {
    for (const cost of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53]) {
      const ledger = fakeLedger()
      for (const need of [draftNeed(MATTER_1, cost), { kind: 'summaryReview', maxCostMicroUsd: cost } as const]) {
        const result = await authorize(req('/v1/me', { token: GOOD_TOKEN }), env, deps(ledger), need)
        expect(result.ok).toBe(false)
        if (result.ok) return
        expect(result.response.status).toBe(400)
        expect(await errorCode(result.response)).toBe('bad_request')
      }
      expect(ledger.claim).not.toHaveBeenCalled()
    }
  })

  it('keys unavailable is 503 in authorize too', async () => {
    const result = await authorize(req('/v1/me', { token: KEYS_DOWN_TOKEN }), env, deps(), draftNeed(MATTER_1))
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.response.status).toBe(503)
    expect(await errorCode(result.response)).toBe('upstream_unavailable')
  })
})
// /v1/health says the release version and nothing else: no account, no id, no setting of the relay.
describe('health reports the version and nothing else', () => {
  const relayDir = fileURLToPath(new URL('..', import.meta.url))

  it('answers exactly ok and the version, with no setting, id or token in the body or headers', async () => {
    const secretish: Env = { ...env, GOOGLE_CLIENT_ID: 'client-zz-health-check.apps.example', RELEASE_VERSION: '9.8.7-health' }
    const res = await handleRequest(req('/v1/health?matterId=zz-matter-0001&account=zz-account', { token: GOOD_TOKEN }),
      secretish, deps())
    expect(res.status).toBe(200)
    const text = await res.text()
    const body = JSON.parse(text) as Record<string, unknown>
    expect(Object.keys(body).sort()).toEqual(['ok', 'version'])
    expect(body).toEqual({ ok: true, version: '9.8.7-health' })
    const said = text + JSON.stringify([...res.headers.entries()])
    for (const value of [secretish.GOOGLE_CLIENT_ID, secretish.LIMITS_JSON, GOOD_TOKEN, EMAIL, SUB, 'zz-matter-0001', 'zz-account',
      'draftsPerMonth']) {
      expect(said, value).not.toContain(value)
    }
  })

  it('the version the relay is given is the relay package version, the same in both wrangler blocks', () => {
    const pkg = JSON.parse(readFileSync(join(relayDir, 'package.json'), 'utf8')) as { version: string }
    const toml = readFileSync(join(relayDir, 'wrangler.toml'), 'utf8')
    // Each block is read on its own, so a version missing from one of them cannot hide behind the other.
    const blockOf = (header: string): string => {
      const start = toml.indexOf(`\n${header}\n`)
      expect(start, header).toBeGreaterThanOrEqual(0)
      const rest = toml.slice(start + header.length + 2)
      const next = rest.search(/^\[/mu)
      return next === -1 ? rest : rest.slice(0, next)
    }
    for (const header of ['[vars]', '[env.production.vars]']) {
      const found = [...blockOf(header).matchAll(/^RELEASE_VERSION = "([^"]*)"$/gmu)].map((match) => match[1])
      expect(found, header).toEqual([pkg.version])
    }
  })
})
