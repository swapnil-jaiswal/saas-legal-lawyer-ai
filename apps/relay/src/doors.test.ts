/**
 * Doors of the relay: every route answers the same six questions. No sign-in (401), a foreign origin
 * (403 or the admin 404), a body too large (413), a wrong content type (400 bad_request), damaged JSON
 * (400 bad_request) and a second account asking for the first account's data (only its own record).
 *
 * The whole path is the real router (handleRequest). Only the outside world is stubbed: Google tokens,
 * the approved-email list and the usage ledger. Made-up names, numbers and data only.
 */
import { describe, expect, it, vi } from 'vitest'
import { MAX_MODEL_BODY_BYTES } from '@arzi/core/api'
import type { Limits, UsageRecord } from '@arzi/core/types'
import type { Env } from './env'
import type { RouterDeps, UsageLedger, VerifyGoogleIdToken } from './signatures'
import { handleRequest } from './router'
import { MAX_IK_BODY_BYTES } from './routes/ik'
import { MAX_MORE_REQUEST_BYTES } from './routes/requestMore'

const BASE = 'https://relay.example'
const APP = 'https://app.example'
const EVIL = 'https://evil.example'
const EMAIL = 'advocate@example.com'
const SUB_A = 'sub-0001'
const SUB_B = 'sub-0002'
const TOKEN_A = 'token-a'
const TOKEN_B = 'token-b'
const MATTER = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const MONTH = '2030-01'

const limits: Limits = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
}

const env = (over: Partial<Env> = {}): Env => ({
  ARZI_KV: {} as KVNamespace,
  ARZI_PROMPTS: {} as KVNamespace,
  GOOGLE_CLIENT_ID: 'client-1.apps.example',
  ALLOWED_ORIGINS: APP,
  LIMITS_JSON: JSON.stringify(limits),
  RELEASE_VERSION: '0.0.0-test',
  ...over,
} as unknown as Env)

const verify: VerifyGoogleIdToken = async (token) => {
  if (token === TOKEN_A) return { ok: true, identity: { email: EMAIL, sub: SUB_A } }
  if (token === TOKEN_B) return { ok: true, identity: { email: EMAIL, sub: SUB_B } }
  return { ok: false, reason: 'missing' }
}

/** One record per account: account A has one draft and one review used, account B nothing. */
function fakeLedger() {
  const record = (month: string, account: string): UsageRecord => ({
    month, draftMatterIds: account === SUB_A ? [MATTER] : [], summaryReview: account === SUB_A ? 1 : 0,
    ikSpendMicroUsd: 0,
  })
  const getUsage = vi.fn(async (account: string, month: string) => record(month, account))
  const refuse = async () => { throw new Error('not used by this test') }
  const ledger = {
    getUsage, claim: refuse, claimIk: refuse, settle: async () => undefined, release: async () => undefined,
    totalSpend: async () => 0,
  } satisfies UsageLedger
  return ledger
}

const deps = (ledger: UsageLedger | null = fakeLedger()): RouterDeps => ({
  verify,
  fetchJwks: async () => [],
  allowList: { isAllowed: async () => true },
  ledger,
  now: () => new Date('2030-01-15T12:00:00Z'),
})

/** A valid body for every POST route, so a refusal is the door and never the shape. */
const BODIES: Record<string, unknown> = {
  '/v1/me/request-more': { limit: null, note: '' },
  '/v1/model': { task: 'extract', matterId: MATTER, requestId: 'req-1', maskedText: 'PARTY_1 let the premises.' },
  '/v1/reading': { task: 'reading_summary', docId: MATTER, requestId: 'r1', part: { index: 0, count: 1 },
    pages: [{ ref: 'page', n: 1, text: 'PARTY_1 let the premises.' }] },
  '/v1/reading/estimate': { pages: 1, purpose: 'summary' },
  '/v1/dictate': { audio: 'AAAA', mime: 'audio/webm', language: 'en', durationMs: 1000 },
  '/v1/ik/search': { query: 'notice', page: 0 },
  '/v1/ik/meta': { docId: '1' },
  '/v1/ik/doc': { docId: '1' },
  '/v1/ik/fragment': { docId: '1', query: 'notice' },
  '/v1/auth/code': { code: 'code-1', codeVerifier: 'a'.repeat(43), drive: false, browser: 'browser-origin-check-01' },
  '/v1/auth/renew': { sub: SUB_A, renewKey: 'a'.repeat(43) },
  '/v1/auth/signout': { sub: SUB_A, renewKey: 'a'.repeat(43) },
  '/v1/auth/disconnect': { driveToken: null },
}

/** Bearer routes whose sign-in refusal is answered here (disconnect is proved in auth.wiring.test.ts). */
const BEARER_POST = ['/v1/me/request-more', '/v1/model', '/v1/reading', '/v1/reading/estimate', '/v1/dictate',
  '/v1/ik/search', '/v1/ik/meta', '/v1/ik/doc', '/v1/ik/fragment']
/** POST routes that take a code or a renew key instead of a bearer token. */
const KEY_POST = ['/v1/auth/code', '/v1/auth/renew', '/v1/auth/signout']
const ALL_POST = [...BEARER_POST, ...KEY_POST, '/v1/auth/disconnect']
const ALL_PATHS = ['/v1/health', '/v1/me', ...ALL_POST, '/v1/auth/config']

interface Ask {
  method?: string; origin?: string | null; token?: string | null; contentType?: string | null; body?: string
  rawBody?: Uint8Array
}

function ask(path: string, o: Ask = {}): Request {
  const headers: Record<string, string> = {}
  if (o.origin !== null) headers['Origin'] = o.origin ?? APP
  if (o.token) headers['Authorization'] = 'Bearer ' + o.token
  // contentType null leaves the header out; the body is then bytes, because a string body adds text/plain.
  if (o.contentType !== undefined && o.contentType !== null) headers['Content-Type'] = o.contentType
  else if (o.contentType === undefined && o.body !== undefined && o.method !== 'GET') headers['Content-Type'] = 'application/json'
  const method = o.method ?? (o.body !== undefined || o.rawBody !== undefined ? 'POST' : 'GET')
  const body = o.rawBody ?? (o.body !== undefined && method !== 'GET' ? o.body : undefined)
  return new Request(BASE + path, { method, headers, ...(body !== undefined ? { body } : {}) })
}

async function codeOf(res: Response): Promise<string | null> {
  try {
    return ((await res.json()) as { error?: { code?: string } }).error?.code ?? null
  } catch {
    return null
  }
}

describe('no sign-in: every bearer route answers 401 without a token', () => {
  it('answers 401 unauthenticated, with the grant of a listed origin, and touches no ledger', async () => {
    const ledger = fakeLedger()
    for (const path of ['/v1/me', ...BEARER_POST]) {
      const body = path === '/v1/me' ? undefined : JSON.stringify(BODIES[path])
      const res = await handleRequest(ask(path, { token: null, body }), env(), deps(ledger))
      expect(res.status, path).toBe(401)
      expect(await codeOf(res.clone()), path).toBe('unauthenticated')
      expect(res.headers.get('access-control-allow-origin'), path).toBe(APP)
    }
    expect(ledger.getUsage).not.toHaveBeenCalled()
  })
})

describe('a foreign origin: every route refuses it before anything runs', () => {
  it('answers 403 origin_not_allowed with no grant, for GET and POST, for every non-admin route', async () => {
    for (const origin of [EVIL, 'null', 'http://app.example']) {
      for (const path of ALL_PATHS) {
        const body = BODIES[path] === undefined ? undefined : JSON.stringify(BODIES[path])
        const res = await handleRequest(ask(path, { origin, token: TOKEN_A, body }), env(), deps())
        expect(res.status, path).toBe(403)
        expect(await codeOf(res.clone()), path).toBe('origin_not_allowed')
        expect(res.headers.get('access-control-allow-origin'), path).toBeNull()
      }
    }
  })

  it('answers 403 to a preflight from a foreign origin, for every route', async () => {
    for (const path of ALL_PATHS) {
      const res = await handleRequest(ask(path, { origin: EVIL, method: 'OPTIONS' }), env(), deps())
      expect(res.status, path).toBe(403)
      expect(await codeOf(res.clone()), path).toBe('origin_not_allowed')
    }
  })

  it('admin paths answer their one 404 to a foreign origin, with no grant', async () => {
    const adminEnv = env({ ADMIN_GOOGLE_CLIENT_ID: 'admin-1.apps.example', ADMIN_NONCE_SECRET: 'public-test-value' })
    for (const path of ['/v1/admin/nonce', '/v1/admin/overview']) {
      const res = await handleRequest(ask(path, { origin: EVIL, token: TOKEN_A, body: '{}' }), adminEnv, deps())
      expect(res.status, path).toBe(404)
      expect(await codeOf(res.clone()), path).toBe('not_found')
      expect(res.headers.get('access-control-allow-origin'), path).toBeNull()
      const preflight = await handleRequest(ask(path, { origin: EVIL, method: 'OPTIONS' }), adminEnv, deps())
      expect(preflight.status, path).toBe(404)
    }
  })
})

describe('a body too large: every route with a body cap answers 413 payload_too_large', () => {
  it('refuses one byte over the cap, for the routes whose body is read before sign-in', async () => {
    const caps: [string, number][] = [
      ['/v1/me/request-more', MAX_MORE_REQUEST_BYTES],
      ['/v1/model', MAX_MODEL_BODY_BYTES],
      ['/v1/reading', MAX_MODEL_BODY_BYTES],
      ['/v1/reading/estimate', MAX_MODEL_BODY_BYTES],
      ['/v1/ik/search', MAX_IK_BODY_BYTES],
      ['/v1/ik/meta', MAX_IK_BODY_BYTES],
      ['/v1/ik/doc', MAX_IK_BODY_BYTES],
      ['/v1/ik/fragment', MAX_IK_BODY_BYTES],
    ]
    for (const [path, cap] of caps) {
      const res = await handleRequest(ask(path, { token: TOKEN_A, body: 'x'.repeat(cap + 1) }), env(), deps())
      expect(res.status, path).toBe(413)
      expect(await codeOf(res.clone()), path).toBe('payload_too_large')
    }
  })
})

describe('a wrong content type: every JSON route answers 400 bad_request', () => {
  it('refuses text/plain and a form content type on every non-admin POST route', async () => {
    for (const contentType of ['text/plain', 'application/x-www-form-urlencoded']) {
      for (const path of ALL_POST) {
        const res = await handleRequest(
          ask(path, { token: TOKEN_A, contentType, body: JSON.stringify(BODIES[path]) }), env(), deps(),
        )
        expect(res.status, `${path} ${contentType}`).toBe(400)
        expect(await codeOf(res.clone()), `${path} ${contentType}`).toBe('bad_request')
      }
    }
  })

  it('refuses a POST with no Content-Type header at all on every non-admin POST route', async () => {
    const encode = new TextEncoder()
    for (const path of ALL_POST) {
      const req = ask(path, {
        token: TOKEN_A, contentType: null, rawBody: encode.encode(JSON.stringify(BODIES[path])),
      })
      expect(req.headers.get('content-type'), path).toBeNull()
      const res = await handleRequest(req, env(), deps())
      expect(res.status, path).toBe(400)
      expect(await codeOf(res.clone()), path).toBe('bad_request')
    }
  })

  it('admin paths keep their one 404 for a wrong content type', async () => {
    const adminEnv = env({ ADMIN_GOOGLE_CLIENT_ID: 'admin-1.apps.example', ADMIN_NONCE_SECRET: 'public-test-value' })
    const res = await handleRequest(
      ask('/v1/admin/nonce', { token: TOKEN_A, contentType: 'text/plain', body: '{}' }), adminEnv, deps(),
    )
    expect(res.status).toBe(404)
  })
})

describe('damaged JSON: a body that does not parse is 400 bad_request, never a 500', () => {
  it('answers 400 for a broken body on every route that parses before any service', async () => {
    for (const path of ['/v1/me/request-more', '/v1/model', '/v1/reading', '/v1/reading/estimate',
      '/v1/ik/search', '/v1/ik/meta', '/v1/ik/doc', '/v1/ik/fragment']) {
      const res = await handleRequest(ask(path, { token: TOKEN_A, body: '{' }), env(), deps())
      expect(res.status, path).toBe(400)
      expect(await codeOf(res.clone()), path).toBe('bad_request')
    }
  })

  it('admin paths answer their one 404 for damaged JSON', async () => {
    const adminEnv = env({ ADMIN_GOOGLE_CLIENT_ID: 'admin-1.apps.example', ADMIN_NONCE_SECRET: 'public-test-value' })
    const res = await handleRequest(ask('/v1/admin/nonce', { token: TOKEN_A, body: '{' }), adminEnv, deps())
    expect(res.status).toBe(404)
  })
})

describe('a second account asking for the first account\'s data', () => {
  it('/v1/me answers account B with B\'s own record only, and reads the ledger by B\'s account', async () => {
    const ledger = fakeLedger()
    const fromA = await handleRequest(ask('/v1/me', { token: TOKEN_A }), env(), deps(ledger))
    expect(fromA.status).toBe(200)
    const a = (await fromA.json()) as { usage: { drafts: { used: number }; summaryReview: { used: number } } }
    expect(a.usage.drafts.used).toBe(1)
    expect(a.usage.summaryReview.used).toBe(1)

    ledger.getUsage.mockClear()
    const fromB = await handleRequest(ask('/v1/me', { token: TOKEN_B }), env(), deps(ledger))
    expect(fromB.status).toBe(200)
    const textB = await fromB.text()
    const b = JSON.parse(textB) as { usage: { drafts: { used: number }; summaryReview: { used: number } } }
    expect(b.usage.drafts.used).toBe(0)
    expect(b.usage.summaryReview.used).toBe(0)
    expect(textB).not.toContain(MATTER)
    expect(ledger.getUsage).toHaveBeenCalledTimes(1)
    expect(ledger.getUsage).toHaveBeenCalledWith(SUB_B, MONTH)
  })
})
