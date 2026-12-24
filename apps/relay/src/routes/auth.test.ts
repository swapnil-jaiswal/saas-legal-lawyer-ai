// Unit tests for routes/auth.ts: the rules of docs/ONE_SIGN_IN.md that touch the relay's sign-in routes.
// All pieces outside this file are fakes; no network and no real timers. Invented strings only.
import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { DRIVE_APPDATA_SCOPE, RENEWAL_LIFETIME_MS } from '@arzi/core/apiAuth'
import type { AuthCodeAnswer, AuthDisconnectResponse, AuthRenewAnswer, AuthSignOutResponse } from '@arzi/core/apiAuth'
import type { Limits, UsageRecord } from '@arzi/core/types'
import type { Env } from '../env'
import type { AllowList, AuthorizeResult, VerifyGoogleIdToken, VerifyResult } from '../signatures'
import type { AuthOperation, AuthRouteDeps, GoogleOAuth, GoogleTokenResult, GoogleTokens, Grant, GrantCipher,
  GrantStore, RenewableSession, RevokeResult, SealedGrant } from '../signaturesAuth'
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
const BROWSER = 'browser-abcdefghijklmnop'
const REFRESH = 'fake-refresh-1'
const ROTATED = 'fake-refresh-2'
const ACCESS = 'fake-access-1'
const NEW_ACCESS = 'fake-access-2'
const ID_TOKEN = 'fake-id-1'
const NEW_ID_TOKEN = 'fake-id-2'
const GOOGLE_DETAIL = 'google-detail-xyz'
const SAVED_AT = '2030-01-15T12:00:00.000Z'
const NOW_MS = new Date(SAVED_AT).getTime()
const RENEW_KEY_A = 'A'.repeat(43)
const RENEW_KEY_B = 'B'.repeat(43)
const HASH_A = createHash('sha256').update(RENEW_KEY_A).digest('hex')
const HASH_B = createHash('sha256').update(RENEW_KEY_B).digest('hex')
const DRIVE_SCOPE = DRIVE_APPDATA_SCOPE
const IDENTITY_SCOPES = ['openid', 'email', 'profile']

function sha256Hex(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}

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

const session = (p: Partial<RenewableSession> = {}): RenewableSession => ({
  hash: HASH_A,
  drive: true,
  endsAtMs: NOW_MS + RENEWAL_LIFETIME_MS,
  browser: BROWSER,
  ...p,
})

const grant = (p: Partial<Grant> = {}): Grant => ({
  refreshToken: REFRESH,
  scopes: [...IDENTITY_SCOPES, DRIVE_SCOPE],
  ...p,
})

interface SetupOptions {
  exchange?: (o: { code: string; codeVerifier: string; redirectUri: string }) => Promise<GoogleTokenResult>
  refresh?: (refreshToken: string) => Promise<GoogleTokenResult>
  revoke?: (token: string) => Promise<RevokeResult>
  verify?: (token: string | null, deps: { clientId: string; nowMs(): number; fetchJwks(): Promise<unknown[]> }) => Promise<VerifyResult>
  isAllowed?: (email: string, sub: string) => Promise<boolean>
  authorize?: (req: Request, env: Env, deps: unknown) => Promise<AuthorizeResult>
  seal?: (account: string, grant: Grant, savedAt: string) => Promise<SealedGrant>
  open?: (account: string, value: unknown) => Promise<Grant | null>
  stored?: Record<string, SealedGrant>
  sessions?: Record<string, RenewableSession[]>
  now?: () => Date
}

function setup(o: SetupOptions = {}) {
  const oauth = {
    exchangeCode: vi.fn(o.exchange ?? (async (): Promise<GoogleTokenResult> => ({ ok: true, tokens: tokens() }))),
    refresh: vi.fn(o.refresh ?? (async (): Promise<GoogleTokenResult> =>
      ({ ok: true, tokens: tokens({ refreshToken: ROTATED, idToken: NEW_ID_TOKEN, accessToken: NEW_ACCESS }) }))),
    revoke: vi.fn(o.revoke ?? (async (_token: string): Promise<RevokeResult> => 'withdrawn')),
  }
  const verify = vi.fn(o.verify ?? (async (token: string | null): Promise<VerifyResult> =>
    token === null ? { ok: false, reason: 'missing' } : { ok: true, identity: { email: EMAIL, sub: SUB } }))
  const allowList = { isAllowed: vi.fn(o.isAllowed ?? (async (_email: string, _sub: string): Promise<boolean> => true)) }
  const cipher = {
    seal: vi.fn(o.seal ?? (async (_account: string, _grant: Grant, savedAt: string): Promise<SealedGrant> =>
      sealed({ id: 'sealed-new-1', iv: 'fake-iv-2', data: 'fake-data-2', savedAt }))),
    open: vi.fn(o.open ?? (async (_account: string, _value: unknown): Promise<Grant | null> => grant())),
  }
  const stored = new Map<string, SealedGrant>(Object.entries(o.stored ?? {}))
  const sessionStore = new Map<string, Map<string, RenewableSession>>()
  for (const [account, list] of Object.entries(o.sessions ?? {})) {
    sessionStore.set(account, new Map(list.map((entry) => [entry.hash, entry])))
  }
  const grants = {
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
    now: o.now ?? (() => new Date(SAVED_AT)),
    authorize: authorize as unknown as AuthRouteDeps['authorize'],
    respond,
    waitUntil,
    oauth: oauth as unknown as GoogleOAuth,
    cipher: cipher as unknown as GrantCipher,
    grants: grants as unknown as GrantStore,
  }
  return { deps, oauth, verify, allowList, cipher, grants, stored, sessionStore, authorize, waitUntil, respond }
}

let ipCounter = 0
interface ReqOptions {
  method?: string
  origin?: string | null
  body?: unknown
  raw?: string
  token?: string
  ip?: string | null
}

const req = (op: AuthOperation, o: ReqOptions = {}): Request => {
  const headers: Record<string, string> = {}
  if (o.origin !== null) headers.Origin = o.origin ?? ORIGIN
  if (o.token !== undefined) headers.Authorization = 'Bearer ' + o.token
  if (o.ip !== null) headers['CF-Connecting-IP'] = o.ip ?? 'ip-' + String(++ipCounter)
  const method = o.method ?? (op === 'config' ? 'GET' : 'POST')
  const body = o.raw ?? (o.body === undefined ? undefined : JSON.stringify(o.body))
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  return new Request(BASE + '/v1/auth/' + op, {
    method,
    headers,
    body: method === 'GET' || method === 'HEAD' ? undefined : body,
  })
}

const goodCode = { code: CODE, codeVerifier: VERIFIER, drive: true, browser: BROWSER }
const goodSession = { sub: SUB, renewKey: RENEW_KEY_A }

async function run(
  s: ReturnType<typeof setup>,
  op: AuthOperation,
  o: ReqOptions = {},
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
    renewKey?: string | null
    needsConsent?: boolean
    signedOut?: boolean
    disconnected?: boolean
  }
  return { response, text, json, status: response.status }
}

const errorOf = (r: { json: { error?: { code: string; message: string } } }) => r.json.error

const spiesOnConsole = () =>
  (['log', 'info', 'warn', 'error', 'debug', 'trace'] as const).map((m) =>
    vi.spyOn(console, m).mockImplementation(() => undefined))

const SECRETS = [CODE, VERIFIER, REFRESH, ROTATED, ACCESS, NEW_ACCESS, ID_TOKEN, NEW_ID_TOKEN, EMAIL, GOOGLE_DETAIL]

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

describe('handleAuth: methods, configuration, Origin and body envelope', () => {
  const postOps = ['code', 'renew', 'signout', 'disconnect'] as const

  it('non-POST on code, renew, signout and disconnect is 405 before any outside call', async () => {
    const s = setup()
    for (const op of postOps) {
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
    expect(s.grants.signIn).not.toHaveBeenCalled()
    expect(s.authorize).not.toHaveBeenCalled()
  })

  it('nothing configured: code, renew, signout and disconnect answer 503 not_configured', async () => {
    for (const missing of ['oauth', 'cipher', 'grants'] as const) {
      const s = setup()
      const deps = { ...s.deps, [missing]: null } as AuthRouteDeps
      const code = await run(s, 'code', { body: goodCode }, env(), deps)
      expect(code.status).toBe(503)
      expect(code.json.error?.code).toBe('not_configured')
      const renew = await run(s, 'renew', { body: goodSession }, env(), deps)
      expect(renew.status).toBe(503)
      expect(renew.json.error?.code).toBe('not_configured')
      const signout = await run(s, 'signout', { body: goodSession }, env(), deps)
      expect(signout.status).toBe(503)
      expect(signout.json.error?.code).toBe('not_configured')
      const disconnect = await run(s, 'disconnect', { token: ID_TOKEN, body: { driveToken: null } }, env(), deps)
      expect(disconnect.status).toBe(503)
      expect(disconnect.json.error?.code).toBe('not_configured')
      expect(s.oauth.exchangeCode).not.toHaveBeenCalled()
      expect(s.oauth.refresh).not.toHaveBeenCalled()
      expect(s.oauth.revoke).not.toHaveBeenCalled()
      expect(s.grants.get).not.toHaveBeenCalled()
      expect(s.grants.put).not.toHaveBeenCalled()
      expect(s.grants.signIn).not.toHaveBeenCalled()
      expect(s.authorize).not.toHaveBeenCalled()
    }
  })

  it.each(['code', 'renew', 'signout'] as const)('%s requires Origin on the allowed list before any call', async (op) => {
    const s = setup()
    const body = op === 'code' ? goodCode : goodSession
    const missing = await run(s, op, { origin: null, body })
    expect(missing.status).toBe(403)
    expect(errorOf(missing)?.code).toBe('origin_not_allowed')
    const bad = await run(s, op, { origin: 'https://evil.example', body })
    expect(bad.status).toBe(403)
    expect(errorOf(bad)?.code).toBe('origin_not_allowed')
    expect(s.oauth.exchangeCode).not.toHaveBeenCalled()
    expect(s.oauth.refresh).not.toHaveBeenCalled()
    expect(s.grants.findSession).not.toHaveBeenCalled()
    expect(s.grants.removeSession).not.toHaveBeenCalled()
  })

  it('a body over 8 KB is 413 payload_too_large on every POST route before any outside call', async () => {
    for (const op of postOps) {
      const s = setup()
      const body = op === 'code' ? goodCode : op === 'disconnect' ? { driveToken: null } : goodSession
      const base = JSON.stringify(body)
      const over = base + ' '.repeat(8193 - base.length)
      const r = await run(s, op, { token: ID_TOKEN, raw: over })
      expect(r.status).toBe(413)
      expect(errorOf(r)?.code).toBe('payload_too_large')
      expect(s.oauth.exchangeCode).not.toHaveBeenCalled()
      expect(s.oauth.revoke).not.toHaveBeenCalled()
      expect(s.grants.get).not.toHaveBeenCalled()
      expect(s.grants.removeSession).not.toHaveBeenCalled()
      expect(s.authorize).not.toHaveBeenCalled()
    }
  })

  it('/code accepts a body of exactly 8 KB and refuses bytes over it, not characters', async () => {
    const s = setup()
    const base = JSON.stringify(goodCode)
    const exact = base + ' '.repeat(8192 - base.length)
    expect(new TextEncoder().encode(exact).length).toBe(8192)
    const ok = await run(s, 'code', { raw: exact })
    expect(ok.status).toBe(200)
    expect(s.oauth.exchangeCode).toHaveBeenCalledTimes(1)
    s.oauth.exchangeCode.mockClear()

    const multi = JSON.stringify({ code: 'c', codeVerifier: 'A'.repeat(43), drive: false, browser: BROWSER }) + ' '.repeat(8160) + 'é'
    expect(new TextEncoder().encode(multi).length).toBeGreaterThan(8192)
    const tooLarge = await run(s, 'code', { raw: multi })
    expect(tooLarge.status).toBe(413)
    expect(errorOf(tooLarge)?.code).toBe('payload_too_large')
    expect(s.oauth.exchangeCode).not.toHaveBeenCalled()
  })

  it('stops reading a chunked body as soon as it passes 8 KB and does not wait for a cancel that never ends', async () => {
    for (const op of postOps) {
      const s = setup()
      let pulled = 0
      const chunk = new Uint8Array(1024).fill(0x41)
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          if (pulled >= 2_000_000) {
            controller.close()
            return
          }
          pulled += chunk.byteLength
          controller.enqueue(chunk)
        },
        cancel() {
          return new Promise<void>(() => undefined)
        },
      })
      const request = new Request(BASE + '/v1/auth/' + op, {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body,
        duplex: 'half',
      } as RequestInit)
      const response = await handleAuth(request, env(), s.deps, op)
      const json = JSON.parse(await response.text()) as { error?: { code: string } }
      expect(response.status, op).toBe(413)
      expect(json.error?.code, op).toBe('payload_too_large')
      expect(pulled, op).toBeLessThan(20_000)
      expect(s.oauth.exchangeCode).not.toHaveBeenCalled()
      expect(s.oauth.refresh).not.toHaveBeenCalled()
      expect(s.grants.findSession).not.toHaveBeenCalled()
      expect(s.authorize).not.toHaveBeenCalled()
    }
  })

  it.each([
    ['not JSON', '{not json'],
    ['empty body', ''],
    ['array', '[]'],
    ['null', 'null'],
    ['string', '"x"'],
    ['missing drive', JSON.stringify({ code: CODE, codeVerifier: VERIFIER })],
    ['missing codeVerifier', JSON.stringify({ code: CODE, drive: true })],
    ['missing code', JSON.stringify({ codeVerifier: VERIFIER, drive: true })],
    ['drive not a boolean', JSON.stringify({ ...goodCode, drive: 'true' })],
    ['unknown field', JSON.stringify({ ...goodCode, redirectUri: 'https://evil.example/' })],
    ['extra harmless field', JSON.stringify({ ...goodCode, extra: 1 })],
    ['empty code', JSON.stringify({ ...goodCode, code: '' })],
    ['code too long', JSON.stringify({ ...goodCode, code: 'c'.repeat(2049) })],
    ['code not a string', JSON.stringify({ ...goodCode, code: 123 })],
    ['verifier too short', JSON.stringify({ ...goodCode, codeVerifier: 'A'.repeat(42) })],
    ['verifier too long', JSON.stringify({ ...goodCode, codeVerifier: 'A'.repeat(129) })],
    ['verifier has a space', JSON.stringify({ ...goodCode, codeVerifier: 'A'.repeat(42) + ' ' })],
    ['verifier has a plus', JSON.stringify({ ...goodCode, codeVerifier: 'A'.repeat(42) + '+' })],
    ['verifier has a slash', JSON.stringify({ ...goodCode, codeVerifier: 'A'.repeat(42) + '/' })],
    ['verifier not a string', JSON.stringify({ ...goodCode, codeVerifier: 43 })],
    ['missing browser', JSON.stringify({ code: CODE, codeVerifier: VERIFIER, drive: true })],
    ['browser too short', JSON.stringify({ ...goodCode, browser: 'b'.repeat(21) })],
    ['browser too long', JSON.stringify({ ...goodCode, browser: 'b'.repeat(65) })],
    ['browser has a dot', JSON.stringify({ ...goodCode, browser: 'b'.repeat(21) + '.' })],
    ['browser has a slash', JSON.stringify({ ...goodCode, browser: 'b'.repeat(21) + '/' })],
    ['browser not a string', JSON.stringify({ ...goodCode, browser: 22 })],
    ['browser null', JSON.stringify({ ...goodCode, browser: null })],
  ])('/code: %s is 400 bad_request and calls Google zero times', async (_label, raw) => {
    const s = setup()
    const r = await run(s, 'code', { raw })
    expect(r.status).toBe(400)
    expect(errorOf(r)?.code).toBe('bad_request')
    expect(errorOf(r)?.message).toBe('The request is missing a valid field.')
    expect(s.oauth.exchangeCode).not.toHaveBeenCalled()
    expect(s.grants.put).not.toHaveBeenCalled()
    expect(s.grants.signIn).not.toHaveBeenCalled()
  })

  it('/code accepts boundary values: 1 and 2048 char code and 43 or 128 char verifier of the allowed set', async () => {
    const s = setup()
    const allowedVerifier = 'aZ09-._~'.repeat(6).slice(0, 43)
    const cases = [
      { code: 'c', codeVerifier: 'a'.repeat(43), drive: false, browser: 'b'.repeat(22) },
      { code: 'c'.repeat(2048), codeVerifier: 'a'.repeat(128), drive: true, browser: 'b'.repeat(64) },
      { code: CODE, codeVerifier: allowedVerifier, drive: true, browser: BROWSER },
    ]
    for (const body of cases) {
      const r = await run(s, 'code', { body })
      expect(r.status).toBe(200)
    }
    expect(s.oauth.exchangeCode).toHaveBeenCalledTimes(cases.length)
  })

  it.each([
    ['not JSON', '{not json'],
    ['empty body', ''],
    ['array', '[]'],
    ['missing renewKey', JSON.stringify({ sub: SUB })],
    ['missing sub', JSON.stringify({ renewKey: RENEW_KEY_A })],
    ['unknown field', JSON.stringify({ ...goodSession, extra: 1 })],
    ['empty sub', JSON.stringify({ ...goodSession, sub: '' })],
    ['sub too long', JSON.stringify({ ...goodSession, sub: 's'.repeat(256) })],
    ['sub not a string', JSON.stringify({ ...goodSession, sub: 123 })],
    ['renewKey too short', JSON.stringify({ ...goodSession, renewKey: 'A'.repeat(42) })],
    ['renewKey too long', JSON.stringify({ ...goodSession, renewKey: 'A'.repeat(44) })],
    ['renewKey has a plus', JSON.stringify({ ...goodSession, renewKey: 'A'.repeat(42) + '+' })],
    ['renewKey has an equals', JSON.stringify({ ...goodSession, renewKey: 'A'.repeat(42) + '=' })],
    ['renewKey has a slash', JSON.stringify({ ...goodSession, renewKey: 'A'.repeat(42) + '/' })],
    ['renewKey not a string', JSON.stringify({ ...goodSession, renewKey: 43 })],
  ])('/renew and /signout: %s is 400 bad_request and call no storage or Google', async (_label, raw) => {
    for (const op of ['renew', 'signout'] as const) {
      const s = setup({ stored: { [SUB]: sealed() }, sessions: { [SUB]: [session()] } })
      const r = await run(s, op, { raw })
      expect(r.status).toBe(400)
      expect(errorOf(r)?.code).toBe('bad_request')
      expect(s.grants.findSession).not.toHaveBeenCalled()
      expect(s.grants.removeSession).not.toHaveBeenCalled()
      expect(s.oauth.refresh).not.toHaveBeenCalled()
      expect(s.oauth.revoke).not.toHaveBeenCalled()
    }
  })

  it('/renew and /signout accept sub of 1 and 255 chars and a 43 char renewKey', async () => {
    const signout = setup()
    for (const sub of ['s', 's'.repeat(255)]) {
      const r = await run(signout, 'signout', { body: { sub, renewKey: RENEW_KEY_A } })
      expect(r.status).toBe(200)
    }
    const s = setup({
      stored: { [SUB]: sealed() },
      sessions: { [SUB]: [session()] },
    })
    const renew = await run(s, 'renew', { body: goodSession })
    expect(renew.status).toBe(200)
  })

  it.each([
    ['not JSON', '{not json'],
    ['empty body', ''],
    ['array', '[]'],
    ['missing driveToken', JSON.stringify({})],
    ['unknown field', JSON.stringify({ driveToken: null, extra: 1 })],
    ['driveToken not a string or null', JSON.stringify({ driveToken: 12 })],
  ])('/disconnect: %s is 400 bad_request before authorize or Google', async (_label, raw) => {
    const s = setup()
    const r = await run(s, 'disconnect', { token: ID_TOKEN, raw })
    expect(r.status).toBe(400)
    expect(errorOf(r)?.code).toBe('bad_request')
    expect(s.authorize).not.toHaveBeenCalled()
    expect(s.grants.get).not.toHaveBeenCalled()
    expect(s.oauth.revoke).not.toHaveBeenCalled()
  })
})

describe('handleAuth: /v1/auth/code rate limit', () => {
  const at = (iso: string) => () => new Date(iso)

  it('allows 30 calls a minute from one address and answers the 31st 503 upstream_unavailable', async () => {
    const s = setup({ now: at('2030-02-01T10:00:00Z') })
    for (let i = 0; i < 30; i += 1) {
      const r = await run(s, 'code', { body: goodCode, ip: '198.51.100.7' })
      expect(r.status).toBe(200)
    }
    expect(s.oauth.exchangeCode).toHaveBeenCalledTimes(30)
    const limited = await run(s, 'code', { body: goodCode, ip: '198.51.100.7' })
    expect(limited.status).toBe(503)
    expect(errorOf(limited)?.code).toBe('upstream_unavailable')
    expect(s.oauth.exchangeCode).toHaveBeenCalledTimes(30)
    expect(limited.text).not.toContain('198.51.100.7')
  })

  it('keeps a separate bucket for each CF-Connecting-IP address and one shared bucket when absent', async () => {
    const s = setup({ now: at('2030-02-01T10:01:00Z') })
    for (let i = 0; i < 30; i += 1) await run(s, 'code', { body: goodCode, ip: '198.51.100.8' })
    const other = await run(s, 'code', { body: goodCode, ip: '198.51.100.9' })
    expect(other.status).toBe(200)
    for (let i = 0; i < 30; i += 1) await run(s, 'code', { body: goodCode, ip: null })
    const shared = await run(s, 'code', { body: goodCode, ip: null })
    expect(shared.status).toBe(503)
    expect(errorOf(shared)?.code).toBe('upstream_unavailable')
  })

  it('counts per minute from deps.now(): the next minute starts a fresh count', async () => {
    let now = new Date('2030-02-01T10:02:00Z')
    const s = setup({ now: () => now })
    for (let i = 0; i < 30; i += 1) await run(s, 'code', { body: goodCode, ip: '198.51.100.10' })
    expect((await run(s, 'code', { body: goodCode, ip: '198.51.100.10' })).status).toBe(503)
    now = new Date('2030-02-01T10:03:00Z')
    expect((await run(s, 'code', { body: goodCode, ip: '198.51.100.10' })).status).toBe(200)
  })

  it('is never logged and never stored', async () => {
    const spies = spiesOnConsole()
    try {
      const s = setup({ now: at('2030-02-01T10:04:00Z') })
      for (let i = 0; i < 31; i += 1) await run(s, 'code', { body: goodCode, ip: '198.51.100.11' })
      const serialized = [...s.stored.keys(), ...[...s.sessionStore.keys()]]
      expect(serialized.every((entry) => !entry.includes('198.51.100.11'))).toBe(true)
      for (const spy of spies) expect(spy).toHaveBeenCalledTimes(0)
    } finally {
      for (const spy of spies) spy.mockRestore()
    }
  })
})

describe('handleAuth: /v1/auth/code Google exchange and identity', () => {
  it('uses the Origin header as the redirect address base, never a body field', async () => {
    const s = setup()
    const r = await run(s, 'code', { origin: OTHER_ORIGIN, body: goodCode })
    expect(r.status).toBe(200)
    expect(s.oauth.exchangeCode).toHaveBeenCalledWith({ code: CODE, codeVerifier: VERIFIER, redirectUri: OTHER_ORIGIN + '/' })
  })

  it('Google refused is 401 unauthenticated, unavailable is 503 upstream_unavailable, and no detail leaks', async () => {
    const refused = setup({ exchange: async () => ({ ok: false, reason: 'refused' }) })
    const r1 = await run(refused, 'code', { body: goodCode })
    expect(r1.status).toBe(401)
    expect(errorOf(r1)?.code).toBe('unauthenticated')
    expect(r1.text).not.toContain(GOOGLE_DETAIL)
    expect(r1.text).not.toContain(CODE)

    const unavailable = setup({ exchange: async () => ({ ok: false, reason: 'unavailable' }) })
    const r2 = await run(unavailable, 'code', { body: goodCode })
    expect(r2.status).toBe(503)
    expect(errorOf(r2)?.code).toBe('upstream_unavailable')

    const thrown = setup({ exchange: async () => {
      throw new Error(GOOGLE_DETAIL)
    } })
    const r3 = await run(thrown, 'code', { body: goodCode })
    expect(r3.status).toBe(503)
    expect(errorOf(r3)?.code).toBe('upstream_unavailable')
    expect(r3.text).not.toContain(GOOGLE_DETAIL)
    expect(thrown.grants.put).not.toHaveBeenCalled()
  })

  it('no ID token or an ID token that fails verification gives 401 and stores nothing', async () => {
    const noId = setup({ exchange: async () => ({ ok: true, tokens: tokens({ idToken: null }) }) })
    const r1 = await run(noId, 'code', { body: goodCode })
    expect(r1.status).toBe(401)
    expect(errorOf(r1)?.code).toBe('unauthenticated')
    expect(noId.verify).not.toHaveBeenCalled()
    expect(noId.allowList.isAllowed).not.toHaveBeenCalled()
    expect(noId.grants.put).not.toHaveBeenCalled()
    expect(noId.grants.signIn).not.toHaveBeenCalled()

    const bad = setup({ verify: async () => ({ ok: false, reason: 'bad_signature' }) })
    const r2 = await run(bad, 'code', { body: goodCode })
    expect(r2.status).toBe(401)
    expect(errorOf(r2)?.code).toBe('unauthenticated')
    expect(bad.allowList.isAllowed).not.toHaveBeenCalled()
    expect(bad.grants.put).not.toHaveBeenCalled()
    expect(r2.text).not.toContain(ID_TOKEN)
  })

  it('keys_unavailable is 503 upstream_unavailable, as authorize maps it', async () => {
    const s = setup({ verify: async () => ({ ok: false, reason: 'keys_unavailable' }) })
    const r = await run(s, 'code', { body: goodCode })
    expect(r.status).toBe(503)
    expect(errorOf(r)?.code).toBe('upstream_unavailable')
    expect(s.grants.put).not.toHaveBeenCalled()
    expect(s.allowList.isAllowed).not.toHaveBeenCalled()
  })

  it('verify is called with the client id, the injected clock and fetchJwks', async () => {
    const now = vi.fn(() => new Date(SAVED_AT))
    const s = setup({ now })
    await run(s, 'code', { body: goodCode })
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
    const r = await run(s, 'code', { body: goodCode })
    expect(r.status).toBe(503)
    expect(errorOf(r)?.code).toBe('upstream_unavailable')
    expect(r.text).not.toContain(GOOGLE_DETAIL)
    expect(s.grants.put).not.toHaveBeenCalled()
  })

  it('an allow-list that throws is 503 upstream_unavailable and stores nothing', async () => {
    const s = setup({ isAllowed: async () => {
      throw new Error(GOOGLE_DETAIL)
    } })
    const r = await run(s, 'code', { body: goodCode })
    expect(r.status).toBe(503)
    expect(errorOf(r)?.code).toBe('upstream_unavailable')
    expect(r.text).not.toContain(GOOGLE_DETAIL)
    expect(s.grants.put).not.toHaveBeenCalled()
    expect(s.oauth.revoke).not.toHaveBeenCalled()
  })

  it('not approved is 403 not_allowed: new tokens withdrawn, stored grant and sessions deleted through waitUntil, nothing returned', async () => {
    let finishRevoke: (value: RevokeResult) => void = () => undefined
    const revoke = vi.fn(() => new Promise<RevokeResult>((resolve) => {
      finishRevoke = resolve
    }))
    const s = setup({
      isAllowed: async () => false,
      revoke,
      stored: { [SUB]: sealed() },
      sessions: { [SUB]: [session()] },
    })
    const r = await run(s, 'code', { body: goodCode })
    expect(r.status).toBe(403)
    expect(errorOf(r)?.code).toBe('not_allowed')
    expect(errorOf(r)?.message).toBe('This account is not approved.')
    for (const secret of SECRETS) expect(r.text).not.toContain(secret)
    expect(s.grants.put).not.toHaveBeenCalled()
    expect(s.grants.signIn).not.toHaveBeenCalled()
    expect(s.cipher.seal).not.toHaveBeenCalled()
    // The answer went out while the revoke promise is still pending, registered with waitUntil.
    expect(s.oauth.revoke).toHaveBeenCalledWith(REFRESH)
    expect(s.waitUntil).toHaveBeenCalledTimes(1)
    const work = s.waitUntil.mock.calls[0]?.[0]
    expect(work).toBeInstanceOf(Promise)
    // The deletions wait for the revoke and are part of the same registered work.
    expect(s.grants.remove).not.toHaveBeenCalled()
    finishRevoke('withdrawn')
    await work
    expect(s.grants.remove).toHaveBeenCalledWith(SUB, null)
    expect(s.grants.removeSession).toHaveBeenCalledWith(SUB, null)
  })

  it('withdraws the access token when Google sent no refresh token, and a late revoke failure is swallowed', async () => {
    let rejectRevoke: (error: Error) => void = () => undefined
    const revoke = vi.fn(() => new Promise<RevokeResult>((_resolve, reject) => {
      rejectRevoke = reject
    }))
    const s = setup({
      exchange: async () => ({ ok: true, tokens: tokens({ refreshToken: null }) }),
      isAllowed: async () => false,
      revoke,
    })
    const r = await run(s, 'code', { body: goodCode })
    expect(r.status).toBe(403)
    expect(s.oauth.revoke).toHaveBeenCalledWith(ACCESS)
    const work = s.waitUntil.mock.calls[0]?.[0]
    rejectRevoke(new Error(GOOGLE_DETAIL))
    await expect(work).resolves.toBeUndefined()
    expect(s.grants.remove).toHaveBeenCalledWith(SUB, null)
    expect(s.grants.removeSession).toHaveBeenCalledWith(SUB, null)
  })
})

describe('handleAuth: /v1/auth/code stored grant and session', () => {
  it('seals the refresh token and writes grant and session in one signIn step, and returns idToken, drive, renewKey and needsConsent', async () => {
    const order: string[] = []
    const s = setup()
    s.cipher.seal.mockImplementation(async (_account, _grant, savedAt) => {
      order.push('seal')
      return sealed({ id: 'sealed-new-1', savedAt })
    })
    s.grants.signIn.mockImplementation(async (account, o) => {
      order.push('signIn')
      if (o.sealed !== null) s.stored.set(account, o.sealed)
      s.sessionStore.set(account, new Map([[o.session.hash, o.session]]))
      return true
    })
    const r = await run(s, 'code', { body: goodCode })
    expect(r.status).toBe(200)
    expect(s.verify).toHaveBeenCalled()
    expect(s.allowList.isAllowed).toHaveBeenCalledWith(EMAIL, SUB)
    expect(s.cipher.seal).toHaveBeenCalledWith(SUB, {
      refreshToken: REFRESH,
      scopes: [...IDENTITY_SCOPES, DRIVE_SCOPE],
    }, SAVED_AT)
    const answer = r.json as unknown as AuthCodeAnswer
    expect(answer.idToken).toBe(ID_TOKEN)
    expect(answer.drive).toEqual({ state: 'granted', accessToken: ACCESS, expiresInSeconds: 3600 })
    expect(answer.needsConsent).toBe(false)
    expect(typeof answer.renewKey).toBe('string')
    expect(answer.renewKey).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(Object.keys(answer).sort()).toEqual(['drive', 'idToken', 'needsConsent', 'renewKey'])
    expect(r.response.headers.get('Cache-Control')).toBe('no-store')
    // Seal first, then one signIn step writes the grant and the session together.
    expect(order).toEqual(['seal', 'signIn'])
    // The session stores the lower-case hex SHA-256 of the key text, the choice, the browser and an end 7 days later.
    const expectedHash = sha256Hex(answer.renewKey as string)
    expect(expectedHash).toMatch(/^[0-9a-f]{64}$/)
    expect(s.grants.signIn).toHaveBeenCalledWith(SUB, {
      sealed: expect.objectContaining({ id: 'sealed-new-1', savedAt: SAVED_AT }),
      expectId: null,
      session: { hash: expectedHash, drive: true, endsAtMs: NOW_MS + RENEWAL_LIFETIME_MS, browser: BROWSER },
      nowMs: NOW_MS,
    })
  })

  it('makes a fresh random renewKey for each sign-in', async () => {
    const s = setup()
    const a = await run(s, 'code', { body: goodCode })
    const b = await run(s, 'code', { body: goodCode })
    expect(a.json.renewKey).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(b.json.renewKey).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(a.json.renewKey).not.toBe(b.json.renewKey)
  })

  it('on signIn false it reads the stored grant again and decides again; a Drive grant that came meanwhile is kept', async () => {
    const driveGrant = sealed({ id: 'drive-came-1' })
    let reads = 0
    const s = setup({
      exchange: async () => ({ ok: true, tokens: tokens({ scopes: [...IDENTITY_SCOPES] }) }),
      open: async () => grant({ scopes: [...IDENTITY_SCOPES, DRIVE_SCOPE], refreshToken: 'fake-refresh-drive' }),
    })
    s.grants.get.mockImplementation(async () => {
      reads += 1
      if (reads === 1) return null
      s.stored.set(SUB, driveGrant)
      return driveGrant
    })
    s.grants.signIn.mockResolvedValueOnce(false)
    const r = await run(s, 'code', { body: { ...goodCode, drive: false } })
    expect(r.status).toBe(200)
    const answer = r.json as unknown as AuthCodeAnswer
    expect(answer.renewKey).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(answer.needsConsent).toBe(false)
    expect(s.grants.get).toHaveBeenCalledTimes(2)
    expect(s.cipher.seal).toHaveBeenCalledTimes(1)
    expect(s.grants.signIn).toHaveBeenCalledTimes(2)
    expect(s.grants.signIn.mock.calls[0]?.[1]).toMatchObject({ expectId: null, sealed: expect.any(Object) })
    expect(s.grants.signIn.mock.calls[1]?.[1]).toMatchObject({ expectId: 'drive-came-1', sealed: null })
    expect(s.stored.get(SUB)).toEqual(driveGrant)
  })

  it('three false answers from signIn count as a storage failure: renewKey null and needsConsent false', async () => {
    const s = setup()
    s.grants.signIn.mockResolvedValue(false)
    const r = await run(s, 'code', { body: goodCode })
    expect(r.status).toBe(200)
    expect(r.json.idToken).toBe(ID_TOKEN)
    expect(r.json.renewKey).toBeNull()
    expect(r.json.needsConsent).toBe(false)
    expect(s.grants.get).toHaveBeenCalledTimes(3)
    expect(s.grants.signIn).toHaveBeenCalledTimes(3)
  })

  it('drive is granted only for the exact Drive scope string AND this session chose Drive', async () => {
    const cases: [string[], boolean, 'granted' | 'off'][] = [
      [[...IDENTITY_SCOPES, DRIVE_SCOPE], true, 'granted'],
      [[DRIVE_SCOPE], true, 'granted'],
      [[...IDENTITY_SCOPES, DRIVE_SCOPE], false, 'off'],
      [[...IDENTITY_SCOPES], true, 'off'],
      [[DRIVE_SCOPE + '.extra'], true, 'off'],
      [[DRIVE_SCOPE.toUpperCase()], true, 'off'],
      [['https://www.googleapis.com/auth/drive.file'], true, 'off'],
    ]
    for (const [scopes, drive, expected] of cases) {
      const s = setup({ exchange: async () => ({ ok: true, tokens: tokens({ scopes }) }) })
      const r = await run(s, 'code', { body: { ...goodCode, drive } })
      expect(r.status).toBe(200)
      const answer = r.json as unknown as AuthCodeAnswer
      expect(answer.drive.state).toBe(expected)
      if (expected === 'off') {
        expect(answer.drive).toEqual({ state: 'off' })
        expect(r.text).not.toContain(ACCESS)
      } else {
        expect(answer.drive).toEqual({ state: 'granted', accessToken: ACCESS, expiresInSeconds: 3600 })
      }
    }
  })

  it('a refresh token that came with the code replaces a stored grant that has no Drive scope', async () => {
    const oldGrant = sealed({ id: 'old-1' })
    const s = setup({
      stored: { [SUB]: oldGrant },
      open: async () => grant({ scopes: [...IDENTITY_SCOPES], refreshToken: 'fake-refresh-old' }),
    })
    const r = await run(s, 'code', { body: { ...goodCode, drive: false } })
    expect(r.status).toBe(200)
    expect(s.grants.signIn).toHaveBeenCalledWith(SUB, expect.objectContaining({
      sealed: expect.objectContaining({ id: 'sealed-new-1' }), expectId: 'old-1',
    }))
    expect(s.stored.get(SUB)?.id).toBe('sealed-new-1')
  })

  it('a stored grant with the Drive scope is never replaced by a refresh token without it, and still gives this session a renewKey', async () => {
    const oldGrant = sealed({ id: 'old-drive' })
    const s = setup({
      stored: { [SUB]: oldGrant },
      exchange: async () => ({ ok: true, tokens: tokens({ scopes: [...IDENTITY_SCOPES] }) }),
      open: async () => grant({ scopes: [...IDENTITY_SCOPES, DRIVE_SCOPE], refreshToken: 'fake-refresh-old' }),
    })
    const r = await run(s, 'code', { body: { ...goodCode, drive: false } })
    expect(r.status).toBe(200)
    expect(s.cipher.seal).not.toHaveBeenCalled()
    expect(s.grants.put).not.toHaveBeenCalled()
    expect(s.stored.get(SUB)).toEqual(oldGrant)
    expect(r.json.renewKey).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(r.json.needsConsent).toBe(false)
    expect(s.grants.signIn).toHaveBeenCalledWith(SUB, expect.objectContaining({ sealed: null, expectId: 'old-drive' }))
    expect(r.json.drive).toEqual({ state: 'off' })
  })

  it('a stored grant with Drive is replaced when the new refresh token also has Drive, and a grant that does not open is replaced', async () => {
    const drive = setup({
      stored: { [SUB]: sealed({ id: 'old-drive' }) },
      open: async () => grant(),
    })
    await run(drive, 'code', { body: goodCode })
    expect(drive.grants.signIn).toHaveBeenCalledWith(SUB, expect.objectContaining({
      sealed: expect.objectContaining({ id: 'sealed-new-1' }), expectId: 'old-drive',
    }))

    const damaged = setup({
      stored: { [SUB]: sealed({ id: 'old-damaged', data: 'damaged' }) },
      open: async () => null,
    })
    const r = await run(damaged, 'code', { body: { ...goodCode, drive: false } })
    expect(r.status).toBe(200)
    expect(damaged.grants.signIn).toHaveBeenCalledWith(SUB, expect.objectContaining({
      sealed: expect.objectContaining({ id: 'sealed-new-1' }), expectId: 'old-damaged',
    }))
    expect(damaged.stored.get(SUB)?.id).toBe('sealed-new-1')
  })

  it('no refresh token: keeps a stored grant that opens, gives a renewKey and needsConsent false, and stores nothing', async () => {
    const storedGrant = sealed()
    const s = setup({
      exchange: async () => ({ ok: true, tokens: tokens({ refreshToken: null }) }),
      stored: { [SUB]: storedGrant },
    })
    const r = await run(s, 'code', { body: goodCode })
    expect(r.status).toBe(200)
    expect(s.cipher.open).toHaveBeenCalledWith(SUB, storedGrant)
    expect(s.grants.put).not.toHaveBeenCalled()
    expect(s.grants.remove).not.toHaveBeenCalled()
    expect(r.json.needsConsent).toBe(false)
    expect(r.json.renewKey).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(r.json.idToken).toBe(ID_TOKEN)
    expect(s.stored.get(SUB)).toEqual(storedGrant)
  })

  it('no refresh token: nothing stored, a stored grant that does not open or an open that throws gives renewKey null and needsConsent true', async () => {
    const none = setup({ exchange: async () => ({ ok: true, tokens: tokens({ refreshToken: null }) }) })
    const r1 = await run(none, 'code', { body: goodCode })
    expect(r1.status).toBe(200)
    expect(r1.json.renewKey).toBeNull()
    expect(r1.json.needsConsent).toBe(true)
    expect(none.cipher.seal).not.toHaveBeenCalled()
    expect(none.grants.put).not.toHaveBeenCalled()
    expect(none.grants.signIn).not.toHaveBeenCalled()

    const damaged = setup({
      exchange: async () => ({ ok: true, tokens: tokens({ refreshToken: null }) }),
      stored: { [SUB]: sealed({ data: 'damaged' }) },
      open: async () => null,
    })
    const r2 = await run(damaged, 'code', { body: goodCode })
    expect(r2.status).toBe(200)
    expect(r2.json.renewKey).toBeNull()
    expect(r2.json.needsConsent).toBe(true)
    expect(damaged.grants.put).not.toHaveBeenCalled()
    expect(damaged.grants.remove).not.toHaveBeenCalled()
    expect(damaged.grants.signIn).not.toHaveBeenCalled()

    const openThrows = setup({
      exchange: async () => ({ ok: true, tokens: tokens({ refreshToken: null }) }),
      stored: { [SUB]: sealed() },
      open: async () => {
        throw new Error('damaged seal')
      },
    })
    const r3 = await run(openThrows, 'code', { body: goodCode })
    expect(r3.status).toBe(200)
    expect(r3.json.renewKey).toBeNull()
    expect(r3.json.needsConsent).toBe(true)
  })

  it('chose Drive, Google granted Drive without a refresh token and the stored grant lacks Drive: needsConsent true beside a renewal key', async () => {
    const oldGrant = sealed({ id: 'old-device-1' })
    const s = setup({
      exchange: async () => ({ ok: true, tokens: tokens({ refreshToken: null, scopes: [...IDENTITY_SCOPES, DRIVE_SCOPE] }) }),
      stored: { [SUB]: oldGrant },
      open: async () => grant({ scopes: [...IDENTITY_SCOPES] }),
    })
    const r = await run(s, 'code', { body: goodCode })
    expect(r.status).toBe(200)
    const answer = r.json as unknown as AuthCodeAnswer
    expect(answer.needsConsent).toBe(true)
    expect(answer.renewKey).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(answer.drive).toEqual({ state: 'granted', accessToken: ACCESS, expiresInSeconds: 3600 })
    expect(s.grants.put).not.toHaveBeenCalled()
    expect(s.cipher.seal).not.toHaveBeenCalled()
    expect(s.grants.signIn).toHaveBeenCalledTimes(1)
    expect(s.stored.get(SUB)).toEqual(oldGrant)
  })

  it('no refresh token: needsConsent is false when Google did not grant Drive even if the stored grant lacks it', async () => {
    const s = setup({
      exchange: async () => ({ ok: true, tokens: tokens({ refreshToken: null, scopes: [...IDENTITY_SCOPES] }) }),
      stored: { [SUB]: sealed({ id: 'old-device-2' }) },
      open: async () => grant({ scopes: [...IDENTITY_SCOPES] }),
    })
    const r = await run(s, 'code', { body: goodCode })
    expect(r.status).toBe(200)
    expect(r.json.needsConsent).toBe(false)
    expect(r.json.renewKey).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(r.json.drive).toEqual({ state: 'off' })
  })

  it('no refresh token: needsConsent is false when the session chose device only even if Google granted Drive and the stored grant lacks it', async () => {
    const s = setup({
      exchange: async () => ({ ok: true, tokens: tokens({ refreshToken: null, scopes: [...IDENTITY_SCOPES, DRIVE_SCOPE] }) }),
      stored: { [SUB]: sealed({ id: 'old-device-3' }) },
      open: async () => grant({ scopes: [...IDENTITY_SCOPES] }),
    })
    const r = await run(s, 'code', { body: { ...goodCode, drive: false } })
    expect(r.status).toBe(200)
    expect(r.json.needsConsent).toBe(false)
    expect(r.json.renewKey).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(r.json.drive).toEqual({ state: 'off' })
  })

  it.each([
    ['grants.get', 'get'],
    ['cipher.seal', 'seal'],
    ['grants.signIn', 'signIn'],
  ] as const)('storage failure at %s still signs in with renewKey null and needsConsent false, without withdrawing', async (_label, step) => {
    const s = setup()
    if (step === 'get') s.grants.get.mockRejectedValueOnce(new Error(GOOGLE_DETAIL))
    if (step === 'seal') s.cipher.seal.mockRejectedValueOnce(new Error(GOOGLE_DETAIL))
    if (step === 'signIn') s.grants.signIn.mockRejectedValueOnce(new Error(GOOGLE_DETAIL))
    const r = await run(s, 'code', { body: goodCode })
    expect(r.status).toBe(200)
    expect(r.json.idToken).toBe(ID_TOKEN)
    expect(r.json.drive).toEqual({ state: 'granted', accessToken: ACCESS, expiresInSeconds: 3600 })
    expect(r.json.renewKey).toBeNull()
    expect(r.json.needsConsent).toBe(false)
    expect(r.text).not.toContain(GOOGLE_DETAIL)
    // A refresh token that is not stored is dropped and NOT withdrawn at Google.
    expect(s.oauth.revoke).not.toHaveBeenCalled()
    if (step === 'get' || step === 'seal') expect(s.grants.signIn).not.toHaveBeenCalled()
  })

  it('no refresh token and a grant store that rejects gives renewKey null and needsConsent false', async () => {
    const s = setup({ exchange: async () => ({ ok: true, tokens: tokens({ refreshToken: null }) }) })
    s.grants.get.mockRejectedValueOnce(new Error(GOOGLE_DETAIL))
    const r = await run(s, 'code', { body: goodCode })
    expect(r.status).toBe(200)
    expect(r.json.idToken).toBe(ID_TOKEN)
    expect(r.json.renewKey).toBeNull()
    expect(r.json.needsConsent).toBe(false)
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
        refreshToken: o.code === 'code-b' || o.code === 'code-a' ? o.code : null,
      }) }),
      seal: async (account, entry, savedAt) => sealed({ id: 'sealed-' + account, data: entry.refreshToken, savedAt }),
    })
    const [ra, rb] = await Promise.all([
      run(s, 'code', { body: { code: 'code-a', codeVerifier: VERIFIER, drive: true, browser: BROWSER } }),
      run(s, 'code', { body: { code: 'code-b', codeVerifier: 'B'.repeat(43), drive: false, browser: 'other-browser-1234567890' } }),
    ])
    expect(ra.status).toBe(200)
    expect(rb.status).toBe(200)
    expect(s.stored.get('sub-a')?.data).toBe('code-a')
    expect(s.stored.get('sub-b')?.data).toBe('code-b')
    expect(ra.json.idToken).toBe('fake-id-a')
    expect(rb.json.idToken).toBe('fake-id-b')
  })

  it('no logging and no secret in an error answer or the log; a success answer holds no code, verifier, refresh token or email', async () => {
    const spies = spiesOnConsole()
    try {
      const s = setup()
      const ok = await run(s, 'code', { body: goodCode })
      expect(ok.status).toBe(200)
      for (const secret of [CODE, VERIFIER, REFRESH, EMAIL, GOOGLE_DETAIL]) expect(ok.text).not.toContain(secret)
      const bad = await run(s, 'code', { body: { ...goodCode, codeVerifier: 'short' } })
      expect(bad.status).toBe(400)
      const refused = setup({ exchange: async () => ({ ok: false, reason: 'unavailable' }) })
      const failed = await run(refused, 'code', { body: goodCode })
      for (const text of [bad.text, failed.text]) {
        for (const secret of SECRETS) expect(text).not.toContain(secret)
      }
      for (const spy of spies) expect(spy).toHaveBeenCalledTimes(0)
    } finally {
      for (const spy of spies) spy.mockRestore()
    }
  })
})

describe('handleAuth: /v1/auth/renew', () => {
  const storedGrant = sealed()
  const valid = { stored: { [SUB]: storedGrant }, sessions: { [SUB]: [session()] } }

  it('does not call deps.authorize and takes sub and renewKey with no ID token', async () => {
    const s = setup(valid)
    const r = await run(s, 'renew', { body: goodSession })
    expect(r.status).toBe(200)
    expect(s.authorize).not.toHaveBeenCalled()
    expect(s.oauth.refresh).toHaveBeenCalledWith(REFRESH)
  })

  it('an unknown or ended session is 401 unauthenticated and touches no grant or Google', async () => {
    const s = setup({ stored: { [SUB]: storedGrant } })
    const none = await run(s, 'renew', { body: goodSession })
    expect(none.status).toBe(401)
    expect(errorOf(none)?.code).toBe('unauthenticated')
    expect(s.grants.findSession).toHaveBeenCalledWith(SUB, HASH_A, NOW_MS)
    expect(s.grants.get).not.toHaveBeenCalled()
    expect(s.oauth.refresh).not.toHaveBeenCalled()

    const ended = setup({
      stored: { [SUB]: storedGrant },
      sessions: { [SUB]: [session({ endsAtMs: NOW_MS })] },
    })
    const r = await run(ended, 'renew', { body: goodSession })
    expect(r.status).toBe(401)
    expect(errorOf(r)?.code).toBe('unauthenticated')
    expect(ended.oauth.refresh).not.toHaveBeenCalled()
  })

  it('a session lookup that rejects is 503 upstream_unavailable and calls no Google', async () => {
    const s = setup(valid)
    s.grants.findSession.mockRejectedValueOnce(new Error(GOOGLE_DETAIL))
    const r = await run(s, 'renew', { body: goodSession })
    expect(r.status).toBe(503)
    expect(errorOf(r)?.code).toBe('upstream_unavailable')
    expect(r.text).not.toContain(GOOGLE_DETAIL)
    expect(s.oauth.refresh).not.toHaveBeenCalled()
  })

  it('no grant: removes the session and answers 401', async () => {
    const s = setup({ sessions: { [SUB]: [session()] } })
    const r = await run(s, 'renew', { body: goodSession })
    expect(r.status).toBe(401)
    expect(errorOf(r)?.code).toBe('unauthenticated')
    expect(s.grants.removeSession).toHaveBeenCalledWith(SUB, HASH_A)
    expect(s.grants.remove).not.toHaveBeenCalled()
    expect(s.oauth.refresh).not.toHaveBeenCalled()
  })

  it('a stored grant that does not open: removes exactly that grant by id and the session, answers 401', async () => {
    const s = setup({
      stored: { [SUB]: storedGrant },
      sessions: { [SUB]: [session()] },
      open: async () => null,
    })
    const r = await run(s, 'renew', { body: goodSession })
    expect(r.status).toBe(401)
    expect(errorOf(r)?.code).toBe('unauthenticated')
    expect(s.grants.remove).toHaveBeenCalledWith(SUB, storedGrant.id)
    expect(s.grants.removeSession).toHaveBeenCalledWith(SUB, HASH_A)
    expect(s.oauth.refresh).not.toHaveBeenCalled()
  })

  it('Google refused removes exactly the tried grant by id and the session, answer 401', async () => {
    const s = setup({ ...valid, refresh: async () => ({ ok: false, reason: 'refused' }) })
    const r = await run(s, 'renew', { body: goodSession })
    expect(r.status).toBe(401)
    expect(errorOf(r)?.code).toBe('unauthenticated')
    expect(s.grants.remove).toHaveBeenCalledWith(SUB, storedGrant.id)
    expect(s.grants.removeSession).toHaveBeenCalledWith(SUB, HASH_A)
    expect(s.grants.put).not.toHaveBeenCalled()
    expect(s.stored.has(SUB)).toBe(false)
  })

  it('Google being down or a refresh that throws is 503 and removes nothing', async () => {
    for (const refresh of [
      async (): Promise<GoogleTokenResult> => ({ ok: false, reason: 'unavailable' }),
      async (): Promise<GoogleTokenResult> => {
        throw new Error(GOOGLE_DETAIL)
      },
    ]) {
      const s = setup({ ...valid, refresh })
      const r = await run(s, 'renew', { body: goodSession })
      expect(r.status).toBe(503)
      expect(errorOf(r)?.code).toBe('upstream_unavailable')
      expect(r.text).not.toContain(GOOGLE_DETAIL)
      expect(s.grants.remove).not.toHaveBeenCalled()
      expect(s.grants.removeSession).not.toHaveBeenCalled()
      expect(s.grants.put).not.toHaveBeenCalled()
      expect(s.stored.get(SUB)).toEqual(storedGrant)
    }
  })

  it('no ID token in Google\'s answer is 503 and removes nothing', async () => {
    const s = setup({
      ...valid,
      refresh: async () => ({ ok: true, tokens: tokens({ idToken: null, refreshToken: ROTATED }) }),
    })
    const r = await run(s, 'renew', { body: goodSession })
    expect(r.status).toBe(503)
    expect(errorOf(r)?.code).toBe('upstream_unavailable')
    expect(s.verify).not.toHaveBeenCalled()
    expect(s.grants.put).not.toHaveBeenCalled()
    expect(s.grants.remove).not.toHaveBeenCalled()
    expect(s.stored.get(SUB)).toEqual(storedGrant)
  })

  it('verifies the new ID token with the same deps.verify; bad token is 401, keys down or throw is 503, nothing removed', async () => {
    const bad = setup({ ...valid, verify: async () => ({ ok: false, reason: 'bad_signature' }) })
    const r1 = await run(bad, 'renew', { body: goodSession })
    expect(r1.status).toBe(401)
    expect(errorOf(r1)?.code).toBe('unauthenticated')
    expect(bad.verify).toHaveBeenCalledTimes(1)
    const [token, deps] = bad.verify.mock.calls[0] ?? []
    expect(token).toBe(NEW_ID_TOKEN)
    expect(deps?.clientId).toBe(CLIENT_ID)
    expect(deps?.nowMs()).toBe(NOW_MS)
    expect(deps?.fetchJwks).toBe(bad.deps.fetchJwks)
    expect(r1.text).not.toContain(NEW_ID_TOKEN)
    expect(bad.grants.put).not.toHaveBeenCalled()
    expect(bad.grants.remove).not.toHaveBeenCalled()

    const keysDown = setup({ ...valid, verify: async () => ({ ok: false, reason: 'keys_unavailable' }) })
    const r2 = await run(keysDown, 'renew', { body: goodSession })
    expect(r2.status).toBe(503)
    expect(errorOf(r2)?.code).toBe('upstream_unavailable')
    expect(keysDown.grants.put).not.toHaveBeenCalled()
    expect(keysDown.grants.remove).not.toHaveBeenCalled()

    const thrown = setup({ ...valid, verify: async () => {
      throw new Error(GOOGLE_DETAIL)
    } })
    const r3 = await run(thrown, 'renew', { body: goodSession })
    expect(r3.status).toBe(503)
    expect(r3.text).not.toContain(GOOGLE_DETAIL)
    expect(thrown.grants.remove).not.toHaveBeenCalled()
  })

  it('a new ID token that names another sub is 401 and removes nothing', async () => {
    const s = setup({
      ...valid,
      verify: async () => ({ ok: true, identity: { email: EMAIL, sub: OTHER_SUB } }),
    })
    const r = await run(s, 'renew', { body: goodSession })
    expect(r.status).toBe(401)
    expect(errorOf(r)?.code).toBe('unauthenticated')
    expect(s.grants.put).not.toHaveBeenCalled()
    expect(s.grants.remove).not.toHaveBeenCalled()
    expect(s.grants.removeSession).not.toHaveBeenCalled()
  })

  it('reads the approved list again with the email in the new token; not approved is 403 and the grant and sessions are deleted and withdrawn', async () => {
    const s = setup({ ...valid, isAllowed: async () => false })
    const r = await run(s, 'renew', { body: goodSession })
    expect(r.status).toBe(403)
    expect(errorOf(r)?.code).toBe('not_allowed')
    expect(s.allowList.isAllowed).toHaveBeenCalledWith(EMAIL, SUB)
    expect(s.oauth.revoke).toHaveBeenCalledWith(ROTATED)
    expect(s.grants.remove).toHaveBeenCalledWith(SUB, null)
    expect(s.grants.removeSession).toHaveBeenCalledWith(SUB, null)
    expect(s.grants.put).not.toHaveBeenCalled()
    for (const secret of SECRETS) expect(r.text).not.toContain(secret)
  })

  it('not approved cleanup is best effort: a refused withdraw or delete still answers 403 and deletes the rest', async () => {
    const s = setup({
      ...valid,
      isAllowed: async () => false,
      revoke: async () => {
        throw new Error(GOOGLE_DETAIL)
      },
    })
    s.grants.remove.mockRejectedValueOnce(new Error(GOOGLE_DETAIL))
    const r = await run(s, 'renew', { body: goodSession })
    expect(r.status).toBe(403)
    expect(errorOf(r)?.code).toBe('not_allowed')
    expect(r.text).not.toContain(GOOGLE_DETAIL)
    expect(s.grants.removeSession).toHaveBeenCalledWith(SUB, null)
  })

  it('an allow-list that throws is 503 and removes nothing', async () => {
    const s = setup({ ...valid, isAllowed: async () => {
      throw new Error(GOOGLE_DETAIL)
    } })
    const r = await run(s, 'renew', { body: goodSession })
    expect(r.status).toBe(503)
    expect(errorOf(r)?.code).toBe('upstream_unavailable')
    expect(r.text).not.toContain(GOOGLE_DETAIL)
    expect(s.grants.remove).not.toHaveBeenCalled()
    expect(s.grants.put).not.toHaveBeenCalled()
  })

  it('stores a rotated refresh token with the tried grant id, and does not move the session end', async () => {
    const s = setup(valid)
    const r = await run(s, 'renew', { body: goodSession })
    expect(r.status).toBe(200)
    expect(s.cipher.seal).toHaveBeenCalledWith(SUB, {
      refreshToken: ROTATED,
      scopes: [...IDENTITY_SCOPES, DRIVE_SCOPE],
    }, SAVED_AT)
    expect(s.grants.put).toHaveBeenCalledWith(SUB, expect.objectContaining({ id: 'sealed-new-1' }), storedGrant.id)
    expect(s.stored.get(SUB)?.id).toBe('sealed-new-1')
    expect(s.grants.signIn).not.toHaveBeenCalled()
    expect(s.sessionStore.get(SUB)?.get(HASH_A)).toEqual(session())
    const answer = r.json as unknown as AuthRenewAnswer
    expect(answer).toEqual({
      idToken: NEW_ID_TOKEN,
      drive: { state: 'granted', accessToken: NEW_ACCESS, expiresInSeconds: 3600 },
    })
    expect(Object.keys(answer).sort()).toEqual(['drive', 'idToken'])
    expect(r.response.headers.get('Cache-Control')).toBe('no-store')
  })

  it('keeps the stored grant when Google sends no rotated refresh token', async () => {
    const s = setup({
      ...valid,
      refresh: async () => ({ ok: true, tokens: tokens({ refreshToken: null, idToken: NEW_ID_TOKEN }) }),
    })
    const r = await run(s, 'renew', { body: goodSession })
    expect(r.status).toBe(200)
    expect(s.cipher.seal).not.toHaveBeenCalled()
    expect(s.grants.put).not.toHaveBeenCalled()
    expect(s.stored.get(SUB)).toEqual(storedGrant)
  })

  it('rotated token is stored only while the stored grant still has the id that was tried', async () => {
    const s = setup(valid)
    s.oauth.refresh.mockImplementationOnce(async () => {
      // A newer sign-in replaces the grant while this refresh is in flight.
      s.stored.set(SUB, sealed({ id: 'newer-grant' }))
      return { ok: true, tokens: tokens({ refreshToken: ROTATED, idToken: NEW_ID_TOKEN }) }
    })
    const r = await run(s, 'renew', { body: goodSession })
    expect(r.status).toBe(200)
    expect(s.grants.put).toHaveBeenCalledWith(SUB, expect.objectContaining({ id: 'sealed-new-1' }), storedGrant.id)
    expect(s.stored.get(SUB)?.id).toBe('newer-grant')
  })

  it('a session signed out while Google is answering gets 401 and no token; the rotated token is stored against the tried grant id', async () => {
    let release: (v: GoogleTokenResult) => void = () => undefined
    const held = new Promise<GoogleTokenResult>((resolve) => {
      release = resolve
    })
    let started: () => void = () => undefined
    const refreshStarted = new Promise<void>((resolve) => {
      started = resolve
    })
    const s = setup({
      ...valid,
      refresh: () => {
        started()
        return held
      },
    })
    const pending = run(s, 'renew', { body: goodSession })
    await refreshStarted
    s.sessionStore.get(SUB)?.delete(HASH_A)
    release({ ok: true, tokens: tokens({ refreshToken: ROTATED, idToken: NEW_ID_TOKEN }) })
    const r = await pending
    expect(r.status).toBe(401)
    expect(errorOf(r)?.code).toBe('unauthenticated')
    expect(r.json.idToken).toBeUndefined()
    expect(r.text).not.toContain(NEW_ID_TOKEN)
    expect(r.text).not.toContain(NEW_ACCESS)
    // The rotated token is stored before the final session look, only while the tried grant id matches.
    expect(s.grants.put).toHaveBeenCalledWith(SUB, expect.objectContaining({ id: 'sealed-new-1' }), storedGrant.id)
    expect(s.stored.get(SUB)?.id).toBe('sealed-new-1')
    expect(s.grants.findSession).toHaveBeenCalledTimes(2)
  })

  it('a session signed out while the approved list is being read gets 401 and no token, and its rotated token brings no grant back', async () => {
    let release: (value: boolean) => void = () => undefined
    const held = new Promise<boolean>((resolve) => {
      release = resolve
    })
    let started: () => void = () => undefined
    const allowStarted = new Promise<void>((resolve) => {
      started = resolve
    })
    const s = setup(valid)
    s.allowList.isAllowed.mockImplementationOnce(() => {
      started()
      return held
    })
    const pending = run(s, 'renew', { body: goodSession })
    await allowStarted
    // The last sign-out ends the session and deletes the stored grant meanwhile.
    const out = await run(s, 'signout', { body: goodSession })
    expect(out.status).toBe(200)
    expect(s.stored.has(SUB)).toBe(false)
    expect(s.sessionStore.has(SUB)).toBe(false)
    release(true)
    const r = await pending
    expect(r.status).toBe(401)
    expect(errorOf(r)?.code).toBe('unauthenticated')
    expect(r.json.idToken).toBeUndefined()
    expect(r.text).not.toContain(NEW_ID_TOKEN)
    expect(r.text).not.toContain(NEW_ACCESS)
    expect(s.stored.has(SUB)).toBe(false)
    expect(s.sessionStore.has(SUB)).toBe(false)
    // The rotated token was offered only while the tried grant id matched, so nothing came back.
    for (const call of s.grants.put.mock.calls) expect(call[2]).toBe(storedGrant.id)
    expect(s.grants.findSession).toHaveBeenCalledTimes(2)
  })

  it('a session signed out while the new ID token is being checked gets 401 and no token', async () => {
    let release: (value: VerifyResult) => void = () => undefined
    const held = new Promise<VerifyResult>((resolve) => {
      release = resolve
    })
    let started: () => void = () => undefined
    const verifyStarted = new Promise<void>((resolve) => {
      started = resolve
    })
    const s = setup(valid)
    s.verify.mockImplementationOnce(() => {
      started()
      return held
    })
    const pending = run(s, 'renew', { body: goodSession })
    await verifyStarted
    expect((await run(s, 'signout', { body: goodSession })).status).toBe(200)
    release({ ok: true, identity: { email: EMAIL, sub: SUB } })
    const r = await pending
    expect(r.status).toBe(401)
    expect(errorOf(r)?.code).toBe('unauthenticated')
    expect(r.json.idToken).toBeUndefined()
    expect(r.text).not.toContain(NEW_ID_TOKEN)
    expect(s.stored.has(SUB)).toBe(false)
  })

  it('stores a rotated refresh token before the final session look', async () => {
    const s = setup(valid)
    const r = await run(s, 'renew', { body: goodSession })
    expect(r.status).toBe(200)
    const finds = s.grants.findSession.mock.invocationCallOrder
    expect(finds).toHaveLength(2)
    const putOrder = s.grants.put.mock.invocationCallOrder[0]
    expect(putOrder).toBeDefined()
    expect(putOrder ?? 0).toBeGreaterThan(finds[0] ?? 0)
    expect(putOrder ?? 0).toBeLessThan(finds[1] ?? 0)
  })

  it('a storage that is down at the second session lookup is 503 and returns nothing; the rotated token was already stored', async () => {
    const s = setup(valid)
    s.grants.findSession.mockResolvedValueOnce(session()).mockRejectedValueOnce(new Error(GOOGLE_DETAIL))
    const r = await run(s, 'renew', { body: goodSession })
    expect(r.status).toBe(503)
    expect(errorOf(r)?.code).toBe('upstream_unavailable')
    expect(r.text).not.toContain(GOOGLE_DETAIL)
    expect(r.text).not.toContain(NEW_ID_TOKEN)
    expect(s.grants.put).toHaveBeenCalledWith(SUB, expect.objectContaining({ id: 'sealed-new-1' }), storedGrant.id)
    expect(s.grants.remove).not.toHaveBeenCalled()
    expect(s.grants.removeSession).not.toHaveBeenCalled()
  })

  it('drive is off for a session that chose device only, whatever is stored; granted only when the new scopes hold Drive', async () => {
    const deviceOnly = setup({
      stored: { [SUB]: storedGrant },
      sessions: { [SUB]: [session({ drive: false })] },
    })
    const r1 = await run(deviceOnly, 'renew', { body: goodSession })
    expect(r1.status).toBe(200)
    expect(r1.json.drive).toEqual({ state: 'off' })
    expect(r1.text).not.toContain(ACCESS)

    const noScope = setup({
      ...valid,
      refresh: async () => ({ ok: true, tokens: tokens({ refreshToken: null, idToken: NEW_ID_TOKEN, scopes: [...IDENTITY_SCOPES] }) }),
    })
    const r2 = await run(noScope, 'renew', { body: goodSession })
    expect(r2.status).toBe(200)
    expect(r2.json.drive).toEqual({ state: 'off' })
    expect(r2.text).not.toContain(ACCESS)
  })

  it.each([
    ['grants.findSession', 'findSession'],
    ['grants.get', 'get'],
  ] as const)('storage failure at %s is 503 and removes nothing', async (_label, step) => {
    const s = setup(valid)
    if (step === 'findSession') s.grants.findSession.mockRejectedValueOnce(new Error(GOOGLE_DETAIL))
    if (step === 'get') s.grants.get.mockRejectedValueOnce(new Error(GOOGLE_DETAIL))
    const r = await run(s, 'renew', { body: goodSession })
    expect(r.status).toBe(503)
    expect(errorOf(r)?.code).toBe('upstream_unavailable')
    expect(r.text).not.toContain(GOOGLE_DETAIL)
    expect(s.grants.remove).not.toHaveBeenCalled()
    expect(s.grants.removeSession).not.toHaveBeenCalled()
    expect(s.grants.put).not.toHaveBeenCalled()
  })

  it('a storage delete failing on the 401 path is 503 upstream_unavailable', async () => {
    for (const step of ['remove', 'removeSession'] as const) {
      const s = setup({ ...valid, refresh: async () => ({ ok: false, reason: 'refused' }) })
      if (step === 'remove') s.grants.remove.mockRejectedValueOnce(new Error(GOOGLE_DETAIL))
      if (step === 'removeSession') s.grants.removeSession.mockRejectedValueOnce(new Error(GOOGLE_DETAIL))
      const r = await run(s, 'renew', { body: goodSession })
      expect(r.status).toBe(503)
      expect(errorOf(r)?.code).toBe('upstream_unavailable')
      expect(r.text).not.toContain(GOOGLE_DETAIL)
    }
  })

  it('a rotated token that cannot be stored still answers 200 with the tokens in hand and removes nothing', async () => {
    for (const step of ['seal', 'put'] as const) {
      const s = setup(valid)
      if (step === 'seal') s.cipher.seal.mockRejectedValueOnce(new Error(GOOGLE_DETAIL))
      if (step === 'put') s.grants.put.mockRejectedValueOnce(new Error(GOOGLE_DETAIL))
      const r = await run(s, 'renew', { body: goodSession })
      expect(r.status).toBe(200)
      expect(r.json).toEqual({
        idToken: NEW_ID_TOKEN,
        drive: { state: 'granted', accessToken: NEW_ACCESS, expiresInSeconds: 3600 },
      } satisfies AuthRenewAnswer)
      expect(r.text).not.toContain(GOOGLE_DETAIL)
      expect(s.grants.remove).not.toHaveBeenCalled()
      expect(s.grants.removeSession).not.toHaveBeenCalled()
      if (step === 'seal') expect(s.grants.put).not.toHaveBeenCalled()
    }
  })

  it('two renewals at once: a refused one removes only the id it read, so a newer rotated grant survives', async () => {
    let resolveRefused: (value: GoogleTokenResult) => void = () => undefined
    const refusedPromise = new Promise<GoogleTokenResult>((resolve) => {
      resolveRefused = resolve
    })
    const s = setup(valid)
    s.oauth.refresh
      .mockImplementationOnce(() => refusedPromise)
      .mockImplementationOnce(async () => ({ ok: true, tokens: tokens({ refreshToken: ROTATED, idToken: NEW_ID_TOKEN }) }))
    const first = run(s, 'renew', { body: goodSession })
    // The key is hashed for real, so the order of two calls is not certain: the first is at Google before the second starts.
    await vi.waitFor(() => expect(s.oauth.refresh).toHaveBeenCalledTimes(1))
    const second = run(s, 'renew', { body: goodSession })
    const r2 = await second
    expect(r2.status).toBe(200)
    expect(s.stored.get(SUB)?.id).toBe('sealed-new-1')
    resolveRefused({ ok: false, reason: 'refused' })
    const r1 = await first
    expect(r1.status).toBe(401)
    expect(s.grants.remove).toHaveBeenCalledWith(SUB, storedGrant.id)
    expect(s.stored.get(SUB)?.id).toBe('sealed-new-1')
  })

  it('no logging and no secret in an error answer', async () => {
    const spies = spiesOnConsole()
    try {
      const s = setup({ ...valid, refresh: async () => ({ ok: false, reason: 'unavailable' }) })
      const r = await run(s, 'renew', { body: goodSession })
      expect(r.status).toBe(503)
      for (const secret of [...SECRETS, RENEW_KEY_A]) expect(r.text).not.toContain(secret)
      for (const spy of spies) expect(spy).toHaveBeenCalledTimes(0)
    } finally {
      for (const spy of spies) spy.mockRestore()
    }
  })
})

describe('handleAuth: /v1/auth/signout', () => {
  it('removes that one session by hash without calling Google or deps.authorize and answers signedOut true', async () => {
    const other = session({ hash: HASH_B })
    const s = setup({ sessions: { [SUB]: [session(), other] } })
    const r = await run(s, 'signout', { body: goodSession })
    expect(r.status).toBe(200)
    expect(r.json).toEqual({ signedOut: true } satisfies AuthSignOutResponse)
    expect(r.response.headers.get('Cache-Control')).toBe('no-store')
    expect(s.authorize).not.toHaveBeenCalled()
    expect(s.oauth.revoke).not.toHaveBeenCalled()
    expect(s.oauth.refresh).not.toHaveBeenCalled()
    expect(s.grants.endSession).toHaveBeenCalledWith(SUB, HASH_A, new Date(SAVED_AT).getTime())
    expect(s.grants.endSession.mock.calls[0]?.[1]).not.toBe(RENEW_KEY_A)
    expect(s.sessionStore.get(SUB)?.has(HASH_A)).toBe(false)
    expect(s.sessionStore.get(SUB)?.has(HASH_B)).toBe(true)
  })

  it('answers 200 whether or not the session was there and removes nothing else', async () => {
    const s = setup()
    const r = await run(s, 'signout', { body: goodSession })
    expect(r.status).toBe(200)
    expect(r.json).toEqual({ signedOut: true })
    expect(s.grants.endSession).toHaveBeenCalledWith(SUB, HASH_A, new Date(SAVED_AT).getTime())
    expect(s.grants.remove).not.toHaveBeenCalled()
    expect(s.oauth.revoke).not.toHaveBeenCalled()
  })

  it('keeps the stored grant while another device is signed in and deletes it with the last one, never calling Google', async () => {
    const s = setup({ stored: { [SUB]: sealed() }, sessions: { [SUB]: [session(), session({ hash: HASH_B })] } })
    expect((await run(s, 'signout', { body: goodSession })).status).toBe(200)
    expect(s.stored.has(SUB)).toBe(true)
    s.sessionStore.get(SUB)?.delete(HASH_B)
    s.sessionStore.get(SUB)?.set(HASH_A, session())
    expect((await run(s, 'signout', { body: goodSession })).status).toBe(200)
    expect(s.stored.has(SUB)).toBe(false)
    expect(s.oauth.revoke).not.toHaveBeenCalled()
  })

  it('a storage that is down is 503 upstream_unavailable', async () => {
    const s = setup()
    s.grants.endSession.mockRejectedValueOnce(new Error(GOOGLE_DETAIL))
    const r = await run(s, 'signout', { body: goodSession })
    expect(r.status).toBe(503)
    expect(errorOf(r)?.code).toBe('upstream_unavailable')
    expect(r.text).not.toContain(GOOGLE_DETAIL)
    expect(r.text).not.toContain(RENEW_KEY_A)
  })
})

describe('handleAuth: /v1/auth/disconnect', () => {
  const storedGrant = sealed()

  it('needs deps.authorize and returns its refusal unchanged before any storage call', async () => {
    const refused = new Response(JSON.stringify({ error: { code: 'unauthenticated', message: 'no' } }), { status: 401 })
    const s = setup({ authorize: async () => ({ ok: false, response: refused }) })
    const response = await handleAuth(
      req('disconnect', { token: ID_TOKEN, body: { driveToken: null } }),
      env(),
      s.deps,
      'disconnect',
    )
    expect(response).toBe(refused)
    expect(s.grants.get).not.toHaveBeenCalled()
    expect(s.oauth.revoke).not.toHaveBeenCalled()
  })

  it('an authorize that throws is 503 upstream_unavailable', async () => {
    const s = setup({ authorize: async () => {
      throw new Error(GOOGLE_DETAIL)
    } })
    const r = await run(s, 'disconnect', { token: ID_TOKEN, body: { driveToken: null } })
    expect(r.status).toBe(503)
    expect(errorOf(r)?.code).toBe('upstream_unavailable')
    expect(r.text).not.toContain(GOOGLE_DETAIL)
  })

  it('does not require an Origin header', async () => {
    const s = setup()
    const r = await run(s, 'disconnect', { origin: null, token: ID_TOKEN, body: { driveToken: null } })
    expect(r.status).toBe(200)
    expect(r.json).toEqual({ disconnected: false })
    expect(s.authorize).toHaveBeenCalled()
  })

  it('withdraws the stored refresh token at Google first, then deletes the stored grant and every session, answering disconnected true', async () => {
    const order: string[] = []
    const s = setup({ stored: { [SUB]: storedGrant } })
    s.oauth.revoke.mockImplementation(async () => {
      order.push('revoke')
      return 'withdrawn'
    })
    s.grants.remove.mockImplementation(async (account, id) => {
      order.push('remove')
      if (id === storedGrant.id) s.stored.delete(account)
    })
    s.grants.removeSession.mockImplementation(async () => {
      order.push('removeSession')
    })
    const r = await run(s, 'disconnect', { token: ID_TOKEN, body: { driveToken: null } })
    expect(r.status).toBe(200)
    expect(r.json).toEqual({ disconnected: true } satisfies AuthDisconnectResponse)
    expect(s.cipher.open).toHaveBeenCalledWith(SUB, storedGrant)
    expect(s.oauth.revoke).toHaveBeenCalledWith(REFRESH)
    expect(s.grants.remove).toHaveBeenCalledWith(SUB, storedGrant.id)
    expect(s.grants.removeSession).toHaveBeenCalledWith(SUB, null)
    expect(order).toEqual(['revoke', 'remove', 'removeSession'])
    expect(s.stored.has(SUB)).toBe(false)
  })

  it('when none is stored, withdraws the driveToken in the body instead and on confirmation removes every session', async () => {
    const s = setup()
    const r = await run(s, 'disconnect', { token: ID_TOKEN, body: { driveToken: 'fake-drive-token' } })
    expect(r.status).toBe(200)
    expect(r.json).toEqual({ disconnected: true })
    expect(s.oauth.revoke).toHaveBeenCalledWith('fake-drive-token')
    expect(s.grants.remove).not.toHaveBeenCalled()
    expect(s.grants.removeSession).toHaveBeenCalledWith(SUB, null)
  })

  it('a stored grant that does not open: withdraws the body driveToken and on confirmation deletes the stored value whether or not it opened', async () => {
    const s = setup({
      stored: { [SUB]: sealed({ id: 'damaged-1', data: 'damaged' }) },
      open: async () => null,
    })
    const r = await run(s, 'disconnect', { token: ID_TOKEN, body: { driveToken: 'fake-drive-token' } })
    expect(r.status).toBe(200)
    expect(r.json).toEqual({ disconnected: true })
    expect(s.oauth.revoke).toHaveBeenCalledWith('fake-drive-token')
    expect(s.grants.remove).toHaveBeenCalledWith(SUB, 'damaged-1')
    expect(s.grants.removeSession).toHaveBeenCalledWith(SUB, null)
  })

  it('nothing to withdraw with: deletes the stored value and answers disconnected false', async () => {
    const storedNone = setup()
    const r1 = await run(storedNone, 'disconnect', { token: ID_TOKEN, body: { driveToken: null } })
    expect(r1.status).toBe(200)
    expect(r1.json).toEqual({ disconnected: false })
    expect(storedNone.oauth.revoke).not.toHaveBeenCalled()
    expect(storedNone.grants.remove).not.toHaveBeenCalled()
    expect(storedNone.grants.removeSession).not.toHaveBeenCalled()

    const damaged = setup({
      stored: { [SUB]: sealed({ id: 'damaged-2', data: 'damaged' }) },
      open: async () => null,
    })
    const r2 = await run(damaged, 'disconnect', { token: ID_TOKEN, body: { driveToken: null } })
    expect(r2.status).toBe(200)
    expect(r2.json).toEqual({ disconnected: false })
    expect(damaged.oauth.revoke).not.toHaveBeenCalled()
    expect(damaged.grants.remove).toHaveBeenCalledWith(SUB, 'damaged-2')
    expect(damaged.grants.removeSession).not.toHaveBeenCalled()
  })

  it('when Google cannot be reached the answer is 503 and nothing is deleted', async () => {
    for (const revoke of [
      async (): Promise<RevokeResult> => 'unknown',
      async (): Promise<RevokeResult> => {
        throw new Error(GOOGLE_DETAIL)
      },
    ]) {
      const s = setup({ stored: { [SUB]: storedGrant }, revoke })
      const r = await run(s, 'disconnect', { token: ID_TOKEN, body: { driveToken: null } })
      expect(r.status).toBe(503)
      expect(errorOf(r)?.code).toBe('upstream_unavailable')
      expect(r.text).not.toContain(GOOGLE_DETAIL)
      expect(s.grants.remove).not.toHaveBeenCalled()
      expect(s.grants.removeSession).not.toHaveBeenCalled()
      expect(s.stored.get(SUB)).toEqual(storedGrant)
    }
  })

  it('storage failure at grants.get is 503 upstream_unavailable and calls no Google', async () => {
    const s = setup({ stored: { [SUB]: storedGrant } })
    s.grants.get.mockRejectedValueOnce(new Error(GOOGLE_DETAIL))
    const r = await run(s, 'disconnect', { token: ID_TOKEN, body: { driveToken: null } })
    expect(r.status).toBe(503)
    expect(errorOf(r)?.code).toBe('upstream_unavailable')
    expect(r.text).not.toContain(GOOGLE_DETAIL)
    expect(s.oauth.revoke).not.toHaveBeenCalled()
  })

  it.each([
    ['grants.remove', 'remove'],
    ['grants.removeSession', 'removeSession'],
  ] as const)('storage failure at %s after Google confirmed is still 200 disconnected true', async (_label, step) => {
    const s = setup({ stored: { [SUB]: storedGrant } })
    if (step === 'remove') s.grants.remove.mockRejectedValueOnce(new Error(GOOGLE_DETAIL))
    if (step === 'removeSession') s.grants.removeSession.mockRejectedValueOnce(new Error(GOOGLE_DETAIL))
    const r = await run(s, 'disconnect', { token: ID_TOKEN, body: { driveToken: null } })
    expect(r.status).toBe(200)
    expect(r.json).toEqual({ disconnected: true } satisfies AuthDisconnectResponse)
    expect(r.text).not.toContain(GOOGLE_DETAIL)
    expect(s.oauth.revoke).toHaveBeenCalledWith(REFRESH)
  })

  it('Google saying the stored refresh token no longer exists confirms the disconnect: 200 true, stored value and sessions removed', async () => {
    const s = setup({ stored: { [SUB]: storedGrant }, sessions: { [SUB]: [session()] }, revoke: async () => 'gone' })
    const r = await run(s, 'disconnect', { token: ID_TOKEN, body: { driveToken: null } })
    expect(r.status).toBe(200)
    expect(r.json).toEqual({ disconnected: true })
    expect(s.oauth.revoke).toHaveBeenCalledWith(REFRESH)
    expect(s.grants.remove).toHaveBeenCalledWith(SUB, storedGrant.id)
    expect(s.grants.removeSession).toHaveBeenCalledWith(SUB, null)
    expect(s.stored.has(SUB)).toBe(false)
    expect(s.sessionStore.has(SUB)).toBe(false)
  })

  it('Google saying the body driveToken no longer exists is 200 disconnected false and removes no session', async () => {
    const s = setup({ sessions: { [SUB]: [session()] }, revoke: async () => 'gone' })
    const r = await run(s, 'disconnect', { token: ID_TOKEN, body: { driveToken: 'fake-drive-token' } })
    expect(r.status).toBe(200)
    expect(r.json).toEqual({ disconnected: false })
    expect(s.oauth.revoke).toHaveBeenCalledWith('fake-drive-token')
    expect(s.grants.remove).not.toHaveBeenCalled()
    expect(s.grants.removeSession).not.toHaveBeenCalled()
    expect(s.sessionStore.get(SUB)?.has(HASH_A)).toBe(true)
  })

  it('no logging and no secret in an error answer', async () => {
    const spies = spiesOnConsole()
    try {
      const s = setup({ stored: { [SUB]: storedGrant }, revoke: async () => 'unknown' })
      const r = await run(s, 'disconnect', { token: ID_TOKEN, body: { driveToken: 'fake-drive-token' } })
      expect(r.status).toBe(503)
      for (const secret of [...SECRETS, 'fake-drive-token']) expect(r.text).not.toContain(secret)
      for (const spy of spies) expect(spy).toHaveBeenCalledTimes(0)
    } finally {
      for (const spy of spies) spy.mockRestore()
    }
  })
})