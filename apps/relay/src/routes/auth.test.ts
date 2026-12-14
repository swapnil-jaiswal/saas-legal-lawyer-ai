// Unit tests for routes/auth.ts: the rules of docs/ONE_SIGN_IN.md that touch the relay's sign-in routes.
// All pieces outside this file are fakes; no network and no real timers.
import { describe, expect, it, vi } from 'vitest'
import { DRIVE_APPDATA_SCOPE } from '@arzi/core/apiAuth'
import type { AuthAnswer, AuthDisconnectResponse } from '@arzi/core/apiAuth'
import type { Limits, UsageRecord } from '@arzi/core/types'
import type { Env } from '../env'
import type { AllowList, AuthorizeResult, VerifyGoogleIdToken, VerifyResult } from '../signatures'
import type { AuthOperation, AuthRouteDeps, GoogleOAuth, GoogleTokenResult, GoogleTokens, Grant, GrantCipher,
  GrantStore, SealedGrant } from '../signaturesAuth'
import { handleAuth } from './auth'

const BASE = 'https://relay.example'
const ORIGIN = 'https://app.example'
const OTHER_ORIGIN = 'https://other.example'
const EMAIL = 'advocate@example.com'
const SUB = 'sub-' + '1234'
const OTHER_SUB = 'sub-' + '5678'
const CLIENT_ID = 'client-test.apps.example'
const CODE = 'fake-code-1'
const VERIFIER = 'A'.repeat(43)
const REFRESH = 'fake-refresh-1'
const ROTATED = 'fake-refresh-2'
const ACCESS = 'fake-access-1'
const ID_TOKEN = 'fake-id-1'
const NEW_ID_TOKEN = 'fake-id-2'
const GOOGLE_DETAIL = 'google-detail-xyz'
const SAVED_AT = '2030-01-15T12:00:00.000Z'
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
const record = (): UsageRecord => ({ month: '2030-01', draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 0 })

const env = (patch: Partial<Env> = {}): Env => ({
  ARZI_KV: {} as KVNamespace,
  USAGE_LEDGER: {} as DurableObjectNamespace,
  GOOGLE_CLIENT_ID: CLIENT_ID,
  ALLOWED_ORIGINS: ORIGIN + ',' + OTHER_ORIGIN,
  LIMITS_JSON: JSON.stringify(limits),
  RELEASE_VERSION: '0.1.0-test',
  ...patch,
} as unknown as Env)

const tokens = (p: Partial<GoogleTokens> = {}): GoogleTokens => ({
  accessToken: ACCESS,
  expiresInSeconds: 3600,
  refreshToken: REFRESH,
  idToken: ID_TOKEN,
  scopes: [...IDENTITY_SCOPES, DRIVE_SCOPE],
  ...p,
})

const sealed = (p: Partial<SealedGrant> = {}): SealedGrant => ({
  v: 1,
  id: 'sealed-1',
  iv: 'fake-iv-1',
  data: 'fake-data-1',
  savedAt: SAVED_AT,
  ...p,
})

interface SetupOptions {
  exchange?: (o: { code: string; codeVerifier: string; redirectUri: string }) => Promise<GoogleTokenResult>
  refresh?: (refreshToken: string) => Promise<GoogleTokenResult>
  revoke?: (token: string) => Promise<boolean>
  verify?: (token: string | null, deps: { clientId: string; nowMs(): number; fetchJwks(): Promise<unknown[]> }) => Promise<VerifyResult>
  isAllowed?: (email: string, sub: string) => Promise<boolean>
  authorize?: (req: Request, env: Env, deps: unknown) => Promise<AuthorizeResult>
  seal?: (account: string, grant: Grant, savedAt: string) => Promise<SealedGrant>
  open?: (account: string, value: unknown) => Promise<Grant | null>
  stored?: Record<string, SealedGrant>
  now?: () => Date
}

function setup(o: SetupOptions = {}) {
  const oauth = {
    exchangeCode: vi.fn(o.exchange ?? (async (): Promise<GoogleTokenResult> => ({ ok: true, tokens: tokens() }))),
    refresh: vi.fn(o.refresh ?? (async (): Promise<GoogleTokenResult> =>
      ({ ok: true, tokens: tokens({ refreshToken: ROTATED, idToken: NEW_ID_TOKEN }) }))),
    revoke: vi.fn(o.revoke ?? (async (_token: string): Promise<boolean> => true)),
  }
  const verify = vi.fn(o.verify ?? (async (token: string | null): Promise<VerifyResult> =>
    token === null ? { ok: false, reason: 'missing' } : { ok: true, identity: { email: EMAIL, sub: SUB } }))
  const allowList = { isAllowed: vi.fn(o.isAllowed ?? (async (_email: string, _sub: string): Promise<boolean> => true)) }
  const cipher = {
    seal: vi.fn(o.seal ?? (async (_account: string, _grant: Grant, savedAt: string): Promise<SealedGrant> =>
      sealed({ id: 'sealed-new-1', savedAt }))),
    open: vi.fn(o.open ?? (async (_account: string, _value: unknown): Promise<Grant | null> =>
      ({ refreshToken: REFRESH, scopes: [...IDENTITY_SCOPES, DRIVE_SCOPE] }))),
  }
  const stored = new Map<string, SealedGrant>(Object.entries(o.stored ?? {}))
  const grants = {
    get: vi.fn(async (account: string): Promise<SealedGrant | null> => stored.get(account) ?? null),
    put: vi.fn(async (account: string, value: SealedGrant): Promise<void> => {
      stored.set(account, value)
    }),
    remove: vi.fn(async (account: string, id: string | null): Promise<void> => {
      const current = stored.get(account)
      if (current !== undefined && (id === null || current.id === id)) stored.delete(account)
    }),
  }
  const authorize = vi.fn(o.authorize ?? (async (): Promise<AuthorizeResult> => ({
    ok: true, email: EMAIL, account: SUB, month: '2030-01', record: record(), limits, countsNew: false, reservation: null,
  })))
  const waitUntil = vi.fn((_p: Promise<unknown>): void => undefined)
  const respond = vi.fn((status: number, body: unknown): Response =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store' } }))
  const deps: AuthRouteDeps = {
    verify: verify as unknown as VerifyGoogleIdToken,
    fetchJwks: vi.fn(async () => []),
    allowList: allowList as unknown as AllowList,
    ledger: null,
    now: o.now ?? (() => new Date('2030-01-15T12:00:00Z')),
    authorize: authorize as unknown as AuthRouteDeps['authorize'],
    respond,
    waitUntil,
    oauth: oauth as unknown as GoogleOAuth,
    cipher: cipher as unknown as GrantCipher,
    grants: grants as unknown as GrantStore,
  }
  return { deps, oauth, verify, allowList, cipher, grants, stored, authorize, waitUntil, respond }
}

const req = (
  op: AuthOperation,
  o: { method?: string; origin?: string | null; body?: unknown; raw?: string; token?: string } = {},
): Request => {
  const headers: Record<string, string> = {}
  if (o.origin !== null) headers.Origin = o.origin ?? ORIGIN
  if (o.token !== undefined) headers.Authorization = 'Bearer ' + o.token
  const method = o.method ?? (op === 'config' ? 'GET' : 'POST')
  const body = o.raw ?? (o.body === undefined ? undefined : JSON.stringify(o.body))
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  return new Request(BASE + '/v1/auth/' + op, {
    method,
    headers,
    body: method === 'GET' || method === 'HEAD' ? undefined : body,
  })
}

async function run(
  s: ReturnType<typeof setup>,
  op: AuthOperation,
  o: Parameters<typeof req>[1] = {},
  e: Env = env(),
  deps: AuthRouteDeps = s.deps,
) {
  const response = await handleAuth(req(op, o), e, deps, op)
  const text = await response.text()
  const json = JSON.parse(text) as {
    error?: { code: string; message: string }
    oneSignIn?: boolean
    idToken?: string | null
    drive?: { state: string; accessToken?: string; expiresInSeconds?: number }
    needsConsent?: boolean
    disconnected?: boolean
  }
  return { response, text, json, status: response.status }
}

const errorOf = (r: { json: { error?: { code: string; message: string } } }) => r.json.error

describe('handleAuth: /v1/auth/config', () => {
  it('is true only when all three pieces are present and names nothing that is missing', async () => {
    const s = setup()
    const r = await run(s, 'config')
    expect(r.status).toBe(200)
    expect(r.json).toEqual({ oneSignIn: true })
    expect(Object.keys(r.json)).toEqual(['oneSignIn'])
    expect(r.response.headers.get('Cache-Control')).toBe('no-store')
    expect(r.text).not.toContain('openid')
  })

  it.each([
    ['oauth is null', { oauth: null }],
    ['cipher is null', { cipher: null }],
    ['grants is null', { grants: null }],
  ] as [string, Partial<AuthRouteDeps>][])('%s: oneSignIn is false', async (_label, patch) => {
    const s = setup()
    const r = await run(s, 'config', {}, env(), { ...s.deps, ...patch } as AuthRouteDeps)
    expect(r.status).toBe(200)
    expect(r.json).toEqual({ oneSignIn: false })
    expect(Object.keys(r.json)).toEqual(['oneSignIn'])
  })

  it('wrong method is 405', async () => {
    const s = setup()
    for (const method of ['POST', 'DELETE', 'PUT']) {
      const r = await run(s, 'config', { method, body: method === 'POST' ? {} : undefined })
      expect(r.status).toBe(405)
      expect(errorOf(r)?.code).toBe('method_not_allowed')
    }
  })
})

describe('handleAuth: methods and configuration', () => {
  it('non-POST on code, renew and disconnect is 405 before any outside call', async () => {
    const s = setup()
    for (const op of ['code', 'renew', 'disconnect'] as const) {
      for (const method of ['GET', 'PUT', 'DELETE', 'PATCH']) {
        const r = await run(s, op, { method, body: method === 'GET' ? undefined : '{}' })
        expect(r.status).toBe(405)
        expect(errorOf(r)?.code).toBe('method_not_allowed')
        expect(r.text).not.toContain(CODE)
        expect(r.text).not.toContain(EMAIL)
      }
    }
    expect(s.oauth.exchangeCode).not.toHaveBeenCalled()
    expect(s.oauth.refresh).not.toHaveBeenCalled()
    expect(s.oauth.revoke).not.toHaveBeenCalled()
    expect(s.grants.get).not.toHaveBeenCalled()
    expect(s.authorize).not.toHaveBeenCalled()
  })

  it('nothing configured: code, renew and disconnect answer 503 not_configured', async () => {
    for (const missing of ['oauth', 'cipher', 'grants'] as const) {
      const s = setup()
      const deps = { ...s.deps, [missing]: null } as AuthRouteDeps
      const code = await run(s, 'code', { body: { code: CODE, codeVerifier: VERIFIER } }, env(), deps)
      expect(code.status).toBe(503)
      expect(code.json.error?.code).toBe('not_configured')
      const renew = await run(s, 'renew', { token: ID_TOKEN }, env(), deps)
      expect(renew.status).toBe(503)
      expect(renew.json.error?.code).toBe('not_configured')
      const disconnect = await run(s, 'disconnect', { token: ID_TOKEN }, env(), deps)
      expect(disconnect.status).toBe(503)
      expect(disconnect.json.error?.code).toBe('not_configured')
      expect(s.oauth.exchangeCode).not.toHaveBeenCalled()
      expect(s.oauth.refresh).not.toHaveBeenCalled()
      expect(s.oauth.revoke).not.toHaveBeenCalled()
      expect(s.grants.get).not.toHaveBeenCalled()
      expect(s.grants.put).not.toHaveBeenCalled()
      // The route is switched off before sign-in work or any store read.
      expect(s.authorize).not.toHaveBeenCalled()
    }
  })
})

describe('handleAuth: /v1/auth/code checks before Google is called', () => {
  const good = { code: CODE, codeVerifier: VERIFIER }

  it('requires an Origin header on the allowed list', async () => {
    const s = setup()
    const missing = await run(s, 'code', { origin: null, body: good })
    expect(missing.status).toBe(403)
    expect(errorOf(missing)?.code).toBe('origin_not_allowed')
    const bad = await run(s, 'code', { origin: 'https://evil.example', body: good })
    expect(bad.status).toBe(403)
    expect(errorOf(bad)?.code).toBe('origin_not_allowed')
    expect(s.oauth.exchangeCode).not.toHaveBeenCalled()
  })

  it('uses the Origin header as the redirect address base, never a body field', async () => {
    const s = setup()
    const r = await run(s, 'code', { origin: OTHER_ORIGIN, body: good })
    expect(r.status).toBe(200)
    expect(s.oauth.exchangeCode).toHaveBeenCalledWith({ code: CODE, codeVerifier: VERIFIER, redirectUri: OTHER_ORIGIN + '/' })
  })

  it('refuses a body over 8 KB with 413 and accepts a body of exactly 8 KB', async () => {
    const s = setup()
    const base = JSON.stringify(good)
    const exact = base + ' '.repeat(8192 - base.length)
    expect(new TextEncoder().encode(exact).length).toBe(8192)
    const ok = await run(s, 'code', { raw: exact })
    expect(ok.status).toBe(200)
    expect(s.oauth.exchangeCode).toHaveBeenCalledTimes(1)
    s.oauth.exchangeCode.mockClear()

    const over = base + ' '.repeat(8193 - base.length)
    expect(new TextEncoder().encode(over).length).toBe(8193)
    const tooLarge = await run(s, 'code', { raw: over })
    expect(tooLarge.status).toBe(413)
    expect(errorOf(tooLarge)?.code).toBe('payload_too_large')
    // Bytes, not characters: a multi-byte body under 8,192 characters can still be over.
    const multi = JSON.stringify({ code: 'c', codeVerifier: 'A'.repeat(43) }) + ' '.repeat(8190) + 'é'
    expect(new TextEncoder().encode(multi).length).toBeGreaterThan(8192)
    const tooLargeBytes = await run(s, 'code', { raw: multi })
    expect(tooLargeBytes.status).toBe(413)
    expect(errorOf(tooLargeBytes)?.code).toBe('payload_too_large')
    expect(s.oauth.exchangeCode).not.toHaveBeenCalled()
  })

  it.each([
    ['not JSON', '{not json'],
    ['empty body', ''],
    ['array', '[]'],
    ['null', 'null'],
    ['string', '"x"'],
    ['missing codeVerifier', JSON.stringify({ code: CODE })],
    ['missing code', JSON.stringify({ codeVerifier: VERIFIER })],
    ['unknown field', JSON.stringify({ ...good, redirectUri: 'https://evil.example/' })],
    ['extra harmless field', JSON.stringify({ ...good, extra: 1 })],
    ['empty code', JSON.stringify({ code: '', codeVerifier: VERIFIER })],
    ['code too long', JSON.stringify({ code: 'c'.repeat(2049), codeVerifier: VERIFIER })],
    ['code not a string', JSON.stringify({ code: 123, codeVerifier: VERIFIER })],
    ['verifier too short', JSON.stringify({ code: CODE, codeVerifier: 'A'.repeat(42) })],
    ['verifier too long', JSON.stringify({ code: CODE, codeVerifier: 'A'.repeat(129) })],
    ['verifier has a space', JSON.stringify({ code: CODE, codeVerifier: 'A'.repeat(42) + ' ' })],
    ['verifier has a plus', JSON.stringify({ code: CODE, codeVerifier: 'A'.repeat(42) + '+' })],
    ['verifier has a slash', JSON.stringify({ code: CODE, codeVerifier: 'A'.repeat(42) + '/' })],
    ['verifier not a string', JSON.stringify({ code: CODE, codeVerifier: 43 })],
  ])('%s is 400 bad_request and calls Google zero times', async (_label, raw) => {
    const s = setup()
    const r = await run(s, 'code', { raw })
    expect(r.status).toBe(400)
    expect(errorOf(r)?.code).toBe('bad_request')
    expect(errorOf(r)?.message).toBe('The request is missing a valid field.')
    expect(s.oauth.exchangeCode).not.toHaveBeenCalled()
    expect(s.grants.put).not.toHaveBeenCalled()
  })

  it('accepts the boundary values: 1 and 2048 char code and a 43 or 128 char verifier of the allowed set', async () => {
    const s = setup()
    const allowedVerifier = 'aZ09-._~'.repeat(6).slice(0, 43)
    const cases = [
      { code: 'c', codeVerifier: 'a'.repeat(43) },
      { code: 'c'.repeat(2048), codeVerifier: 'a'.repeat(128) },
      { code: CODE, codeVerifier: allowedVerifier },
    ]
    for (const body of cases) {
      const r = await run(s, 'code', { body })
      expect(r.status).toBe(200)
    }
    expect(s.oauth.exchangeCode).toHaveBeenCalledTimes(cases.length)
  })

  it('Google refused is 401 unauthenticated, unavailable is 503 upstream_unavailable, and no detail leaks', async () => {
    const refused = setup({ exchange: async () => ({ ok: false, reason: 'refused' }) })
    const r1 = await run(refused, 'code', { body: good })
    expect(r1.status).toBe(401)
    expect(errorOf(r1)?.code).toBe('unauthenticated')
    expect(r1.text).not.toContain(GOOGLE_DETAIL)
    expect(r1.text).not.toContain(CODE)

    const unavailable = setup({ exchange: async () => ({ ok: false, reason: 'unavailable' }) })
    const r2 = await run(unavailable, 'code', { body: good })
    expect(r2.status).toBe(503)
    expect(errorOf(r2)?.code).toBe('upstream_unavailable')

    const thrown = setup({ exchange: async () => {
      throw new Error(GOOGLE_DETAIL)
    } })
    const r3 = await run(thrown, 'code', { body: good })
    expect(r3.status).toBe(503)
    expect(errorOf(r3)?.code).toBe('upstream_unavailable')
    expect(r3.text).not.toContain(GOOGLE_DETAIL)
    expect(thrown.grants.put).not.toHaveBeenCalled()
  })
})

describe('handleAuth: /v1/auth/code identity, approval and storage', () => {
  const good = { code: CODE, codeVerifier: VERIFIER }

  it('no ID token or an ID token that fails verification gives 401 and stores nothing', async () => {
    const noId = setup({ exchange: async () => ({ ok: true, tokens: tokens({ idToken: null }) }) })
    const r1 = await run(noId, 'code', { body: good })
    expect(r1.status).toBe(401)
    expect(errorOf(r1)?.code).toBe('unauthenticated')
    expect(noId.verify).not.toHaveBeenCalled()
    expect(noId.allowList.isAllowed).not.toHaveBeenCalled()
    expect(noId.grants.put).not.toHaveBeenCalled()

    const bad = setup({ verify: async () => ({ ok: false, reason: 'bad_signature' }) })
    const r2 = await run(bad, 'code', { body: good })
    expect(r2.status).toBe(401)
    expect(errorOf(r2)?.code).toBe('unauthenticated')
    expect(bad.allowList.isAllowed).not.toHaveBeenCalled()
    expect(bad.grants.put).not.toHaveBeenCalled()
    expect(r2.text).not.toContain(ID_TOKEN)
  })

  it('keys_unavailable is 503 upstream_unavailable, as authorize maps it', async () => {
    const s = setup({ verify: async () => ({ ok: false, reason: 'keys_unavailable' }) })
    const r = await run(s, 'code', { body: good })
    expect(r.status).toBe(503)
    expect(errorOf(r)?.code).toBe('upstream_unavailable')
    expect(s.grants.put).not.toHaveBeenCalled()
    expect(s.allowList.isAllowed).not.toHaveBeenCalled()
  })

  it('verify is called with the client id, the injected clock and fetchJwks', async () => {
    const now = vi.fn(() => new Date('2030-01-15T12:00:00Z'))
    const s = setup({ now })
    await run(s, 'code', { body: good })
    expect(s.verify).toHaveBeenCalledTimes(1)
    const [token, deps] = s.verify.mock.calls[0] ?? []
    expect(token).toBe(ID_TOKEN)
    expect(deps?.clientId).toBe(CLIENT_ID)
    expect(deps?.nowMs()).toBe(now().getTime())
    expect(deps?.fetchJwks).toBe(s.deps.fetchJwks)
  })

  it('a verify that throws is 503 upstream_unavailable and stores nothing', async () => {
    const s = setup({ verify: async () => {
      throw new Error(GOOGLE_DETAIL)
    } })
    const r = await run(s, 'code', { body: good })
    expect(r.status).toBe(503)
    expect(errorOf(r)?.code).toBe('upstream_unavailable')
    expect(r.text).not.toContain(GOOGLE_DETAIL)
    expect(s.grants.put).not.toHaveBeenCalled()
  })

  it('an allow-list that throws is 503 upstream_unavailable and stores nothing', async () => {
    const s = setup({ isAllowed: async () => {
      throw new Error(GOOGLE_DETAIL)
    } })
    const r = await run(s, 'code', { body: good })
    expect(r.status).toBe(503)
    expect(errorOf(r)?.code).toBe('upstream_unavailable')
    expect(r.text).not.toContain(GOOGLE_DETAIL)
    expect(s.grants.put).not.toHaveBeenCalled()
    expect(s.oauth.revoke).not.toHaveBeenCalled()
  })

  it('an account that is not approved gets 403 not_allowed, withdraws its new tokens through waitUntil and stores nothing', async () => {
    let finishRevoke: (value: boolean) => void = () => undefined
    const revoke = vi.fn(() => new Promise<boolean>((resolve) => {
      finishRevoke = resolve
    }))
    const s = setup({ isAllowed: async () => false, revoke })
    const r = await run(s, 'code', { body: good })
    expect(r.status).toBe(403)
    expect(errorOf(r)?.code).toBe('not_allowed')
    expect(errorOf(r)?.message).toBe('This account is not approved.')
    expect(r.text).not.toContain(EMAIL)
    expect(r.text).not.toContain(ID_TOKEN)
    expect(r.text).not.toContain(CODE)
    expect(r.text).not.toContain(REFRESH)
    expect(s.grants.put).not.toHaveBeenCalled()
    expect(s.grants.get).not.toHaveBeenCalled()
    expect(s.cipher.seal).not.toHaveBeenCalled()
    // The response was already answered while the revoke promise is still pending, registered with waitUntil.
    expect(s.oauth.revoke).toHaveBeenCalledWith(REFRESH)
    expect(s.waitUntil).toHaveBeenCalledTimes(1)
    const work = s.waitUntil.mock.calls[0]?.[0]
    expect(work).toBeInstanceOf(Promise)
    finishRevoke(true)
    await work
  })

  it('withdraws the access token when Google sent no refresh token, and a late revoke failure is swallowed', async () => {
    let rejectRevoke: (error: Error) => void = () => undefined
    const revoke = vi.fn(() => new Promise<boolean>((_resolve, reject) => {
      rejectRevoke = reject
    }))
    const s = setup({
      exchange: async () => ({ ok: true, tokens: tokens({ refreshToken: null }) }),
      isAllowed: async () => false,
      revoke,
    })
    const r = await run(s, 'code', { body: good })
    expect(r.status).toBe(403)
    expect(s.oauth.revoke).toHaveBeenCalledWith(ACCESS)
    const work = s.waitUntil.mock.calls[0]?.[0]
    rejectRevoke(new Error(GOOGLE_DETAIL))
    await expect(work).resolves.toBeUndefined()
  })

  it('stores a refresh token that came with the code, sealed for the account with the injected clock', async () => {
    const s = setup()
    const r = await run(s, 'code', { body: good })
    expect(r.status).toBe(200)
    expect(s.verify).toHaveBeenCalled()
    expect(s.allowList.isAllowed).toHaveBeenCalledWith(EMAIL, SUB)
    expect(s.cipher.seal).toHaveBeenCalledWith(SUB, {
      refreshToken: REFRESH,
      scopes: [...IDENTITY_SCOPES, DRIVE_SCOPE],
    }, SAVED_AT)
    expect(s.grants.put).toHaveBeenCalledWith(SUB, expect.objectContaining({ id: 'sealed-new-1', savedAt: SAVED_AT }))
    const answer = r.json as unknown as AuthAnswer
    expect(answer).toEqual({
      idToken: ID_TOKEN,
      drive: { state: 'granted', accessToken: ACCESS, expiresInSeconds: 3600 },
      needsConsent: false,
    })
    expect(r.response.headers.get('Cache-Control')).toBe('no-store')
  })

  it('drive is granted only for the exact Drive scope string', async () => {
    const cases: [string[], 'granted' | 'off'][] = [
      [[...IDENTITY_SCOPES, DRIVE_SCOPE], 'granted'],
      [[DRIVE_SCOPE], 'granted'],
      [[...IDENTITY_SCOPES], 'off'],
      [[DRIVE_SCOPE + '.extra'], 'off'],
      [[DRIVE_SCOPE.toUpperCase()], 'off'],
      [['https://www.googleapis.com/auth/drive.file'], 'off'],
    ]
    for (const [scopes, expected] of cases) {
      const s = setup({ exchange: async () => ({ ok: true, tokens: tokens({ scopes }) }) })
      const r = await run(s, 'code', { body: good })
      expect(r.status).toBe(200)
      const answer = r.json as unknown as AuthAnswer
      expect(answer.drive.state).toBe(expected)
      if (expected === 'off') {
        expect(answer.drive).toEqual({ state: 'off' })
        expect(r.text).not.toContain(ACCESS)
      } else {
        expect(answer.drive).toEqual({ state: 'granted', accessToken: ACCESS, expiresInSeconds: 3600 })
      }
    }
  })

  it('a sign-in never fails because storing failed: seal failure or put failure gives needsConsent true', async () => {
    const sealFail = setup({ seal: async () => {
      throw new Error(GOOGLE_DETAIL)
    } })
    const r1 = await run(sealFail, 'code', { body: good })
    expect(r1.status).toBe(200)
    expect((r1.json as unknown as AuthAnswer).needsConsent).toBe(true)
    expect((r1.json as unknown as AuthAnswer).idToken).toBe(ID_TOKEN)
    expect(sealFail.grants.put).not.toHaveBeenCalled()

    const putFail = setup()
    putFail.grants.put.mockRejectedValueOnce(new Error(GOOGLE_DETAIL))
    const r2 = await run(putFail, 'code', { body: good })
    expect(r2.status).toBe(200)
    expect((r2.json as unknown as AuthAnswer).needsConsent).toBe(true)
    expect((r2.json as unknown as AuthAnswer).drive).toEqual({ state: 'granted', accessToken: ACCESS, expiresInSeconds: 3600 })
    expect(r2.text).not.toContain(GOOGLE_DETAIL)
  })

  it('no refresh token: keeps a stored grant that opens and answers needsConsent false', async () => {
    const storedGrant = sealed()
    const s = setup({
      exchange: async () => ({ ok: true, tokens: tokens({ refreshToken: null }) }),
      stored: { [SUB]: storedGrant },
    })
    const r = await run(s, 'code', { body: good })
    expect(r.status).toBe(200)
    expect(s.cipher.open).toHaveBeenCalledWith(SUB, storedGrant)
    expect(s.grants.put).not.toHaveBeenCalled()
    expect(s.grants.remove).not.toHaveBeenCalled()
    const answer = r.json as unknown as AuthAnswer
    expect(answer.needsConsent).toBe(false)
    expect(answer.idToken).toBe(ID_TOKEN)
    expect(s.stored.get(SUB)).toEqual(storedGrant)
  })

  it('no refresh token: nothing stored or a stored grant that does not open gives needsConsent true', async () => {
    const none = setup({ exchange: async () => ({ ok: true, tokens: tokens({ refreshToken: null }) }) })
    const r1 = await run(none, 'code', { body: good })
    expect(r1.status).toBe(200)
    expect((r1.json as unknown as AuthAnswer).needsConsent).toBe(true)
    expect(none.cipher.open).not.toHaveBeenCalled()
    expect(none.grants.put).not.toHaveBeenCalled()

    const damaged = setup({
      exchange: async () => ({ ok: true, tokens: tokens({ refreshToken: null }) }),
      stored: { [SUB]: sealed({ data: 'damaged' }) },
      open: async () => null,
    })
    const r2 = await run(damaged, 'code', { body: good })
    expect(r2.status).toBe(200)
    expect((r2.json as unknown as AuthAnswer).needsConsent).toBe(true)
    expect(damaged.grants.put).not.toHaveBeenCalled()
    expect(damaged.grants.remove).not.toHaveBeenCalled()

    const openThrows = setup({
      exchange: async () => ({ ok: true, tokens: tokens({ refreshToken: null }) }),
      stored: { [SUB]: sealed() },
      open: async () => {
        throw new Error('damaged seal')
      },
    })
    const r3 = await run(openThrows, 'code', { body: good })
    expect(r3.status).toBe(200)
    expect((r3.json as unknown as AuthAnswer).needsConsent).toBe(true)
  })

  it('no refresh token: a grant store that rejects still signs in with needsConsent true', async () => {
    const s = setup({ exchange: async () => ({ ok: true, tokens: tokens({ refreshToken: null }) }) })
    s.grants.get.mockRejectedValueOnce(new Error(GOOGLE_DETAIL))
    const r = await run(s, 'code', { body: good })
    expect(r.status).toBe(200)
    expect((r.json as unknown as AuthAnswer).needsConsent).toBe(true)
    expect((r.json as unknown as AuthAnswer).idToken).toBe(ID_TOKEN)
    expect(r.text).not.toContain(GOOGLE_DETAIL)
  })

  it('two sign-ins at once for two accounts keep their grants apart and each answers its own identity', async () => {
    const verify = async (token: string | null): Promise<VerifyResult> => {
      if (token === 'fake-id-a') return { ok: true, identity: { email: EMAIL, sub: 'sub-a' } }
      if (token === 'fake-id-b') return { ok: true, identity: { email: EMAIL, sub: 'sub-b' } }
      return { ok: false, reason: 'malformed' }
    }
    const s = setup({
      verify,
      exchange: async (o) => ({ ok: true, tokens: tokens({
        idToken: o.code === 'code-a' ? 'fake-id-a' : 'fake-id-b',
        refreshToken: o.code === 'code-a' ? 'fake-refresh-a' : 'fake-refresh-b',
      }) }),
      seal: async (account, grant, savedAt) => sealed({ id: 'sealed-' + account, data: grant.refreshToken, savedAt }),
    })
    const [ra, rb] = await Promise.all([
      run(s, 'code', { body: { code: 'code-a', codeVerifier: VERIFIER } }),
      run(s, 'code', { body: { code: 'code-b', codeVerifier: 'B'.repeat(43) } }),
    ])
    expect(ra.status).toBe(200)
    expect(rb.status).toBe(200)
    expect(s.stored.get('sub-a')?.data).toBe('fake-refresh-a')
    expect(s.stored.get('sub-b')?.data).toBe('fake-refresh-b')
    expect((ra.json as unknown as AuthAnswer).idToken).toBe('fake-id-a')
    expect((rb.json as unknown as AuthAnswer).idToken).toBe('fake-id-b')
  })

  it('no logging and no secret in any answer', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug', 'trace'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => undefined))
    try {
      const s = setup()
      const ok = await run(s, 'code', { body: good })
      expect(ok.status).toBe(200)
      const bad = await run(s, 'code', { body: { code: CODE, codeVerifier: 'short' } })
      expect(bad.status).toBe(400)
      const refused = setup({ exchange: async () => ({ ok: false, reason: 'unavailable' }) })
      const failed = await run(refused, 'code', { body: good })
      for (const text of [bad.text, failed.text]) {
        for (const secret of [CODE, VERIFIER, REFRESH, ACCESS, ID_TOKEN, EMAIL, GOOGLE_DETAIL]) {
          expect(text).not.toContain(secret)
        }
      }
      for (const spy of spies) expect(spy).toHaveBeenCalledTimes(0)
    } finally {
      for (const spy of spies) spy.mockRestore()
    }
  })
})

describe('handleAuth: /v1/auth/renew', () => {
  const storedGrant = sealed()

  it('uses deps.authorize and returns its refusal unchanged', async () => {
    const refused = new Response(JSON.stringify({ error: { code: 'not_allowed', message: 'no' } }), { status: 403 })
    const s = setup({ authorize: async () => ({ ok: false, response: refused }) })
    const response = await handleAuth(req('renew', { token: ID_TOKEN }), env(), s.deps, 'renew')
    expect(response).toBe(refused)
    expect(s.authorize).toHaveBeenCalledWith(expect.any(Request), expect.anything(), s.deps)
    expect(s.grants.get).not.toHaveBeenCalled()
    expect(s.oauth.refresh).not.toHaveBeenCalled()
  })

  it('an authorize that throws is 503 upstream_unavailable', async () => {
    const s = setup({ authorize: async () => {
      throw new Error(GOOGLE_DETAIL)
    } })
    const r = await run(s, 'renew', { token: ID_TOKEN })
    expect(r.status).toBe(503)
    expect(errorOf(r)?.code).toBe('upstream_unavailable')
    expect(r.text).not.toContain(GOOGLE_DETAIL)
    expect(s.oauth.refresh).not.toHaveBeenCalled()
  })

  it('takes the grant of the caller account, refreshes it, verifies the new ID token and stores a rotated token', async () => {
    const s = setup({ stored: { [SUB]: storedGrant } })
    const r = await run(s, 'renew', { token: ID_TOKEN })
    expect(r.status).toBe(200)
    expect(s.grants.get).toHaveBeenCalledWith(SUB)
    expect(s.cipher.open).toHaveBeenCalledWith(SUB, storedGrant)
    expect(s.oauth.refresh).toHaveBeenCalledWith(REFRESH)
    expect(s.verify).toHaveBeenCalledTimes(1)
    expect(s.verify.mock.calls[0]?.[0]).toBe(NEW_ID_TOKEN)
    expect(s.cipher.seal).toHaveBeenCalledWith(SUB, {
      refreshToken: ROTATED,
      scopes: [...IDENTITY_SCOPES, DRIVE_SCOPE],
    }, SAVED_AT)
    expect(s.grants.put).toHaveBeenCalledWith(SUB, expect.objectContaining({ id: 'sealed-new-1' }))
    const answer = r.json as unknown as AuthAnswer
    expect(answer).toEqual({
      idToken: NEW_ID_TOKEN,
      drive: { state: 'granted', accessToken: ACCESS, expiresInSeconds: 3600 },
      needsConsent: false,
    })
  })

  it('keeps the stored grant when Google sends no rotated refresh token', async () => {
    const s = setup({
      stored: { [SUB]: storedGrant },
      refresh: async () => ({ ok: true, tokens: tokens({ refreshToken: null, idToken: NEW_ID_TOKEN }) }),
    })
    const r = await run(s, 'renew', { token: ID_TOKEN })
    expect(r.status).toBe(200)
    expect(s.cipher.seal).not.toHaveBeenCalled()
    expect(s.grants.put).not.toHaveBeenCalled()
    expect((r.json as unknown as AuthAnswer).needsConsent).toBe(false)
  })

  it('a new ID token that is missing leaves idToken null and the session runs to its end', async () => {
    const s = setup({
      stored: { [SUB]: storedGrant },
      refresh: async () => ({ ok: true, tokens: tokens({ refreshToken: null, idToken: null, scopes: [...IDENTITY_SCOPES] }) }),
    })
    const r = await run(s, 'renew', { token: ID_TOKEN })
    expect(r.status).toBe(200)
    expect(s.verify).not.toHaveBeenCalled()
    expect(r.json).toEqual({ idToken: null, drive: { state: 'off' }, needsConsent: false })
  })

  it('a new ID token that fails verification or names another account is 401 and stores nothing', async () => {
    const badVerify = setup({
      stored: { [SUB]: storedGrant },
      verify: async () => ({ ok: false, reason: 'bad_signature' }),
    })
    const r1 = await run(badVerify, 'renew', { token: ID_TOKEN })
    expect(r1.status).toBe(401)
    expect(errorOf(r1)?.code).toBe('unauthenticated')
    expect(r1.text).not.toContain(NEW_ID_TOKEN)
    expect(badVerify.cipher.seal).not.toHaveBeenCalled()
    expect(badVerify.grants.put).not.toHaveBeenCalled()
    expect(badVerify.grants.remove).not.toHaveBeenCalled()

    const keysDown = setup({
      stored: { [SUB]: storedGrant },
      verify: async () => ({ ok: false, reason: 'keys_unavailable' }),
    })
    const r2 = await run(keysDown, 'renew', { token: ID_TOKEN })
    expect(r2.status).toBe(503)
    expect(errorOf(r2)?.code).toBe('upstream_unavailable')
    expect(keysDown.grants.put).not.toHaveBeenCalled()

    const otherAccount = setup({
      stored: { [SUB]: storedGrant },
      verify: async () => ({ ok: true, identity: { email: EMAIL, sub: OTHER_SUB } }),
    })
    const r3 = await run(otherAccount, 'renew', { token: ID_TOKEN })
    expect(r3.status).toBe(401)
    expect(errorOf(r3)?.code).toBe('unauthenticated')
    expect(otherAccount.cipher.seal).not.toHaveBeenCalled()
    expect(otherAccount.grants.put).not.toHaveBeenCalled()
    expect(r3.text).not.toContain(ID_TOKEN)
  })

  it('a new ID token verification that throws is 503 upstream_unavailable and stores nothing', async () => {
    const s = setup({
      stored: { [SUB]: storedGrant },
      verify: async () => {
        throw new Error(GOOGLE_DETAIL)
      },
    })
    const r = await run(s, 'renew', { token: ID_TOKEN })
    expect(r.status).toBe(503)
    expect(errorOf(r)?.code).toBe('upstream_unavailable')
    expect(r.text).not.toContain(GOOGLE_DETAIL)
    expect(s.grants.put).not.toHaveBeenCalled()
    expect(s.grants.remove).not.toHaveBeenCalled()
  })

  it('nothing stored or a stored grant that does not open answers 200 with idToken null, drive off and needsConsent true', async () => {
    const none = setup()
    const r1 = await run(none, 'renew', { token: ID_TOKEN })
    expect(r1.status).toBe(200)
    expect(r1.json).toEqual({ idToken: null, drive: { state: 'off' }, needsConsent: true })
    expect(none.oauth.refresh).not.toHaveBeenCalled()

    const damaged = setup({
      stored: { [SUB]: sealed({ data: 'damaged' }) },
      open: async () => null,
    })
    const r2 = await run(damaged, 'renew', { token: ID_TOKEN })
    expect(r2.status).toBe(200)
    expect(r2.json).toEqual({ idToken: null, drive: { state: 'off' }, needsConsent: true })
    expect(damaged.oauth.refresh).not.toHaveBeenCalled()
    expect(damaged.grants.remove).not.toHaveBeenCalled()
  })

  it('a body over 8 KB on renew or disconnect is 413 payload_too_large before sign-in', async () => {
    for (const op of ['renew', 'disconnect'] as const) {
      const s = setup()
      const r = await run(s, op, { token: ID_TOKEN, raw: 'x'.repeat(8193) })
      expect(r.status).toBe(413)
      expect(errorOf(r)?.code).toBe('payload_too_large')
      expect(s.authorize).not.toHaveBeenCalled()
      expect(s.oauth.revoke).not.toHaveBeenCalled()
      expect(s.grants.get).not.toHaveBeenCalled()
    }
  })

  it('a grant store that cannot be read is 503 upstream_unavailable and calls no Google refresh', async () => {
    const s = setup()
    s.grants.get.mockRejectedValueOnce(new Error(GOOGLE_DETAIL))
    const r = await run(s, 'renew', { token: ID_TOKEN })
    expect(r.status).toBe(503)
    expect(errorOf(r)?.code).toBe('upstream_unavailable')
    expect(r.text).not.toContain(GOOGLE_DETAIL)
    expect(s.oauth.refresh).not.toHaveBeenCalled()
  })

  it('Google refused removes exactly the grant id that was tried and answers 200 with idToken null, drive off and needsConsent true', async () => {
    const s = setup({
      stored: { [SUB]: storedGrant },
      refresh: async () => ({ ok: false, reason: 'refused' }),
    })
    const r = await run(s, 'renew', { token: ID_TOKEN })
    expect(r.status).toBe(200)
    expect(r.json).toEqual({ idToken: null, drive: { state: 'off' }, needsConsent: true })
    expect(s.grants.remove).toHaveBeenCalledWith(SUB, storedGrant.id)
    expect(s.grants.put).not.toHaveBeenCalled()
    expect(s.stored.has(SUB)).toBe(false)
  })

  it('a refused grant whose removal rejects still answers 200 with needsConsent true', async () => {
    const s = setup({
      stored: { [SUB]: storedGrant },
      refresh: async () => ({ ok: false, reason: 'refused' }),
    })
    s.grants.remove.mockRejectedValueOnce(new Error(GOOGLE_DETAIL))
    const r = await run(s, 'renew', { token: ID_TOKEN })
    expect(r.status).toBe(200)
    expect(r.json).toEqual({ idToken: null, drive: { state: 'off' }, needsConsent: true })
    expect(r.text).not.toContain(GOOGLE_DETAIL)
  })

  it('Google being down is 503 and removes and stores nothing', async () => {
    const s = setup({
      stored: { [SUB]: storedGrant },
      refresh: async () => ({ ok: false, reason: 'unavailable' }),
    })
    const r = await run(s, 'renew', { token: ID_TOKEN })
    expect(r.status).toBe(503)
    expect(errorOf(r)?.code).toBe('upstream_unavailable')
    expect(s.grants.remove).not.toHaveBeenCalled()
    expect(s.grants.put).not.toHaveBeenCalled()
    expect(s.stored.get(SUB)).toEqual(storedGrant)
  })

  it('a refresh call that throws is 503 and leaves the grant alone', async () => {
    const s = setup({
      stored: { [SUB]: storedGrant },
      refresh: async () => {
        throw new Error(GOOGLE_DETAIL)
      },
    })
    const r = await run(s, 'renew', { token: ID_TOKEN })
    expect(r.status).toBe(503)
    expect(r.text).not.toContain(GOOGLE_DETAIL)
    expect(s.grants.remove).not.toHaveBeenCalled()
    expect(s.stored.get(SUB)).toEqual(storedGrant)
  })

  it('a rotated token that cannot be stored still answers with the new session and needsConsent true', async () => {
    const s = setup({ stored: { [SUB]: storedGrant } })
    s.grants.put.mockRejectedValueOnce(new Error(GOOGLE_DETAIL))
    const r = await run(s, 'renew', { token: ID_TOKEN })
    expect(r.status).toBe(200)
    const answer = r.json as unknown as AuthAnswer
    expect(answer.idToken).toBe(NEW_ID_TOKEN)
    expect(answer.needsConsent).toBe(true)
    expect(answer.drive).toEqual({ state: 'granted', accessToken: ACCESS, expiresInSeconds: 3600 })
    expect(r.text).not.toContain(GOOGLE_DETAIL)
  })

  it('two renewals at once: a refused one removes only the id it read, so a newer rotated grant survives', async () => {
    let resolveRefused: (value: GoogleTokenResult) => void = () => undefined
    const refusedPromise = new Promise<GoogleTokenResult>((resolve) => {
      resolveRefused = resolve
    })
    const s = setup({ stored: { [SUB]: storedGrant } })
    s.oauth.refresh
      .mockImplementationOnce(() => refusedPromise)
      .mockImplementationOnce(async () => ({ ok: true, tokens: tokens({ refreshToken: ROTATED, idToken: NEW_ID_TOKEN }) }))
    const first = run(s, 'renew', { token: ID_TOKEN })
    const second = run(s, 'renew', { token: ID_TOKEN })
    const r2 = await second
    expect(r2.status).toBe(200)
    expect(s.stored.get(SUB)?.id).toBe('sealed-new-1')
    resolveRefused({ ok: false, reason: 'refused' })
    const r1 = await first
    expect(r1.status).toBe(200)
    expect(r1.json).toEqual({ idToken: null, drive: { state: 'off' }, needsConsent: true })
    expect(s.grants.remove).toHaveBeenCalledWith(SUB, storedGrant.id)
    expect(s.stored.get(SUB)?.id).toBe('sealed-new-1')
  })
})

describe('handleAuth: /v1/auth/disconnect', () => {
  const storedGrant = sealed()

  it('uses deps.authorize and returns its refusal unchanged', async () => {
    const refused = new Response(JSON.stringify({ error: { code: 'unauthenticated', message: 'no' } }), { status: 401 })
    const s = setup({ authorize: async () => ({ ok: false, response: refused }) })
    const response = await handleAuth(req('disconnect', { token: ID_TOKEN }), env(), s.deps, 'disconnect')
    expect(response).toBe(refused)
    expect(s.grants.get).not.toHaveBeenCalled()
    expect(s.oauth.revoke).not.toHaveBeenCalled()
  })

  it('an authorize that throws is 503 upstream_unavailable', async () => {
    const s = setup({ authorize: async () => {
      throw new Error(GOOGLE_DETAIL)
    } })
    const r = await run(s, 'disconnect', { token: ID_TOKEN })
    expect(r.status).toBe(503)
    expect(errorOf(r)?.code).toBe('upstream_unavailable')
    expect(r.text).not.toContain(GOOGLE_DETAIL)
  })

  it('withdraws at Google first, then deletes the stored grant and answers disconnected true', async () => {
    const order: string[] = []
    const s = setup({ stored: { [SUB]: storedGrant } })
    s.oauth.revoke.mockImplementation(async () => {
      order.push('revoke')
      return true
    })
    s.grants.remove.mockImplementation(async (account, id) => {
      order.push('remove')
      if (id === storedGrant.id) s.stored.delete(account)
    })
    const r = await run(s, 'disconnect', { token: ID_TOKEN })
    expect(r.status).toBe(200)
    expect(r.json).toEqual({ disconnected: true } satisfies AuthDisconnectResponse)
    expect(s.cipher.open).toHaveBeenCalledWith(SUB, storedGrant)
    expect(s.oauth.revoke).toHaveBeenCalledWith(REFRESH)
    expect(s.grants.remove).toHaveBeenCalledWith(SUB, storedGrant.id)
    expect(order).toEqual(['revoke', 'remove'])
    expect(s.stored.has(SUB)).toBe(false)
  })

  it('nothing stored answers 200 without calling Google', async () => {
    const s = setup()
    const r = await run(s, 'disconnect', { token: ID_TOKEN })
    expect(r.status).toBe(200)
    expect(r.json).toEqual({ disconnected: true })
    expect(s.oauth.revoke).not.toHaveBeenCalled()
    expect(s.grants.remove).not.toHaveBeenCalled()
  })

  it('a stored grant that does not open counts as nothing stored and answers 200 without calling Google', async () => {
    const s = setup({
      stored: { [SUB]: sealed({ data: 'damaged' }) },
      open: async () => null,
    })
    const r = await run(s, 'disconnect', { token: ID_TOKEN })
    expect(r.status).toBe(200)
    expect(r.json).toEqual({ disconnected: true })
    expect(s.oauth.revoke).not.toHaveBeenCalled()
    expect(s.grants.remove).not.toHaveBeenCalled()
  })

  it('a grant store that cannot be read is 503 and calls nothing', async () => {
    const s = setup()
    s.grants.get.mockRejectedValueOnce(new Error(GOOGLE_DETAIL))
    const r = await run(s, 'disconnect', { token: ID_TOKEN })
    expect(r.status).toBe(503)
    expect(errorOf(r)?.code).toBe('upstream_unavailable')
    expect(s.oauth.revoke).not.toHaveBeenCalled()
  })

  it('when Google cannot be reached the answer is 503 and the grant stays so it can be tried again', async () => {
    for (const revoke of [
      async (): Promise<boolean> => false,
      async (): Promise<boolean> => {
        throw new Error(GOOGLE_DETAIL)
      },
    ]) {
      const s = setup({ stored: { [SUB]: storedGrant }, revoke })
      const r = await run(s, 'disconnect', { token: ID_TOKEN })
      expect(r.status).toBe(503)
      expect(errorOf(r)?.code).toBe('upstream_unavailable')
      expect(r.text).not.toContain(GOOGLE_DETAIL)
      expect(s.grants.remove).not.toHaveBeenCalled()
      expect(s.stored.get(SUB)).toEqual(storedGrant)
    }
  })

  it('a delete that fails after Google withdrew the token is 503 and the grant stays for a retry', async () => {
    const s = setup({ stored: { [SUB]: storedGrant } })
    s.grants.remove.mockRejectedValueOnce(new Error(GOOGLE_DETAIL))
    const r = await run(s, 'disconnect', { token: ID_TOKEN })
    expect(r.status).toBe(503)
    expect(errorOf(r)?.code).toBe('upstream_unavailable')
    expect(r.text).not.toContain(GOOGLE_DETAIL)
    expect(s.stored.get(SUB)).toEqual(storedGrant)
  })

  it('no logging and no secret in an error answer', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug', 'trace'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => undefined))
    try {
      const s = setup({ stored: { [SUB]: storedGrant }, revoke: async () => false })
      const r = await run(s, 'disconnect', { token: ID_TOKEN })
      expect(r.status).toBe(503)
      for (const secret of [REFRESH, ID_TOKEN, ACCESS, EMAIL, GOOGLE_DETAIL]) expect(r.text).not.toContain(secret)
      for (const spy of spies) expect(spy).toHaveBeenCalledTimes(0)
    } finally {
      for (const spy of spies) spy.mockRestore()
    }
  })
})
