/**
 * One sign-in, relay side, end to end and hostile (docs/ONE_SIGN_IN.md, second version).
 *
 * The whole path is the real code: handleRequest, the auth route, the real grant cipher, the real grant store over
 * the real UsageLedgerDO class (on a fake Durable Object storage like ledgerDo.test.ts, but with no timers) and the
 * real Google OAuth client. Only the outside world is played: one fake fetch that is Google's token and revoke
 * addresses (installed as the global fetch, which the router hands to its adapters), a fake deps.verify like the
 * router tests, a fake approved list and a clock the test moves by hand (deps.now, and Date with it).
 *
 * Behaviour only: no storage key, no message text and no internal shape is assumed beyond docs/ONE_SIGN_IN.md and
 * the signatures (apiAuth.ts, signaturesAuth.ts). Invented values only, no network, no real timers, nothing logged.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthCodeAnswer, AuthRenewAnswer } from '@arzi/core/apiAuth'
import {
  AUTH_CODE_PATH, AUTH_CONFIG_PATH, AUTH_DISCONNECT_PATH, AUTH_RENEW_PATH, AUTH_SIGN_OUT_PATH, DRIVE_APPDATA_SCOPE,
  IDENTITY_SCOPES, RENEWAL_LIFETIME_MS,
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
const SECOND = 1000
const MINUTE = 60 * SECOND
const DAY = 24 * 60 * MINUTE
const MONTH = '2030-01'
const MATTER = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
/** Google's own error text, with an address in it: it must never reach an answer or a log line. */
const GOOGLE_TEXT = 'Google-internal note 77: grant of advocate@example.com was withdrawn'
const FULL_SCOPE = IDENTITY_SCOPES + ' ' + DRIVE_APPDATA_SCOPE
const RENEW_KEY = /^[A-Za-z0-9_-]{43}$/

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

/** Never in any answer, any console call or any stored value. */
const neverShown = new Set<string>()
/** Fresh ID and Drive tokens: only in a 200 answer of /code or /renew; never in a refusal, a log or storage. */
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

/** Addresses from the documentation range. Counted in memory only: never stored, logged or answered. */
let ipSerial = 0
const freshIp = (): string => {
  ipSerial += 1
  return never('2001:db8:7a::' + ipSerial.toString(16) + ':9e')
}

/** The caller's own ID token for /disconnect: echoed nowhere. */
const callerToken = (p: Person): string => never('idt.' + p.sub + '.caller')

/** A renewal key that has the right form but was never made by the relay. */
const madeUpKey = (n: number): string => never(('madeUpRenewalKey' + String(n) + '_').padEnd(43, 'x'))

// ---- fake verify ----------------------------------------------------------------------------------------------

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

interface Faults {
  unreachable: Set<string>
  writesFail: Set<string>
  readsFail: Set<string>
  /** Requests to the object and storage calls inside it so far, per instance. */
  requests: Map<string, number>
  storageCalls: Map<string, number>
  /** The request, or the storage call, with this running number fails; every other one works. */
  failRequest: { name: string; at: number } | null
  failStorageCall: { name: string; at: number } | null
}

const bump = (counts: Map<string, number>, name: string): number => {
  const n = (counts.get(name) ?? 0) + 1
  counts.set(name, n)
  return n
}

function fakeState(name: string, data: Map<string, string>, faults: Faults): DurableObjectState {
  const copy = (v: unknown) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)) as unknown)
  const step = async (write: boolean): Promise<void> => {
    await tick()
    const n = bump(faults.storageCalls, name)
    if (faults.failStorageCall?.name === name && faults.failStorageCall.at === n) throw new Error('storage call failed')
    if (write && faults.writesFail.has(name)) throw new Error('storage write failed')
    if (!write && faults.readsFail.has(name)) throw new Error('storage read failed')
  }
  const storage = {
    async get(key: string | string[]) {
      await step(false)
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
      await step(true)
      if (typeof key === 'string') data.set(key, JSON.stringify(copy(value)))
      else for (const [k, v] of Object.entries(key)) data.set(k, JSON.stringify(copy(v)))
    },
    async delete(key: string | string[]) {
      await step(true)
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
  const faults: Faults = {
    unreachable: new Set(), writesFail: new Set(), readsFail: new Set(),
    requests: new Map(), storageCalls: new Map(), failRequest: null, failStorageCall: null,
  }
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
          const n = bump(faults.requests, id.name)
          if (faults.unreachable.has(id.name)) throw new Error('durable object unreachable')
          if (faults.failRequest?.name === id.name && faults.failRequest.at === n) throw new Error('durable object unreachable')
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
  /** Refresh tokens Google still honours. */
  const live = new Map<string, Live>()
  /** Access tokens Google handed out, with the refresh token of the same grant: withdrawing one withdraws both. */
  const access = new Map<string, string | null>()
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
        access.set(issue.accessToken, issue.refreshToken)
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
        access.set(accessToken, refreshToken ?? token)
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
      if (access.has(token)) {
        const linked = access.get(token)
        access.delete(token)
        if (linked !== null && linked !== undefined) live.delete(linked)
        return json(200, {})
      }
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
    refreshedWith: (token: string | null): boolean =>
      tokenCalls.some((f) => f.get('grant_type') === 'refresh_token' && f.get('refresh_token') === token),
    refreshCount: (): number => tokenCalls.filter((f) => f.get('grant_type') === 'refresh_token').length,
    codeCount: (): number => tokenCalls.filter((f) => f.get('grant_type') === 'authorization_code').length,
  }
}

// ---- the world of one test ------------------------------------------------------------------------------------

interface Answer { path: string; status: number; text: string; body: unknown; headers: Headers }
interface CallOptions {
  method?: string; origin?: string | null; token?: string; body?: unknown; rawBody?: string; ip?: string | null
}

const recorded: Answer[] = []
const consoleLines: string[] = []
/** Every renewal key the relay made, with the one answer allowed to carry it. */
const issuedKeys = new Map<string, Answer>()
const worlds: { dumpAll(): string }[] = []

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
  // One clock for deps.now and Date, moved only by the test. Date is faked alone: no timer is.
  let nowMs = NOW.getTime()
  vi.useFakeTimers({ toFake: ['Date'], now: nowMs })
  const advance = (ms: number): void => {
    nowMs += ms
    vi.setSystemTime(nowMs)
  }
  const pending: Promise<unknown>[] = []
  const deps: RouterDeps & { waitUntil(p: Promise<unknown>): void } = {
    verify,
    fetchJwks: async () => [],
    allowList,
    ledger: createDoLedger(store.ns),
    now: () => new Date(nowMs),
    waitUntil: (p) => {
      pending.push(p)
    },
  }
  /** This world's own address, so the per-address limit of one test never touches another. */
  const ip = freshIp()

  const call = async (path: string, c: CallOptions = {}): Promise<Answer> => {
    const headers = new Headers()
    const origin = c.origin === undefined ? APP : c.origin
    if (origin !== null) headers.set('Origin', origin)
    const from = c.ip === undefined ? ip : c.ip
    if (from !== null) headers.set('CF-Connecting-IP', from)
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
    const answer: Answer = { path, status: res.status, text, body: parsed, headers: res.headers }
    recorded.push(answer)
    const key = (parsed as { renewKey?: unknown } | null)?.renewKey
    if (path === AUTH_CODE_PATH && res.status === 200 && typeof key === 'string') issuedKeys.set(key, answer)
    return answer
  }

  type SignInOptions = Parameters<ReturnType<typeof fakeGoogle>['issueCode']>[1] & { origin?: string; drive?: boolean; ip?: string; browser?: string }
  let browserSerial = 0
  const signIn = async (p: Person, o2: SignInOptions = {}) => {
    const issued = google.issueCode(p, { ...o2, redirectUri: o2.redirectUri ?? (o2.origin ?? APP) + '/' })
    browserSerial += 1
    const browser = o2.browser ?? 'browser-adversarial-' + String(browserSerial).padStart(4, '0')
    const res = await call(AUTH_CODE_PATH, {
      origin: o2.origin,
      ip: o2.ip,
      body: { code: issued.code, codeVerifier: issued.codeVerifier, drive: o2.drive ?? true, browser },
    })
    const key = res.status === 200 ? (res.body as AuthCodeAnswer).renewKey : null
    return { res, key, ...issued }
  }
  const renew = (p: Person, renewKey: string | null, o2: { sub?: string; origin?: string | null } = {}) =>
    call(AUTH_RENEW_PATH, { origin: o2.origin, body: { sub: o2.sub ?? p.sub, renewKey } })
  const signOut = (p: Person, renewKey: string | null, o2: { sub?: string; origin?: string | null } = {}) =>
    call(AUTH_SIGN_OUT_PATH, { origin: o2.origin, body: { sub: o2.sub ?? p.sub, renewKey } })
  const disconnect = (p: Person, driveToken: string | null = null) =>
    call(AUTH_DISCONNECT_PATH, { token: callerToken(p), body: { driveToken } })
  const grants = () => store.dump(GRANT_OBJECT_NAME)
  const ledgerState = () => store.dump(LEDGER_OBJECT_NAME)
  const settle = async () => {
    while (pending.length > 0) await Promise.allSettled(pending.splice(0))
  }
  const grantRequests = (): number => store.faults.requests.get(GRANT_OBJECT_NAME) ?? 0
  const grantStorageCalls = (): number => store.faults.storageCalls.get(GRANT_OBJECT_NAME) ?? 0
  const dumpAll = (): string => [...store.storages.keys()].map((name) => store.dump(name)).join('\n')
  worlds.push({ dumpAll })

  return {
    store, google, env, deps, allowList, approved, ip, call, signIn, renew, signOut, disconnect, grants, ledgerState,
    settle, advance, grantRequests, grantStorageCalls, dumpAll,
    setAllowListDown: (v: boolean) => {
      allowListDown = v
    },
  }
}
type World = ReturnType<typeof world>

/** A sign-in answer: exactly the four fields of AuthCodeAnswer, so nothing else (an email, a refresh token) rides along. */
function expectCodeAnswer(a: Answer, label = ''): AuthCodeAnswer {
  expect(a.status, label + ' ' + a.text.slice(0, 80)).toBe(200)
  expect(Object.keys(a.body as object).sort(), label).toEqual(['drive', 'idToken', 'needsConsent', 'renewKey'])
  const answer = a.body as AuthCodeAnswer
  expect(typeof answer.idToken, label).toBe('string')
  expect(typeof answer.needsConsent, label).toBe('boolean')
  if (answer.renewKey !== null) expect(answer.renewKey, label).toMatch(RENEW_KEY)
  expectDriveShape(answer.drive, label)
  return answer
}

/** A renewal answer: exactly the two fields of AuthRenewAnswer. No renewal key, no refresh token. */
function expectRenewAnswer(a: Answer, label = ''): AuthRenewAnswer {
  expect(a.status, label + ' ' + a.text.slice(0, 80)).toBe(200)
  expect(Object.keys(a.body as object).sort(), label).toEqual(['drive', 'idToken'])
  const answer = a.body as AuthRenewAnswer
  expect(typeof answer.idToken, label).toBe('string')
  expectDriveShape(answer.drive, label)
  return answer
}

function expectDriveShape(drive: AuthCodeAnswer['drive'], label: string): void {
  if (drive.state === 'granted') expect(Object.keys(drive).sort(), label).toEqual(['accessToken', 'expiresInSeconds', 'state'])
  else expect(drive, label).toEqual({ state: 'off' })
}

const errorCode = (a: Answer): string | undefined => (a.body as { error?: { code?: string } } | null)?.error?.code

function expectError(a: Answer, status: number, code: string, label = ''): void {
  expect(a.status, label + ' ' + a.text.slice(0, 120)).toBe(status)
  expect(errorCode(a), label).toBe(code)
}

/** A refusal by the auth route itself: not a success, and not the router's unknown path, wrong method or crash. */
function expectRefused(a: Answer, label = ''): void {
  expect(a.status, label).not.toBe(200)
  expect([404, 405, 500], label + ' answered ' + String(a.status)).not.toContain(a.status)
  expect(a.status, label).toBeGreaterThanOrEqual(400)
}

/** The renewal key of a sign-in that must have made one. */
const keyFrom = (s: { res: Answer; key: string | null }): string => {
  expectCodeAnswer(s.res)
  if (s.key === null) throw new Error('this sign-in made no renewal key')
  return s.key
}

beforeEach(() => {
  recorded.length = 0
  consoleLines.length = 0
  issuedKeys.clear()
  worlds.length = 0
  for (const m of ['log', 'info', 'warn', 'error', 'debug', 'trace'] as const) {
    vi.spyOn(console, m).mockImplementation((...args: unknown[]) => {
      consoleLines.push(args.map(show).join(' '))
    })
  }
})

afterEach(() => {
  try {
    // Every answer of every test: no code, verifier, refresh token, key, secret, address, email or Google text,
    // ever; a fresh ID or Drive token only in a 200 of /code or /renew; a renewal key only in the one /code
    // answer that made it.
    for (const a of recorded) {
      for (const s of neverShown) expect(a.text, a.path + ' ' + String(a.status) + ' holds a secret').not.toContain(s)
      if (a.status !== 200 || (a.path !== AUTH_CODE_PATH && a.path !== AUTH_RENEW_PATH)) {
        for (const s of sessionOnly) expect(a.text, a.path + ' ' + String(a.status) + ' holds a token').not.toContain(s)
      }
      for (const [k, owner] of issuedKeys) if (owner !== a) expect(a.text, a.path + ' repeats a renewal key').not.toContain(k)
      expect(a.headers.get('Cache-Control')).toBe('no-store')
    }
    // Every console call.
    for (const line of consoleLines) {
      for (const s of [...neverShown, ...sessionOnly, ...issuedKeys.keys()]) expect(line, 'a console call holds a secret').not.toContain(s)
    }
    // Every stored value of every instance, searched for the plain strings.
    for (const w of worlds) {
      const atRest = w.dumpAll()
      for (const s of [...neverShown, ...sessionOnly, ...issuedKeys.keys()]) expect(atRest, 'storage holds a secret').not.toContain(s)
    }
  } finally {
    vi.useRealTimers()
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
      recorded.push({ path: AUTH_CONFIG_PATH, status: res.status, text, body: JSON.parse(text) as unknown, headers: res.headers })
      // Exactly the one field: it names nothing that is missing.
      expect(JSON.parse(text), label).toEqual({ oneSignIn: false })
    }
    expect(w.google.tokenCalls).toHaveLength(0)
  })
})

// ---- every check before Google and the storage ----------------------------------------------------------------

describe('every auth POST refuses a bad request before Google or the storage is called', () => {
  it('POST only, on all four', async () => {
    const w = world()
    const issued = w.google.issueCode(A)
    for (const path of [AUTH_CODE_PATH, AUTH_RENEW_PATH, AUTH_SIGN_OUT_PATH, AUTH_DISCONNECT_PATH]) {
      for (const method of ['GET', 'PUT', 'DELETE']) {
        const body = method === 'GET' ? undefined : { code: issued.code, codeVerifier: issued.codeVerifier, drive: true }
        const res = await w.call(path, { method, body, token: path === AUTH_DISCONNECT_PATH ? callerToken(A) : undefined })
        expect(res.status, path + ' ' + method).toBe(405)
      }
    }
    expect(w.google.tokenCalls).toHaveLength(0)
    expect(w.google.revokeCalls).toHaveLength(0)
    expect(w.grantRequests()).toBe(0)
  })

  it('the preflight of the new sign-out address works like the others', async () => {
    const w = world()
    for (const path of [AUTH_CODE_PATH, AUTH_RENEW_PATH, AUTH_SIGN_OUT_PATH]) {
      const res = await w.call(path, { method: 'OPTIONS' })
      expect(res.status, path).toBe(204)
      expect(res.headers.get('Access-Control-Allow-Origin'), path).toBe(APP)
    }
    expect((await w.call('/v1/auth/unknown', { body: {} })).status).toBe(404)
  })

  it('/code, /renew and /signout need an Origin on the allowed list', async () => {
    const w = world()
    const goodKey = keyFrom(await w.signIn(A))
    const issued = w.google.issueCode(A)
    const requests = w.grantRequests()
    const refreshes = w.google.refreshCount()
    for (const origin of [null, 'https://evil.example', 'null', APP + '.evil.example', 'http://app.example', '']) {
      const code = await w.call(AUTH_CODE_PATH, { origin, body: { code: issued.code, codeVerifier: issued.codeVerifier, drive: true, browser: 'browser-origin-check-01' } })
      expectError(code, 403, 'origin_not_allowed', '/code ' + String(origin))
      const renew = await w.renew(A, goodKey, { origin })
      expectError(renew, 403, 'origin_not_allowed', '/renew ' + String(origin))
      const out = await w.signOut(A, goodKey, { origin })
      expectError(out, 403, 'origin_not_allowed', '/signout ' + String(origin))
    }
    expect(w.google.codeCount()).toBe(1)
    expect(w.google.refreshCount()).toBe(refreshes)
    expect(w.grantRequests()).toBe(requests)
    // The code was never spent and the session never touched, so the real page can still use both.
    expectCodeAnswer(await w.call(AUTH_CODE_PATH, { body: { code: issued.code, codeVerifier: issued.codeVerifier, drive: true, browser: 'browser-origin-accept-1' } }))
    expectRenewAnswer(await w.renew(A, goodKey))
  })

  it('/code refuses every malformed body with 400 bad_request', async () => {
    const w = world()
    const v = verifier(64)
    const ok = { code: 'fake-code-x', codeVerifier: v, drive: true }
    const bodies: [string, string][] = [
      ['not JSON', '{code:'],
      ['empty', ''],
      ['null', 'null'],
      ['array', JSON.stringify([ok])],
      ['string', JSON.stringify('fake-code-x')],
      ['empty object', '{}'],
      ['no verifier', JSON.stringify({ code: 'fake-code-x', drive: true })],
      ['no code', JSON.stringify({ codeVerifier: v, drive: true })],
      ['no drive', JSON.stringify({ code: 'fake-code-x', codeVerifier: v })],
      ['drive a string', JSON.stringify({ ...ok, drive: 'true' })],
      ['drive a number', JSON.stringify({ ...ok, drive: 1 })],
      ['drive null', JSON.stringify({ ...ok, drive: null })],
      ['empty code', JSON.stringify({ ...ok, code: '' })],
      ['code 2049', JSON.stringify({ ...ok, code: 'c'.repeat(2049) })],
      ['code a number', JSON.stringify({ ...ok, code: 12345 })],
      ['code an array', JSON.stringify({ ...ok, code: ['fake-code-x'] })],
      ['verifier 42', JSON.stringify({ ...ok, codeVerifier: 'a'.repeat(42) })],
      ['verifier 129', JSON.stringify({ ...ok, codeVerifier: 'a'.repeat(129) })],
      ['verifier with +', JSON.stringify({ ...ok, codeVerifier: 'a'.repeat(42) + '+' })],
      ['verifier with /', JSON.stringify({ ...ok, codeVerifier: 'a'.repeat(42) + '/' })],
      ['verifier with =', JSON.stringify({ ...ok, codeVerifier: 'a'.repeat(42) + '=' })],
      ['verifier with space', JSON.stringify({ ...ok, codeVerifier: 'a'.repeat(21) + ' ' + 'a'.repeat(21) })],
      ['verifier with a letter outside ASCII', JSON.stringify({ ...ok, codeVerifier: 'a'.repeat(42) + 'é' })],
      ['verifier with a new line', JSON.stringify({ ...ok, codeVerifier: 'a'.repeat(43) + '\n' })],
      ['verifier null', JSON.stringify({ ...ok, codeVerifier: null })],
      ['a page choosing the redirect', JSON.stringify({ ...ok, redirectUri: 'https://evil.example/' })],
      ['redirect_uri spelled like Google', JSON.stringify({ ...ok, redirect_uri: 'https://evil.example/' })],
      ['an extra scope', JSON.stringify({ ...ok, scope: DRIVE_APPDATA_SCOPE })],
      ['an extra empty field', JSON.stringify({ ...ok, extra: null })],
      ['__proto__ field', '{"code":"fake-code-x","codeVerifier":"' + v + '","drive":true,"__proto__":{"admin":true}}'],
      ['constructor field', JSON.stringify({ ...ok, constructor: 'x' })],
    ]
    for (const [label, rawBody] of bodies) {
      // Each from its own address, so the per-address limit takes no part in this test.
      const res = await w.call(AUTH_CODE_PATH, { rawBody, ip: freshIp() })
      expectError(res, 400, 'bad_request', label)
    }
    expect(w.google.tokenCalls).toHaveLength(0)
    expect(w.google.revokeCalls).toHaveLength(0)
    expect(w.grantRequests()).toBe(0)
  })

  it('/renew and /signout refuse a malformed body, and an unknown field with 400', async () => {
    const w = world()
    const key = keyFrom(await w.signIn(A))
    const requests = w.grantRequests()
    const unknownField: [string, unknown][] = [
      ['an ID token beside the key', { sub: A.sub, renewKey: key, idToken: 'idt.' + A.sub + '.x' }],
      ['an extra empty field', { sub: A.sub, renewKey: key, extra: null }],
      ['a drive choice', { sub: A.sub, renewKey: key, drive: true }],
    ]
    const malformed: [string, string][] = [
      ['not JSON', '{sub:'],
      ['empty', ''],
      ['null', 'null'],
      ['array', JSON.stringify([{ sub: A.sub, renewKey: key }])],
      ['empty object', '{}'],
      ['no key', JSON.stringify({ sub: A.sub })],
      ['no sub', JSON.stringify({ renewKey: key })],
      ['key null', JSON.stringify({ sub: A.sub, renewKey: null })],
      ['key a number', JSON.stringify({ sub: A.sub, renewKey: 7 })],
      ['empty sub', JSON.stringify({ sub: '', renewKey: key })],
      ['sub 256', JSON.stringify({ sub: 's'.repeat(256), renewKey: key })],
      ['sub a number', JSON.stringify({ sub: 1, renewKey: key })],
      ['key 42', JSON.stringify({ sub: A.sub, renewKey: key.slice(0, 42) })],
      ['key 44', JSON.stringify({ sub: A.sub, renewKey: key + 'A' })],
      ['key with padding', JSON.stringify({ sub: A.sub, renewKey: key.slice(0, 42) + '=' })],
    ]
    for (const path of [AUTH_RENEW_PATH, AUTH_SIGN_OUT_PATH]) {
      for (const [label, body] of unknownField) expectError(await w.call(path, { body }), 400, 'bad_request', path + ' ' + label)
      // A malformed key can't name a session: 400 or 401, never a success.
      for (const [label, rawBody] of malformed) {
        const res = await w.call(path, { rawBody })
        expect([400, 401], path + ' ' + label + ' answered ' + String(res.status)).toContain(res.status)
      }
    }
    expect(w.google.refreshCount()).toBe(0)
    expect(w.grantRequests()).toBe(requests)
    // Nothing of it touched the session.
    expectRenewAnswer(await w.renew(A, key))
  })

  it('/disconnect refuses an unknown field with 400 and touches nothing', async () => {
    const w = world()
    const key = keyFrom(await w.signIn(A))
    const before = w.grants()
    for (const body of [{ driveToken: null, extra: 1 }, { driveToken: null, refreshToken: 'x' }, { driveToken: 7 }]) {
      expectError(await w.call(AUTH_DISCONNECT_PATH, { token: callerToken(A), body }), 400, 'bad_request', JSON.stringify(body))
    }
    expect(w.google.revokeCalls).toHaveLength(0)
    expect(w.grants()).toBe(before)
    expectRenewAnswer(await w.renew(A, key))
  })

  it('a body above 8 KB is refused on all four; one padded to just under 8000 bytes is read', async () => {
    const w = world()
    const issued = w.google.issueCode(A)
    const plain = JSON.stringify({ code: issued.code, codeVerifier: issued.codeVerifier, drive: true, browser: 'browser-bigbody-000001' })
    const pad = (text: string, bytes: number): string => text.slice(0, -1) + ' '.repeat(bytes - text.length) + '}'
    const big = pad(plain, 8 * 1024 + 1)
    expect(new TextEncoder().encode(big).length).toBe(8193)
    for (const path of [AUTH_CODE_PATH, AUTH_RENEW_PATH, AUTH_SIGN_OUT_PATH, AUTH_DISCONNECT_PATH]) {
      const res = await w.call(path, { rawBody: big, token: path === AUTH_DISCONNECT_PATH ? callerToken(A) : undefined })
      expect([400, 413], path + ' answered ' + String(res.status)).toContain(res.status)
    }
    expect(w.google.tokenCalls).toHaveLength(0)
    expect(w.grantRequests()).toBe(0)
    // 8000 bytes is under 8 KB however it is counted: the very same code is exchanged.
    const fits = pad(plain, 8000)
    expect(new TextEncoder().encode(fits).length).toBe(8000)
    expectCodeAnswer(await w.call(AUTH_CODE_PATH, { rawBody: fits }))
    expect(w.google.codeCount()).toBe(1)
  })

  it('takes the edges: a code of 1 and of 2048 characters, a verifier of 43 and of 128 of every allowed sign', async () => {
    const w = world()
    const longCode = never('C'.repeat(2040) + '-edge-01')
    const shortVerifier = never(VERIFIER_CHARS.slice(0, 43))
    const longVerifier = never((VERIFIER_CHARS + VERIFIER_CHARS).slice(0, 128))
    expect(longCode).toHaveLength(2048)
    for (const [code, codeVerifier] of [['Q', shortVerifier], [longCode, longVerifier]] as const) {
      w.google.tokenCalls.length = 0
      const res = await w.call(AUTH_CODE_PATH, { body: { code, codeVerifier, drive: false, browser: 'browser-edge-0000000001' } })
      // Google does not know these, so the sign-in fails; what matters is that the relay passed them on unchanged.
      expectError(res, 401, 'unauthenticated')
      expect(w.google.tokenCalls).toHaveLength(1)
      expect(w.google.tokenCalls[0]?.get('code')).toBe(code)
      expect(w.google.tokenCalls[0]?.get('code_verifier')).toBe(codeVerifier)
    }
  })

  it('the redirect address is the calling origin and "/", for each allowed origin', async () => {
    const w = world()
    for (const origin of [APP, STAGING]) {
      const { res } = await w.signIn(A, { origin })
      expectCodeAnswer(res, origin)
      expect(w.google.tokenCalls.at(-1)?.get('redirect_uri')).toBe(origin + '/')
    }
  })
})

// ---- 30 calls a minute ----------------------------------------------------------------------------------------

describe('/code: at most 30 calls a minute from one address', () => {
  it('the 30th passes, the 31st is 503 upstream_unavailable before Google, and the code is not spent', async () => {
    const w = world()
    for (let i = 1; i <= 30; i++) expectCodeAnswer((await w.signIn(A, { refreshToken: null })).res, 'call ' + String(i))
    expect(w.google.codeCount()).toBe(30)
    const requests = w.grantRequests()

    // packages/core/src/api.ts has no rate_limited code, so the doc's other answer applies.
    const issued = w.google.issueCode(A)
    const body = { code: issued.code, codeVerifier: issued.codeVerifier, drive: true, browser: 'browser-thirty-first-01' }
    const over = await w.call(AUTH_CODE_PATH, { body })
    expectError(over, 503, 'upstream_unavailable', 'call 31')
    expect(w.google.codeCount()).toBe(30)
    expect(w.grantRequests()).toBe(requests)

    // Another address in the same minute is its own count; and the code was never spent.
    expectCodeAnswer(await w.call(AUTH_CODE_PATH, { body, ip: freshIp() }))

    // The same address again after the minute.
    w.advance(MINUTE + SECOND)
    expectCodeAnswer((await w.signIn(A, { refreshToken: null })).res, 'after the minute')
  })

  it('a refused call counts against nothing else: /renew and /signout from the same address still work', async () => {
    const w = world()
    for (let i = 1; i <= 29; i++) await w.signIn(A)
    const key = keyFrom(await w.signIn(A)) // the 30th: older sessions have made way for the newest 10
    expectError((await w.signIn(A)).res, 503, 'upstream_unavailable')
    expectRenewAnswer(await w.renew(A, key))
    expect((await w.signOut(A, key)).status).toBe(200)
  })
})

// ---- /v1/auth/code: the sign-in ------------------------------------------------------------------------------

describe('/v1/auth/code signs in', () => {
  it('answers the ID token, the Drive token and a renewal key once; seals the token; leaves the money ledger alone', async () => {
    const w = world()
    await w.deps.ledger?.claim(A.sub, MONTH, { kind: 'draft', matterId: MATTER, maxCostMicroUsd: 1_000 }, limits)
    const ledgerBefore = w.ledgerState()
    const s = await w.signIn(A)
    const answer = expectCodeAnswer(s.res)
    expect(answer).toEqual({
      idToken: s.issue.idToken,
      drive: { state: 'granted', accessToken: s.issue.accessToken, expiresInSeconds: 3599 },
      renewKey: expect.stringMatching(RENEW_KEY) as unknown as string,
      needsConsent: false,
    })
    // The grant and the session went to their own instance: no readable token, key or address at rest (afterEach
    // searches every stored value for every plain string).
    expect(w.grants()).not.toBe('[]')
    expect(w.ledgerState()).toBe(ledgerBefore)
    expect(w.allowList.isAllowed).toHaveBeenCalledWith(A.email, A.sub)
    // The key renews this account, with this account's grant.
    const renewed = expectRenewAnswer(await w.renew(A, keyFrom(s)))
    expect(w.google.refreshedWith(s.issue.refreshToken)).toBe(true)
    expect(renewed.idToken).toBe(w.google.lastRefresh()?.idToken)
    expect(renewed.drive).toEqual({ state: 'granted', accessToken: w.google.lastRefresh()?.accessToken, expiresInSeconds: 3599 })
  })

  it('every sign-in gets its own key', async () => {
    const w = world()
    const keys = new Set<string>()
    for (let i = 0; i < 5; i++) keys.add(keyFrom(await w.signIn(A, { refreshToken: i === 0 ? undefined : null })))
    expect(keys.size).toBe(5)
  })

  it('grants Drive only for the Drive scope exactly, and only when this session chose Drive', async () => {
    const w = world()
    const cases: [string, boolean, 'granted' | 'off'][] = [
      [FULL_SCOPE, true, 'granted'],
      [DRIVE_APPDATA_SCOPE + '   ' + IDENTITY_SCOPES, true, 'granted'],
      [FULL_SCOPE, false, 'off'],
      [IDENTITY_SCOPES, true, 'off'],
      [IDENTITY_SCOPES + ' ' + DRIVE_APPDATA_SCOPE + '.readonly', true, 'off'],
      [IDENTITY_SCOPES + ' ' + DRIVE_APPDATA_SCOPE.toUpperCase(), true, 'off'],
      [IDENTITY_SCOPES + ' https://www.googleapis.com/auth/drive', true, 'off'],
      [IDENTITY_SCOPES + ' https://www.googleapis.com/auth/drive.file', true, 'off'],
      [IDENTITY_SCOPES + ' ' + DRIVE_APPDATA_SCOPE.replace('https://', 'http://'), true, 'off'],
      [IDENTITY_SCOPES + ',' + DRIVE_APPDATA_SCOPE, true, 'off'],
      ['', true, 'off'],
    ]
    for (const [scope, drive, state] of cases) {
      const { res } = await w.signIn(A, { scope, drive, refreshToken: null })
      expect(expectCodeAnswer(res, scope).drive.state, scope + ' ' + String(drive)).toBe(state)
    }
  })

  it('no refresh token and nothing stored: renewKey null, needsConsent true, and nothing renews', async () => {
    const w = world()
    const s = await w.signIn(A, { refreshToken: null })
    const answer = expectCodeAnswer(s.res)
    expect(answer.idToken).toBe(s.issue.idToken)
    expect(answer.renewKey).toBeNull()
    expect(answer.needsConsent).toBe(true)
    expectError(await w.renew(A, madeUpKey(1)), 401, 'unauthenticated')
    expect(w.google.refreshCount()).toBe(0)
  })

  it('no refresh token but a stored one that opens: a new key, and it renews with the stored token', async () => {
    const w = world()
    const first = await w.signIn(A)
    const second = await w.signIn(A, { refreshToken: null })
    const answer = expectCodeAnswer(second.res)
    expect(answer.needsConsent).toBe(false)
    const key = keyFrom(second)
    expect(key).not.toBe(first.key)
    expectRenewAnswer(await w.renew(A, key))
    expect(w.google.refreshedWith(first.issue.refreshToken)).toBe(true)
  })

  it('no refresh token, session chose Drive, Google granted Drive and the stored grant lacks it: needsConsent true beside a renewal key', async () => {
    const w = world()
    await w.signIn(A, { scope: IDENTITY_SCOPES })
    const second = await w.signIn(A, { refreshToken: null, scope: FULL_SCOPE, drive: true })
    const answer = expectCodeAnswer(second.res)
    expect(answer.needsConsent).toBe(true)
    expect(answer.renewKey).not.toBeNull()
    expect(answer.drive.state).toBe('granted')
  })

  it('no refresh token: needsConsent false when Google did not grant Drive or the session chose device only', async () => {
    for (const [scope, drive] of [[IDENTITY_SCOPES, true], [FULL_SCOPE, false]] as const) {
      const w = world()
      await w.signIn(A, { scope: IDENTITY_SCOPES })
      const second = await w.signIn(A, { refreshToken: null, scope, drive })
      const answer = expectCodeAnswer(second.res)
      expect(answer.needsConsent).toBe(false)
      expect(answer.renewKey).not.toBeNull()
    }
  })

  it('a new refresh token replaces the stored one, and the replaced one is not withdrawn', async () => {
    const w = world()
    const first = await w.signIn(A)
    const second = await w.signIn(A)
    expectRenewAnswer(await w.renew(A, keyFrom(first)))
    expect(w.google.refreshedWith(second.issue.refreshToken)).toBe(true)
    expect(w.google.refreshedWith(first.issue.refreshToken)).toBe(false)
    await w.settle()
    expect(w.google.revokeCalls).toHaveLength(0)
  })

  it('an account that is not approved: 403 not_allowed, nothing stored or returned, its new tokens withdrawn', async () => {
    const w = world()
    const ledgerBefore = w.ledgerState()
    const { res, issue } = await w.signIn(STRANGER)
    expectError(res, 403, 'not_allowed')
    await w.settle()
    expect(w.grants()).toBe('[]')
    // Withdrawn at Google: the refresh token, or the access token, which withdraws the same grant.
    expect(w.google.revokeCalls.some((t) => t === issue.refreshToken || t === issue.accessToken)).toBe(true)
    expect(w.google.live.has(issue.refreshToken ?? '')).toBe(false)
    expect(w.ledgerState()).toBe(ledgerBefore)
    // And a sign-in of an approved account afterwards is untouched by it.
    expect(expectCodeAnswer((await w.signIn(A)).res).needsConsent).toBe(false)
  })

  it('an account struck off the list: its stored grant and every session are deleted at the next sign-in', async () => {
    const w = world()
    const phone = await w.signIn(A)
    const laptop = await w.signIn(A, { refreshToken: null, drive: false })
    w.approved.delete(A.sub)
    const { res } = await w.signIn(A, { refreshToken: null })
    expectError(res, 403, 'not_allowed')
    await w.settle()
    expect(await createGrantStore(w.store.ns).get(A.sub)).toBeNull()
    // Approved again later: the old sessions are gone, so nothing of before renews.
    w.approved.add(A.sub)
    expectError(await w.renew(A, keyFrom(phone)), 401, 'unauthenticated')
    expectError(await w.renew(A, keyFrom(laptop)), 401, 'unauthenticated')
    expect(w.google.refreshCount()).toBe(0)
  })

  it('a not-approved account whose withdrawal fails at Google still gets 403 and nothing stored', async () => {
    const w = world()
    w.google.setRevokeDown(true)
    const { res } = await w.signIn(STRANGER)
    await w.settle()
    expectError(res, 403, 'not_allowed')
    expect(w.google.revokeCalls.length).toBeGreaterThan(0)
    expect(w.grants()).toBe('[]')
  })

  it('an approved list that cannot be read is 503, no refusal of the account, and nothing is stored or returned', async () => {
    const w = world()
    w.setAllowListDown(true)
    const { res } = await w.signIn(A)
    expectError(res, 503, 'upstream_unavailable')
    await w.settle()
    expect(w.grants()).toBe('[]')
  })

  it('no ID token from Google, or one that does not verify, gives no session and stores nothing', async () => {
    const w = world()
    for (const idToken of [null, 'idt.sub-nobody.1', 'expired.' + A.sub + '.1', 'garbage']) {
      const { res } = await w.signIn(A, { idToken: idToken === null ? null : sessionToken(idToken) })
      expectRefused(res, String(idToken))
      expect((res.body as { idToken?: unknown } | null)?.idToken, String(idToken)).toBeUndefined()
    }
    await w.settle()
    expect(w.grants()).toBe('[]')
  })

  it('a replayed code is 401 and changes nothing that is stored', async () => {
    const w = world()
    const first = await w.signIn(A)
    const key = keyFrom(first)
    const before = w.grants()
    const again = await w.call(AUTH_CODE_PATH, { body: { code: first.code, codeVerifier: first.codeVerifier, drive: true, browser: 'browser-replay-000000001' } })
    expectError(again, 401, 'unauthenticated')
    expect(w.grants()).toBe(before)
    expectRenewAnswer(await w.renew(A, key))
  })

  it('a code Google refuses (wrong verifier, or another redirect) is 401 without Google\'s text', async () => {
    const w = world()
    const issued = w.google.issueCode(A)
    expectError(await w.call(AUTH_CODE_PATH, { body: { code: issued.code, codeVerifier: verifier(), drive: true, browser: 'browser-refused-0000001' } }), 401, 'unauthenticated')
    const atStaging = w.google.issueCode(A, { redirectUri: STAGING + '/' })
    expectError(await w.call(AUTH_CODE_PATH, { body: { code: atStaging.code, codeVerifier: atStaging.codeVerifier, drive: true, browser: 'browser-staging-000001' } }),
      401, 'unauthenticated')
    expect(w.grants()).toBe('[]')
  })

  it('Google failing on the code is 503, gives no session and stores nothing', async () => {
    for (const outage of ['network', 'status500', 'garbage', 'invalid_client'] as const) {
      const w = world()
      const issued = w.google.issueCode(A)
      w.google.setOutage(outage)
      const res = await w.call(AUTH_CODE_PATH, { body: { code: issued.code, codeVerifier: issued.codeVerifier, drive: true, browser: 'browser-outage-0000001' } })
      expectError(res, 503, 'upstream_unavailable', outage)
      expect(w.grants(), outage).toBe('[]')
    }
  })
})

// ---- the same account on two computers --------------------------------------------------------------------------

describe('a device-only session and a Drive session of the same account at the same time', () => {
  it('a device-only sign-in never takes Drive from the other computer, and its token is not withdrawn', async () => {
    const w = world()
    const office = await w.signIn(A, { drive: true })
    expect(expectCodeAnswer(office.res).drive.state).toBe('granted')
    // At home the advocate chooses "Save on this device only": Google answers a token without the Drive scope.
    const home = await w.signIn(A, { drive: false, scope: IDENTITY_SCOPES })
    const homeAnswer = expectCodeAnswer(home.res)
    expect(homeAnswer.drive).toEqual({ state: 'off' })
    // The kept Drive grant still gives this session a key.
    expect(homeAnswer.needsConsent).toBe(false)
    const homeKey = keyFrom(home)
    await w.settle()
    expect(w.google.revokeCalls).not.toContain(home.issue.refreshToken)
    expect(w.google.live.has(home.issue.refreshToken ?? '')).toBe(true)

    // Both renew, both with the kept Drive grant; only the Drive session gets a Drive token.
    const atOffice = expectRenewAnswer(await w.renew(A, keyFrom(office)))
    expect(atOffice.drive.state).toBe('granted')
    const atHome = expectRenewAnswer(await w.renew(A, homeKey))
    expect(atHome.drive).toEqual({ state: 'off' })
    expect(w.google.refreshedWith(office.issue.refreshToken)).toBe(true)
    expect(w.google.refreshedWith(home.issue.refreshToken)).toBe(false)
    // Again, in the other order, and after a while: each session keeps its own choice.
    w.advance(50 * MINUTE)
    expect(expectRenewAnswer(await w.renew(A, homeKey)).drive).toEqual({ state: 'off' })
    expect(expectRenewAnswer(await w.renew(A, keyFrom(office))).drive.state).toBe('granted')
  })

  it('a device-only session that Google gave the Drive scope anyway gets no Drive token, now or on renewal', async () => {
    const w = world()
    const home = await w.signIn(A, { drive: false })
    expect(expectCodeAnswer(home.res).drive).toEqual({ state: 'off' })
    expect(expectRenewAnswer(await w.renew(A, keyFrom(home))).drive).toEqual({ state: 'off' })
  })

  it('a Drive sign-in after a device-only one replaces the grant; the device-only session stays without Drive', async () => {
    const w = world()
    const home = await w.signIn(A, { drive: false, scope: IDENTITY_SCOPES })
    const office = await w.signIn(A, { drive: true })
    expect(expectCodeAnswer(office.res).drive.state).toBe('granted')
    expect(expectRenewAnswer(await w.renew(A, keyFrom(home))).drive).toEqual({ state: 'off' })
    expect(expectRenewAnswer(await w.renew(A, keyFrom(office))).drive.state).toBe('granted')
    expect(w.google.refreshedWith(office.issue.refreshToken)).toBe(true)
    expect(w.google.refreshedWith(home.issue.refreshToken)).toBe(false)
  })
})

// ---- the key, and one account's seal under another --------------------------------------------------------------

describe('sealed grants', () => {
  it('a changed key: the stored grant counts as nothing stored, and its token is never sent', async () => {
    const w = world()
    const first = await w.signIn(A)
    w.env.GRANT_KEY = KEY_2
    const again = await w.signIn(A, { refreshToken: null })
    const answer = expectCodeAnswer(again.res)
    expect(answer.needsConsent).toBe(true)
    expect(answer.renewKey).toBeNull()
    expect(w.google.refreshedWith(first.issue.refreshToken)).toBe(false)
    // A new consent under the new key works again.
    const fresh = await w.signIn(A)
    expect(expectCodeAnswer(fresh.res).needsConsent).toBe(false)
    expectRenewAnswer(await w.renew(A, keyFrom(fresh)))
    expect(w.google.refreshedWith(fresh.issue.refreshToken)).toBe(true)
  })

  it('a renewal over a grant that no longer opens is 401, removes that grant and that session', async () => {
    const w = world()
    const s = await w.signIn(A)
    const key = keyFrom(s)
    w.env.GRANT_KEY = KEY_2
    expectError(await w.renew(A, key), 401, 'unauthenticated')
    expect(w.google.refreshCount()).toBe(0)
    // The old key back: the grant that was tried is gone, and so is the session.
    w.env.GRANT_KEY = KEY_1
    expect(await createGrantStore(w.store.ns).get(A.sub)).toBeNull()
    expectError(await w.renew(A, key), 401, 'unauthenticated')
  })

  it('one account\'s seal placed under another account never opens for it', async () => {
    const w = world()
    const a = await w.signIn(A)
    const b = await w.signIn(B, { refreshToken: null }) // B has a session but nothing stored
    expect(b.key).toBeNull()
    const store = createGrantStore(w.store.ns)
    const sealedA = await store.get(A.sub)
    if (sealedA === null) throw new Error('nothing stored')
    await store.put(B.sub, sealedA)
    // B signs in again without a new token: A's seal, under B, is nothing stored.
    const bAgain = await w.signIn(B, { refreshToken: null })
    expect(expectCodeAnswer(bAgain.res).needsConsent).toBe(true)
    expect(bAgain.key).toBeNull()
    expect(w.google.refreshedWith(a.issue.refreshToken)).toBe(false)
    // The cipher agrees, through its public face only.
    const cipher = await createGrantCipher(KEY_1)
    expect(await cipher?.open(B.sub, sealedA)).toBeNull()
    expect(await cipher?.open(A.sub, sealedA)).not.toBeNull()
    // A is untouched by it.
    expectRenewAnswer(await w.renew(A, keyFrom(a)))
    expect(w.google.refreshedWith(a.issue.refreshToken)).toBe(true)
  })

  it('a damaged stored value counts as nothing stored', async () => {
    const w = world()
    const a = await w.signIn(A)
    const store = createGrantStore(w.store.ns)
    const sealed = await store.get(A.sub)
    if (sealed === null) throw new Error('nothing stored')
    const flipped = sealed.data.slice(0, -4) + (sealed.data.endsWith('AAA=') ? 'BBB=' : 'AAA=')
    await store.put(A.sub, { ...sealed, data: flipped })
    expectError(await w.renew(A, keyFrom(a)), 401, 'unauthenticated')
    expect(w.google.refreshedWith(a.issue.refreshToken)).toBe(false)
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

// ---- /v1/auth/renew: who may renew ----------------------------------------------------------------------------

describe('/v1/auth/renew: only the key renews', () => {
  it('a leaked ID token alone renews nothing and signs nothing out', async () => {
    const w = world()
    const s = await w.signIn(A)
    const key = keyFrom(s)
    const leaked = expectCodeAnswer(s.res).idToken
    const tries: [string, CallOptions][] = [
      ['the token as a bearer, no body', { token: leaked }],
      ['the token as a bearer, empty body', { token: leaked, body: {} }],
      ['the token as a bearer and the sub', { token: leaked, body: { sub: A.sub } }],
      ['the token in the body', { body: { sub: A.sub, idToken: leaked } }],
      ['the token as the key', { body: { sub: A.sub, renewKey: leaked } }],
      ['the token cut to the length of a key', { body: { sub: A.sub, renewKey: leaked.padEnd(43, 'x').slice(0, 43) } }],
    ]
    for (const path of [AUTH_RENEW_PATH, AUTH_SIGN_OUT_PATH]) {
      for (const [label, c] of tries) {
        const res = await w.call(path, c)
        expect([400, 401], path + ' ' + label + ' answered ' + String(res.status)).toContain(res.status)
      }
    }
    // The token as a bearer beside a well-formed key that is not the session's: an unknown session.
    expectError(await w.call(AUTH_RENEW_PATH, { token: leaked, body: { sub: A.sub, renewKey: madeUpKey(2) } }), 401, 'unauthenticated')
    expect((await w.call(AUTH_SIGN_OUT_PATH, { token: leaked, body: { sub: A.sub, renewKey: madeUpKey(2) } })).body)
      .toEqual({ signedOut: true })
    expect(w.google.refreshCount()).toBe(0)
    expect(w.google.revokeCalls).toHaveLength(0)
    // The real session is untouched by all of it.
    expectRenewAnswer(await w.renew(A, key))
  })

  it('a renewal key of account A with the sub of account B is 401, and neither grant is used or lost', async () => {
    const w = world()
    const a = await w.signIn(A)
    const b = await w.signIn(B)
    const keyA = keyFrom(a)
    const keyB = keyFrom(b)
    expectError(await w.renew(B, keyA), 401, 'unauthenticated')
    expectError(await w.renew(A, keyB), 401, 'unauthenticated')
    expectError(await w.renew(A, keyA, { sub: STRANGER.sub }), 401, 'unauthenticated')
    expectError(await w.renew(A, keyA, { sub: A.sub + ' ' }), 401, 'unauthenticated')
    expectError(await w.renew(A, keyA, { sub: A.sub.toUpperCase() }), 401, 'unauthenticated')
    expect(w.google.refreshCount()).toBe(0)
    // Signing out with the wrong pairing ends nothing either.
    expect((await w.signOut(B, keyA)).status).toBe(200)
    // Both sessions still renew, each with its own account's grant.
    const renewedA = expectRenewAnswer(await w.renew(A, keyA))
    expect(renewedA.idToken.split('.')[1]).toBe(A.sub)
    expect(w.google.refreshedWith(a.issue.refreshToken)).toBe(true)
    const renewedB = expectRenewAnswer(await w.renew(B, keyB))
    expect(renewedB.idToken.split('.')[1]).toBe(B.sub)
    expect(w.google.refreshedWith(b.issue.refreshToken)).toBe(true)
  })

  it('a key that was never made is 401 and asks nobody', async () => {
    const w = world()
    await w.signIn(A)
    for (let i = 0; i < 5; i++) expectError(await w.renew(A, madeUpKey(10 + i)), 401, 'unauthenticated')
    expect(w.google.refreshCount()).toBe(0)
  })
})

// ---- /v1/auth/renew: when a session ends ----------------------------------------------------------------------

describe('/v1/auth/renew: the end of a session', () => {
  it('renews up to the last millisecond of 7 days and not at the end exactly; renewing never moves the end', async () => {
    const w = world()
    const key = keyFrom(await w.signIn(A))
    w.advance(3 * DAY)
    expectRenewAnswer(await w.renew(A, key))
    w.advance(4 * DAY - 1) // one millisecond before the end
    expectRenewAnswer(await w.renew(A, key))
    w.advance(1) // the end exactly
    expectError(await w.renew(A, key), 401, 'unauthenticated')
    w.advance(DAY)
    expectError(await w.renew(A, key), 401, 'unauthenticated')
    expect(RENEWAL_LIFETIME_MS).toBe(7 * DAY)
  })

  it('a signed-out session renews nothing; the other sessions and the grant stay, and Google is told nothing', async () => {
    const w = world()
    const phone = await w.signIn(A)
    const laptop = await w.signIn(A, { refreshToken: null })
    const out = await w.signOut(A, keyFrom(phone))
    expect(out.status).toBe(200)
    expect(out.body).toEqual({ signedOut: true })
    expectError(await w.renew(A, keyFrom(phone)), 401, 'unauthenticated')
    expectRenewAnswer(await w.renew(A, keyFrom(laptop)))
    await w.settle()
    expect(w.google.revokeCalls).toHaveLength(0)
    expect(w.google.live.has(phone.issue.refreshToken ?? '')).toBe(true)
    // Again, and an unknown key: 200 whether or not the session was there.
    expect((await w.signOut(A, keyFrom(phone))).body).toEqual({ signedOut: true })
    expect((await w.signOut(A, madeUpKey(3))).body).toEqual({ signedOut: true })
    expect((await w.signOut(STRANGER, madeUpKey(4))).body).toEqual({ signedOut: true })
  })

  it('the twenty-first-oldest session ends when the twenty-first sign-in arrives; the twenty newest renew', async () => {
    const w = world()
    const keys: string[] = []
    for (let i = 0; i < 21; i++) {
      keys.push(keyFrom(await w.signIn(A, { refreshToken: i === 0 ? undefined : null })))
      w.advance(SECOND)
    }
    expectError(await w.renew(A, keys[0] ?? ''), 401, 'unauthenticated')
    for (const [i, key] of keys.entries()) if (i > 0) expectRenewAnswer(await w.renew(A, key), 'session ' + String(i))
  })

  it('eleven loads of one browser keep the ten newest sessions; the first ends and the rest renew', async () => {
    const w = world()
    const keys: string[] = []
    for (let i = 0; i < 11; i++) {
      keys.push(keyFrom(await w.signIn(A, { browser: 'browser-same-0000000001', refreshToken: i === 0 ? undefined : null })))
      w.advance(SECOND)
    }
    expectError(await w.renew(A, keys[0] ?? ''), 401, 'unauthenticated')
    for (const [i, key] of keys.entries()) if (i > 0) expectRenewAnswer(await w.renew(A, key), 'session ' + String(i))
  })

  it('twenty sessions of one account never end a session of another account', async () => {
    const w = world()
    const b = await w.signIn(B)
    for (let i = 0; i < 21; i++) {
      await w.signIn(A, { refreshToken: i === 0 ? undefined : null })
      w.advance(SECOND)
    }
    expectRenewAnswer(await w.renew(B, keyFrom(b)))
  })
})

// ---- /v1/auth/renew: what Google and the list say -------------------------------------------------------------

describe('/v1/auth/renew: Google, the approved list and the stored grant', () => {
  it('an account removed from the approved list between sign-in and renewal: 403, grant and sessions deleted and withdrawn', async () => {
    const w = world()
    const phone = await w.signIn(A)
    const laptop = await w.signIn(A, { refreshToken: null })
    w.approved.delete(A.sub)
    const res = await w.renew(A, keyFrom(phone))
    expectError(res, 403, 'not_allowed')
    expect(w.allowList.isAllowed).toHaveBeenLastCalledWith(A.email, A.sub)
    await w.settle()
    // Withdrawn at Google, and gone from storage.
    expect(w.google.live.has(phone.issue.refreshToken ?? '')).toBe(false)
    expect(await createGrantStore(w.store.ns).get(A.sub)).toBeNull()
    // Every session went with it, even once the account is approved again.
    w.approved.add(A.sub)
    const refreshes = w.google.refreshCount()
    expectError(await w.renew(A, keyFrom(laptop)), 401, 'unauthenticated')
    expectError(await w.renew(A, keyFrom(phone)), 401, 'unauthenticated')
    expect(w.google.refreshCount()).toBe(refreshes)
  })

  it('a session signed out while the approved list is read gets 401 and no token, and its rotated token brings no grant back', async () => {
    const w = world()
    const s = await w.signIn(A)
    const key = keyFrom(s)
    const live = w.google.live.get(s.issue.refreshToken ?? '')
    if (live === undefined) throw new Error('no live grant')
    live.rotateTo = never('fake-refresh-rotated-late-signout')
    let release: (value: boolean) => void = () => undefined
    const held = new Promise<boolean>((resolve) => {
      release = resolve
    })
    let started: () => void = () => undefined
    const allowStarted = new Promise<void>((resolve) => {
      started = resolve
    })
    w.allowList.isAllowed.mockImplementationOnce(() => {
      started()
      return held
    })
    const renewing = w.renew(A, key)
    await allowStarted
    const out = await w.signOut(A, key)
    expect(out.status).toBe(200)
    expect(await createGrantStore(w.store.ns).get(A.sub)).toBeNull()
    release(true)
    const res = await renewing
    expectError(res, 401, 'unauthenticated')
    // The rotated token was stored only while the tried grant id matched: no grant came back.
    expect(await createGrantStore(w.store.ns).get(A.sub)).toBeNull()
  })

  it('an approved list that cannot be read on renewal is 503 and removes nothing', async () => {
    const w = world()
    const s = await w.signIn(A)
    w.setAllowListDown(true)
    expectError(await w.renew(A, keyFrom(s)), 503, 'upstream_unavailable')
    w.setAllowListDown(false)
    await w.settle()
    expect(w.google.revokeCalls).toHaveLength(0)
    expectRenewAnswer(await w.renew(A, keyFrom(s)))
  })

  it('Google refusing: 401, exactly that grant and that session are removed', async () => {
    const w = world()
    const s = await w.signIn(A)
    const other = await w.signIn(A, { refreshToken: null })
    w.google.live.delete(s.issue.refreshToken ?? '') // withdrawn at Google by the advocate
    expectError(await w.renew(A, keyFrom(s)), 401, 'unauthenticated')
    expect(await createGrantStore(w.store.ns).get(A.sub)).toBeNull()
    // A new consent stores a new grant; the refused session stays ended, the other one renews with the new grant.
    const fresh = await w.signIn(A)
    const refreshes = w.google.refreshCount()
    expectError(await w.renew(A, keyFrom(s)), 401, 'unauthenticated')
    expect(w.google.refreshCount()).toBe(refreshes)
    expectRenewAnswer(await w.renew(A, keyFrom(other)))
    expect(w.google.refreshedWith(fresh.issue.refreshToken)).toBe(true)
  })

  it('a grant stored while an older renewal is being refused survives that refusal', async () => {
    const w = world()
    const old = await w.signIn(A)
    const held = w.google.hold(old.issue.refreshToken ?? '')
    const renewing = w.renew(A, keyFrom(old))
    // Fails at once, rather than waiting, when the renewal answers without ever asking Google.
    await Promise.race([held.arrived, renewing.then(() => { throw new Error('the renewal never asked Google') })])
    const fresh = await w.signIn(A) // another device consents again meanwhile
    expect(expectCodeAnswer(fresh.res).needsConsent).toBe(false)
    held.release('refused')
    expectError(await renewing, 401, 'unauthenticated')
    // The newer grant is still there and renews the newer session.
    expectRenewAnswer(await w.renew(A, keyFrom(fresh)))
    expect(w.google.refreshedWith(fresh.issue.refreshToken)).toBe(true)
  })

  it('a rotated refresh token never overwrites the grant of a newer sign-in', async () => {
    const w = world()
    const old = await w.signIn(A)
    const rotated = never('fake-refresh-rotated-late')
    const live = w.google.live.get(old.issue.refreshToken ?? '')
    if (live === undefined) throw new Error('no live grant')
    live.rotateTo = rotated
    const held = w.google.hold(old.issue.refreshToken ?? '')
    const renewing = w.renew(A, keyFrom(old))
    await Promise.race([held.arrived, renewing.then(() => { throw new Error('the renewal never asked Google') })])
    const fresh = await w.signIn(A) // a newer sign-in stores its own grant while Google is answering
    held.release('ok')
    expectRenewAnswer(await renewing)
    // Both sessions renew with the newer sign-in's grant; the rotated token of the older grant is never used.
    expectRenewAnswer(await w.renew(A, keyFrom(fresh)))
    expectRenewAnswer(await w.renew(A, keyFrom(old)))
    expect(w.google.refreshedWith(fresh.issue.refreshToken)).toBe(true)
    expect(w.google.refreshedWith(rotated)).toBe(false)
  })

  it('a rotated refresh token with no newer sign-in is stored and used next time', async () => {
    const w = world()
    const s = await w.signIn(A)
    const live = w.google.live.get(s.issue.refreshToken ?? '')
    if (live === undefined) throw new Error('no live grant')
    live.rotateTo = never('fake-refresh-rotated-1')
    expectRenewAnswer(await w.renew(A, keyFrom(s)))
    expectRenewAnswer(await w.renew(A, keyFrom(s)))
    expect(w.google.refreshedWith('fake-refresh-rotated-1')).toBe(true)
  })

  it('a rotated refresh token that cannot be stored still answers 200 with the tokens in hand', async () => {
    const w = world()
    const s = await w.signIn(A)
    const live = w.google.live.get(s.issue.refreshToken ?? '')
    if (live === undefined) throw new Error('no live grant')
    live.rotateTo = never('fake-refresh-rotated-lost-1')
    w.store.faults.writesFail.add(GRANT_OBJECT_NAME)
    const answer = expectRenewAnswer(await w.renew(A, keyFrom(s)))
    w.store.faults.writesFail.clear()
    const last = w.google.lastRefresh()
    expect(answer.idToken).toBe(last?.idToken)
    expect(answer.drive).toEqual({ state: 'granted', accessToken: last?.accessToken, expiresInSeconds: 3599 })
    await w.settle()
    expect(w.google.revokeCalls).toHaveLength(0)
  })

  it('a new ID token of another account is 401 and nothing is returned', async () => {
    const w = world()
    const s = await w.signIn(A)
    const live = w.google.live.get(s.issue.refreshToken ?? '')
    if (live === undefined) throw new Error('no live grant')
    live.idSub = B.sub
    const res = await w.renew(A, keyFrom(s))
    expectError(res, 401, 'unauthenticated')
  })

  it('a new ID token that does not verify is 401 and nothing is returned', async () => {
    const w = world()
    const s = await w.signIn(A)
    const live = w.google.live.get(s.issue.refreshToken ?? '')
    if (live === undefined) throw new Error('no live grant')
    live.idSub = 'sub-nobody'
    expectError(await w.renew(A, keyFrom(s)), 401, 'unauthenticated')
  })

  it('no new ID token from Google is 503 and removes nothing', async () => {
    const w = world()
    const s = await w.signIn(A)
    const live = w.google.live.get(s.issue.refreshToken ?? '')
    if (live === undefined) throw new Error('no live grant')
    live.noIdToken = true
    expectError(await w.renew(A, keyFrom(s)), 503, 'upstream_unavailable')
    live.noIdToken = false
    expectRenewAnswer(await w.renew(A, keyFrom(s)))
  })

  it('nothing stored (disconnected elsewhere): 401, and the session is removed', async () => {
    const w = world()
    const s = await w.signIn(A)
    await createGrantStore(w.store.ns).remove(A.sub, null)
    expectError(await w.renew(A, keyFrom(s)), 401, 'unauthenticated')
    expect(w.google.refreshCount()).toBe(0)
    // A new consent does not bring the removed session back.
    await w.signIn(A)
    expectError(await w.renew(A, keyFrom(s)), 401, 'unauthenticated')
  })

  it('Google being down is 503 and removes nothing', async () => {
    for (const outage of ['network', 'status500', 'garbage', 'invalid_client'] as const) {
      const w = world()
      const s = await w.signIn(A)
      const before = w.grants()
      w.google.setOutage(outage)
      expectError(await w.renew(A, keyFrom(s)), 503, 'upstream_unavailable', outage)
      expect(w.grants(), outage).toBe(before)
      w.google.setOutage(null)
      expectRenewAnswer(await w.renew(A, keyFrom(s)), outage)
      expect(w.google.refreshedWith(s.issue.refreshToken), outage).toBe(true)
    }
  })
})

// ---- storage failing at every single call ---------------------------------------------------------------------

/**
 * Runs the act once cleanly to count the grant store's requests and storage calls, then once more for each of
 * them with exactly that one failing, on a fresh world each time. Returns how many requests the clean run made.
 */
async function eachStorageCall<T>(
  setup: (w: World) => Promise<T>,
  act: (w: World, ctx: T) => Promise<Answer>,
  check: (w: World, ctx: T, res: Answer, label: string) => Promise<void>,
): Promise<number> {
  const clean = world()
  const ctx0 = await setup(clean)
  const r0 = clean.grantRequests()
  const s0 = clean.grantStorageCalls()
  await act(clean, ctx0)
  await clean.settle()
  const requests = clean.grantRequests() - r0
  const storageCalls = clean.grantStorageCalls() - s0
  expect(requests).toBeGreaterThan(0)
  for (const [kind, count] of [['request', requests], ['storage call', storageCalls]] as const) {
    for (let n = 1; n <= count; n++) {
      const w = world()
      const ctx = await setup(w)
      const label = kind + ' ' + String(n) + ' of ' + String(count)
      if (kind === 'request') w.store.faults.failRequest = { name: GRANT_OBJECT_NAME, at: w.grantRequests() + n }
      else w.store.faults.failStorageCall = { name: GRANT_OBJECT_NAME, at: w.grantStorageCalls() + n }
      const res = await act(w, ctx)
      await w.settle()
      w.store.faults.failRequest = null
      w.store.faults.failStorageCall = null
      expect([404, 405, 500], label + ' answered ' + String(res.status)).not.toContain(res.status)
      await check(w, ctx, res, label)
    }
  }
  return requests
}

describe('storage failing at every single call', () => {
  it('/code with a new token: the sign-in never fails; a key is either null with needsConsent false, or works', async () => {
    await eachStorageCall(
      async () => null,
      (w) => w.signIn(A).then((s) => s.res),
      async (w, _ctx, res, label) => {
        const answer = expectCodeAnswer(res, label)
        // Google sent a refresh token, so consent would repair nothing.
        expect(answer.needsConsent, label).toBe(false)
        if (answer.renewKey !== null) expectRenewAnswer(await w.renew(A, answer.renewKey), label)
      },
    )
  })

  it('/code with a token while a Drive grant is stored, device only: same, and the Drive grant is never lost', async () => {
    await eachStorageCall(
      async (w) => w.signIn(A),
      (w) => w.signIn(A, { drive: false, scope: IDENTITY_SCOPES }).then((s) => s.res),
      async (w, first, res, label) => {
        const answer = expectCodeAnswer(res, label)
        expect(answer.needsConsent, label).toBe(false)
        if (answer.renewKey !== null) expect(expectRenewAnswer(await w.renew(A, answer.renewKey), label).drive.state, label).toBe('off')
        expect(expectRenewAnswer(await w.renew(A, keyFrom(first)), label).drive.state, label).toBe('granted')
        expect(w.google.refreshedWith(first.issue.refreshToken), label).toBe(true)
      },
    )
  })

  it('/code without a token while one is stored: renewKey null means needsConsent false; nothing is lost', async () => {
    await eachStorageCall(
      async (w) => w.signIn(A),
      (w) => w.signIn(A, { refreshToken: null }).then((s) => s.res),
      async (w, first, res, label) => {
        const answer = expectCodeAnswer(res, label)
        expect(answer.needsConsent, label).toBe(false)
        if (answer.renewKey !== null) expectRenewAnswer(await w.renew(A, answer.renewKey), label)
        expectRenewAnswer(await w.renew(A, keyFrom(first)), label)
      },
    )
  })

  it('/renew: 503, never 401 or 403, and the session still renews afterwards', async () => {
    await eachStorageCall(
      async (w) => keyFrom(await w.signIn(A)),
      (w, key) => w.renew(A, key),
      async (w, key, res, label) => {
        expectError(res, 503, 'upstream_unavailable', label)
        await w.settle()
        expect(w.google.revokeCalls, label).toHaveLength(0)
        expectRenewAnswer(await w.renew(A, key), label)
      },
    )
  })

  it('/renew of a removed account: 403 or 503, and never a token', async () => {
    await eachStorageCall(
      async (w) => {
        const key = keyFrom(await w.signIn(A))
        w.approved.delete(A.sub)
        return key
      },
      (w, key) => w.renew(A, key),
      async (_w, _key, res, label) => {
        expect([403, 503], label + ' answered ' + String(res.status)).toContain(res.status)
      },
    )
  })

  it('/renew of a refused grant: 401 or 503; after a 503 the next renewal still ends it with 401', async () => {
    await eachStorageCall(
      async (w) => {
        const s = await w.signIn(A)
        w.google.live.delete(s.issue.refreshToken ?? '')
        return keyFrom(s)
      },
      (w, key) => w.renew(A, key),
      async (w, key, res, label) => {
        expect([401, 503], label + ' answered ' + String(res.status)).toContain(res.status)
        expectError(await w.renew(A, key), 401, 'unauthenticated', label)
      },
    )
  })

  it('/signout: 503 when the storage is down, and then the session is still there', async () => {
    await eachStorageCall(
      async (w) => keyFrom(await w.signIn(A)),
      (w, key) => w.signOut(A, key),
      async (w, key, res, label) => {
        expectError(res, 503, 'upstream_unavailable', label)
        expectRenewAnswer(await w.renew(A, key), label)
      },
    )
  })

  it('/disconnect: 200 or 503, never a crash; a 503 before Google was asked deletes nothing', async () => {
    await eachStorageCall(
      async (w) => w.signIn(A),
      (w) => w.disconnect(A),
      async (w, s, res, label) => {
        expect([200, 503], label + ' answered ' + String(res.status)).toContain(res.status)
        if (res.status === 200) expect(res.body, label).toEqual({ disconnected: true })
        if (res.status === 503 && w.google.revokeCalls.length === 0) expectRenewAnswer(await w.renew(A, keyFrom(s)), label)
      },
    )
  })
})

// ---- /v1/auth/disconnect --------------------------------------------------------------------------------------

describe('/v1/auth/disconnect', () => {
  it('needs a signed-in account', async () => {
    const w = world()
    await w.signIn(A)
    const before = w.grants()
    expectError(await w.call(AUTH_DISCONNECT_PATH, { body: { driveToken: null } }), 401, 'unauthenticated')
    expectError(await w.call(AUTH_DISCONNECT_PATH, { token: never('forged.' + A.sub + '.x'), body: { driveToken: null } }),
      401, 'unauthenticated')
    expectError(await w.call(AUTH_DISCONNECT_PATH, { token: callerToken(STRANGER), body: { driveToken: null } }), 403, 'not_allowed')
    expect(w.google.revokeCalls).toHaveLength(0)
    expect(w.grants()).toBe(before)
  })

  it('withdraws the stored token, deletes it and removes every session of the account', async () => {
    const w = world()
    const phone = await w.signIn(A)
    const laptop = await w.signIn(A, { refreshToken: null, drive: false })
    const res = await w.disconnect(A, phone.issue.accessToken)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ disconnected: true })
    expect(w.google.revokeCalls).toContain(phone.issue.refreshToken)
    expect(w.google.live.has(phone.issue.refreshToken ?? '')).toBe(false)
    expect(await createGrantStore(w.store.ns).get(A.sub)).toBeNull()
    expectError(await w.renew(A, keyFrom(phone)), 401, 'unauthenticated')
    expectError(await w.renew(A, keyFrom(laptop)), 401, 'unauthenticated')
  })

  it('nothing stored: the Drive token in the body is withdrawn instead', async () => {
    const w = world()
    const s = await w.signIn(A, { refreshToken: null })
    const res = await w.disconnect(A, s.issue.accessToken)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ disconnected: true })
    expect(w.google.revokeCalls).toEqual([s.issue.accessToken])
  })

  it('a stored grant that does not open: the Drive token is withdrawn and the stored value deleted', async () => {
    const w = world()
    const s = await w.signIn(A)
    w.env.GRANT_KEY = KEY_2
    const res = await w.disconnect(A, s.issue.accessToken)
    expect(res.body).toEqual({ disconnected: true })
    expect(w.google.revokeCalls).toEqual([s.issue.accessToken])
    w.env.GRANT_KEY = KEY_1
    expect(await createGrantStore(w.store.ns).get(A.sub)).toBeNull()
  })

  it('nothing to withdraw with: the stored value is deleted and the answer is false', async () => {
    const w = world()
    const s = await w.signIn(A)
    w.env.GRANT_KEY = KEY_2
    const res = await w.disconnect(A, null)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ disconnected: false })
    expect(w.google.revokeCalls).toHaveLength(0)
    w.env.GRANT_KEY = KEY_1
    expect(await createGrantStore(w.store.ns).get(A.sub)).toBeNull()
    expect(w.google.live.has(s.issue.refreshToken ?? '')).toBe(true)
  })

  it('nothing stored and no Drive token: false', async () => {
    const w = world()
    const res = await w.disconnect(A, null)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ disconnected: false })
  })

  it('Google says the Drive token in the body no longer exists: 200 false, not a confirmed disconnect', async () => {
    const w = world()
    const s = await w.signIn(A)
    w.env.GRANT_KEY = KEY_2 // the stored grant no longer opens, so the body Drive token is tried
    const ended = never('ended-drive-token-1')
    const res = await w.disconnect(A, ended)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ disconnected: false })
    expect(w.google.revokeCalls).toEqual([ended])
    w.env.GRANT_KEY = KEY_1
    expect(w.google.live.has(s.issue.refreshToken ?? '')).toBe(true)
  })

  it('Google unreachable: 503 and nothing is deleted, so the advocate can try again', async () => {
    for (const outage of ['network', 'status500', 'invalid_client'] as const) {
      const w = world()
      const s = await w.signIn(A)
      const key = keyFrom(s)
      const before = w.grants()
      w.google.setOutage(outage)
      expectError(await w.disconnect(A, s.issue.accessToken), 503, 'upstream_unavailable', outage)
      expect(w.grants(), outage).toBe(before)
      w.google.setOutage(null)
      expectRenewAnswer(await w.renew(A, key), outage)
      const again = await w.disconnect(A)
      expect(again.body, outage).toEqual({ disconnected: true })
      expect(w.google.revokeCalls, outage).toContain(s.issue.refreshToken)
    }
  })

  it('a grant Google no longer knows counts as withdrawn: deleted, 200 true', async () => {
    const w = world()
    const s = await w.signIn(A)
    w.google.live.delete(s.issue.refreshToken ?? '')
    const res = await w.disconnect(A)
    expect(res.body).toEqual({ disconnected: true })
    expectError(await w.renew(A, keyFrom(s)), 401, 'unauthenticated')
  })

  it('one account\'s disconnect leaves another account\'s grant and sessions alone', async () => {
    const w = world()
    const a = await w.signIn(A)
    const b = await w.signIn(B)
    expect((await w.disconnect(B)).body).toEqual({ disconnected: true })
    expect(w.google.revokeCalls).not.toContain(a.issue.refreshToken)
    expect(w.google.revokeCalls).toContain(b.issue.refreshToken)
    expectRenewAnswer(await w.renew(A, keyFrom(a)))
    expect(w.google.refreshedWith(a.issue.refreshToken)).toBe(true)
  })
})

// ---- settings that are missing --------------------------------------------------------------------------------

describe('missing settings', () => {
  const missing: [string, Partial<Env>][] = [
    ['no client secret', { GOOGLE_CLIENT_SECRET: undefined }],
    ['no grant key', { GRANT_KEY: undefined }],
    ['a short grant key', { GRANT_KEY: keyOf(5, 31) }],
  ]

  it('/code never spends the code and never stores anything', async () => {
    for (const [label, change] of missing) {
      const w = world()
      Object.assign(w.env, change)
      const { res } = await w.signIn(A)
      expectError(res, 503, 'not_configured', label)
      expect(w.google.codeCount(), label).toBe(0)
      expect(w.grants(), label).toBe('[]')
    }
  })

  it('/renew, /signout and /disconnect never send or remove what was stored before', async () => {
    for (const [label, change] of missing) {
      const w = world()
      const s = await w.signIn(A)
      const key = keyFrom(s)
      const before = w.grants()
      Object.assign(w.env, change)
      expectError(await w.renew(A, key), 503, 'not_configured', label + ' renew')
      expectError(await w.signOut(A, key), 503, 'not_configured', label + ' signout')
      expectError(await w.disconnect(A), 503, 'not_configured', label + ' disconnect')
      expect(w.google.refreshedWith(s.issue.refreshToken), label).toBe(false)
      expect(w.google.revokeCalls, label).toHaveLength(0)
      expect(w.grants(), label).toBe(before)
    }
  })

  it('with no storage binding the relay answers 503 not_configured and stores nothing anywhere', async () => {
    const w = world()
    w.env.USAGE_LEDGER = undefined as unknown as DurableObjectNamespace
    const { res } = await w.signIn(A)
    expectError(res, 503, 'not_configured')
    expect(w.store.storages.size).toBe(0)
  })
})

// ---- the money ledger in the same class ------------------------------------------------------------------------

describe('the money ledger is untouched by grant work', () => {
  it('a whole life of grants and sessions leaves every ledger value as it was', async () => {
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
    const home = await w.signIn(A, { drive: false, scope: IDENTITY_SCOPES })
    await w.signIn(B, { refreshToken: null })
    await w.signIn(STRANGER)
    await w.renew(A, keyFrom(a))
    await w.signOut(A, keyFrom(home))
    w.google.live.delete(a.issue.refreshToken ?? '')
    await w.renew(A, keyFrom(a))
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
    w.store.faults.unreachable.add(LEDGER_OBJECT_NAME)
    const s = await w.signIn(A)
    expect(expectCodeAnswer(s.res).needsConsent).toBe(false)
    expectRenewAnswer(await w.renew(A, keyFrom(s)))
    w.store.faults.unreachable.delete(LEDGER_OBJECT_NAME)
    expect(w.ledgerState()).toBe(before)
  })
})