// Wiring tests for the one sign-in relay routes: router.ts through handleRequest with the real handleAuth and the
// real authorize, and fakes of GoogleOAuth, GrantCipher and GrantStore standing in for the pieces built by others.
// No network and no real timers. Invented strings only.
import { createHash } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DRIVE_APPDATA_SCOPE, RENEWAL_LIFETIME_MS } from '@arzi/core/apiAuth'
import type { AuthCodeAnswer, AuthConfigResponse, AuthRenewAnswer } from '@arzi/core/apiAuth'
import type { Limits, UsageRecord } from '@arzi/core/types'
import type { Env } from './env'
import type { AllowList, RouterDeps, UsageLedger, VerifyGoogleIdToken } from './signatures'
import type { GoogleTokenResult, GoogleTokens, Grant, GrantCipher, RenewableSession, RevokeResult, SealedGrant } from './signaturesAuth'

const factories = vi.hoisted(() => ({
  createGoogleOAuth: vi.fn(),
  createGrantCipher: vi.fn(),
  createGrantStore: vi.fn(),
}))
vi.mock('./upstream/googleOAuth', () => ({ createGoogleOAuth: factories.createGoogleOAuth }))
vi.mock('./grantCipher', () => ({ createGrantCipher: factories.createGrantCipher }))
vi.mock('./grantStore', () => ({ createGrantStore: factories.createGrantStore }))

import { handleRequest } from './router'

const BASE = 'https://relay.example'
const ORIGIN = 'https://app.example'
const OTHER_ORIGIN = 'https://other.example'
const EMAIL = 'advocate@example.com'
const SUB = 'sub-' + '1234'
const CLIENT_ID = 'client-test.apps.example'
const CLIENT_SECRET = 'fake-secret-1'
const GRANT_KEY = 'fake-grant-key-1'
const CODE = 'fake-code-1'
const VERIFIER = 'A'.repeat(43)
const BROWSER = 'browser-fghijklmnopqrstu'
const RENEW_KEY = 'A'.repeat(43)
const REFRESH = 'fake-refresh-1'
const ACCESS = 'fake-access-1'
const TOKEN = 'fake-id-1'
const KEYS_DOWN = 'fake-keys-down-1'
const SAVED_AT = '2030-01-15T12:00:00.000Z'
const NOW_MS = new Date(SAVED_AT).getTime()
const RENEW_HASH = createHash('sha256').update(RENEW_KEY).digest('hex')
const DRIVE_SCOPE = DRIVE_APPDATA_SCOPE
const IDENTITY_SCOPES = ['openid', 'email', 'profile']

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
const record = (month = '2030-01'): UsageRecord =>
  ({ month, draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 0 })

const tokens = (p: Partial<GoogleTokens> = {}): GoogleTokens => ({
  accessToken: ACCESS,
  expiresInSeconds: 3600,
  refreshToken: REFRESH,
  idToken: TOKEN,
  scopes: [...IDENTITY_SCOPES, DRIVE_SCOPE],
  ...p,
})

const SEALED: SealedGrant = { v: 1, id: 'sealed-1', iv: 'fake-iv-1', data: 'fake-data-1', savedAt: SAVED_AT }
const SESSION: RenewableSession = { hash: RENEW_HASH, drive: true, endsAtMs: NOW_MS + RENEWAL_LIFETIME_MS, browser: BROWSER }

const makeOAuth = () => ({
  exchangeCode: vi.fn(async (_o: { code: string; codeVerifier: string; redirectUri: string }): Promise<GoogleTokenResult> =>
    ({ ok: true, tokens: tokens() })),
  refresh: vi.fn(async (_refreshToken: string): Promise<GoogleTokenResult> =>
    ({ ok: true, tokens: tokens({ refreshToken: null, idToken: TOKEN }) })),
  revoke: vi.fn(async (_token: string): Promise<RevokeResult> => 'withdrawn'),
})

const makeCipher = () => ({
  seal: vi.fn(async (_account: string, _grant: Grant, savedAt: string): Promise<SealedGrant> =>
    ({ v: 1, id: 'sealed-new-1', iv: 'fake-iv-2', data: 'fake-data-2', savedAt })),
  open: vi.fn(async (_account: string, _sealed: unknown): Promise<Grant | null> =>
    ({ refreshToken: REFRESH, scopes: [...IDENTITY_SCOPES, DRIVE_SCOPE] })),
})

const makeGrants = (
  initial: Record<string, SealedGrant>,
  initialSessions: Record<string, RenewableSession[]>,
) => {
  const stored = new Map<string, SealedGrant>(Object.entries(initial))
  const sessionStore = new Map<string, Map<string, RenewableSession>>()
  for (const [account, list] of Object.entries(initialSessions)) {
    sessionStore.set(account, new Map(list.map((entry) => [entry.hash, entry])))
  }
  return {
    get: vi.fn(async (account: string): Promise<SealedGrant | null> => stored.get(account) ?? null),
    put: vi.fn(async (account: string, value: SealedGrant, ifId?: string): Promise<void> => {
      const current = stored.get(account)
      if (ifId !== undefined && (current === undefined || current.id !== ifId)) return
      stored.set(account, value)
    }),
    remove: vi.fn(async (account: string, id: string | null): Promise<void> => {
      const current = stored.get(account)
      if (current !== undefined && (id === null || current.id === id)) stored.delete(account)
    }),
    signIn: vi.fn(async (
      account: string,
      o: { sealed: SealedGrant | null; expectId: string | null; session: RenewableSession; nowMs: number },
    ): Promise<boolean> => {
      const current = stored.get(account)
      if (o.expectId === null) {
        if (current !== undefined) return false
      } else if (current === undefined || current.id !== o.expectId) {
        return false
      }
      if (o.sealed !== null) stored.set(account, o.sealed)
      const list = sessionStore.get(account) ?? new Map<string, RenewableSession>()
      for (const [hash, kept] of list) if (kept.endsAtMs <= o.nowMs) list.delete(hash)
      list.set(o.session.hash, o.session)
      sessionStore.set(account, list)
      return true
    }),
    findSession: vi.fn(async (account: string, hash: string, nowMs: number): Promise<RenewableSession | null> => {
      const found = sessionStore.get(account)?.get(hash) ?? null
      return found !== null && found.endsAtMs > nowMs ? found : null
    }),
    removeSession: vi.fn(async (account: string, hash: string | null): Promise<void> => {
      if (hash === null) sessionStore.delete(account)
      else sessionStore.get(account)?.delete(hash)
    }),
    endSession: vi.fn(async (account: string, hash: string, nowMs: number): Promise<void> => {
      const list = sessionStore.get(account)
      if (list === undefined || !list.delete(hash)) return
      for (const [other, kept] of list) if (kept.endsAtMs <= nowMs) list.delete(other)
      if (list.size > 0) return
      sessionStore.delete(account)
      stored.delete(account)
    }),
    stored,
    sessionStore,
  }
}

interface WorldOptions {
  env?: Partial<Record<keyof Env, unknown>>
  stored?: Record<string, SealedGrant>
  sessions?: Record<string, RenewableSession[]>
  cipherNull?: boolean
}

function makeWorld(o: WorldOptions = {}) {
  const oauth = makeOAuth()
  const cipher = makeCipher()
  const grants = makeGrants(o.stored ?? { [SUB]: SEALED }, o.sessions ?? { [SUB]: [SESSION] })
  factories.createGoogleOAuth.mockReset().mockReturnValue(oauth)
  factories.createGrantCipher.mockReset().mockImplementation(async (raw: unknown): Promise<GrantCipher | null> =>
    raw === undefined || raw === '' || o.cipherNull === true ? null : cipher as unknown as GrantCipher)
  factories.createGrantStore.mockReset().mockReturnValue(grants)

  const baseEnv: Record<string, unknown> = {
    ARZI_KV: {} as KVNamespace,
    USAGE_LEDGER: {} as DurableObjectNamespace,
    GOOGLE_CLIENT_ID: CLIENT_ID,
    ALLOWED_ORIGINS: ORIGIN + ',' + OTHER_ORIGIN,
    LIMITS_JSON: JSON.stringify(limits),
    RELEASE_VERSION: '0.1.0-test',
    GOOGLE_CLIENT_SECRET: 'fake-secret-1',
    GRANT_KEY,
  }
  for (const [key, value] of Object.entries(o.env ?? {})) {
    if (value === undefined) delete baseEnv[key]
    else baseEnv[key] = value
  }
  const verify: VerifyGoogleIdToken = async (token) => {
    if (token === null) return { ok: false, reason: 'missing' }
    if (token === TOKEN) return { ok: true, identity: { email: EMAIL, sub: SUB } }
    if (token === KEYS_DOWN) return { ok: false, reason: 'keys_unavailable' }
    return { ok: false, reason: 'malformed' }
  }
  const allowList = { isAllowed: vi.fn(async (_email: string, _sub: string): Promise<boolean> => true) }
  const ledger = {
    getUsage: vi.fn(async (_account: string, month: string): Promise<UsageRecord> => record(month)),
    claim: vi.fn(),
    claimIk: vi.fn(),
    settle: vi.fn(),
    release: vi.fn(),
    totalSpend: vi.fn(),
  } as unknown as UsageLedger
  const waitUntil = vi.fn((_p: Promise<unknown>): void => undefined)
  const deps = {
    verify,
    fetchJwks: vi.fn(async () => []),
    allowList: allowList as unknown as AllowList,
    ledger,
    now: () => new Date(SAVED_AT),
    waitUntil,
  } as unknown as RouterDeps
  return { env: baseEnv as unknown as Env, deps, oauth, cipher, grants, allowList, waitUntil, verify }
}

let w = makeWorld()

beforeEach(() => {
  w = makeWorld()
})

afterEach(() => {
  vi.restoreAllMocks()
})

function req(path: string, o: { method?: string; origin?: string | null; token?: string; body?: unknown; raw?: string } = {}): Request {
  const headers: Record<string, string> = {}
  if (o.origin !== null) headers.Origin = o.origin ?? ORIGIN
  if (o.token !== undefined) headers.Authorization = 'Bearer ' + o.token
  const body = o.raw ?? (o.body === undefined ? undefined : JSON.stringify(o.body))
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const method = o.method ?? (body === undefined ? 'GET' : 'POST')
  return new Request(BASE + path, { method, headers, body: method === 'GET' || method === 'HEAD' ? undefined : body })
}

async function jsonOf(res: Response): Promise<Record<string, unknown>> {
  return JSON.parse(await res.text()) as Record<string, unknown>
}

async function errorCode(res: Response): Promise<string | undefined> {
  const body = await jsonOf(res)
  return (body.error as { code?: string } | undefined)?.code
}

const codeBody = { code: CODE, codeVerifier: VERIFIER, drive: true, browser: BROWSER }
const sessionBody = { sub: SUB, renewKey: RENEW_KEY }

describe('one sign-in wiring: paths, methods and preflight', () => {
  it('GET /v1/auth/config answers oneSignIn true and wires the three factories from the environment', async () => {
    const res = await handleRequest(req('/v1/auth/config'), w.env, w.deps)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ oneSignIn: true } satisfies AuthConfigResponse)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(res.headers.get('Vary')).toContain('Origin')
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN)
    expect(factories.createGoogleOAuth).toHaveBeenCalledWith({
      clientId: CLIENT_ID,
      clientSecret: CLIENT_SECRET,
      fetchImpl: fetch,
    })
    expect(factories.createGrantCipher).toHaveBeenCalledWith(GRANT_KEY)
    expect(factories.createGrantStore).toHaveBeenCalledWith(w.env.USAGE_LEDGER)
    expect(w.oauth.exchangeCode).not.toHaveBeenCalled()
    expect(w.oauth.refresh).not.toHaveBeenCalled()
    expect(w.oauth.revoke).not.toHaveBeenCalled()
    expect(w.grants.get).not.toHaveBeenCalled()
    expect(w.grants.signIn).not.toHaveBeenCalled()
    expect(w.allowList.isAllowed).not.toHaveBeenCalled()
  })

  it('the four POST routes take POST only: GET is 405 method_not_allowed on each', async () => {
    for (const path of ['/v1/auth/code', '/v1/auth/renew', '/v1/auth/signout', '/v1/auth/disconnect']) {
      const res = await handleRequest(req(path, { method: 'GET', token: TOKEN }), w.env, w.deps)
      expect(res.status).toBe(405)
      expect(await errorCode(res)).toBe('method_not_allowed')
      expect(res.headers.get('Cache-Control')).toBe('no-store')
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN)
    }
    const configPost = await handleRequest(req('/v1/auth/config', { method: 'POST', body: {} }), w.env, w.deps)
    expect(configPost.status).toBe(405)
    expect(await errorCode(configPost)).toBe('method_not_allowed')
    expect(w.oauth.exchangeCode).not.toHaveBeenCalled()
    expect(w.oauth.refresh).not.toHaveBeenCalled()
    expect(w.oauth.revoke).not.toHaveBeenCalled()
    expect(w.grants.get).not.toHaveBeenCalled()
    expect(w.grants.removeSession).not.toHaveBeenCalled()
    expect(w.allowList.isAllowed).not.toHaveBeenCalled()
  })

  it('OPTIONS on all five paths is the 204 preflight and builds no auth piece', async () => {
    for (const path of ['/v1/auth/config', '/v1/auth/code', '/v1/auth/renew', '/v1/auth/signout', '/v1/auth/disconnect']) {
      const res = await handleRequest(req(path, { method: 'OPTIONS' }), w.env, w.deps)
      expect(res.status).toBe(204)
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN)
      expect(res.headers.get('Access-Control-Allow-Methods')).toBe('GET, POST, OPTIONS')
      expect(res.headers.get('Access-Control-Allow-Headers')).toBe('Authorization, Content-Type')
    }
    expect(factories.createGoogleOAuth).not.toHaveBeenCalled()
    expect(factories.createGrantCipher).not.toHaveBeenCalled()
    expect(factories.createGrantStore).not.toHaveBeenCalled()
  })

  it('a bad Origin is refused before the auth route runs', async () => {
    const res = await handleRequest(req('/v1/auth/code', { origin: 'https://evil.example', body: codeBody }), w.env, w.deps)
    expect(res.status).toBe(403)
    expect(await errorCode(res)).toBe('origin_not_allowed')
    expect(factories.createGoogleOAuth).not.toHaveBeenCalled()
    expect(w.oauth.exchangeCode).not.toHaveBeenCalled()
  })

  it('unknown paths under /v1/auth are 404 whatever the method and build no auth piece', async () => {
    for (const path of ['/v1/auth', '/v1/auth/', '/v1/auth/x', '/v1/auth/code/extra', '/v1/auth/config/',
      '/v1/auth/signout/extra', '/v1/auth/login', '/v1/auth/CODES']) {
      for (const method of ['GET', 'POST']) {
        const res = await handleRequest(req(path, { method, token: TOKEN, body: method === 'POST' ? codeBody : undefined }),
          w.env, w.deps)
        expect(res.status).toBe(404)
        expect(await errorCode(res)).toBe('not_found')
      }
    }
    expect(factories.createGoogleOAuth).not.toHaveBeenCalled()
    expect(factories.createGrantCipher).not.toHaveBeenCalled()
    expect(factories.createGrantStore).not.toHaveBeenCalled()
  })
})

describe('one sign-in wiring: what makes oneSignIn false', () => {
  it('without GOOGLE_CLIENT_SECRET: oauth is null, the factory is not called and oneSignIn is false', async () => {
    w = makeWorld({ env: { GOOGLE_CLIENT_SECRET: undefined } })
    const res = await handleRequest(req('/v1/auth/config'), w.env, w.deps)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ oneSignIn: false })
    expect(factories.createGoogleOAuth).not.toHaveBeenCalled()
  })

  it('an empty GOOGLE_CLIENT_SECRET counts as missing', async () => {
    w = makeWorld({ env: { GOOGLE_CLIENT_SECRET: '' } })
    const res = await handleRequest(req('/v1/auth/config'), w.env, w.deps)
    expect(await res.json()).toEqual({ oneSignIn: false })
    expect(factories.createGoogleOAuth).not.toHaveBeenCalled()
  })

  it('without GRANT_KEY: cipher is null and oneSignIn is false, and an invalid key that yields null or throws is false too', async () => {
    const missing = makeWorld({ env: { GRANT_KEY: undefined } })
    const r1 = await handleRequest(req('/v1/auth/config'), missing.env, missing.deps)
    expect(await r1.json()).toEqual({ oneSignIn: false })
    expect(factories.createGrantCipher).toHaveBeenCalledWith(undefined)

    const nullKey = makeWorld({ cipherNull: true })
    const r2 = await handleRequest(req('/v1/auth/config'), nullKey.env, nullKey.deps)
    expect(await r2.json()).toEqual({ oneSignIn: false })

    const throwing = makeWorld()
    factories.createGrantCipher.mockReset().mockRejectedValue(new Error('bad key'))
    const r3 = await handleRequest(req('/v1/auth/config'), throwing.env, throwing.deps)
    expect(r3.status).toBe(200)
    expect(await r3.json()).toEqual({ oneSignIn: false })
  })

  it('without USAGE_LEDGER: grants is null, the store factory is not called and oneSignIn is false', async () => {
    w = makeWorld({ env: { USAGE_LEDGER: undefined } })
    const res = await handleRequest(req('/v1/auth/config'), w.env, w.deps)
    expect(await res.json()).toEqual({ oneSignIn: false })
    expect(factories.createGrantStore).not.toHaveBeenCalled()
  })

  it('nothing configured: code, renew, signout and disconnect answer 503 not_configured through the router', async () => {
    for (const patch of [
      { GOOGLE_CLIENT_SECRET: undefined },
      { GRANT_KEY: undefined },
      { USAGE_LEDGER: undefined },
    ] as Partial<Record<keyof Env, unknown>>[]) {
      const world = makeWorld({ env: patch })
      const code = await handleRequest(req('/v1/auth/code', { method: 'POST', body: codeBody }), world.env, world.deps)
      expect(code.status).toBe(503)
      expect(await errorCode(code)).toBe('not_configured')
      const renew = await handleRequest(req('/v1/auth/renew', { method: 'POST', body: sessionBody }), world.env, world.deps)
      expect(renew.status).toBe(503)
      expect(await errorCode(renew)).toBe('not_configured')
      const signout = await handleRequest(req('/v1/auth/signout', { method: 'POST', body: sessionBody }), world.env, world.deps)
      expect(signout.status).toBe(503)
      expect(await errorCode(signout)).toBe('not_configured')
      const disconnect = await handleRequest(req('/v1/auth/disconnect', { method: 'POST', token: TOKEN, body: { driveToken: null } }),
        world.env, world.deps)
      expect(disconnect.status).toBe(503)
      expect(await errorCode(disconnect)).toBe('not_configured')
      expect(world.oauth.exchangeCode).not.toHaveBeenCalled()
      expect(world.oauth.refresh).not.toHaveBeenCalled()
      expect(world.oauth.revoke).not.toHaveBeenCalled()
      expect(world.grants.get).not.toHaveBeenCalled()
      expect(world.grants.signIn).not.toHaveBeenCalled()
    }
  })
})

describe('one sign-in wiring: the code route through the router', () => {
  it('exchanges the code with the Origin header as redirect base, stores the grant and session, answers idToken, drive, renewKey and needsConsent', async () => {
    const res = await handleRequest(req('/v1/auth/code', { method: 'POST', origin: OTHER_ORIGIN, body: codeBody }), w.env, w.deps)
    expect(res.status).toBe(200)
    const body = await res.json() as AuthCodeAnswer
    expect(body.idToken).toBe(TOKEN)
    expect(body.drive).toEqual({ state: 'granted', accessToken: ACCESS, expiresInSeconds: 3600 })
    expect(body.needsConsent).toBe(false)
    expect(body.renewKey).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(OTHER_ORIGIN)
    expect(w.oauth.exchangeCode).toHaveBeenCalledWith({ code: CODE, codeVerifier: VERIFIER, redirectUri: OTHER_ORIGIN + '/' })
    expect(w.allowList.isAllowed).toHaveBeenCalledWith(EMAIL, SUB)
    expect(w.cipher.seal).toHaveBeenCalledWith(SUB, {
      refreshToken: REFRESH,
      scopes: [...IDENTITY_SCOPES, DRIVE_SCOPE],
    }, SAVED_AT)
    expect(w.grants.put).not.toHaveBeenCalled()
    expect(w.grants.signIn).toHaveBeenCalledWith(SUB, {
      sealed: expect.objectContaining({ id: 'sealed-new-1', savedAt: SAVED_AT }),
      expectId: SEALED.id,
      session: {
        hash: createHash('sha256').update(body.renewKey as string).digest('hex'),
        drive: true,
        endsAtMs: NOW_MS + RENEWAL_LIFETIME_MS,
        browser: BROWSER,
      },
      nowMs: NOW_MS,
    })
    expect(w.waitUntil).not.toHaveBeenCalled()
  })

  it('a missing Origin header is 403 origin_not_allowed and Google is not called', async () => {
    const res = await handleRequest(req('/v1/auth/code', { method: 'POST', origin: null, body: codeBody }), w.env, w.deps)
    expect(res.status).toBe(403)
    expect(await errorCode(res)).toBe('origin_not_allowed')
    expect(w.oauth.exchangeCode).not.toHaveBeenCalled()
  })

  it('a body over 8 KB is 413 payload_too_large before Google is called', async () => {
    const base = JSON.stringify(codeBody)
    const res = await handleRequest(req('/v1/auth/code', { method: 'POST', raw: base + ' '.repeat(8193 - base.length) }),
      w.env, w.deps)
    expect(res.status).toBe(413)
    expect(await errorCode(res)).toBe('payload_too_large')
    expect(w.oauth.exchangeCode).not.toHaveBeenCalled()
  })

  it('an unknown body field is 400 bad_request and Google is not called', async () => {
    const res = await handleRequest(req('/v1/auth/code', { method: 'POST', body: { ...codeBody, redirectUri: 'https://evil.example/' } }),
      w.env, w.deps)
    expect(res.status).toBe(400)
    expect(await errorCode(res)).toBe('bad_request')
    expect(w.oauth.exchangeCode).not.toHaveBeenCalled()
  })

  it('a not-approved account is 403 not_allowed and the withdraw, grant delete and session delete reach waitUntil', async () => {
    w.allowList.isAllowed.mockResolvedValueOnce(false)
    const res = await handleRequest(req('/v1/auth/code', { method: 'POST', body: codeBody }), w.env, w.deps)
    expect(res.status).toBe(403)
    expect(await errorCode(res)).toBe('not_allowed')
    expect(w.oauth.revoke).toHaveBeenCalledWith(REFRESH)
    expect(w.waitUntil).toHaveBeenCalledTimes(1)
    const work = w.waitUntil.mock.calls[0]?.[0]
    expect(work).toBeInstanceOf(Promise)
    await work
    expect(w.grants.remove).toHaveBeenCalledWith(SUB, null)
    expect(w.grants.removeSession).toHaveBeenCalledWith(SUB, null)
    expect(w.grants.put).not.toHaveBeenCalled()
    expect(w.grants.stored.has(SUB)).toBe(false)
    expect(w.grants.sessionStore.has(SUB)).toBe(false)
  })

  it('keys_unavailable from verify is 503 upstream_unavailable, not 401', async () => {
    w.oauth.exchangeCode.mockResolvedValueOnce({ ok: true, tokens: tokens({ idToken: KEYS_DOWN }) })
    const res = await handleRequest(req('/v1/auth/code', { method: 'POST', body: codeBody }), w.env, w.deps)
    expect(res.status).toBe(503)
    expect(await errorCode(res)).toBe('upstream_unavailable')
    expect(w.grants.put).not.toHaveBeenCalled()
  })

  it('an allow-list that cannot be read is 503 upstream_unavailable', async () => {
    w.allowList.isAllowed.mockRejectedValueOnce(new Error('kv down'))
    const res = await handleRequest(req('/v1/auth/code', { method: 'POST', body: codeBody }), w.env, w.deps)
    expect(res.status).toBe(503)
    expect(await errorCode(res)).toBe('upstream_unavailable')
    expect(w.grants.put).not.toHaveBeenCalled()
  })
})

describe('one sign-in wiring: renew, signout and disconnect through the router', () => {
  it('renew takes sub and renewKey with no ID token, refreshes the stored grant and answers the new ID token and Drive token', async () => {
    const res = await handleRequest(req('/v1/auth/renew', { method: 'POST', body: sessionBody }), w.env, w.deps)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      idToken: TOKEN,
      drive: { state: 'granted', accessToken: ACCESS, expiresInSeconds: 3600 },
    } satisfies AuthRenewAnswer)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN)
    expect(w.allowList.isAllowed).toHaveBeenCalledWith(EMAIL, SUB)
    expect(w.grants.findSession).toHaveBeenCalledWith(SUB, RENEW_HASH, NOW_MS)
    expect(w.grants.get).toHaveBeenCalledWith(SUB)
    expect(w.cipher.open).toHaveBeenCalledWith(SUB, SEALED)
    expect(w.oauth.refresh).toHaveBeenCalledWith(REFRESH)
  })

  it('renew requires an allowed Origin and answers 403 without refreshing', async () => {
    const missing = await handleRequest(req('/v1/auth/renew', { method: 'POST', origin: null, body: sessionBody }), w.env, w.deps)
    expect(missing.status).toBe(403)
    expect(await errorCode(missing)).toBe('origin_not_allowed')
    expect(w.oauth.refresh).not.toHaveBeenCalled()
  })

  it('renew refused by Google removes the tried grant and the session and answers 401', async () => {
    w.oauth.refresh.mockResolvedValueOnce({ ok: false, reason: 'refused' })
    const res = await handleRequest(req('/v1/auth/renew', { method: 'POST', body: sessionBody }), w.env, w.deps)
    expect(res.status).toBe(401)
    expect(await errorCode(res)).toBe('unauthenticated')
    expect(w.grants.remove).toHaveBeenCalledWith(SUB, SEALED.id)
    expect(w.grants.removeSession).toHaveBeenCalledWith(SUB, RENEW_HASH)
    expect(w.grants.stored.has(SUB)).toBe(false)
  })

  it('renew when Google is down is 503 upstream_unavailable and leaves the grant stored', async () => {
    w.oauth.refresh.mockResolvedValueOnce({ ok: false, reason: 'unavailable' })
    const res = await handleRequest(req('/v1/auth/renew', { method: 'POST', body: sessionBody }), w.env, w.deps)
    expect(res.status).toBe(503)
    expect(await errorCode(res)).toBe('upstream_unavailable')
    expect(w.grants.remove).not.toHaveBeenCalled()
    expect(w.grants.stored.get(SUB)).toEqual(SEALED)
  })

  it('renew with an unknown session is 401 unauthenticated and calls no Google', async () => {
    w = makeWorld({ sessions: {} })
    const res = await handleRequest(req('/v1/auth/renew', { method: 'POST', body: sessionBody }), w.env, w.deps)
    expect(res.status).toBe(401)
    expect(await errorCode(res)).toBe('unauthenticated')
    expect(w.oauth.refresh).not.toHaveBeenCalled()
  })

  it('signout removes that one session, calls no Google and answers signedOut true', async () => {
    const res = await handleRequest(req('/v1/auth/signout', { method: 'POST', body: sessionBody }), w.env, w.deps)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ signedOut: true })
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN)
    expect(w.grants.endSession).toHaveBeenCalledWith(SUB, RENEW_HASH, expect.any(Number))
    expect(w.oauth.revoke).not.toHaveBeenCalled()
    expect(w.oauth.refresh).not.toHaveBeenCalled()
    expect(w.grants.sessionStore.get(SUB)?.has(RENEW_HASH) ?? false).toBe(false)
  })

  it('signout requires an allowed Origin and answers 403 without touching storage', async () => {
    const bad = await handleRequest(req('/v1/auth/signout', { method: 'POST', origin: 'https://evil.example', body: sessionBody }),
      w.env, w.deps)
    expect(bad.status).toBe(403)
    expect(await errorCode(bad)).toBe('origin_not_allowed')
    expect(w.grants.removeSession).not.toHaveBeenCalled()
  })

  it('disconnect withdraws at Google, deletes the stored grant and every session and answers disconnected true', async () => {
    const res = await handleRequest(req('/v1/auth/disconnect', { method: 'POST', token: TOKEN, body: { driveToken: null } }),
      w.env, w.deps)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ disconnected: true })
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(w.grants.get).toHaveBeenCalledWith(SUB)
    expect(w.oauth.revoke).toHaveBeenCalledWith(REFRESH)
    expect(w.grants.remove).toHaveBeenCalledWith(SUB, SEALED.id)
    expect(w.grants.removeSession).toHaveBeenCalledWith(SUB, null)
    expect(w.grants.stored.has(SUB)).toBe(false)
    expect(w.grants.sessionStore.has(SUB)).toBe(false)
  })

  it('disconnect when Google cannot be reached is 503 upstream_unavailable and the grant stays', async () => {
    w.oauth.revoke.mockResolvedValueOnce('unknown')
    const res = await handleRequest(req('/v1/auth/disconnect', { method: 'POST', token: TOKEN, body: { driveToken: null } }),
      w.env, w.deps)
    expect(res.status).toBe(503)
    expect(await errorCode(res)).toBe('upstream_unavailable')
    expect(w.grants.remove).not.toHaveBeenCalled()
    expect(w.grants.stored.get(SUB)).toEqual(SEALED)
  })

  it('disconnect without sign-in is 401 unauthenticated and calls Google zero times', async () => {
    const res = await handleRequest(req('/v1/auth/disconnect', { method: 'POST', body: { driveToken: null } }), w.env, w.deps)
    expect(res.status).toBe(401)
    expect(await errorCode(res)).toBe('unauthenticated')
    expect(w.oauth.revoke).not.toHaveBeenCalled()
    expect(w.grants.get).not.toHaveBeenCalled()
  })

  it('disconnect with an unknown body field is 400 bad_request before sign-in', async () => {
    const res = await handleRequest(req('/v1/auth/disconnect', { method: 'POST', token: TOKEN, body: { driveToken: null, extra: 1 } }),
      w.env, w.deps)
    expect(res.status).toBe(400)
    expect(await errorCode(res)).toBe('bad_request')
    expect(w.grants.get).not.toHaveBeenCalled()
    expect(w.oauth.revoke).not.toHaveBeenCalled()
  })
})