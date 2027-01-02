/**
 * Hostile tests for access: nobody gets a paid call without permission.
 *
 * The whole path is the real code: handleRequest, authorize, verifyGoogleIdToken over real RS256 keys, the real
 * approved-email store over a fake KV, and the real UsageLedgerDO over in-memory storage. Only the outside world is
 * fake: the global fetch (which counts every paid call), the two KV namespaces and the Durable Object's storage.
 *
 * For every refusal the paid-call count must stay 0 and the answer must carry no detail: no token, no address, no
 * account, no matter, no typed text.
 *
 * Made-up data only.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { Env } from './env'
import type { IkConfig, ModelConfig, RouterDeps } from './signatures'
import { verifyGoogleIdToken } from './auth'
import { createKvAllowList } from './allowList'
import { UsageLedgerDO, createDoLedger } from './ledgerDo'
import { handleRequest } from './router'

const BASE = 'https://relay.example'
const ORIGIN = 'https://app.example'
const OTHER_ORIGIN = 'https://other.example'
const EMAIL = 'advocate@example.com'
const SUB = 'sub-' + '9001'
const OTHER_SUB = 'sub-' + '9002'
const CLIENT_ID = 'client-test.apps.example'
const KID = 'kid-test-1'
const MODEL_HOST = 'api.anthropic.com'
const IK_HOST = 'api.indiankanoon.org'
const MODEL_KEY = 'mk-' + 'test' + '-key'
const IK_TOKEN = 'ik-' + 'tok' + '-test'
const MATTER_A = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const MASKED = 'PARTY_1 let the premises.'

const LIMITS: Limits = { draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 2_000_000 }

const MODEL_CONFIG: ModelConfig = { drafting: 'model-d-test', light: 'model-l-test', anthropicVersion: '2000-01-01',
  timeoutMs: 2_000, messagesUrl: 'https://' + MODEL_HOST + '/v1/messages',
  maxInputTokens: { 'model-d-test': 10_000, 'model-l-test': 10_000 }, outputMode: 'json_schema' }

const PRICES = { models: { 'model-l-test': { inputUsdPerMTok: 2, outputUsdPerMTok: 5 } },
  ik: { searchMicroUsd: 100, docMicroUsd: 200, fragmentMicroUsd: 300, metaMicroUsd: 400 } }

const IK_CONFIG: IkConfig = { baseUrl: 'https://' + IK_HOST,
  paths: { search: '/s/', meta: '/m/{docId}/', doc: '/d/{docId}/', fragment: '/f/{docId}/' }, timeoutMs: 2_000,
  attribution: { text: 'Source: test attribution', url: 'https://' + IK_HOST + '/' },
  terms: { approved: true, allowModelTransfer: false, allowSessionCache: true } }

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

// ---------------------------------------------------------------------------------------------------------------
// Real RS256 keys and real ID tokens.

let privateKey: CryptoKey
let otherPrivateKey: CryptoKey
let jwk: { n: string; e: string }

const b64url = (bytes: Uint8Array): string => {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const b64urlText = (text: string): string => b64url(new TextEncoder().encode(text))

beforeAll(async () => {
  const pair = (await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
  const exported = (await crypto.subtle.exportKey('jwk', pair.publicKey)) as JsonWebKey
  privateKey = pair.privateKey
  jwk = { n: String(exported.n), e: String(exported.e) }
  const other = (await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
  otherPrivateKey = other.privateKey
})

interface Claim {
  iss?: string
  aud?: string
  sub?: string
  email?: string
  email_verified?: unknown
  iat?: number
  exp?: number
}

async function sign(o: { claim?: Claim; alg?: string; kid?: string; key?: CryptoKey } = {}): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  const alg = o.alg ?? 'RS256'
  const head = b64urlText(JSON.stringify({ alg, kid: o.kid ?? KID, typ: 'JWT' }))
  const body = b64urlText(JSON.stringify({ iss: 'https://accounts.google.com', aud: CLIENT_ID, sub: SUB,
    email: EMAIL, email_verified: true, iat: now - 10, exp: now + 3600, ...o.claim }))
  if (alg === 'none') return head + '.' + body + '.'
  const signed = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', o.key ?? privateKey, new TextEncoder().encode(head + '.' + body))
  return head + '.' + body + '.' + b64url(new Uint8Array(signed))
}

// ---------------------------------------------------------------------------------------------------------------
// The outside world.

function fakeKv(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  const puts: { key: string; value: string }[] = []
  let gate: Promise<void> | null = null
  let openGate: () => void = () => undefined
  const kv = {
    async get(key: string): Promise<string | null> {
      if (gate !== null) await gate
      return data.get(key) ?? null
    },
    async put(key: string, value: string): Promise<void> {
      await tick()
      puts.push({ key, value: String(value) })
      data.set(key, String(value))
    },
    async delete(key: string): Promise<void> {
      data.delete(key)
    },
  }
  return {
    kv: kv as unknown as KVNamespace,
    data,
    puts,
    /** Holds every read until release: the window in which the approval is deleted. */
    hold: () => {
      gate = new Promise<void>((resolve) => {
        openGate = resolve
      })
    },
    release: () => {
      openGate()
      gate = null
    },
  }
}

/** The one real UsageLedgerDO over in-memory storage, with a log of every op it was asked to do. */
function fakeLedgerNamespace() {
  const data = new Map<string, string>()
  const ops: string[] = []
  const storage = {
    async get(key: string | string[]) {
      await tick()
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
      if (typeof key === 'string') data.set(key, JSON.stringify(value))
      else for (const [k, v] of Object.entries(key)) data.set(k, JSON.stringify(v))
    },
    async delete(key: string | string[]) {
      await tick()
      const keys = Array.isArray(key) ? key : [key]
      let n = 0
      for (const k of keys) if (data.delete(k)) n += 1
      return Array.isArray(key) ? n : n > 0
    },
  }
  const state = { id: { toString: () => 'fake-id' }, storage, waitUntil: () => undefined,
    blockConcurrencyWhile: async <T>(fn: () => Promise<T>) => fn() } as unknown as DurableObjectState
  let instance: UsageLedgerDO | null = null
  const ns = {
    idFromName: (name: string) => ({ name, toString: () => 'id-' + name, equals: () => true }),
    get: (id: unknown) => ({
      id,
      async fetch(input: RequestInfo | URL, init?: RequestInit) {
        const req = input instanceof Request ? input : new Request(input, init)
        const text = await req.text()
        try {
          ops.push((JSON.parse(text) as { op: string }).op)
        } catch {
          ops.push('unreadable')
        }
        instance ??= new UsageLedgerDO(state, {})
        return instance.fetch(new Request(req.url, { method: 'POST', headers: req.headers, body: text }))
      },
    }),
  }
  return { ns: ns as unknown as DurableObjectNamespace, data, ops }
}

interface World {
  env: Env
  ledgerNs: ReturnType<typeof fakeLedgerNamespace>
  allowKv: ReturnType<typeof fakeKv>
  /** Every call that would cost money: the model provider and Indian Kanoon. Google's key fetch is free. */
  paid: () => number
}

function makeWorld(o: { allow?: Record<string, string>; env?: Record<string, unknown> } = {}): World {
  const ledgerNs = fakeLedgerNamespace()
  const allowKv = fakeKv(o.allow ?? { ['allow:' + EMAIL]: 'approved' })
  const promptRecord = (text: string): string =>
    JSON.stringify({ version: 'v-test-1', text, tier: 'light', maxOutputTokens: 500, toolDescription: 'placeholder tool' })
  const promptKv = fakeKv({ 'prompt:system.common': promptRecord('COMMON-' + 'PLACEHOLDER'),
    'prompt:extract': promptRecord('EXTRACT-' + 'PLACEHOLDER') })
  const base: Record<string, unknown> = {
    ARZI_KV: allowKv.kv,
    USAGE_LEDGER: ledgerNs.ns,
    ARZI_PROMPTS: promptKv.kv,
    GOOGLE_CLIENT_ID: CLIENT_ID,
    ALLOWED_ORIGINS: ORIGIN,
    LIMITS_JSON: JSON.stringify(LIMITS),
    RELEASE_VERSION: '0.1.0-test',
    ANTHROPIC_API_KEY: MODEL_KEY,
    INDIAN_KANOON_API_TOKEN: IK_TOKEN,
    PRICES_JSON: JSON.stringify(PRICES),
    MODEL_CONFIG_JSON: JSON.stringify(MODEL_CONFIG),
    IK_CONFIG_JSON: JSON.stringify(IK_CONFIG),
  }
  for (const [k, v] of Object.entries(o.env ?? {})) base[k] = v
  let paidCalls = 0
  const fakeFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const req = input instanceof Request ? input : new Request(input, init)
    const url = new URL(req.url)
    await req.text()
    if (url.host === MODEL_HOST) {
      paidCalls += 1
      return new Response(JSON.stringify({ type: 'message', role: 'assistant', stop_reason: 'end_turn',
        content: [{ type: 'text', text: JSON.stringify({ facts: [] }) }], usage: { input_tokens: 10, output_tokens: 5 } }),
      { status: 200, headers: { 'content-type': 'application/json' } })
    }
    if (url.host === IK_HOST) {
      paidCalls += 1
      return new Response(JSON.stringify({ docs: [] }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    if (url.host === 'www.googleapis.com') {
      return new Response(JSON.stringify({ keys: [] }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    throw new Error('unexpected host in test')
  })
  vi.stubGlobal('fetch', fakeFetch)
  return { env: base as unknown as Env, ledgerNs, allowKv, paid: () => paidCalls }
}

const deps = (w: World): RouterDeps => ({
  verify: verifyGoogleIdToken,
  fetchJwks: async () => [{ kty: 'RSA', kid: KID, n: jwk.n, e: jwk.e, alg: 'RS256', use: 'sig' }],
  allowList: createKvAllowList(w.env.ARZI_KV),
  ledger: createDoLedger(w.env.USAGE_LEDGER),
  now: () => new Date(),
})

interface ReqOptions { token?: string | null; origin?: string | null; method?: string; path?: string; body?: unknown }

function req(o: ReqOptions = {}): Request {
  const path = o.path ?? '/v1/model'
  const body = o.body === undefined
    ? (path === '/v1/model' ? { task: 'extract', matterId: MATTER_A, requestId: 'req-1', maskedText: MASKED }
      : { query: 'tenancy notice', page: 0 })
    : o.body
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (o.origin !== null) headers.Origin = o.origin ?? ORIGIN
  if (o.token !== null && o.token !== undefined) headers.Authorization = 'Bearer ' + o.token
  const method = o.method ?? 'POST'
  const text = method === 'GET' || method === 'HEAD' ? undefined : JSON.stringify(body)
  return new Request(BASE + path, { method, headers, body: text })
}

interface Answer { status: number; text: string; code: string | null }

async function ask(w: World, r: Request): Promise<Answer> {
  const res = await handleRequest(r, w.env, deps(w))
  const text = await res.text()
  let code: string | null = null
  try {
    code = (JSON.parse(text) as { error?: { code?: string } }).error?.code ?? null
  } catch {
    // Not JSON at all: no error code to read.
  }
  return { status: res.status, text, code }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** No answer of a refusal may carry the token, the address, the account, the matter or the typed text. */
function showsNoDetail(a: Answer, secrets: string[]): void {
  for (const secret of secrets) expect(a.text).not.toContain(secret)
  expect((a.text.match(/[A-Za-z0-9._-]+@[A-Za-z0-9.-]+/g) ?? [])).toEqual([])
}

// ---------------------------------------------------------------------------------------------------------------

describe('the sign-in itself', () => {
  it('a valid token and an approved address do reach the model exactly once', async () => {
    const w = makeWorld()
    const token = await sign()
    const a = await ask(w, req({ token }))
    expect(a.status).toBe(200)
    expect(w.paid()).toBe(1)
    expect(w.ledgerNs.ops).toEqual(['getUsage', 'getModelsRecord', 'claim', 'settle'])
  })

  it('no token, and an empty one, are 401 with no paid call', async () => {
    const w = makeWorld()
    for (const token of [null, '']) {
      const a = await ask(w, req({ token }))
      expect(a.status).toBe(401)
      expect(a.code).toBe('unauthenticated')
      showsNoDetail(a, [EMAIL, SUB, MATTER_A, MASKED])
    }
    expect(w.paid()).toBe(0)
    expect(w.ledgerNs.ops).toEqual([])
  })

  it('a token for another audience is 401 and calls nothing', async () => {
    const w = makeWorld()
    const a = await ask(w, req({ token: await sign({ claim: { aud: 'another-client.apps.example' } }) }))
    expect(a.status).toBe(401)
    expect(a.code).toBe('unauthenticated')
    showsNoDetail(a, [EMAIL, SUB, MATTER_A, MASKED])
    expect(w.paid()).toBe(0)
  })

  it('a token from another issuer is 401 and calls nothing', async () => {
    const w = makeWorld()
    for (const iss of ['https://evil.example', 'https://accounts.google.com.evil.example', 'accounts.example']) {
      const a = await ask(w, req({ token: await sign({ claim: { iss } }) }))
      expect(a.status).toBe(401)
      expect(a.code).toBe('unauthenticated')
    }
    expect(w.paid()).toBe(0)
  })

  it('a token of another algorithm is 401 and calls nothing', async () => {
    const w = makeWorld()
    for (const token of [await sign({ alg: 'none' }), await sign({ alg: 'HS256' }), await sign({ alg: 'rs256' })]) {
      const a = await ask(w, req({ token }))
      expect(a.status).toBe(401)
      expect(a.code).toBe('unauthenticated')
      showsNoDetail(a, [EMAIL, SUB])
    }
    expect(w.paid()).toBe(0)
  })

  it('a token signed with another key is 401, even under the published key id', async () => {
    const w = makeWorld()
    const a = await ask(w, req({ token: await sign({ key: otherPrivateKey }) }))
    expect(a.status).toBe(401)
    expect(a.code).toBe('unauthenticated')
    expect(w.paid()).toBe(0)
  })

  it('a token with a key id that was never published is 401 and calls nothing', async () => {
    const w = makeWorld()
    const a = await ask(w, req({ token: await sign({ kid: 'kid-' + 'other' }) }))
    expect(a.status).toBe(401)
    expect(a.code).toBe('unauthenticated')
    expect(w.paid()).toBe(0)
  })

  it('a token expired by one second, and one in the very second it expires, are both 401', async () => {
    const w = makeWorld()
    const nowS = Math.floor(Date.now() / 1000)
    for (const exp of [nowS - 1, nowS]) {
      const a = await ask(w, req({ token: await sign({ claim: { exp } }) }))
      expect(a.status).toBe(401)
      expect(a.code).toBe('unauthenticated')
    }
    expect(w.paid()).toBe(0)
    expect(w.ledgerNs.ops).toEqual([])
  })

  it('a token whose address is not verified is 401, whatever the value that says otherwise', async () => {
    const w = makeWorld()
    for (const emailVerified of [false, 'true', 1, null, undefined]) {
      const a = await ask(w, req({ token: await sign({ claim: { email_verified: emailVerified } }) }))
      expect(a.status).toBe(401)
      expect(a.code).toBe('unauthenticated')
    }
    expect(w.paid()).toBe(0)
  })

  it('a token without an account or an address is 401', async () => {
    const w = makeWorld()
    for (const claim of [{ sub: '' }, { sub: undefined }, { email: '' }, { email: undefined }]) {
      const a = await ask(w, req({ token: await sign({ claim: claim as Claim }) }))
      expect(a.status).toBe(401)
    }
    expect(w.paid()).toBe(0)
  })
})

// ---------------------------------------------------------------------------------------------------------------

describe('the approved-email list', () => {
  it('an address that is not approved is 403 and calls nothing', async () => {
    const w = makeWorld({ allow: {} })
    const a = await ask(w, req({ token: await sign() }))
    expect(a.status).toBe(403)
    expect(a.code).toBe('not_allowed')
    showsNoDetail(a, [EMAIL, SUB, MATTER_A, MASKED])
    expect(w.paid()).toBe(0)
    expect(w.ledgerNs.ops).toEqual([])
  })

  it('an approval bound to another account is 403, and the binding is not rewritten', async () => {
    for (const allow of [
      { ['allow:' + EMAIL]: 'approved', ['bind:' + EMAIL]: JSON.stringify({ sub: OTHER_SUB }) },
      { ['allow:' + EMAIL]: JSON.stringify({ sub: OTHER_SUB }) },
      { ['allow:' + EMAIL]: JSON.stringify({ sub: OTHER_SUB, note: 'bound elsewhere' }), ['bind:' + EMAIL]: JSON.stringify({ sub: SUB }) },
    ]) {
      const w = makeWorld({ allow })
      const a = await ask(w, req({ token: await sign() }))
      expect(a.status).toBe(403)
      expect(a.code).toBe('not_allowed')
      expect(w.paid()).toBe(0)
      expect(w.ledgerNs.ops).toEqual([])
      // The owner's approval is never edited by the relay.
      expect(w.allowKv.puts).toEqual([])
      expect(w.allowKv.data.get('allow:' + EMAIL)).toBe(allow['allow:' + EMAIL])
    }
  })

  it('the address is approved for one account only: another Google account with the same address is 403', async () => {
    const w = makeWorld({ allow: { ['allow:' + EMAIL]: 'approved', ['bind:' + EMAIL]: JSON.stringify({ sub: SUB }) } })
    expect((await ask(w, req({ token: await sign() }))).status).toBe(200)
    const other = await ask(w, req({ token: await sign({ claim: { sub: OTHER_SUB } }) }))
    expect(other.status).toBe(403)
    expect(other.code).toBe('not_allowed')
    expect(w.paid()).toBe(1)
  })

  it('an approval deleted while requests are under way refuses every one of them and never comes back', async () => {
    const w = makeWorld()
    const token = await sign()
    const ledgerOpsBefore = w.ledgerNs.ops.length
    w.allowKv.hold()
    const running = Array.from({ length: 6 }, (_, i) =>
      ask(w, req({ token, body: { task: 'extract', matterId: MATTER_A, requestId: 'r-' + String(i), maskedText: MASKED } })))
    // Every request is now waiting on its read of the approval, and the owner deletes it.
    await tick()
    w.allowKv.data.delete('allow:' + EMAIL)
    w.allowKv.release()
    const answers = await Promise.all(running)
    for (const a of answers) {
      expect(a.status).toBe(403)
      expect(a.code).toBe('not_allowed')
      showsNoDetail(a, [EMAIL, SUB, MATTER_A, MASKED])
    }
    expect(w.paid()).toBe(0)
    expect(w.ledgerNs.ops.length).toBe(ledgerOpsBefore)
    // A deleted approval is final: no write put it back, in any form.
    expect(w.allowKv.data.has('allow:' + EMAIL)).toBe(false)
    expect(w.allowKv.puts.map((p) => p.key)).toEqual([])
  })

  it('a store that cannot be read is 503 and no paid call, never a refusal of the account', async () => {
    const w = makeWorld()
    const token = await sign()
    const kv = { get: async (): Promise<string | null> => { throw new Error('kv failed: detail-xyz') },
      put: async (): Promise<void> => { throw new Error('kv failed: detail-xyz') },
      delete: async (): Promise<void> => undefined } as unknown as KVNamespace
    const res = await handleRequest(req({ token }), w.env, { ...deps(w), allowList: createKvAllowList(kv) })
    const text = await res.text()
    expect(res.status).toBe(503)
    expect(text).not.toContain('detail-xyz')
    expect(w.paid()).toBe(0)
  })
})

// ---------------------------------------------------------------------------------------------------------------

describe('other origins, methods and paths', () => {
  it('another origin is 403 on every paid route, with no paid call', async () => {
    const w = makeWorld()
    const token = await sign()
    for (const path of ['/v1/model', '/v1/ik/search', '/v1/ik/meta', '/v1/ik/doc', '/v1/ik/fragment', '/v1/me']) {
      const a = await ask(w, req({ token, path, origin: OTHER_ORIGIN, method: path === '/v1/me' ? 'GET' : 'POST' }))
      expect(a.status).toBe(403)
      expect(a.code).toBe('origin_not_allowed')
    }
    expect(w.paid()).toBe(0)
    expect(w.ledgerNs.ops).toEqual([])
  })

  it('a lookalike origin is 403 too', async () => {
    const w = makeWorld()
    const token = await sign()
    for (const origin of ['https://app.example.evil.example', 'http://app.example', 'https://app.example:8443',
      'https://other.example/app.example', 'null']) {
      const a = await ask(w, req({ token, origin }))
      expect(a.status).toBe(403)
      expect(a.code).toBe('origin_not_allowed')
    }
    expect(w.paid()).toBe(0)
  })

  it('a method other than POST on a paid route is 405 before sign-in, with no paid call', async () => {
    const w = makeWorld()
    const token = await sign()
    for (const path of ['/v1/model', '/v1/ik/search', '/v1/ik/meta', '/v1/ik/doc', '/v1/ik/fragment']) {
      for (const method of ['GET', 'PUT', 'DELETE', 'PATCH', 'HEAD']) {
        const a = await ask(w, req({ token, path, method, body: {} }))
        expect(a.status).toBe(405)
        expect(a.code).toBe('method_not_allowed')
      }
    }
    expect(w.paid()).toBe(0)
    expect(w.ledgerNs.ops).toEqual([])
  })

  it('a path that is not one of the routes is 404 whatever the method, with no paid call', async () => {
    const w = makeWorld()
    const token = await sign()
    for (const path of ['/v1/model/x', '/v1/models', '/v1/ik', '/v1/ik/', '/v1/ik/search/1', '/v1/ik/SEARCH', '/ik/search', '/v1/me/x']) {
      for (const method of ['GET', 'POST']) {
        const a = await ask(w, req({ token, path, method, body: {} }))
        expect(a.status).toBe(404)
        expect(a.code).toBe('not_found')
      }
    }
    expect(w.paid()).toBe(0)
  })

  it('a body that is not what the route takes is 400 before the ledger, with no paid call', async () => {
    const w = makeWorld()
    const token = await sign()
    for (const [path, body] of [
      ['/v1/model', { task: 'chat', matterId: MATTER_A, requestId: 'r', maskedText: MASKED }],
      ['/v1/model', { task: 'extract', matterId: 'a title, not a UUID', requestId: 'r', maskedText: MASKED }],
      ['/v1/ik/search', { query: '', page: 0 }],
      ['/v1/ik/doc', { docId: '12/../3' }],
    ] as [string, unknown][]) {
      const a = await ask(w, req({ token, path, body }))
      expect(a.status).toBe(400)
      expect(a.code).toBe('bad_request')
      showsNoDetail(a, [EMAIL, SUB, MASKED])
    }
    expect(w.paid()).toBe(0)
    expect(w.ledgerNs.ops).toEqual([])
  })
})
