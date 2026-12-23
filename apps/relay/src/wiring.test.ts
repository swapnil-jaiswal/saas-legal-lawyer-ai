// Whole-path tests for the relay wiring (P3-RELAY-WIRING and P2-RELAY-WIRING).
//
// Every piece is the REAL joined code: router.ts, index.ts, routes/ik.ts, routes/model.ts, upstream/indianKanoon.ts,
// upstream/anthropic.ts, upstream/toolSchemas.ts, prompts.ts, config.ts, allowList.ts, auth.ts, ledgerDo.ts and
// ledger.ts, with @arzi/core prices and quota. Only the outside world is fake: the global fetch (Google's keys,
// Indian Kanoon, the model provider), the two KV namespaces and the Durable Object's storage.
//
// Expectations on the wiring that these tests rely on:
// - handleRequest(req, env, deps) builds the route deps from env on every request and calls the global fetch at
//   request time (it is stubbed per test), never a fetch captured when the module was loaded.
// - The worker entry (index.ts) builds its deps from env and the ExecutionContext, so settlement promises reach
//   ctx.waitUntil.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { costMicroUsd, estimateMaxCost, ikCost } from '@arzi/core/prices'
import { monthKey } from '@arzi/core/quota'
import { reserveInputTokens, utf8Bytes } from '@arzi/core/reserve'
import type { IkOperation } from '@arzi/core/api'
import type { Limits, Prices, UsageRecord } from '@arzi/core/types'
import type { Env } from './env'
import type { IkConfig, ModelConfig, RouterDeps, UsageLedger } from './signatures'
import { fetchGoogleJwks, verifyGoogleIdToken } from './auth'
import { createKvAllowList } from './allowList'
import { UsageLedgerDO, createDoLedger } from './ledgerDo'
import { handleRequest } from './router'
import worker from './index'
import { toolFor } from './upstream/toolSchemas'

// ---------------------------------------------------------------------------------------------------------------
// Made-up data only.

const BASE = 'https://relay.example'
const ORIGIN = 'https://app.example'
const EMAIL = 'advocate@example.com'
const SUB = 'sub-' + '4242'
const CLIENT_ID = 'client-test.apps.example'
const KID = 'kid-test-1'
const MATTER_A = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const MATTER_B = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
const CLIENT_NAME = 'Zorvan ' + 'Quillfeather'
const QUERY = CLIENT_NAME + ' tenancy notice'
const MASKED = 'PARTY_1 let the premises to PARTY_2 in 2019. ' + 'MASKED-' + 'MARKER'
const IK_TOKEN = 'ik-' + 'tok-' + 'test'
const MODEL_KEY = 'mk-' + 'test-' + 'key'
const IK_HOST = 'api.indiankanoon.org'
const MODEL_HOST = 'api.anthropic.com'
const GOOGLE_HOST = 'www.googleapis.com'
const MONTH = () => monthKey(new Date())

const LIMITS: Limits = {
  draftsPerMonth: 10,
  summaryReviewPerMonth: 15,
  pagesPerDocument: 40,
  followUpsPerDocument: 10,
  followUpWarnRemaining: 2,
  modelSpendCeilingMicroUsd: 20_000_000,
  ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
}

const PRICES: Prices = {
  models: { 'model-d-test': { inputUsdPerMTok: 7, outputUsdPerMTok: 11 }, 'model-l-test': { inputUsdPerMTok: 2, outputUsdPerMTok: 5 } },
  ik: { searchMicroUsd: 101.5, docMicroUsd: 202, fragmentMicroUsd: 303, metaMicroUsd: 404 },
}

const IK_CONFIG: IkConfig = {
  baseUrl: 'https://' + IK_HOST,
  paths: { search: '/s-t/', meta: '/m-t/{docId}/', doc: '/d-t/{docId}/', fragment: '/f-t/{docId}/' },
  timeoutMs: 5000,
  attribution: { text: 'Source: test attribution', url: 'https://' + IK_HOST + '/' },
  terms: { approved: true, allowModelTransfer: false, allowSessionCache: true },
}

const MODEL_CONFIG: ModelConfig = {
  drafting: 'model-d-test',
  light: 'model-l-test',
  anthropicVersion: '2000-01-01',
  timeoutMs: 5000,
  messagesUrl: 'https://' + MODEL_HOST + '/v1/messages',
  maxInputTokens: { 'model-d-test': 10_000, 'model-l-test': 10_000 },
  outputMode: 'json_schema',
}

const PROMPT_TEXT = { common: 'COMMON-' + 'PLACEHOLDER', extract: 'EXTRACT-' + 'PLACEHOLDER', check: 'CHECK-' + 'PLACEHOLDER' }
// T1 (PLAN3 3b): the reserve is measured from the request, not the 10 000-token ceiling: 1 000 envelope tokens +
// system (39 bytes: PROMPT_TEXT.common, a blank line, PROMPT_TEXT.extract) + user (58 bytes: MASKED) + tool JSON
// (717 bytes: arzi_extract with the record's 'placeholder tool' description) = 1 814 input tokens.
const RESERVED_TOKENS = reserveInputTokens({
  systemBytes: utf8Bytes(PROMPT_TEXT.common + '\n\n' + PROMPT_TEXT.extract),
  userBytes: utf8Bytes(MASKED),
  toolBytes: utf8Bytes(JSON.stringify(toolFor('extract', 'placeholder tool'))),
  ceiling: 10_000,
})
const promptRecord = (text: string, tier: 'drafting' | 'light' = 'light') =>
  JSON.stringify({ version: 'v-test-1', text, tier, maxOutputTokens: 500, toolDescription: 'placeholder tool' })

const IK_BODIES: Record<IkOperation, unknown> = {
  search: { query: QUERY, page: 0 },
  meta: { docId: '4521' },
  doc: { docId: '4521' },
  fragment: { docId: '4521', query: QUERY },
}
const IK_PATHS: Record<IkOperation, string> = { search: '/s-t/', meta: '/m-t/4521/', doc: '/d-t/4521/', fragment: '/f-t/4521/' }
const IK_OPS: IkOperation[] = ['search', 'meta', 'doc', 'fragment']

const MODEL_USAGE = { input_tokens: 120, output_tokens: 34 }
const MODEL_OUTPUT = { facts: [], chronology: [], questions: [] }

// ---------------------------------------------------------------------------------------------------------------
// Google: a real RSA key pair, served as the JWKS through the fake fetch, and real RS256 ID tokens.

let jwk: { n: string; e: string }
let privateKey: CryptoKey

const b64url = (bytes: Uint8Array): string => {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const b64urlText = (text: string): string => b64url(new TextEncoder().encode(text))

beforeAll(async () => {
  const pair = (await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair
  privateKey = pair.privateKey
  const exported = (await crypto.subtle.exportKey('jwk', pair.publicKey)) as JsonWebKey
  jwk = { n: String(exported.n), e: String(exported.e) }
})

async function idToken(o: { email?: string; sub?: string } = {}): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  const head = b64urlText(JSON.stringify({ alg: 'RS256', kid: KID, typ: 'JWT' }))
  const body = b64urlText(JSON.stringify({ iss: 'https://accounts.google.com', aud: CLIENT_ID, sub: o.sub ?? SUB,
    email: o.email ?? EMAIL, email_verified: true, iat: now - 10, exp: now + 3600 }))
  const signed = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, new TextEncoder().encode(head + '.' + body))
  return head + '.' + body + '.' + b64url(new Uint8Array(signed))
}

// ---------------------------------------------------------------------------------------------------------------
// The outside world.

interface Sent { host: string; path: string; method: string; headers: Record<string, string>; body: string }

type Reply = (sent: Sent) => Response | Promise<Response>

const jsonReply = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })

const IK_REPLIES: Record<IkOperation, unknown> = {
  search: { docs: [{ tid: 4521, title: 'Mirel Tandakar v. Board', docsource: 'Made-up High Court', headline: 'a <b>notice</b> was served' }] },
  meta: { title: 'Mirel Tandakar v. Board', docsource: 'Made-up High Court' },
  doc: { title: 'Mirel Tandakar v. Board', docsource: 'Made-up High Court', doc: '<p>First paragraph.</p><p>Second paragraph.</p>' },
  fragment: { headline: ['the <b>notice</b> was served'] },
}

const defaultIk: Reply = (sent) => {
  const op = IK_OPS.find((o) => sent.path === IK_PATHS[o])
  return op === undefined ? jsonReply(404, {}) : jsonReply(200, IK_REPLIES[op])
}

const defaultModel: Reply = () =>
  jsonReply(200, { type: 'message', role: 'assistant', content: [{ type: 'text', text: JSON.stringify(MODEL_OUTPUT) }],
    stop_reason: 'end_turn', usage: MODEL_USAGE })

function fakeKv(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  const puts: { key: string; value: string }[] = []
  const kv = {
    async get(key: string) {
      return data.get(key) ?? null
    },
    async put(key: string, value: string) {
      puts.push({ key, value: String(value) })
      data.set(key, String(value))
    },
    async delete(key: string) {
      data.delete(key)
    },
  }
  return { kv: kv as unknown as KVNamespace, data, puts }
}

/** A Durable Object namespace whose one object is the real UsageLedgerDO over in-memory storage. */
function fakeLedgerNamespace() {
  const data = new Map<string, string>()
  const ops: string[] = []
  const failing = new Set<string>()
  const storage = {
    async get(key: string | string[]) {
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
      if (typeof key === 'string') data.set(key, JSON.stringify(value))
      else for (const [k, v] of Object.entries(key)) data.set(k, JSON.stringify(v))
    },
    async delete(key: string | string[]) {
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
        const op = (JSON.parse(text) as { op: string }).op
        ops.push(op)
        if (failing.has(op)) throw new Error('durable object unreachable')
        instance ??= new UsageLedgerDO(state, {})
        return instance.fetch(new Request(req.url, { method: 'POST', headers: req.headers, body: text }))
      },
    }),
  }
  return { ns: ns as unknown as DurableObjectNamespace, data, ops, failing }
}

interface World {
  env: Env
  sent: Sent[]
  ledgerNs: ReturnType<typeof fakeLedgerNamespace>
  allowKv: ReturnType<typeof fakeKv>
  promptKv: ReturnType<typeof fakeKv>
  ctx: { waitUntil: ReturnType<typeof vi.fn>; passThroughOnException: ReturnType<typeof vi.fn> }
  /** The real ledger over the same storage, for reading what the request left behind. */
  ledger: UsageLedger
}

type EnvPatch = Partial<Record<keyof Env, unknown>>

function makeWorld(o: { env?: EnvPatch; limits?: Partial<Limits>; ik?: Reply; model?: Reply; prompts?: Record<string, string> } = {}): World {
  const sent: Sent[] = []
  const ledgerNs = fakeLedgerNamespace()
  const allowKv = fakeKv({ ['allow:' + EMAIL]: 'approved' })
  const promptKv = fakeKv(o.prompts ?? {
    'prompt:system.common': promptRecord(PROMPT_TEXT.common),
    'prompt:extract': promptRecord(PROMPT_TEXT.extract),
    'prompt:support_check': promptRecord(PROMPT_TEXT.check),
  })
  const base: Record<string, unknown> = {
    ARZI_KV: allowKv.kv,
    USAGE_LEDGER: ledgerNs.ns,
    ARZI_PROMPTS: promptKv.kv,
    GOOGLE_CLIENT_ID: CLIENT_ID,
    ALLOWED_ORIGINS: ORIGIN,
    LIMITS_JSON: JSON.stringify({ ...LIMITS, ...o.limits }),
    RELEASE_VERSION: '0.1.0-test',
    ANTHROPIC_API_KEY: MODEL_KEY,
    INDIAN_KANOON_API_TOKEN: IK_TOKEN,
    PRICES_JSON: JSON.stringify(PRICES),
    MODEL_CONFIG_JSON: JSON.stringify(MODEL_CONFIG),
    IK_CONFIG_JSON: JSON.stringify(IK_CONFIG),
  }
  for (const [k, v] of Object.entries(o.env ?? {})) {
    if (v === undefined) delete base[k]
    else base[k] = v
  }
  const ik = o.ik ?? defaultIk
  const model = o.model ?? defaultModel
  const fakeFetch = vi.fn(async function (this: unknown, input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    // Cloudflare's fetch refuses to run as a method of another object; Node's does not. Without this line a call
    // written deps.fetchImpl(...) passes every test and fails on every live request.
    if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation')
    const req = input instanceof Request ? input : new Request(input, init)
    const url = new URL(req.url)
    const headers: Record<string, string> = {}
    req.headers.forEach((value, key) => {
      headers[key.toLowerCase()] = value
    })
    const body = req.method === 'GET' || req.method === 'HEAD' ? '' : await req.text()
    const s: Sent = { host: url.host, path: url.pathname, method: req.method, headers, body }
    sent.push(s)
    if (url.host === GOOGLE_HOST) {
      return jsonReply(200, { keys: [{ kty: 'RSA', kid: KID, n: jwk.n, e: jwk.e, alg: 'RS256', use: 'sig' }] },
        { 'cache-control': 'public, max-age=3600' })
    }
    if (url.host === IK_HOST) return ik(s)
    if (url.host === MODEL_HOST) return model(s)
    throw new Error('unexpected host in test')
  })
  vi.stubGlobal('fetch', fakeFetch)
  return {
    env: base as unknown as Env,
    sent,
    ledgerNs,
    allowKv,
    promptKv,
    ctx: { waitUntil: vi.fn(), passThroughOnException: vi.fn() },
    ledger: createDoLedger(ledgerNs.ns),
  }
}

/** Calls to the paid outside world: Indian Kanoon and the model provider. Google's key fetch is not paid. */
const paid = (w: World) => w.sent.filter((s) => s.host === IK_HOST || s.host === MODEL_HOST)

/** Reads the ledger without counting the read among the request's operations. */
async function usage(w: World): Promise<UsageRecord> {
  const before = w.ledgerNs.ops.length
  const record = await w.ledger.getUsage(SUB, MONTH())
  w.ledgerNs.ops.splice(before)
  return record
}
async function spend(w: World): Promise<number> {
  const before = w.ledgerNs.ops.length
  const total = await w.ledger.totalSpend(MONTH())
  w.ledgerNs.ops.splice(before)
  return total
}

const count = (ops: string[], op: string) => ops.filter((o) => o === op).length

function req(path: string, o: { method?: string; token?: string; body?: unknown; raw?: string } = {}): Request {
  const headers: Record<string, string> = { Origin: ORIGIN }
  if (o.token !== undefined) headers['Authorization'] = 'Bearer ' + o.token
  const body = o.raw ?? (o.body === undefined ? undefined : JSON.stringify(o.body))
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  return new Request(BASE + path, { method: o.method ?? (body === undefined ? 'GET' : 'POST'), headers, body })
}

async function errorCode(res: Response): Promise<string> {
  return ((await res.clone().json()) as { error: { code: string } }).error.code
}

// ---------------------------------------------------------------------------------------------------------------
// The two entries: handleRequest with RouterDeps built from the real pieces, and the Worker's own fetch.

type Entry = (r: Request, w: World, o?: { nullLedger?: boolean }) => Promise<Response>

const viaRouter: Entry = (r, w, o = {}) => {
  const deps: RouterDeps = {
    verify: verifyGoogleIdToken,
    fetchJwks: fetchGoogleJwks,
    allowList: createKvAllowList(w.env.ARZI_KV),
    ledger: o.nullLedger === true ? null : createDoLedger(w.env.USAGE_LEDGER),
    now: () => new Date(),
  }
  return handleRequest(r, w.env, deps)
}

const viaWorker: Entry = async (r, w, o = {}) => {
  const fetchHandler = worker.fetch
  if (fetchHandler === undefined) throw new Error('worker has no fetch handler')
  const env = o.nullLedger === true ? ({ ...w.env, USAGE_LEDGER: undefined } as unknown as Env) : w.env
  return fetchHandler(r as Parameters<typeof fetchHandler>[0], env, w.ctx as unknown as ExecutionContext)
}

const ENTRIES: [string, Entry][] = [['handleRequest', viaRouter], ['worker fetch', viaWorker]]

const silence = () =>
  (['log', 'info', 'warn', 'error', 'debug', 'trace'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// ---------------------------------------------------------------------------------------------------------------

describe.each(ENTRIES)('route table (%s)', (_name, call) => {
  it('OPTIONS on every new route is still the 204 preflight, with no ledger step and no outside call', async () => {
    const w = makeWorld()
    for (const path of ['/v1/ik/search', '/v1/ik/meta', '/v1/ik/doc', '/v1/ik/fragment', '/v1/model']) {
      const res = await call(req(path, { method: 'OPTIONS' }), w)
      expect(res.status).toBe(204)
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN)
      expect(res.headers.get('Access-Control-Allow-Methods')).toBe('GET, POST, OPTIONS')
    }
    expect(w.ledgerNs.ops).toEqual([])
    expect(w.sent).toEqual([])
  })

  it('GET on the four lookups and on /v1/model is 405, before sign-in and the ledger', async () => {
    const w = makeWorld()
    const token = await idToken()
    for (const path of ['/v1/ik/search', '/v1/ik/meta', '/v1/ik/doc', '/v1/ik/fragment', '/v1/model']) {
      for (const t of [undefined, token]) {
        const res = await call(req(path, { method: 'GET', token: t }), w)
        expect(res.status).toBe(405)
        expect(await errorCode(res)).toBe('method_not_allowed')
        expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN)
      }
    }
    expect(w.ledgerNs.ops).toEqual([])
    expect(paid(w)).toEqual([])
  })

  it('unknown paths under /v1/ik and near /v1/model are 404 whatever the method', async () => {
    const w = makeWorld()
    const token = await idToken()
    for (const path of ['/v1/ik/x', '/v1/ik', '/v1/ik/', '/v1/ik/search/extra', '/v1/ik/SEARCH', '/v1/models', '/v1/model/x', '/ik/search']) {
      for (const method of ['GET', 'POST']) {
        const res = await call(req(path, { method, token, body: method === 'POST' ? IK_BODIES.search : undefined }), w)
        expect(res.status).toBe(404)
        expect(await errorCode(res)).toBe('not_found')
      }
    }
    expect(w.ledgerNs.ops).toEqual([])
    expect(paid(w)).toEqual([])
  })

  it('stage-1 routes are unchanged: health, me, and 405 on POST', async () => {
    const w = makeWorld()
    const health = await call(req('/v1/health'), w)
    expect(health.status).toBe(200)
    expect(await health.json()).toEqual({ ok: true, version: '0.1.0-test' })
    expect(health.headers.get('Cache-Control')).toBe('no-store')

    const me = await call(req('/v1/me', { token: await idToken() }), w)
    expect(me.status).toBe(200)
    const body = (await me.json()) as { email: string; month: string; usage: { drafts: { used: number; limit: number } } }
    expect(body.email).toBe(EMAIL)
    expect(body.month).toBe(MONTH())
    expect(body.usage.drafts.limit).toBe(10)
    expect(w.ledgerNs.ops).toEqual(['getUsage'])

    const post = await call(req('/v1/health', { body: {} }), w)
    expect(post.status).toBe(405)
    expect(paid(w)).toEqual([])
  })

  it('a bad origin is refused on the new routes too', async () => {
    const w = makeWorld()
    const r = new Request(BASE + '/v1/ik/search', { method: 'POST', headers: { Origin: 'https://other.example',
      'Content-Type': 'application/json', Authorization: 'Bearer ' + (await idToken()) }, body: JSON.stringify(IK_BODIES.search) })
    const res = await call(r, w)
    expect(res.status).toBe(403)
    expect(await errorCode(res)).toBe('origin_not_allowed')
    expect(w.ledgerNs.ops).toEqual([])
    expect(paid(w)).toEqual([])
  })

  it('no sign-in on a paid route is 401 with no ledger step and no paid call', async () => {
    const w = makeWorld()
    for (const op of IK_OPS) {
      const res = await call(req('/v1/ik/' + op, { body: IK_BODIES[op] }), w)
      expect(res.status).toBe(401)
      expect(await errorCode(res)).toBe('unauthenticated')
    }
    const res = await call(req('/v1/model', { body: { task: 'extract', matterId: MATTER_A, requestId: 'q1', maskedText: MASKED } }), w)
    expect(res.status).toBe(401)
    expect(w.ledgerNs.ops).toEqual([])
    expect(paid(w)).toEqual([])
  })

  it('an account that is not approved gets 403 and nothing is claimed', async () => {
    const w = makeWorld()
    // The approval is bound to SUB; a second Google account with the same address is not approved.
    w.allowKv.data.set('allow:' + EMAIL, JSON.stringify({ sub: SUB }))
    const token = await idToken({ sub: 'sub-other' })
    const ik = await call(req('/v1/ik/search', { token, body: IK_BODIES.search }), w)
    expect(ik.status).toBe(403)
    const model = await call(req('/v1/model', { token, body: { task: 'extract', matterId: MATTER_A, requestId: 'q1', maskedText: MASKED } }), w)
    expect(model.status).toBe(403)
    expect(w.ledgerNs.ops).toEqual([])
    expect(paid(w)).toEqual([])
  })
})

describe.each(ENTRIES)('Indian Kanoon lookups through the whole path (%s)', (_name, call) => {
  it.each(IK_OPS)('POST /v1/ik/%s: one claim at the real price bound, one lookup, settled once', async (op) => {
    const w = makeWorld()
    const bound = ikCost(op, PRICES.ik)
    const res = await call(req('/v1/ik/' + op, { token: await idToken(), body: IK_BODIES[op] }), w)
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toContain('application/json')
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN)
    const body = (await res.json()) as Record<string, unknown>
    expect(body.attribution).toEqual(IK_CONFIG.attribution)
    expect(body.costMicroUsd).toBe(bound)
    expect(body.permissions).toEqual({ allowModelTransfer: false, allowSessionCache: true })
    if (op === 'search') expect((body.hits as { docId: string }[]).map((h) => h.docId)).toEqual(['4521'])
    else expect(body.found).toBe(true)
    if (op === 'doc') expect(body.text).toBe('First paragraph.\n\nSecond paragraph.')

    // Exactly one lookup, to the configured address, with the token from env.
    expect(paid(w)).toHaveLength(1)
    const [lookup] = paid(w)
    expect(lookup?.host).toBe(IK_HOST)
    expect(lookup?.path).toBe(IK_PATHS[op])
    expect(lookup?.method).toBe('POST')
    expect(lookup?.headers['authorization']).toBe('Token ' + IK_TOKEN)

    // One claimIk, no model claim, one settle; the account carries the bound once.
    expect(count(w.ledgerNs.ops, 'claimIk')).toBe(1)
    expect(count(w.ledgerNs.ops, 'claim')).toBe(0)
    expect(count(w.ledgerNs.ops, 'settle')).toBe(1)
    expect(count(w.ledgerNs.ops, 'release')).toBe(0)
    expect((await usage(w)).ikSpendMicroUsd).toBe(bound)
    expect(await spend(w)).toBe(0)
  })

  it('a rounded-up bound: a fractional search price is claimed as its ceiling, never below', async () => {
    const w = makeWorld()
    const res = await call(req('/v1/ik/search', { token: await idToken(), body: IK_BODIES.search }), w)
    expect(res.status).toBe(200)
    expect((await usage(w)).ikSpendMicroUsd).toBe(Math.ceil(PRICES.ik.searchMicroUsd))
  })

  it('two lookups are two claims and two charges, never more', async () => {
    const w = makeWorld()
    const token = await idToken()
    expect((await call(req('/v1/ik/meta', { token, body: IK_BODIES.meta }), w)).status).toBe(200)
    expect((await call(req('/v1/ik/doc', { token, body: IK_BODIES.doc }), w)).status).toBe(200)
    expect(count(w.ledgerNs.ops, 'claimIk')).toBe(2)
    expect(paid(w)).toHaveLength(2)
    expect((await usage(w)).ikSpendMicroUsd).toBe(ikCost('meta', PRICES.ik) + ikCost('doc', PRICES.ik))
  })

  it('the per-account cap from LIMITS_JSON: the lookup that would pass it is 429 with no outside call', async () => {
    const bound = ikCost('doc', PRICES.ik)
    const w = makeWorld({ limits: { ikSpendCapMicroUsdPerAccount: bound + 1 } })
    const token = await idToken()
    expect((await call(req('/v1/ik/doc', { token, body: IK_BODIES.doc }), w)).status).toBe(200)
    const res = await call(req('/v1/ik/doc', { token, body: IK_BODIES.doc }), w)
    expect(res.status).toBe(429)
    expect(await errorCode(res)).toBe('ik_cap_reached')
    expect(paid(w)).toHaveLength(1)
    expect((await usage(w)).ikSpendMicroUsd).toBe(bound)
  })

  it('cap 0 (the shipped default) refuses every lookup and calls nothing', async () => {
    const w = makeWorld({ limits: { ikSpendCapMicroUsdPerAccount: 0 } })
    const res = await call(req('/v1/ik/search', { token: await idToken(), body: IK_BODIES.search }), w)
    expect(res.status).toBe(429)
    expect(await errorCode(res)).toBe('ik_cap_reached')
    expect(paid(w)).toEqual([])
  })

  const missing: [string, EnvPatch][] = [
    ['IK_CONFIG_JSON missing', { IK_CONFIG_JSON: undefined }],
    ['IK_CONFIG_JSON not JSON', { IK_CONFIG_JSON: '{not json' }],
    ['IK_CONFIG_JSON incomplete', { IK_CONFIG_JSON: JSON.stringify({ ...IK_CONFIG, paths: undefined }) }],
    ['terms not approved', { IK_CONFIG_JSON: JSON.stringify({ ...IK_CONFIG, terms: { ...IK_CONFIG.terms, approved: false } }) }],
    ['token missing', { INDIAN_KANOON_API_TOKEN: undefined }],
    ['token empty', { INDIAN_KANOON_API_TOKEN: '' }],
    ['PRICES_JSON missing', { PRICES_JSON: undefined }],
    ['PRICES_JSON not JSON', { PRICES_JSON: '{not json' }],
    ['PRICES_JSON without ik prices', { PRICES_JSON: JSON.stringify({ models: PRICES.models }) }],
    ['IK_CONFIG_JSON with a plain http baseUrl', { IK_CONFIG_JSON: JSON.stringify({ ...IK_CONFIG, baseUrl: 'http://ik.example' }) }],
  ]
  it.each(missing)('%s: 503 not_configured before any claim, no lookup, never 500', async (_label, patch) => {
    const w = makeWorld({ env: patch })
    for (const op of IK_OPS) {
      const res = await call(req('/v1/ik/' + op, { token: await idToken(), body: IK_BODIES[op] }), w)
      expect(res.status).toBe(503)
      expect(await errorCode(res)).toBe('not_configured')
    }
    expect(count(w.ledgerNs.ops, 'claimIk')).toBe(0)
    expect(count(w.ledgerNs.ops, 'claim')).toBe(0)
    expect(paid(w)).toEqual([])
    expect((await usage(w)).ikSpendMicroUsd).toBe(0)
  })

  it('a missing ledger is 503, never 500, and nothing is looked up', async () => {
    const w = makeWorld()
    for (const op of IK_OPS) {
      const res = await call(req('/v1/ik/' + op, { token: await idToken(), body: IK_BODIES[op] }), w, { nullLedger: true })
      expect(res.status).toBe(503)
      expect(['upstream_unavailable', 'not_configured']).toContain(await errorCode(res))
    }
    expect(paid(w)).toEqual([])
  })

  it('a ledger that cannot be reached is 503 upstream_unavailable and nothing is looked up', async () => {
    const w = makeWorld()
    w.ledgerNs.failing.add('getUsage')
    w.ledgerNs.failing.add('claimIk')
    const res = await call(req('/v1/ik/search', { token: await idToken(), body: IK_BODIES.search }), w)
    expect(res.status).toBe(503)
    expect(await errorCode(res)).toBe('upstream_unavailable')
    expect(paid(w)).toEqual([])
  })

  it('a claim whose answer is lost is 502 upstream_error and nothing is looked up', async () => {
    // Decision: the claim answer may have been lost after it counted, so the code must not say upstream_unavailable.
    const w = makeWorld()
    w.ledgerNs.failing.add('claimIk')
    const res = await call(req('/v1/ik/search', { token: await idToken(), body: IK_BODIES.search }), w)
    expect(res.status).toBe(502)
    expect(await errorCode(res)).toBe('upstream_error')
    expect(count(w.ledgerNs.ops, 'claimIk')).toBe(1)
    expect(paid(w)).toEqual([])
  })

  it('a settlement that fails after the lookup never withholds the answer', async () => {
    const w = makeWorld()
    w.ledgerNs.failing.add('settle')
    const res = await call(req('/v1/ik/doc', { token: await idToken(), body: IK_BODIES.doc }), w)
    expect(res.status).toBe(200)
    expect(((await res.json()) as { text: string }).text).toBe('First paragraph.\n\nSecond paragraph.')
    // Still reserved at the bound: an unknown outcome is never read as free.
    expect((await usage(w)).ikSpendMicroUsd).toBe(ikCost('doc', PRICES.ik))
  })

  it('an upstream failure is 502 and stays charged at the bound (its charge is unknown)', async () => {
    const w = makeWorld({ ik: () => jsonReply(500, { detail: 'UPSTREAM-' + 'DETAIL' }) })
    const res = await call(req('/v1/ik/search', { token: await idToken(), body: IK_BODIES.search }), w)
    expect(res.status).toBe(502)
    expect(await errorCode(res)).toBe('upstream_error')
    expect(await res.text()).not.toContain('UPSTREAM-' + 'DETAIL')
    expect(paid(w)).toHaveLength(1)
    expect((await usage(w)).ikSpendMicroUsd).toBe(ikCost('search', PRICES.ik))
  })

  it('a bad body is 400 before sign-in work reaches the ledger', async () => {
    const w = makeWorld()
    const token = await idToken()
    for (const [op, body] of [['search', { query: '', page: 0 }], ['meta', { docId: 'abc' }], ['doc', {}], ['fragment', { docId: '1' }]] as const) {
      const res = await call(req('/v1/ik/' + op, { token, body }), w)
      expect(res.status).toBe(400)
      expect(await errorCode(res)).toBe('bad_request')
    }
    expect(count(w.ledgerNs.ops, 'claimIk')).toBe(0)
    expect(paid(w)).toEqual([])
  })
})

const extractBody = (matterId = MATTER_A, requestId = 'req-1') => ({ task: 'extract', matterId, requestId, maskedText: MASKED })
const checkBody = (matterId = MATTER_A) => ({ task: 'support_check', matterId, requestId: 'req-2', proposition: 'PARTY_1 was served.', passage: 'the notice was served' })

describe.each(ENTRIES)('POST /v1/model through the whole path (%s)', (_name, call) => {
  it('one claim at the real bound, one model call with the configured model, settled at the real cost', async () => {
    const w = makeWorld()
    const price = PRICES.models['model-l-test']
    if (price === undefined) throw new Error('test prices')
    const bound = estimateMaxCost({ maxInputTokens: 10_000, maxOutputTokens: 500, price })
    const cost = costMicroUsd({ inputTokens: MODEL_USAGE.input_tokens, outputTokens: MODEL_USAGE.output_tokens }, price)
    expect(bound).toBeGreaterThan(cost)

    const res = await call(req('/v1/model', { token: await idToken(), body: extractBody() }), w)
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN)
    const body = (await res.json()) as { task: string; requestId: string; output: unknown; truncated: boolean;
      usage: { model: string; promptVersion: string; inputTokens: number; outputTokens: number; costMicroUsd: number };
      drafts: { used: number; limit: number } }
    expect(body.task).toBe('extract')
    expect(body.requestId).toBe('req-1')
    expect(body.output).toEqual(MODEL_OUTPUT)
    expect(body.truncated).toBe(false)
    expect(body.usage).toEqual({ model: 'model-l-test', promptVersion: 'v-test-1', inputTokens: 120, outputTokens: 34, costMicroUsd: cost })
    // The draft this call was for counts when its answer settles, which is after this body is built: the screen
    // re-reads /v1/me after every finished call, and that read is where the new number comes from.
    expect(body.drafts.used).toBe(0)
    expect(body.drafts.limit).toBe(10)

    expect(paid(w)).toHaveLength(1)
    const [sent] = paid(w)
    expect(sent?.host).toBe(MODEL_HOST)
    expect(sent?.path).toBe('/v1/messages')
    expect(sent?.headers['x-api-key']).toBe(MODEL_KEY)
    expect(sent?.headers['anthropic-version']).toBe('2000-01-01')
    const payload = JSON.parse(sent?.body ?? '{}') as { model: string; max_tokens: number; system: string; messages: { content: unknown }[] }
    expect(payload.model).toBe('model-l-test')
    expect(payload.max_tokens).toBe(500)
    expect(payload.system.indexOf(PROMPT_TEXT.common)).toBeGreaterThanOrEqual(0)
    expect(payload.system.indexOf(PROMPT_TEXT.extract)).toBeGreaterThan(payload.system.indexOf(PROMPT_TEXT.common))
    expect(JSON.stringify(payload.messages)).toContain(MASKED)

    expect(count(w.ledgerNs.ops, 'claim')).toBe(1)
    expect(count(w.ledgerNs.ops, 'claimIk')).toBe(0)
    expect(count(w.ledgerNs.ops, 'settle')).toBe(1)
    expect(count(w.ledgerNs.ops, 'release')).toBe(0)
    expect(await spend(w)).toBe(cost)
    expect((await usage(w)).draftMatterIds).toEqual([MATTER_A])
  })

  it('two tasks for one matter count one draft and two charges', async () => {
    const w = makeWorld()
    const token = await idToken()
    expect((await call(req('/v1/model', { token, body: extractBody() }), w)).status).toBe(200)
    expect((await call(req('/v1/model', { token, body: checkBody() }), w)).status).toBe(200)
    expect(count(w.ledgerNs.ops, 'claim')).toBe(2)
    expect(paid(w)).toHaveLength(2)
    expect((await usage(w)).draftMatterIds).toEqual([MATTER_A])
    const price = PRICES.models['model-l-test']
    if (price === undefined) throw new Error('test prices')
    expect(await spend(w)).toBe(2 * costMicroUsd({ inputTokens: 120, outputTokens: 34 }, price))
  })

  it('the monthly draft allowance from LIMITS_JSON: a new matter past it is 429 with no model call', async () => {
    const w = makeWorld({ limits: { draftsPerMonth: 1 } })
    const token = await idToken()
    expect((await call(req('/v1/model', { token, body: extractBody(MATTER_A) }), w)).status).toBe(200)
    const res = await call(req('/v1/model', { token, body: extractBody(MATTER_B) }), w)
    expect(res.status).toBe(429)
    expect(await errorCode(res)).toBe('quota_exceeded')
    expect(paid(w)).toHaveLength(1)
  })

  it('the spend ceiling from LIMITS_JSON: a bound that would pass it is 429 with no model call', async () => {
    const w = makeWorld({ limits: { modelSpendCeilingMicroUsd: 10 } })
    const res = await call(req('/v1/model', { token: await idToken(), body: extractBody() }), w)
    expect(res.status).toBe(429)
    expect(await errorCode(res)).toBe('spend_ceiling_reached')
    expect(paid(w)).toEqual([])
    expect(await spend(w)).toBe(0)
  })

  const missing: [string, { env?: EnvPatch; prompts?: Record<string, string> }][] = [
    ['ANTHROPIC_API_KEY missing', { env: { ANTHROPIC_API_KEY: undefined } }],
    ['ANTHROPIC_API_KEY empty', { env: { ANTHROPIC_API_KEY: '' } }],
    ['MODEL_CONFIG_JSON missing', { env: { MODEL_CONFIG_JSON: undefined } }],
    ['MODEL_CONFIG_JSON not JSON', { env: { MODEL_CONFIG_JSON: '{not json' } }],
    ['MODEL_CONFIG_JSON incomplete', { env: { MODEL_CONFIG_JSON: JSON.stringify({ ...MODEL_CONFIG, messagesUrl: undefined }) } }],
    ['MODEL_CONFIG_JSON with a plain http messagesUrl', { env: { MODEL_CONFIG_JSON: JSON.stringify({ ...MODEL_CONFIG, messagesUrl: 'http://model.example/v1/messages' }) } }],
    ['MODEL_CONFIG_JSON with a localhost http messagesUrl', { env: { MODEL_CONFIG_JSON: JSON.stringify({ ...MODEL_CONFIG, messagesUrl: 'http://127.0.0.1:8787/v1/messages' }) } }],
    ['PRICES_JSON missing', { env: { PRICES_JSON: undefined } }],
    ['PRICES_JSON not JSON', { env: { PRICES_JSON: '{not json' } }],
    ['no price for the configured model', { env: { PRICES_JSON: JSON.stringify({ ...PRICES, models: {} }) } }],
    ['ARZI_PROMPTS binding missing', { env: { ARZI_PROMPTS: undefined } }],
    ['system.common prompt missing', { prompts: { 'prompt:extract': promptRecord(PROMPT_TEXT.extract) } }],
    ['task prompt missing', { prompts: { 'prompt:system.common': promptRecord(PROMPT_TEXT.common) } }],
    ['task prompt unreadable', { prompts: { 'prompt:system.common': promptRecord(PROMPT_TEXT.common), 'prompt:extract': '{not json' } }],
  ]
  it.each(missing)('%s: 503 not_configured before any claim, no model call, never 500', async (_label, o) => {
    const w = makeWorld(o)
    const res = await call(req('/v1/model', { token: await idToken(), body: extractBody() }), w)
    expect(res.status).toBe(503)
    expect(await errorCode(res)).toBe('not_configured')
    expect(count(w.ledgerNs.ops, 'claim')).toBe(0)
    expect(paid(w)).toEqual([])
    expect(await spend(w)).toBe(0)
    expect((await usage(w)).draftMatterIds).toEqual([])
  })

  it('a missing ledger is 503, never 500, and no model is called', async () => {
    const w = makeWorld()
    const res = await call(req('/v1/model', { token: await idToken(), body: extractBody() }), w, { nullLedger: true })
    expect(res.status).toBe(503)
    expect(['upstream_unavailable', 'not_configured']).toContain(await errorCode(res))
    expect(paid(w)).toEqual([])
  })

  it('a claim whose answer is lost is 502 upstream_error and no model is called', async () => {
    // Decision: the claim answer may have been lost after it counted, so the code must not say upstream_unavailable.
    const w = makeWorld()
    w.ledgerNs.failing.add('claim')
    const res = await call(req('/v1/model', { token: await idToken(), body: extractBody() }), w)
    expect(res.status).toBe(502)
    expect(await errorCode(res)).toBe('upstream_error')
    expect(count(w.ledgerNs.ops, 'claim')).toBe(1)
    expect(paid(w)).toEqual([])
  })

  it('a settlement that fails after the model answered never loses the answer', async () => {
    const w = makeWorld()
    w.ledgerNs.failing.add('settle')
    w.ledgerNs.failing.add('release')
    const res = await call(req('/v1/model', { token: await idToken(), body: extractBody() }), w)
    expect(res.status).toBe(200)
    expect(((await res.json()) as { output: unknown }).output).toEqual(MODEL_OUTPUT)
    expect(paid(w)).toHaveLength(1)
    // The reservation stays counted at its bound: an unknown outcome never undercounts.
    const price = PRICES.models['model-l-test']
    if (price === undefined) throw new Error('test prices')
    expect(await spend(w)).toBe(estimateMaxCost({ maxInputTokens: RESERVED_TOKENS, maxOutputTokens: 500, price }))
  })

  it.each([
    [401, 503, 'not_configured'], [402, 503, 'not_configured'], [403, 503, 'not_configured'], [404, 503, 'not_configured'],
    [429, 503, 'upstream_unavailable'], [529, 503, 'upstream_unavailable'],
    [400, 502, 'upstream_error'], [500, 502, 'upstream_error'],
  ])('a model answer of %i is told apart as %i %s, and only its kind and status are written to the log', async (status, sent, code) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const w = makeWorld({ model: () => jsonReply(status, { type: 'error', error: { type: 'x', message: 'UPSTREAM-' + 'DETAIL' } }) })
    const res = await call(req('/v1/model', { token: await idToken(), body: extractBody() }), w)
    expect(res.status).toBe(sent)
    expect(await errorCode(res)).toBe(code)
    expect(await res.text()).not.toContain('UPSTREAM-' + 'DETAIL')
    expect(log.mock.calls).toEqual([[JSON.stringify({ event: 'model_call_failed', task: 'extract', model: 'model-l-test',
      kind: 'http_error', status })]])
    log.mockRestore()
  })

  it('a model timeout-like failure with unknown billing settles the full bound; a 502 carries no upstream text', async () => {
    const w = makeWorld({ model: () => { throw new Error('socket closed UPSTREAM-' + 'DETAIL') } })
    const res = await call(req('/v1/model', { token: await idToken(), body: extractBody() }), w)
    expect(res.status).toBe(502)
    expect(await errorCode(res)).toBe('upstream_error')
    expect(await res.text()).not.toContain('UPSTREAM-' + 'DETAIL')
    const price = PRICES.models['model-l-test']
    if (price === undefined) throw new Error('test prices')
    expect(await spend(w)).toBe(estimateMaxCost({ maxInputTokens: RESERVED_TOKENS, maxOutputTokens: 500, price }))
    // The money is kept because the bill is unknown, but no answer came back, so no draft is counted.
    expect((await usage(w)).draftMatterIds).toEqual([])
  })

  it('an oversized body is 413 before sign-in and the ledger', async () => {
    const w = makeWorld()
    const res = await call(req('/v1/model', { token: await idToken(), body: { ...extractBody(), maskedText: 'x'.repeat(400_001) } }), w)
    expect(res.status).toBe(413)
    expect(await errorCode(res)).toBe('payload_too_large')
    expect(w.ledgerNs.ops).toEqual([])
    expect(paid(w)).toEqual([])
  })

  it('a non-UUID matter id (a title or a name) is 400 and claims nothing', async () => {
    const w = makeWorld()
    const res = await call(req('/v1/model', { token: await idToken(), body: extractBody(CLIENT_NAME) }), w)
    expect(res.status).toBe(400)
    expect(w.ledgerNs.ops).toEqual([])
    expect(paid(w)).toEqual([])
  })
})

describe.each(ENTRIES)('what leaves the relay (%s)', (_name, call) => {
  it('typed text goes only to the service it is for; the email, the sign-in token and other secrets go nowhere', async () => {
    const spies = silence()
    const w = makeWorld()
    const token = await idToken()
    const responses: string[] = []
    for (const op of IK_OPS) responses.push(await (await call(req('/v1/ik/' + op, { token, body: IK_BODIES[op] }), w)).text())
    responses.push(await (await call(req('/v1/model', { token, body: extractBody() }), w)).text())
    responses.push(await (await call(req('/v1/model', { token, body: checkBody() }), w)).text())

    const ikCalls = w.sent.filter((s) => s.host === IK_HOST)
    const modelCalls = w.sent.filter((s) => s.host === MODEL_HOST)
    expect(ikCalls).toHaveLength(4)
    expect(modelCalls).toHaveLength(2)

    // Every body that reached fetch: the IK query only in IK calls, the masked text only in model calls.
    for (const s of w.sent) {
      const all = s.body + JSON.stringify(s.headers)
      expect(all).not.toContain(EMAIL)
      expect(all).not.toContain(token)
      expect(all).not.toContain(SUB)
      if (s.host !== IK_HOST) {
        expect(all).not.toContain(CLIENT_NAME)
        expect(all).not.toContain(IK_TOKEN)
      }
      if (s.host !== MODEL_HOST) {
        expect(all).not.toContain(MASKED)
        expect(all).not.toContain(MODEL_KEY)
        expect(all).not.toContain(PROMPT_TEXT.common)
      }
    }
    // The ledger's storage never holds typed text, a query or the email (it is keyed by the Google sub). The only
    // KV write is the allow-list binding: the sub, in a key of its own for the approved address, and it holds no typed text either.
    const ledgerStored = JSON.stringify([...w.ledgerNs.data.entries()])
    for (const text of [CLIENT_NAME, MASKED, 'PARTY_1 was served.', EMAIL, token]) expect(ledgerStored).not.toContain(text)
    expect(w.allowKv.puts.map((p) => p.key)).toEqual(w.allowKv.puts.length === 0 ? [] : ['bind:' + EMAIL])
    const kvValues = JSON.stringify(w.allowKv.puts.map((p) => p.value))
    for (const text of [CLIENT_NAME, MASKED, 'PARTY_1 was served.', token]) expect(kvValues).not.toContain(text)
    expect(w.promptKv.puts).toEqual([])

    // No answer carries a secret or the prompt text.
    for (const r of responses) {
      for (const secret of [IK_TOKEN, MODEL_KEY, PROMPT_TEXT.common, PROMPT_TEXT.extract, PROMPT_TEXT.check, token]) {
        expect(r).not.toContain(secret)
      }
    }
    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(0)
  })
})

describe('worker entry (index.ts)', () => {
  it('settlement promises of paid routes reach ctx.waitUntil', async () => {
    const w = makeWorld()
    const token = await idToken()
    expect((await viaWorker(req('/v1/ik/search', { token, body: IK_BODIES.search }), w)).status).toBe(200)
    expect(w.ctx.waitUntil).toHaveBeenCalled()
    w.ctx.waitUntil.mockClear()
    expect((await viaWorker(req('/v1/model', { token, body: extractBody() }), w)).status).toBe(200)
    expect(w.ctx.waitUntil).toHaveBeenCalled()
    for (const call of w.ctx.waitUntil.mock.calls) expect(call[0]).toBeInstanceOf(Promise)
  })

  it('uses the one USAGE_LEDGER object for the IK cap, the drafts and the spend', async () => {
    const w = makeWorld()
    const token = await idToken()
    await viaWorker(req('/v1/ik/search', { token, body: IK_BODIES.search }), w)
    await viaWorker(req('/v1/model', { token, body: extractBody() }), w)
    const record = await usage(w)
    expect(record.ikSpendMicroUsd).toBe(ikCost('search', PRICES.ik))
    expect(record.draftMatterIds).toEqual([MATTER_A])
  })

  it('without the USAGE_LEDGER binding health still answers and paid routes are 503, never 500', async () => {
    const w = makeWorld()
    const token = await idToken()
    expect((await viaWorker(req('/v1/health'), w, { nullLedger: true })).status).toBe(200)
    for (const [path, body] of [['/v1/ik/search', IK_BODIES.search], ['/v1/model', extractBody()], ['/v1/me', undefined]] as const) {
      const res = await viaWorker(req(path, { token, body }), w, { nullLedger: true })
      expect(res.status).toBe(503)
    }
    expect(paid(w)).toEqual([])
  })
})
