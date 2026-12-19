// Admin page v1, piece P5: router.ts wiring. The admin paths are mounted; /v1/me adds the account's bonus to its
// usage limits; a paused service refuses a claim with 503 service_paused from authorize.
import { describe, expect, it, vi } from 'vitest'
import type { Limits, UsageRecord } from '@arzi/core/types'
import type { Env } from './env'
import type { AllowList, ClaimResult, RouterDeps, UsageLedger, VerifyGoogleIdToken } from './signatures'
import { authorize, handleRequest } from './router'

// ledgerBonus.effectiveLimits is piece P1's. It is replaced here with the same arithmetic so that the router's own
// work (reading the bonus and applying it to /v1/me) can be tested on its own, before P1 lands.
vi.mock('./ledgerBonus', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./ledgerBonus')>()
  return {
    ...actual,
    effectiveLimits: (limits: Record<string, number>, bonus: { drafts: number; summaryReview: number; ikMicroUsd: number }) => ({
      ...limits,
      draftsPerMonth: (limits.draftsPerMonth ?? 0) + bonus.drafts,
      summaryReviewPerMonth: (limits.summaryReviewPerMonth ?? 0) + bonus.summaryReview,
      ikSpendCapMicroUsdPerAccount: (limits.ikSpendCapMicroUsdPerAccount ?? 0) + bonus.ikMicroUsd,
    }),
  }
})

const BASE = 'https://relay.example'
const ORIGIN = 'https://app.example'
const EMAIL = 'advocate@example.com'
const SUB = '1234'
const GOOD_TOKEN = 'good-' + 'token'
const NOW = new Date('2030-01-15T12:00:00Z')

const limits: Limits = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
}

const env: Env = {
  ARZI_KV: {} as KVNamespace,
  USAGE_LEDGER: {} as DurableObjectNamespace,
  GOOGLE_CLIENT_ID: 'client-1.apps.example',
  ALLOWED_ORIGINS: ORIGIN,
  LIMITS_JSON: JSON.stringify(limits),
  RELEASE_VERSION: '0.1.0-test',
}

const ADMIN_EMAIL = ('admin' + '@' + 'example.com')

/** A KV whose list answers the named keys (prefix matched): enough for the admin-off check. */
function kvWith(keys: string[]): KVNamespace {
  return {
    list: async (options?: { prefix?: string; limit?: number }) => {
      const prefix = options?.prefix ?? ''
      const names = keys.filter((name) => name.startsWith(prefix))
      return { keys: names.map((name) => ({ name })), list_complete: true, cacheStatus: null }
    },
  } as unknown as KVNamespace
}

/** A KV that counts every call: the unauthenticated admin paths must make none (fix AF4, item 2). */
function countingKv(keys: string[]) {
  const calls: string[] = []
  const fake = {
    async get(name: string) { calls.push('get:' + name); return null },
    async put(name: string) { calls.push('put:' + name) },
    async delete(name: string) { calls.push('delete:' + name) },
    async list(options?: { prefix?: string; limit?: number }) {
      calls.push('list:' + (options?.prefix ?? ''))
      const prefix = options?.prefix ?? ''
      const names = keys.filter((name) => name.startsWith(prefix))
      return { keys: names.map((name) => ({ name })), list_complete: true, cacheStatus: null }
    },
  }
  return { kv: fake as unknown as KVNamespace, calls }
}

/** Admin on (fix AF4, Opus N2 / Fable M2): the two secrets alone; the admin: key is checked after a token. */
const ADMIN_ON: Env = {
  ...env,
  ARZI_KV: kvWith(['admin:' + ADMIN_EMAIL]),
  ADMIN_GOOGLE_CLIENT_ID: 'admin-client-1.apps.example',
  ADMIN_NONCE_SECRET: 'fake-secret-1',
}

const verify: VerifyGoogleIdToken = async (token) => {
  if (token === GOOD_TOKEN) return { ok: true, identity: { email: EMAIL, sub: SUB } }
  return { ok: false, reason: 'missing' }
}

function fakeLedger(o: { claim?: UsageLedger['claim']; bonus?: UsageLedger['getBonus'] | null } = {}): UsageLedger {
  const record = (month: string): UsageRecord => ({ month, draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 0 })
  const ledger: UsageLedger = {
    getUsage: vi.fn(async (_account: string, month: string) => record(month)),
    claim: vi.fn(o.claim ?? (async () => ({ ok: false, reason: 'quota_exceeded', record: record('2030-01') })) as UsageLedger['claim']),
    claimIk: vi.fn(async () => ({ ok: false as const, reason: 'ik_cap_reached' as const, record: record('2030-01') })),
    settle: vi.fn(async () => undefined),
    release: vi.fn(async () => undefined),
    totalSpend: vi.fn(async () => 0),
  }
  if (o.bonus !== undefined && o.bonus !== null) ledger.getBonus = vi.fn(o.bonus)
  return ledger
}

const deps = (ledger: UsageLedger | null = fakeLedger()): RouterDeps => ({
  verify,
  fetchJwks: async () => [],
  allowList: { isAllowed: async () => true } satisfies AllowList,
  ledger,
  now: () => NOW,
})

function req(path: string, o: { method?: string; origin?: string | null; token?: string; body?: string } = {}): Request {
  const headers: Record<string, string> = {}
  const origin = o.origin === undefined ? ORIGIN : o.origin
  if (origin !== null) headers['Origin'] = origin
  if (o.token) headers['Authorization'] = 'Bearer ' + o.token
  if (o.body !== undefined || o.method === 'POST') headers['Content-Type'] = 'application/json'
  return new Request(BASE + path, { method: o.method ?? 'GET', headers, body: o.body })
}

async function errorCode(res: Response): Promise<string> {
  return ((await res.json()) as { error: { code: string } }).error.code
}

describe('/v1/me and the bonus', () => {
  it('adds the account bonus to the usage limits, asking the ledger for this account, month and day', async () => {
    const bonus = async (): Promise<{ drafts: number; summaryReview: number; ikMicroUsd: number; dictationSeconds: number }> =>
      ({ drafts: 3, summaryReview: 2, ikMicroUsd: 0, dictationSeconds: 0 })
    const ledger = fakeLedger({ bonus })
    const res = await handleRequest(req('/v1/me', { token: GOOD_TOKEN }), env, deps(ledger))
    expect(res.status).toBe(200)
    const body = (await res.json()) as { usage: { drafts: { limit: number }; summaryReview: { limit: number } } }
    expect(body.usage.drafts.limit).toBe(limits.draftsPerMonth + 3)
    expect(body.usage.summaryReview.limit).toBe(limits.summaryReviewPerMonth + 2)
    expect(ledger.getBonus).toHaveBeenCalledWith(SUB, '2030-01', '2030-01-15')
  })

  it('a getBonus that rejects leaves the limits without a bonus', async () => {
    const ledger = fakeLedger({ bonus: async () => { throw new Error('do down') } })
    const res = await handleRequest(req('/v1/me', { token: GOOD_TOKEN }), env, deps(ledger))
    expect(res.status).toBe(200)
    const body = (await res.json()) as { usage: { drafts: { limit: number } } }
    expect(body.usage.drafts.limit).toBe(limits.draftsPerMonth)
  })

  it('an all-zero bonus leaves the limits as they are', async () => {
    const ledger = fakeLedger({ bonus: async () => ({ drafts: 0, summaryReview: 0, ikMicroUsd: 0, dictationSeconds: 0 }) })
    const res = await handleRequest(req('/v1/me', { token: GOOD_TOKEN }), env, deps(ledger))
    const body = (await res.json()) as { usage: { drafts: { limit: number }; summaryReview: { limit: number } } }
    expect(body.usage.drafts.limit).toBe(limits.draftsPerMonth)
    expect(body.usage.summaryReview.limit).toBe(limits.summaryReviewPerMonth)
  })
})

describe('authorize and a paused service', () => {
  it('a claim refused with service_paused is 503 service_paused, never 429', async () => {
    const record: UsageRecord = { month: '2030-01', draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 0 }
    const ledger = fakeLedger({ claim: async () => ({ ok: false, reason: 'service_paused', record }) as ClaimResult })
    const result = await authorize(req('/v1/me', { token: GOOD_TOKEN }), env, deps(ledger), { kind: 'summaryReview', maxCostMicroUsd: 0 })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.response.status).toBe(503)
    expect(await errorCode(result.response)).toBe('service_paused')
  })
})

describe('the admin paths are mounted in handleRequest', () => {
  it('with admin off (no ADMIN_GOOGLE_CLIENT_ID) a POST is 404 not_found, also from an unlisted origin', async () => {
    const listed = await handleRequest(req('/v1/admin/overview', { method: 'POST', body: '{}' }), env, deps())
    expect(listed.status).toBe(404)
    expect(await errorCode(listed)).toBe('not_found')
    const unlisted = await handleRequest(req('/v1/admin/overview', { method: 'POST', body: '{}', origin: 'https://evil.example' }), env, deps())
    expect(unlisted.status).toBe(404)
    expect(await errorCode(unlisted)).toBe('not_found')
  })

  it('admin off is the two secrets missing: 404 for a POST, /nonce and a preflight (fix AF4, item 2)', async () => {
    for (const off of [{ ...ADMIN_ON, ADMIN_NONCE_SECRET: undefined }, { ...ADMIN_ON, ADMIN_GOOGLE_CLIENT_ID: undefined }]) {
      for (const [path, method, body] of [
        ['/v1/admin/overview', 'POST', '{}'],
        ['/v1/admin/nonce', 'POST', '{}'],
        ['/v1/admin/overview', 'OPTIONS', undefined],
      ] as const) {
        const res = await handleRequest(req(path, { method, body }), off, deps())
        expect(res.status).toBe(404)
        expect(await errorCode(res)).toBe('not_found')
      }
    }
  })

  it('with the two secrets set an empty KV still answers /nonce and preflight; the admin: key is checked after a token (fix AF4, item 2)', async () => {
    const emptyKv: Env = { ...ADMIN_ON, ARZI_KV: kvWith([]) }
    expect((await handleRequest(req('/v1/admin/overview', { method: 'OPTIONS' }), emptyKv, deps())).status).toBe(204)
    expect((await handleRequest(req('/v1/admin/nonce', { method: 'POST', body: '{}' }), emptyKv, deps())).status).toBe(200)
    // No token: still 404, and with a token the missing admin: key is the gate's 404 (routes/admin.test.ts).
    const overview = await handleRequest(req('/v1/admin/overview', { method: 'POST', body: '{}' }), emptyKv, deps())
    expect(overview.status).toBe(404)
    expect(await errorCode(overview)).toBe('not_found')
  })

  it('50 /nonce calls and 50 OPTIONS make zero KV calls (fix AF4, item 2)', async () => {
    const { kv, calls } = countingKv([])
    const on: Env = { ...env, ARZI_KV: kv, ADMIN_GOOGLE_CLIENT_ID: 'admin-client-1.apps.example', ADMIN_NONCE_SECRET: 'fake-secret-1' }
    for (let index = 0; index < 50; index += 1) {
      const nonce = await handleRequest(req('/v1/admin/nonce', { method: 'POST', body: '{}' }), on, deps())
      expect(nonce.status).toBe(200)
      const body = (await nonce.json()) as { nonce: string; expiresAtMs: number }
      expect(body.nonce.split('.').length).toBe(2)
      const preflight = await handleRequest(req('/v1/admin/overview', { method: 'OPTIONS' }), on, deps())
      expect(preflight.status).toBe(204)
    }
    expect(calls).toEqual([])
  })

  it('a GET on an admin path is 404 not_found, not 405, and an unknown sub-path is 404', async () => {
    const get = await handleRequest(req('/v1/admin/overview', { token: GOOD_TOKEN }), ADMIN_ON, deps())
    expect(get.status).toBe(404)
    expect(await errorCode(get)).toBe('not_found')
    const unknown = await handleRequest(req('/v1/admin/nope', { method: 'POST', body: '{}' }), ADMIN_ON, deps())
    expect(unknown.status).toBe(404)
    expect(await errorCode(unknown)).toBe('not_found')
  })

  it('a preflight from a listed origin is 204 when admin is on; from an unlisted one it is 404', async () => {
    const ok = await handleRequest(req('/v1/admin/overview', { method: 'OPTIONS' }), ADMIN_ON, deps())
    expect(ok.status).toBe(204)
    expect(ok.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN)
    const bad = await handleRequest(req('/v1/admin/overview', { method: 'OPTIONS', origin: 'https://evil.example' }), ADMIN_ON, deps())
    expect(bad.status).toBe(404)
  })

  it('sign-out is a mounted admin path: 404 without its token, and not left to the other routes', async () => {
    const res = await handleRequest(req('/v1/admin/sign-out', { method: 'POST', body: '{}' }), ADMIN_ON, deps())
    expect(res.status).toBe(404)
    expect(await errorCode(res)).toBe('not_found')
  })

  it('an advocate route is unchanged when admin is on', async () => {
    const res = await handleRequest(req('/v1/me', { token: GOOD_TOKEN }), ADMIN_ON, deps())
    expect(res.status).toBe(200)
  })

  it('a request that is not an exact admin path is left to the other routes', async () => {
    const res = await handleRequest(req('/v1/admin', { method: 'POST', body: '{}' }), ADMIN_ON, deps())
    expect(res.status).toBe(404)
    expect(await errorCode(res)).toBe('not_found')
  })

  it('any other path under /v1/admin/ is 404 for every method, OPTIONS included, admin on or off (fix AF4, item 4)', async () => {
    for (const path of ['/v1/admin/nope', '/v1/admin/overview/1', '/v1/admin/', '/v1/admin']) {
      for (const method of ['OPTIONS', 'GET', 'POST'] as const) {
        for (const on of [ADMIN_ON, env]) {
          const res = await handleRequest(req(path, { method, body: method === 'POST' ? '{}' : undefined }), on, deps())
          expect(res.status).toBe(404)
          expect(await errorCode(res)).toBe('not_found')
          expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN)
        }
      }
    }
    const unlisted = await handleRequest(req('/v1/admin/nope', { method: 'OPTIONS', origin: 'https://evil.example' }), ADMIN_ON, deps())
    expect(unlisted.status).toBe(404)
    expect(await errorCode(unlisted)).toBe('not_found')
    // A preflight on a path that is not the admin's is unchanged.
    const me = await handleRequest(req('/v1/me', { method: 'OPTIONS' }), ADMIN_ON, deps())
    expect(me.status).toBe(204)
  })
})