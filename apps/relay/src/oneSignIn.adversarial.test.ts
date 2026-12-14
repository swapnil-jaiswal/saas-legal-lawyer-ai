/**
 * One sign-in, relay side, end to end and hostile (docs/ONE_SIGN_IN.md).
 *
 * The whole path is the real code: handleRequest, the auth route, the real grant cipher, the real grant store over
 * the real UsageLedgerDO class (on a fake Durable Object storage like ledgerDo.test.ts, but with no timers) and the
 * real Google OAuth client. Only the outside world is played: one fake fetch that is Google's token and revoke
 * addresses (installed as the global fetch, which the router hands to its adapters), a fake deps.verify like the
 * router tests, and a fake approved list.
 *
 * Behaviour only: no storage key, no message text and no internal shape is assumed beyond docs/ONE_SIGN_IN.md and
 * the signatures (apiAuth.ts, signaturesAuth.ts). Invented values only, no network, no real timers, nothing logged.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthAnswer } from '@arzi/core/apiAuth'
import {
  AUTH_CODE_PATH, AUTH_CONFIG_PATH, AUTH_DISCONNECT_PATH, AUTH_RENEW_PATH, DRIVE_APPDATA_SCOPE, IDENTITY_SCOPES,
} from '@arzi/core/apiAuth'
import type { Limits } from '@arzi/core/types'
import type { Env } from './env'
import type { RouterDeps, VerifyGoogleIdToken } from './signatures'
import { handleRequest } from './router'
import { LEDGER_OBJECT_NAME, UsageLedgerDO, createDoLedger } from './ledgerDo'
import { GRANT_OBJECT_NAME, createGrantStore } from './grantStore'
import { createGrantCipher } from './grantCipher'

// ---- invented values ------------------------------------------------------------------------------------------

const BASE = 'https://relay.example'
const APP = 'https://app.example'
const STAGING = 'https://staging.example'
const CLIENT_ID = 'client-1.apps.example'
const FAKE_CLIENT_VALUE = ['fake', 'client', 'secret', '1'].join('-')
const keyOf = (byte: number, length = 32): string => btoa(String.fromCharCode(...new Uint8Array(length).fill(byte)))
const KEY_1 = keyOf(1)
const KEY_2 = keyOf(2)
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke'
const NOW = new Date('2030-01-15T12:00:00Z')
const MONTH = '2030-01'
const MATTER = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
/** Google's own error text, with an address in it: it must never reach an answer or a log line. */
const GOOGLE_TEXT = 'Google-internal note 77: grant of advocate@example.com was withdrawn'
const FULL_SCOPE = IDENTITY_SCOPES + ' ' + DRIVE_APPDATA_SCOPE

interface Person { sub: string; email: string }
const A: Person = { sub: 'sub-advocate-1', email: 'advocate@example.com' }
const B: Person = { sub: 'sub-advocate-2', email: ['second.advocate', 'example.com'].join('@') }
const STRANGER: Person = { sub: 'sub-stranger-9', email: ['stranger', 'example.com'].join('@') }
const PEOPLE = [A, B, STRANGER]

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

// ---- leak registry --------------------------------------------------------------------------------------------

/** Never in any answer and never in any console call. */
const neverShown = new Set<string>()
/** Fresh ID and Drive tokens: only in a 200 answer of /code or /renew, never in a refusal, never logged. */
const sessionOnly = new Set<string>()
const never = (s: string): string => {
  neverShown.add(s)
  return s
}
const sessionToken = (s: string): string => {
  sessionOnly.add(s)
  return s
}
for (const s of [FAKE_CLIENT_VALUE, KEY_1, KEY_2, GOOGLE_TEXT, 'Google-internal note 77', ...PEOPLE.map((p) => p.email)]) never(s)

const VERIFIER_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~'
let serial = 0
const verifier = (length = 64): string => {
  serial += 1
  const head = 'verifier-' + String(serial) + '-'
  let out = head
  for (let i = 0; out.length < length; i++) out += VERIFIER_CHARS[(i * 7 + serial) % VERIFIER_CHARS.length]
  return never(out.slice(0, length))
}

/** The caller's own ID token for /renew and /disconnect: echoed nowhere. */
const callerToken = (p: Person): string => never('idt.' + p.sub + '.caller')

// ---- fake verify and approved list ----------------------------------------------------------------------------

/** 'idt.<sub>.<n>' verifies as that person; 'expired.' is expired; anything else has a bad signature. */
const verify: VerifyGoogleIdToken = async (token) => {
  if (token === null) return { ok: false, reason: 'missing' }
  const [kind, sub] = token.split('.')
  if (kind === 'expired') return { ok: false, reason: 'expired' }
  const person = PEOPLE.find((p) => p.sub === sub)
  if (kind !== 'idt' || person === undefined) return { ok: false, reason: 'bad_signature' }
  return { ok: true, identity: { email: person.email, sub: person.sub } }
}

// ---- fake Durable Object storage, no timers -------------------------------------------------------------------

/** Yields to other pending work with a microtask, so requests really interleave without a timer. */
const tick = async (): Promise<void> => {
  for (let i = 0; i < 3; i++) await Promise.resolve()
}

interface Faults { unreachable: Set<string>; writesFail: Set<string>; readsFail: Set<string> }

function fakeState(name: string, data: Map<string, string>, faults: Faults): DurableObjectState {
  const copy = (v: unknown) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)) as unknown)
  const storage = {
    async get(key: string | string[]) {
      await tick()
      if (faults.readsFail.has(name)) throw new Error('storage read failed')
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
      if (faults.writesFail.has(name)) throw new Error('storage write failed')
      if (typeof key === 'string') data.set(key, JSON.stringify(copy(value)))
      else for (const [k, v] of Object.entries(key)) data.set(k, JSON.stringify(copy(v)))
    },
    async delete(key: string | string[]) {
      await tick()
      if (faults.writesFail.has(name)) throw new Error('storage write failed')
      const keys = Array.isArray(key) ? key : [key]
      let n = 0
      for (const k of keys) if (data.delete(k)) n += 1
      return Array.isArray(key) ? n : n > 0
    },
  }
  const state = {
    id: { toString: () => 'id-' + name, name },
    storage,
    waitUntil: () => undefined,
    blockConcurrencyWhile: async <T>(fn: () => Promise<T>) => fn(),
  }
  return state as unknown as DurableObjectState
}

function fakeNamespace() {
  const storages = new Map<string, Map<string, string>>()
  const instances = new Map<string, UsageLedgerDO>()
  const faults: Faults = { unreachable: new Set(), writesFail: new Set(), readsFail: new Set() }
  const dataOf = (name: string): Map<string, string> => {
    let data = storages.get(name)
    if (!data) storages.set(name, (data = new Map()))
    return data
  }
  const instance = (name: string): UsageLedgerDO => {
    let inst = instances.get(name)
    if (!inst) {
      inst = new UsageLedgerDO(fakeState(name, dataOf(name), faults), {})
      instances.set(name, inst)
    }
    return inst
  }
  const ns = {
    idFromName(name: string) {
      return { name, toString: () => 'id-' + name, equals: (o: { name?: string }) => o.name === name }
    },
    get(id: { name: string }) {
      return {
        id,
        async fetch(input: RequestInfo | URL, init?: RequestInit) {
          if (faults.unreachable.has(id.name)) throw new Error('durable object unreachable')
          const req = input instanceof Request ? input : new Request(input, init)
          return instance(id.name).fetch(req)
        },
      }
    },
  }
  /** Everything one instance holds, in a stable order: compared whole, never by key name. */
  const dump = (name: string): string => JSON.stringify([...(storages.get(name) ?? new Map<string, string>())].sort())
  return { ns: ns as unknown as DurableObjectNamespace, storages, faults, dump, restart: () => instances.clear() }
}

// ---- fake Google ----------------------------------------------------------------------------------------------

type Outage = 'network' | 'status500' | 'garbage' | 'invalid_client' | null
interface Issue { sub: string; scope: string; refreshToken: string | null; idToken: string | null; accessToken: string }
interface Live { sub: string; scope: string; rotateTo?: string; idSub?: string; noIdToken?: boolean }
interface Hold { arrived: Promise<void>; release(answer: 'refused' | 'ok'): void }

function fakeGoogle() {
  let n = 0
  const codes = new Map<string, { verifier: string; redirectUri: string; issue: Issue }>()
  const live = new Map<string, Live>()
  const tokenCalls: URLSearchParams[] = []
  const revokeCalls: string[] = []
  const stray: string[] = []
  const holds = new Map<string, { arrive(): void; gate: Promise<'refused' | 'ok'> }>()
  let outage: Outage = null
  let revokeDown = false
  let lastRefresh: { idToken: string | null; accessToken: string } | null = null

  const json = (status: number, body: unknown): Response =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  const refused = (): Response => json(400, { error: 'invalid_grant', error_description: GOOGLE_TEXT })
  const outageAnswer = (): Response | null => {
    switch (outage) {
      case 'network': throw new TypeError('fetch failed: ' + GOOGLE_TEXT)
      case 'status500': return new Response('<html>' + GOOGLE_TEXT + '</html>', { status: 500 })
      case 'garbage': return new Response('not json ' + GOOGLE_TEXT, { status: 200 })
      case 'invalid_client': return json(401, { error: 'invalid_client', error_description: GOOGLE_TEXT })
      default: return null
    }
  }

  /** The form Google reads: the body (form or JSON) and the query, as Google accepts both. */
  const readForm = async (req: Request): Promise<URLSearchParams> => {
    const form = new URLSearchParams(new URL(req.url).search)
    const text = await req.text()
    if (text.trim().startsWith('{')) {
      for (const [k, v] of Object.entries(JSON.parse(text) as Record<string, unknown>)) form.set(k, String(v))
    } else {
      for (const [k, v] of new URLSearchParams(text)) form.set(k, v)
    }
    return form
  }

  /** The client secret may come in the body or in Basic authentication; both are Google's documented ways. */
  const clientOk = (req: Request, form: URLSearchParams): boolean => {
    const basic = req.headers.get('authorization')
    if (basic !== null && basic.toLowerCase().startsWith('basic ')) {
      const [id, secret] = atob(basic.slice(6).trim()).split(':').map((s) => decodeURIComponent(s))
      return id === CLIENT_ID && secret === FAKE_CLIENT_VALUE
    }
    return form.get('client_id') === CLIENT_ID && form.get('client_secret') === FAKE_CLIENT_VALUE
  }

  const tokenAnswer = (i: { idToken: string | null; accessToken: string; refreshToken: string | null; scope: string }) => {
    const body: Record<string, unknown> = { access_token: i.accessToken, expires_in: 3599, scope: i.scope, token_type: 'Bearer' }
    if (i.idToken !== null) body.id_token = i.idToken
    if (i.refreshToken !== null) body.refresh_token = i.refreshToken
    return json(200, body)
  }

  const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const req = input instanceof Request && init === undefined ? input : new Request(input, init)
    const url = new URL(req.url)
    const address = url.origin + url.pathname
    if (address === TOKEN_URL) {
      const form = await readForm(req)
      tokenCalls.push(form)
      const down = outageAnswer()
      if (down) return down
      if (!clientOk(req, form)) return json(401, { error: 'invalid_client', error_description: GOOGLE_TEXT })
      if (form.get('grant_type') === 'authorization_code') {
        const code = form.get('code') ?? ''
        const entry = codes.get(code)
        codes.delete(code) // a code is good once, like Google's
        if (!entry || entry.verifier !== form.get('code_verifier') || entry.redirectUri !== form.get('redirect_uri')) return refused()
        const { issue } = entry
        if (issue.refreshToken !== null) live.set(issue.refreshToken, { sub: issue.sub, scope: issue.scope })
        return tokenAnswer(issue)
      }
      if (form.get('grant_type') === 'refresh_token') {
        const token = form.get('refresh_token') ?? ''
        const hold = holds.get(token)
        if (hold) {
          holds.delete(token)
          hold.arrive()
          if ((await hold.gate) === 'refused') {
            live.delete(token)
            return refused()
          }
        }
        const entry = live.get(token)
        if (!entry) return refused()
        n += 1
        const idToken = entry.noIdToken ? null : sessionToken('idt.' + (entry.idSub ?? entry.sub) + '.r' + String(n))
        const accessToken = sessionToken('fake-access-r' + String(n))
        lastRefresh = { idToken, accessToken }
        let refreshToken: string | null = null
        if (entry.rotateTo !== undefined) {
          refreshToken = entry.rotateTo
          live.delete(token)
          live.set(refreshToken, { sub: entry.sub, scope: entry.scope })
        }
        return tokenAnswer({ idToken, accessToken, refreshToken, scope: entry.scope })
      }
      return json(400, { error: 'unsupported_grant_type', error_description: GOOGLE_TEXT })
    }
    if (address === REVOKE_URL) {
      const form = await readForm(req)
      const token = form.get('token') ?? ''
      revokeCalls.push(token)
      if (revokeDown) throw new TypeError('fetch failed: ' + GOOGLE_TEXT)
      const down = outageAnswer()
      if (down) return down
      if (live.delete(token)) return json(200, {})
      if (sessionOnly.has(token)) return json(200, {})
      return json(400, { error: 'invalid_token', error_description: GOOGLE_TEXT })
    }
    stray.push(address)
    throw new TypeError('no network in tests')
  }

  return {
    fetchImpl,
    tokenCalls,
    revokeCalls,
    stray,
    live,
    setOutage: (o: Outage) => {
      outage = o
    },
    setRevokeDown: (v: boolean) => {
      revokeDown = v
    },
    lastRefresh: () => lastRefresh,
    /** Google's side of a consent: a code that redeems once, with this verifier, at this redirect address. */
    issueCode(p: Person, o: { refreshToken?: string | null; scope?: string; idToken?: string | null; redirectUri?: string } = {}) {
      n += 1
      const code = never('fake-code-' + String(n) + '-' + p.sub)
      const codeVerifier = verifier()
      const issue: Issue = {
        sub: p.sub,
        scope: o.scope ?? FULL_SCOPE,
        refreshToken: o.refreshToken === undefined ? never('fake-refresh-' + String(n)) : o.refreshToken,
        idToken: o.idToken === undefined ? sessionToken('idt.' + p.sub + '.c' + String(n)) : o.idToken,
        accessToken: sessionToken('fake-access-c' + String(n)),
      }
      if (issue.refreshToken !== null) never(issue.refreshToken)
      codes.set(code, { verifier: codeVerifier, redirectUri: o.redirectUri ?? APP + '/', issue })
      return { code, codeVerifier, issue }
    },
    /** Holds the next refresh of this token until release: the test decides what Google says, and when. */
    hold(token: string): Hold {
      let arrive = () => undefined as void
      let release = (_a: 'refused' | 'ok') => undefined as void
      const arrived = new Promise<void>((resolve) => {
        arrive = resolve
      })
      const gate = new Promise<'refused' | 'ok'>((resolve) => {
        release = resolve
      })
      holds.set(token, { arrive, gate })
      return { arrived, release }
    },
    /** Says nothing of what was sent for which grant: only whether any refresh call carried this token. */
    refreshedWith: (token: string): boolean =>
      tokenCalls.some((f) => f.get('grant_type') === 'refresh_token' && f.get('refresh_token') === token),
    refreshCount: (): number => tokenCalls.filter((f) => f.get('grant_type') === 'refresh_token').length,
    codeCount: (): number => tokenCalls.filter((f) => f.get('grant_type') === 'authorization_code').length,
  }
}

// ---- the world of one test ------------------------------------------------------------------------------------

interface Answer { status: number; text: string; body: unknown; headers: Headers }
interface CallOptions { method?: string; origin?: string | null; token?: string; body?: unknown; rawBody?: string }

const recorded: Answer[] = []
const consoleLines: string[] = []

const show = (v: unknown): string => {
  if (v instanceof Error) return v.name + ' ' + v.message + ' ' + (v.stack ?? '') + ' ' + show((v as { cause?: unknown }).cause)
  if (typeof v === 'string') return v
  try {
    return JSON.stringify(v) ?? String(v)
  } catch {
    return String(v)
  }
}

function world(o: { approved?: Person[] } = {}) {
  const store = fakeNamespace()
  const google = fakeGoogle()
  vi.stubGlobal('fetch', google.fetchImpl)
  const approved = new Set((o.approved ?? [A, B]).map((p) => p.sub))
  let allowListDown = false
  const allowList = {
    isAllowed: vi.fn(async (_email: string, sub: string) => {
      if (allowListDown) throw new Error('allow list unreachable')
      return approved.has(sub)
    }),
  }
  const env: Env = {
    ARZI_KV: {} as KVNamespace,
    USAGE_LEDGER: store.ns,
    GOOGLE_CLIENT_ID: CLIENT_ID,
    ALLOWED_ORIGINS: APP + ',' + STAGING,
    LIMITS_JSON: JSON.stringify(limits),
    RELEASE_VERSION: '0.1.0-test',
    GOOGLE_CLIENT_SECRET: FAKE_CLIENT_VALUE,
    GRANT_KEY: KEY_1,
  }
  const pending: Promise<unknown>[] = []
  const deps: RouterDeps & { waitUntil(p: Promise<unknown>): void } = {
    verify,
    fetchJwks: async () => [],
    allowList,
    ledger: createDoLedger(store.ns),
    now: () => NOW,
    waitUntil: (p) => {
      pending.push(p)
    },
  }

  const call = async (path: string, c: CallOptions = {}): Promise<Answer> => {
    const headers = new Headers()
    const origin = c.origin === undefined ? APP : c.origin
    if (origin !== null) headers.set('Origin', origin)
    if (c.token !== undefined) headers.set('Authorization', 'Bearer ' + c.token)
    let body: string | undefined
    if (c.rawBody !== undefined) body = c.rawBody
    else if (c.body !== undefined) body = JSON.stringify(c.body)
    if (body !== undefined) headers.set('Content-Type', 'application/json')
    const res = await handleRequest(new Request(BASE + path, { method: c.method ?? 'POST', headers, body }), env, deps)
    const text = await res.text()
    let parsed: unknown
    try {
      parsed = JSON.parse(text)
    } catch {
      parsed = null
    }
    const answer = { status: res.status, text, body: parsed, headers: res.headers }
    recorded.push(answer)
    return answer
  }

  const signIn = async (p: Person, o2: Parameters<ReturnType<typeof fakeGoogle>['issueCode']>[1] & { origin?: string } = {}) => {
    const issued = google.issueCode(p, { ...o2, redirectUri: o2.redirectUri ?? (o2.origin ?? APP) + '/' })
    const res = await call(AUTH_CODE_PATH, { origin: o2.origin, body: { code: issued.code, codeVerifier: issued.codeVerifier } })
    return { res, ...issued }
  }
  const renew = (p: Person) => call(AUTH_RENEW_PATH, { token: callerToken(p) })
  const disconnect = (p: Person) => call(AUTH_DISCONNECT_PATH, { token: callerToken(p) })
  const grants = () => store.dump(GRANT_OBJECT_NAME)
  const ledgerState = () => store.dump(LEDGER_OBJECT_NAME)
  const settle = async () => {
    while (pending.length > 0) await Promise.allSettled(pending.splice(0))
  }

  return {
    store, google, env, deps, allowList, call, signIn, renew, disconnect, grants, ledgerState, settle,
    setAllowListDown: (v: boolean) => {
      allowListDown = v
    },
  }
}

const answerOf = (a: Answer): AuthAnswer => a.body as AuthAnswer

/** A full sign-in answer: exactly the three fields of AuthAnswer, so nothing else (an email, a refresh token) rides along. */
function expectAnswerShape(a: Answer): AuthAnswer {
  expect(a.status).toBe(200)
  expect(Object.keys(a.body as object).sort()).toEqual(['drive', 'idToken', 'needsConsent'])
  return answerOf(a)
}

/** A refusal by the auth route itself: not a success, and not the router's unknown path, wrong method or crash. */
function expectRefused(a: Answer, label = ''): void {
  expect(a.status, label).not.toBe(200)
  expect([404, 405, 500], label + ' answered ' + String(a.status)).not.toContain(a.status)
  expect(a.status, label).toBeGreaterThanOrEqual(400)
}

const errorCode = (a: Answer): string | undefined => (a.body as { error?: { code?: string } } | null)?.error?.code

const NOTHING_RENEWS: AuthAnswer = { idToken: null, drive: { state: 'off' }, needsConsent: true }

beforeEach(() => {
  recorded.length = 0
  consoleLines.length = 0
  for (const m of ['log', 'info', 'warn', 'error', 'debug', 'trace'] as const) {
    vi.spyOn(console, m).mockImplementation((...args: unknown[]) => {
      consoleLines.push(args.map(show).join(' '))
    })
  }
})

afterEach(() => {
  try {
    // Every answer of every test: no code, verifier, refresh token, key, secret, email or Google text, ever; and a
    // fresh ID or Drive token only in a 200.
    for (const a of recorded) {
      for (const s of neverShown) expect(a.text, 'answer ' + String(a.status) + ' holds a secret').not.toContain(s)
      if (a.status !== 200) for (const s of sessionOnly) expect(a.text, 'refusal holds a token').not.toContain(s)
      expect(a.headers.get('Cache-Control')).toBe('no-store')
    }
    for (const line of consoleLines) {
      for (const s of [...neverShown, ...sessionOnly]) expect(line, 'a console call holds a secret').not.toContain(s)
    }
  } finally {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  }
})

// ---- /v1/auth/config ------------------------------------------------------------------------------------------

describe('/v1/auth/config', () => {
  it('offers one sign-in only with the secret, a 32-byte key and the storage binding', async () => {
    const w = world()
    const yes = await w.call(AUTH_CONFIG_PATH, { method: 'GET' })
    expect(yes.status).toBe(200)
    expect(yes.body).toEqual({ oneSignIn: true })

    const broken: [string, Partial<Env>][] = [
      ['no secret', { GOOGLE_CLIENT_SECRET: undefined }],
      ['empty secret', { GOOGLE_CLIENT_SECRET: '' }],
      ['no key', { GRANT_KEY: undefined }],
      ['empty key', { GRANT_KEY: '' }],
      ['31-byte key', { GRANT_KEY: keyOf(3, 31) }],
      ['33-byte key', { GRANT_KEY: keyOf(3, 33) }],
      ['16-byte key', { GRANT_KEY: keyOf(3, 16) }],
      ['not base64', { GRANT_KEY: '!!!! not a key at all, 32 bytes long ?' }],
      ['no storage binding', { USAGE_LEDGER: undefined as unknown as DurableObjectNamespace }],
    ]
    for (const [label, change] of broken) {
      const env = { ...w.env, ...change }
      const res = await handleRequest(new Request(BASE + AUTH_CONFIG_PATH, { headers: { Origin: APP } }), env, w.deps)
      const text = await res.text()
      recorded.push({ status: res.status, text, body: JSON.parse(text) as unknown, headers: res.headers })
      // Exactly the one field: it names nothing that is missing.
      expect(JSON.parse(text), label).toEqual({ oneSignIn: false })
    }
    expect(w.google.tokenCalls).toHaveLength(0)
  })
})

// ---- /v1/auth/code: every check before Google -----------------------------------------------------------------

describe('/v1/auth/code refuses a bad request before Google is called', () => {
  it('POST only', async () => {
    const w = world()
    const issued = w.google.issueCode(A)
    for (const method of ['GET', 'PUT', 'DELETE']) {
      const body = method === 'GET' ? undefined : { code: issued.code, codeVerifier: issued.codeVerifier }
      const res = await w.call(AUTH_CODE_PATH, { method, body })
      expect(res.status, method).toBe(405)
    }
    expect(w.google.codeCount()).toBe(0)
  })

  it('no Origin, a foreign Origin or the text "null" is refused and the code is never spent', async () => {
    const w = world()
    const issued = w.google.issueCode(A)
    const body = { code: issued.code, codeVerifier: issued.codeVerifier }
    for (const origin of [null, 'https://evil.example', 'null', APP + '.evil.example', 'http://app.example']) {
      const res = await w.call(AUTH_CODE_PATH, { origin, body })
      expect(res.status, String(origin)).toBeGreaterThanOrEqual(400)
      expect(res.status, String(origin)).toBeLessThan(500)
      expect(answerOf(res)?.idToken, String(origin)).toBeUndefined()
    }
    expect(w.google.codeCount()).toBe(0)
    expect(w.grants()).toBe('[]')
    // The code was never spent, so the real page can still use it.
    const good = await w.call(AUTH_CODE_PATH, { body })
    expect(expectAnswerShape(good).idToken).toBe(issued.issue.idToken)
  })

  it('refuses every malformed body with 400 and never calls Google', async () => {
    const w = world()
    const v = verifier(64)
    const bodies: [string, string][] = [
      ['not JSON', '{code:'],
      ['empty', ''],
      ['null', 'null'],
      ['array', JSON.stringify([{ code: 'fake-code-x', codeVerifier: v }])],
      ['string', JSON.stringify('fake-code-x')],
      ['empty object', '{}'],
      ['no verifier', JSON.stringify({ code: 'fake-code-x' })],
      ['no code', JSON.stringify({ codeVerifier: v })],
      ['empty code', JSON.stringify({ code: '', codeVerifier: v })],
      ['code 2049', JSON.stringify({ code: 'c'.repeat(2049), codeVerifier: v })],
      ['code a number', JSON.stringify({ code: 12345, codeVerifier: v })],
      ['code an array', JSON.stringify({ code: ['fake-code-x'], codeVerifier: v })],
      ['verifier 42', JSON.stringify({ code: 'fake-code-x', codeVerifier: 'a'.repeat(42) })],
      ['verifier 129', JSON.stringify({ code: 'fake-code-x', codeVerifier: 'a'.repeat(129) })],
      ['verifier with +', JSON.stringify({ code: 'fake-code-x', codeVerifier: 'a'.repeat(42) + '+' })],
      ['verifier with /', JSON.stringify({ code: 'fake-code-x', codeVerifier: 'a'.repeat(42) + '/' })],
      ['verifier with =', JSON.stringify({ code: 'fake-code-x', codeVerifier: 'a'.repeat(42) + '=' })],
      ['verifier with space', JSON.stringify({ code: 'fake-code-x', codeVerifier: 'a'.repeat(21) + ' ' + 'a'.repeat(21) })],
      ['verifier with a letter outside ASCII', JSON.stringify({ code: 'fake-code-x', codeVerifier: 'a'.repeat(42) + 'é' })],
      ['verifier with a new line', JSON.stringify({ code: 'fake-code-x', codeVerifier: 'a'.repeat(43) + '\n' })],
      ['verifier null', JSON.stringify({ code: 'fake-code-x', codeVerifier: null })],
      ['a page choosing the redirect', JSON.stringify({ code: 'fake-code-x', codeVerifier: v, redirectUri: 'https://evil.example/' })],
      ['redirect_uri spelled like Google', JSON.stringify({ code: 'fake-code-x', codeVerifier: v, redirect_uri: 'https://evil.example/' })],
      ['an extra scope', JSON.stringify({ code: 'fake-code-x', codeVerifier: v, scope: DRIVE_APPDATA_SCOPE })],
      ['an extra empty field', JSON.stringify({ code: 'fake-code-x', codeVerifier: v, extra: null })],
      ['__proto__ field', '{"code":"fake-code-x","codeVerifier":"' + v + '","__proto__":{"admin":true}}'],
      ['constructor field', JSON.stringify({ code: 'fake-code-x', codeVerifier: v, constructor: 'x' })],
    ]
    for (const [label, rawBody] of bodies) {
      const res = await w.call(AUTH_CODE_PATH, { rawBody })
      expect(res.status, label).toBe(400)
      expect(errorCode(res), label).toBe('bad_request')
    }
    expect(w.google.tokenCalls).toHaveLength(0)
    expect(w.google.revokeCalls).toHaveLength(0)
    expect(w.grants()).toBe('[]')
  })

  it('takes the edges: a code of 1 and of 2048 characters, a verifier of 43 and of 128 of every allowed sign', async () => {
    const w = world()
    const longCode = never('C'.repeat(2040) + '-edge-01')
    const shortVerifier = never(VERIFIER_CHARS.slice(0, 43))
    const longVerifier = never((VERIFIER_CHARS + VERIFIER_CHARS).slice(0, 128))
    expect(longCode).toHaveLength(2048)
    for (const [code, codeVerifier] of [['Q', shortVerifier], [longCode, longVerifier]] as const) {
      w.google.tokenCalls.length = 0
      const res = await w.call(AUTH_CODE_PATH, { body: { code, codeVerifier } })
      // Google does not know these, so the sign-in fails; what matters is that the relay passed them on unchanged.
      expect(res.status).not.toBe(400)
      expect(w.google.tokenCalls).toHaveLength(1)
      expect(w.google.tokenCalls[0]?.get('code')).toBe(code)
      expect(w.google.tokenCalls[0]?.get('code_verifier')).toBe(codeVerifier)
    }
  })

  it('the redirect address is the calling origin and "/", for each allowed origin', async () => {
    const w = world()
    for (const origin of [APP, STAGING]) {
      const { res } = await w.signIn(A, { origin })
      expect(expectAnswerShape(res).idToken).not.toBeNull()
      expect(w.google.tokenCalls.at(-1)?.get('redirect_uri')).toBe(origin + '/')
    }
  })
})

// ---- /v1/auth/code: the sign-in ------------------------------------------------------------------------------

describe('/v1/auth/code signs in', () => {
  it('answers the ID token and the Drive token, seals the refresh token and leaves the money ledger alone', async () => {
    const w = world()
    await w.deps.ledger?.claim(A.sub, MONTH, { kind: 'draft', matterId: MATTER, maxCostMicroUsd: 1_000 }, limits)
    const ledgerBefore = w.ledgerState()
    const { res, issue } = await w.signIn(A)
    const answer = expectAnswerShape(res)
    expect(answer).toEqual({
      idToken: issue.idToken,
      drive: { state: 'granted', accessToken: issue.accessToken, expiresInSeconds: 3599 },
      needsConsent: false,
    })
    // The grant went to its own instance, sealed: no readable token or address at rest.
    const atRest = w.grants()
    expect(atRest).not.toBe('[]')
    for (const s of [issue.refreshToken ?? '', issue.accessToken, issue.idToken ?? '', A.email]) expect(atRest).not.toContain(s)
    expect(w.ledgerState()).toBe(ledgerBefore)
    // The approved list was asked about this very account.
    expect(w.allowList.isAllowed).toHaveBeenCalledWith(A.email, A.sub)
    // The grant renews this account.
    const renewed = expectAnswerShape(await w.renew(A))
    expect(w.google.refreshedWith(issue.refreshToken ?? '')).toBe(true)
    expect(renewed.idToken).toBe(w.google.lastRefresh()?.idToken)
  })

  it('grants Drive only for the Drive scope exactly', async () => {
    const w = world()
    const cases: [string, 'granted' | 'off'][] = [
      [FULL_SCOPE, 'granted'],
      [DRIVE_APPDATA_SCOPE + '   ' + IDENTITY_SCOPES, 'granted'],
      [IDENTITY_SCOPES, 'off'],
      [IDENTITY_SCOPES + ' ' + DRIVE_APPDATA_SCOPE + '.readonly', 'off'],
      [IDENTITY_SCOPES + ' ' + DRIVE_APPDATA_SCOPE.toUpperCase(), 'off'],
      [IDENTITY_SCOPES + ' https://www.googleapis.com/auth/drive', 'off'],
      [IDENTITY_SCOPES + ' https://www.googleapis.com/auth/drive.file', 'off'],
      [IDENTITY_SCOPES + ' ' + DRIVE_APPDATA_SCOPE.replace('https://', 'http://'), 'off'],
      [IDENTITY_SCOPES + ',' + DRIVE_APPDATA_SCOPE, 'off'],
      ['', 'off'],
    ]
    for (const [scope, state] of cases) {
      const { res } = await w.signIn(A, { scope })
      expect(expectAnswerShape(res).drive.state, scope).toBe(state)
      if (state === 'off') expect(answerOf(res).drive, scope).toEqual({ state: 'off' })
    }
  })

  it('without a new refresh token and nothing stored, it signs in and asks for consent next time', async () => {
    const w = world()
    const { res, issue } = await w.signIn(A, { refreshToken: null })
    const answer = expectAnswerShape(res)
    expect(answer.idToken).toBe(issue.idToken)
    expect(answer.needsConsent).toBe(true)
    expect(answerOf(await w.renew(A))).toEqual(NOTHING_RENEWS)
    expect(w.google.refreshCount()).toBe(0)
  })

  it('without a new refresh token it keeps the stored one when it opens', async () => {
    const w = world()
    const first = await w.signIn(A)
    const before = w.grants()
    const second = await w.signIn(A, { refreshToken: null })
    expect(expectAnswerShape(second.res).needsConsent).toBe(false)
    expect(w.grants()).toBe(before)
    expectAnswerShape(await w.renew(A))
    expect(w.google.refreshedWith(first.issue.refreshToken ?? '')).toBe(true)
  })

  it('a new refresh token replaces the stored one', async () => {
    const w = world()
    const first = await w.signIn(A)
    const second = await w.signIn(A)
    expectAnswerShape(second.res)
    expectAnswerShape(await w.renew(A))
    expect(w.google.refreshedWith(second.issue.refreshToken ?? '')).toBe(true)
    expect(w.google.refreshedWith(first.issue.refreshToken ?? '')).toBe(false)
  })

  it('an account that is not approved: 403 not_allowed, nothing stored or returned, its tokens withdrawn', async () => {
    const w = world()
    const ledgerBefore = w.ledgerState()
    const { res, issue } = await w.signIn(STRANGER)
    expect(res.status).toBe(403)
    expect(errorCode(res)).toBe('not_allowed')
    expect(w.grants()).toBe('[]')
    await w.settle()
    // Withdrawn at Google: the refresh token, or the access token, which withdraws the same grant.
    expect(w.google.revokeCalls.some((t) => t === issue.refreshToken || t === issue.accessToken)).toBe(true)
    expect(w.google.live.has(issue.refreshToken ?? '')).toBe(false)
    expect(w.ledgerState()).toBe(ledgerBefore)
    // And a sign-in of an approved account afterwards is untouched by it.
    expect(expectAnswerShape((await w.signIn(A)).res).needsConsent).toBe(false)
  })

  it('a not-approved account whose withdrawal fails at Google still gets 403 and nothing stored', async () => {
    const w = world()
    w.google.setRevokeDown(true)
    const { res } = await w.signIn(STRANGER)
    await w.settle()
    expect(res.status).toBe(403)
    expect(w.google.revokeCalls.length).toBeGreaterThan(0)
    expect(w.grants()).toBe('[]')
  })

  it('an approved list that cannot be read is no refusal of the account, and nothing is stored or returned', async () => {
    const w = world()
    w.setAllowListDown(true)
    const { res } = await w.signIn(A)
    expectRefused(res)
    expect(errorCode(res)).not.toBe('not_allowed')
    expect(w.grants()).toBe('[]')
  })

  it('no ID token from Google, or one that does not verify, gives no session and stores nothing', async () => {
    const w = world()
    for (const idToken of [null, 'idt.sub-nobody.1', 'expired.' + A.sub + '.1', 'garbage']) {
      const { res } = await w.signIn(A, { idToken: idToken === null ? null : sessionToken(idToken) })
      expectRefused(res, String(idToken))
      expect(answerOf(res)?.idToken, String(idToken)).toBeUndefined()
    }
    await w.settle()
    expect(w.grants()).toBe('[]')
  })

  it('a replayed code is refused and changes nothing that is stored', async () => {
    const w = world()
    const first = await w.signIn(A)
    expectAnswerShape(first.res)
    const before = w.grants()
    const again = await w.call(AUTH_CODE_PATH, { body: { code: first.code, codeVerifier: first.codeVerifier } })
    expectRefused(again)
    expect(w.grants()).toBe(before)
    // The stored grant still renews.
    expectAnswerShape(await w.renew(A))
    expect(w.google.refreshedWith(first.issue.refreshToken ?? '')).toBe(true)
  })

  it('a code Google refuses (wrong verifier, or another redirect) is refused without Google\'s text', async () => {
    const w = world()
    const issued = w.google.issueCode(A)
    const wrongVerifier = await w.call(AUTH_CODE_PATH, { body: { code: issued.code, codeVerifier: verifier() } })
    expectRefused(wrongVerifier)
    const atStaging = w.google.issueCode(A, { redirectUri: STAGING + '/' })
    const wrongRedirect = await w.call(AUTH_CODE_PATH, { body: { code: atStaging.code, codeVerifier: atStaging.codeVerifier } })
    expectRefused(wrongRedirect)
    expect(w.grants()).toBe('[]')
  })

  it('Google failing on the code gives no session, stores nothing and shows nothing of Google', async () => {
    for (const outage of ['network', 'status500', 'garbage', 'invalid_client'] as const) {
      const w = world()
      const issued = w.google.issueCode(A)
      w.google.setOutage(outage)
      const res = await w.call(AUTH_CODE_PATH, { body: { code: issued.code, codeVerifier: issued.codeVerifier } })
      expectRefused(res, outage)
      expect(res.status, outage).not.toBe(400)
      expect(w.grants(), outage).toBe('[]')
    }
  })

  it('storage that cannot be reached never fails the sign-in: it answers needsConsent true', async () => {
    const w = world()
    w.store.faults.unreachable.add(GRANT_OBJECT_NAME)
    const { res, issue } = await w.signIn(A)
    const answer = expectAnswerShape(res)
    expect(answer.idToken).toBe(issue.idToken)
    expect(answer.needsConsent).toBe(true)
    await w.settle()
  })

  it('storage whose writes fail never fails the sign-in: it answers needsConsent true', async () => {
    const w = world()
    w.store.faults.writesFail.add(GRANT_OBJECT_NAME)
    const { res, issue } = await w.signIn(A)
    const answer = expectAnswerShape(res)
    expect(answer.idToken).toBe(issue.idToken)
    expect(answer.needsConsent).toBe(true)
    await w.settle()
  })

  it('storage whose reads fail, with no new refresh token, still signs in with needsConsent true', async () => {
    const w = world()
    await w.signIn(A)
    w.store.faults.readsFail.add(GRANT_OBJECT_NAME)
    const { res } = await w.signIn(A, { refreshToken: null })
    expect(expectAnswerShape(res).needsConsent).toBe(true)
  })
})

// ---- the key, and one account's seal under another --------------------------------------------------------------

describe('sealed grants', () => {
  it('a changed key: the stored grant counts as nothing stored, and its token is never sent', async () => {
    const w = world()
    const first = await w.signIn(A)
    w.env.GRANT_KEY = KEY_2
    const again = await w.signIn(A, { refreshToken: null })
    expect(expectAnswerShape(again.res).needsConsent).toBe(true)
    expect(answerOf(await w.renew(A))).toEqual(NOTHING_RENEWS)
    expect(w.google.refreshedWith(first.issue.refreshToken ?? '')).toBe(false)
    // A new consent under the new key works again.
    const fresh = await w.signIn(A)
    expect(expectAnswerShape(fresh.res).needsConsent).toBe(false)
    expectAnswerShape(await w.renew(A))
    expect(w.google.refreshedWith(fresh.issue.refreshToken ?? '')).toBe(true)
  })

  it('one account\'s seal placed under another account never opens for it', async () => {
    const w = world()
    const a = await w.signIn(A)
    const store = createGrantStore(w.store.ns)
    const sealedA = await store.get(A.sub)
    expect(sealedA).not.toBeNull()
    if (sealedA === null) return
    await store.put(B.sub, sealedA)
    expect(answerOf(await w.renew(B))).toEqual(NOTHING_RENEWS)
    expect(w.google.refreshedWith(a.issue.refreshToken ?? '')).toBe(false)
    // The cipher agrees, through its public face only.
    const cipher = await createGrantCipher(KEY_1)
    expect(await cipher?.open(B.sub, sealedA)).toBeNull()
    expect(await cipher?.open(A.sub, sealedA)).not.toBeNull()
    // A is untouched by it.
    expectAnswerShape(await w.renew(A))
    expect(w.google.refreshedWith(a.issue.refreshToken ?? '')).toBe(true)
  })

  it('a damaged stored value counts as nothing stored', async () => {
    const w = world()
    const a = await w.signIn(A)
    const store = createGrantStore(w.store.ns)
    const sealed = await store.get(A.sub)
    if (sealed === null) throw new Error('nothing stored')
    const flipped = sealed.data.slice(0, -4) + (sealed.data.endsWith('AAA=') ? 'BBB=' : 'AAA=')
    await store.put(A.sub, { ...sealed, data: flipped })
    expect(answerOf(await w.renew(A))).toEqual(NOTHING_RENEWS)
    expect(w.google.refreshedWith(a.issue.refreshToken ?? '')).toBe(false)
  })

  it('each seal is new: the same grant sealed twice gives two values', async () => {
    const cipher = await createGrantCipher(KEY_1)
    if (cipher === null) throw new Error('no cipher')
    const grant = { refreshToken: never('fake-refresh-seal-twice'), scopes: [DRIVE_APPDATA_SCOPE] }
    const one = await cipher.seal(A.sub, grant, NOW.toISOString())
    const two = await cipher.seal(A.sub, grant, NOW.toISOString())
    expect(one.iv).not.toBe(two.iv)
    expect(one.id).not.toBe(two.id)
    expect(JSON.stringify([one, two])).not.toContain('fake-refresh-seal-twice')
  })
})

// ---- /v1/auth/renew -------------------------------------------------------------------------------------------

describe('/v1/auth/renew', () => {
  it('needs a valid, unexpired ID token of an approved account, and touches nothing otherwise', async () => {
    const w = world()
    await w.signIn(A)
    await w.signIn(STRANGER) // refused, stores nothing
    const before = w.grants()
    const noToken = await w.call(AUTH_RENEW_PATH)
    expect(noToken.status).toBe(401)
    const expired = await w.call(AUTH_RENEW_PATH, { token: never('expired.' + A.sub + '.caller') })
    expect(expired.status).toBe(401)
    const forged = await w.call(AUTH_RENEW_PATH, { token: never('forged.' + A.sub + '.caller') })
    expect(forged.status).toBe(401)
    const stranger = await w.renew(STRANGER)
    expect(stranger.status).toBe(403)
    expect(w.google.refreshCount()).toBe(0)
    expect(w.grants()).toBe(before)
  })

  it('uses the refresh token of the calling account only', async () => {
    const w = world()
    const a = await w.signIn(A)
    const b = await w.signIn(B)
    const answer = expectAnswerShape(await w.renew(B))
    expect(w.google.refreshedWith(b.issue.refreshToken ?? '')).toBe(true)
    expect(w.google.refreshedWith(a.issue.refreshToken ?? '')).toBe(false)
    expect(answer.idToken?.split('.')[1]).toBe(B.sub)
    expect(answer.drive.state).toBe('granted')
  })

  it('a new ID token of another account is 401 and nothing is returned', async () => {
    const w = world()
    const a = await w.signIn(A)
    const live = w.google.live.get(a.issue.refreshToken ?? '')
    if (live === undefined) throw new Error('no live grant')
    live.idSub = B.sub
    const res = await w.renew(A)
    expect(res.status).toBe(401)
    expect(answerOf(res)?.idToken).toBeUndefined()
    const sent = w.google.lastRefresh()
    expect(res.text).not.toContain(sent?.accessToken ?? 'none')
    expect(res.text).not.toContain(sent?.idToken ?? 'none')
  })

  it('a new ID token that does not verify is 401 and nothing is returned', async () => {
    const w = world()
    const a = await w.signIn(A)
    const live = w.google.live.get(a.issue.refreshToken ?? '')
    if (live === undefined) throw new Error('no live grant')
    live.idSub = 'sub-nobody'
    const res = await w.renew(A)
    expect(res.status).toBe(401)
    expect(res.text).not.toContain(w.google.lastRefresh()?.accessToken ?? 'none')
  })

  it('no new ID token from Google: idToken null, the session runs to its end', async () => {
    const w = world()
    const a = await w.signIn(A)
    const live = w.google.live.get(a.issue.refreshToken ?? '')
    if (live === undefined) throw new Error('no live grant')
    live.noIdToken = true
    const answer = expectAnswerShape(await w.renew(A))
    expect(answer.idToken).toBeNull()
  })

  it('nothing stored: idToken null, drive off, needsConsent true, and Google is not asked', async () => {
    const w = world()
    expect(answerOf(await w.renew(A))).toEqual(NOTHING_RENEWS)
    expect(w.google.refreshCount()).toBe(0)
  })

  it('Google refusing removes that grant and answers 200 with nothing to renew', async () => {
    const w = world()
    const a = await w.signIn(A)
    w.google.live.delete(a.issue.refreshToken ?? '') // withdrawn at Google by the advocate
    const res = await w.renew(A)
    expect(res.status).toBe(200)
    expect(answerOf(res)).toEqual(NOTHING_RENEWS)
    // Removed: the next renewal does not ask Google again.
    const calls = w.google.refreshCount()
    expect(answerOf(await w.renew(A))).toEqual(NOTHING_RENEWS)
    expect(w.google.refreshCount()).toBe(calls)
  })

  it('a grant stored while an older renewal is being refused survives that refusal', async () => {
    const w = world()
    const old = await w.signIn(A)
    const oldToken = old.issue.refreshToken ?? ''
    const held = w.google.hold(oldToken)
    const renewing = w.renew(A)
    // Fails at once, rather than waiting, when the renewal answers without ever asking Google.
    await Promise.race([held.arrived, renewing.then(() => { throw new Error('the renewal never asked Google') })])
    const fresh = await w.signIn(A) // another device consents again meanwhile
    expect(expectAnswerShape(fresh.res).needsConsent).toBe(false)
    held.release('refused')
    expect(answerOf(await renewing)).toEqual(NOTHING_RENEWS)
    // The newer grant is still there and renews.
    const next = expectAnswerShape(await w.renew(A))
    expect(next.idToken).not.toBeNull()
    expect(w.google.refreshedWith(fresh.issue.refreshToken ?? '')).toBe(true)
  })

  it('Google being down is 503 and removes nothing', async () => {
    for (const outage of ['network', 'status500', 'garbage', 'invalid_client'] as const) {
      const w = world()
      const a = await w.signIn(A)
      const before = w.grants()
      w.google.setOutage(outage)
      const res = await w.renew(A)
      expect(res.status, outage).toBe(503)
      expect(w.grants(), outage).toBe(before)
      w.google.setOutage(null)
      expect(expectAnswerShape(await w.renew(A)).idToken, outage).not.toBeNull()
      expect(w.google.refreshedWith(a.issue.refreshToken ?? ''), outage).toBe(true)
    }
  })

  it('a rotated refresh token is stored and used next time', async () => {
    const w = world()
    const a = await w.signIn(A)
    const live = w.google.live.get(a.issue.refreshToken ?? '')
    if (live === undefined) throw new Error('no live grant')
    live.rotateTo = never('fake-refresh-rotated-1')
    expectAnswerShape(await w.renew(A))
    expectAnswerShape(await w.renew(A))
    expect(w.google.refreshedWith('fake-refresh-rotated-1')).toBe(true)
    expect(w.grants()).not.toContain('fake-refresh-rotated-1')
  })

  it('storage that fails during a renewal shows nothing and deletes nothing', async () => {
    const w = world()
    await w.signIn(A)
    const before = w.grants()
    w.store.faults.readsFail.add(GRANT_OBJECT_NAME)
    const res = await w.renew(A)
    expect([404, 405, 500]).not.toContain(res.status)
    w.store.faults.readsFail.delete(GRANT_OBJECT_NAME)
    expect(w.grants()).toBe(before)
  })

  it('a foreign Origin is refused before anything happens', async () => {
    const w = world()
    expectAnswerShape((await w.signIn(A)).res)
    const res = await w.call(AUTH_RENEW_PATH, { token: callerToken(A), origin: 'https://evil.example' })
    expect(res.status).toBe(403)
    expect(w.google.refreshCount()).toBe(0)
  })
})

// ---- /v1/auth/disconnect --------------------------------------------------------------------------------------

describe('/v1/auth/disconnect', () => {
  it('needs a signed-in account', async () => {
    const w = world()
    await w.signIn(A)
    const before = w.grants()
    expect((await w.call(AUTH_DISCONNECT_PATH)).status).toBe(401)
    expect((await w.call(AUTH_DISCONNECT_PATH, { token: never('forged.' + A.sub + '.x') })).status).toBe(401)
    expect(w.google.revokeCalls).toHaveLength(0)
    expect(w.grants()).toBe(before)
  })

  it('withdraws at Google, then deletes the grant', async () => {
    const w = world()
    const a = await w.signIn(A)
    const res = await w.disconnect(A)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ disconnected: true })
    expect(w.google.revokeCalls).toContain(a.issue.refreshToken)
    expect(w.google.live.has(a.issue.refreshToken ?? '')).toBe(false)
    expect(answerOf(await w.renew(A))).toEqual(NOTHING_RENEWS)
  })

  it('Google unreachable: 503 and the grant stays, so the advocate can try again', async () => {
    for (const outage of ['network', 'status500', 'invalid_client'] as const) {
      const w = world()
      const a = await w.signIn(A)
      const before = w.grants()
      w.google.setOutage(outage)
      const res = await w.disconnect(A)
      expect(res.status, outage).toBe(503)
      expect(w.grants(), outage).toBe(before)
      w.google.setOutage(null)
      const again = await w.disconnect(A)
      expect(again.status, outage).toBe(200)
      expect(w.google.revokeCalls, outage).toContain(a.issue.refreshToken)
    }
  })

  it('a grant Google no longer knows is deleted with 200', async () => {
    const w = world()
    const a = await w.signIn(A)
    w.google.live.delete(a.issue.refreshToken ?? '')
    const res = await w.disconnect(A)
    expect(res.status).toBe(200)
    expect(answerOf(await w.renew(A))).toEqual(NOTHING_RENEWS)
  })

  it('nothing stored: 200', async () => {
    const w = world()
    const res = await w.disconnect(A)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ disconnected: true })
  })

  it('one account\'s disconnect leaves another account\'s grant alone', async () => {
    const w = world()
    const a = await w.signIn(A)
    const b = await w.signIn(B)
    expect((await w.disconnect(B)).status).toBe(200)
    expect(w.google.revokeCalls).not.toContain(a.issue.refreshToken)
    expect(w.google.revokeCalls).toContain(b.issue.refreshToken)
    expectAnswerShape(await w.renew(A))
    expect(w.google.refreshedWith(a.issue.refreshToken ?? '')).toBe(true)
  })

  it('POST only', async () => {
    const w = world()
    await w.signIn(A)
    const res = await w.call(AUTH_DISCONNECT_PATH, { method: 'GET', token: callerToken(A) })
    expect(res.status).toBe(405)
    expect(w.google.revokeCalls).toHaveLength(0)
  })
})

// ---- settings that are missing --------------------------------------------------------------------------------

describe('missing settings', () => {
  const missing: [string, Partial<Env>][] = [
    ['no client secret', { GOOGLE_CLIENT_SECRET: undefined }],
    ['no grant key', { GRANT_KEY: undefined }],
    ['a short grant key', { GRANT_KEY: keyOf(5, 31) }],
  ]

  it('/code never spends the code and never stores anything readable', async () => {
    for (const [label, change] of missing) {
      const w = world()
      Object.assign(w.env, change)
      const { res } = await w.signIn(A)
      expectRefused(res, label)
      expect(w.google.codeCount(), label).toBe(0)
      expect(w.grants(), label).toBe('[]')
    }
  })

  it('/renew and /disconnect never send or remove a grant that was stored before', async () => {
    for (const [label, change] of missing) {
      const w = world()
      const a = await w.signIn(A)
      const before = w.grants()
      Object.assign(w.env, change)
      const renewed = await w.renew(A)
      expect([404, 405, 500]).not.toContain(renewed.status)
      const gone = await w.disconnect(A)
      expect([404, 405, 500]).not.toContain(gone.status)
      expect(w.google.refreshedWith(a.issue.refreshToken ?? ''), label).toBe(false)
      expect(w.grants(), label).toBe(before)
    }
  })

  it('with no storage binding the relay answers without throwing and stores nothing anywhere', async () => {
    const w = world()
    w.env.USAGE_LEDGER = undefined as unknown as DurableObjectNamespace
    const { res } = await w.signIn(A)
    expect([404, 405, 500]).not.toContain(res.status)
    expect(w.store.storages.size).toBe(0)
  })
})

// ---- the money ledger in the same class ------------------------------------------------------------------------

describe('the money ledger is untouched by grant work', () => {
  it('a whole life of grants leaves every ledger value as it was', async () => {
    const w = world()
    const ledger = createDoLedger(w.store.ns)
    const claimed = await ledger.claim(A.sub, MONTH, { kind: 'draft', matterId: MATTER, maxCostMicroUsd: 50_000 }, limits)
    await ledger.claimIk(B.sub, MONTH, 2_000, limits)
    if (claimed.ok) await ledger.settle(claimed.reservation, 30_000)
    const before = w.ledgerState()
    const usageA = await ledger.getUsage(A.sub, MONTH)
    const usageB = await ledger.getUsage(B.sub, MONTH)
    const spend = await ledger.totalSpend(MONTH)

    const a = await w.signIn(A)
    await w.signIn(B, { refreshToken: null })
    await w.signIn(STRANGER)
    await w.renew(A)
    w.google.live.delete(a.issue.refreshToken ?? '')
    await w.renew(A)
    await w.signIn(A)
    await w.disconnect(A)
    await w.disconnect(B)
    await w.settle()

    expect(w.ledgerState()).toBe(before)
    w.store.restart()
    expect(await ledger.getUsage(A.sub, MONTH)).toEqual(usageA)
    expect(await ledger.getUsage(B.sub, MONTH)).toEqual(usageB)
    expect(await ledger.totalSpend(MONTH)).toBe(spend)
    // The grants lived in their own instance.
    expect(w.store.storages.has(GRANT_OBJECT_NAME)).toBe(true)
  })

  it('a ledger whose instance is down does not stop the grant instance, and the other way round', async () => {
    const w = world()
    w.store.faults.unreachable.add(GRANT_OBJECT_NAME)
    const ledger = createDoLedger(w.store.ns)
    expect(await ledger.totalSpend(MONTH)).toBe(0)
    w.store.faults.unreachable.delete(GRANT_OBJECT_NAME)
    const before = w.ledgerState()
    expect(expectAnswerShape((await w.signIn(A)).res).needsConsent).toBe(false)
    expect(w.ledgerState()).toBe(before)
  })
})
