// PROV-4. Whole-path tests for choosing the provider by configuration (MODELS_JSON), through handleRequest and the
// Worker's fetch. The harness is a copy of wiring.test.ts's (that file is not changed), with OpenAI's host added.
// Every piece is the real joined code: these tests go green when PROV-1, PROV-2, PROV-3 and PROV-4 are all in.
// Model ids, prices and keys are invented placeholders.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { costMicroUsd, estimateMaxCost } from '@arzi/core/prices'
import { monthKey } from '@arzi/core/quota'
import type { IkOperation } from '@arzi/core/api'
import type { Limits, Prices, UsageRecord } from '@arzi/core/types'
import type { Env } from './env'
import type { IkConfig, ModelConfig, RouterDeps, UsageLedger } from './signatures'
import { fetchGoogleJwks, verifyGoogleIdToken } from './auth'
import { createKvAllowList } from './allowList'
import { UsageLedgerDO, createDoLedger } from './ledgerDo'
import { handleRequest } from './router'
import { notConfiguredMessage } from './signaturesProvider'
import { reserveInputTokens, utf8Bytes } from '@arzi/core/reserve'
import { toolFor } from './upstream/toolSchemas'
import worker from './index'

// ---------------------------------------------------------------------------------------------------------------
// Made-up data only.

const BASE = 'https://relay.example'
const ORIGIN = 'https://app.example'
const EMAIL = 'advocate@example.com'
const SUB = 'sub-' + '4242'
const CLIENT_ID = 'client-test.apps.example'
const KID = 'kid-test-1'
const MATTER_A = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const MASKED = 'PARTY_1 let the premises to PARTY_2 in 2019. ' + 'MASKED-' + 'MARKER'
const IK_TOKEN = 'ik-' + 'tok-' + 'test'
const MODEL_KEY = 'mk-' + 'test-' + 'key'
const IK_HOST = 'api.indiankanoon.org'
const MODEL_HOST = 'api.anthropic.com'
const OPENAI_HOST = 'api.openai.com'
const OPENAI_KEY = 'ok-' + 'test-' + 'key'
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

const PROMPT_TEXT = { common: 'COMMON-' + 'PLACEHOLDER', extract: 'EXTRACT-' + 'PLACEHOLDER', check: 'CHECK-' + 'PLACEHOLDER',
  read: 'READ-' + 'PLACEHOLDER' }
const promptRecord = (text: string, tier: 'drafting' | 'light' = 'light') =>
  JSON.stringify({ version: 'v-test-1', text, tier, maxOutputTokens: 500, toolDescription: 'placeholder tool' })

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

const OPENAI_USAGE = { input_tokens: 150, input_tokens_details: { cached_tokens: 0 }, output_tokens: 900,
  output_tokens_details: { reasoning_tokens: 800 } }
const defaultOpenAI: Reply = () =>
  jsonReply(200, { object: 'response', status: 'completed', incomplete_details: null, usage: OPENAI_USAGE,
    output: [{ type: 'reasoning', summary: [] },
      { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: JSON.stringify(MODEL_OUTPUT) }] }] })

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

function makeWorld(o: { env?: EnvPatch; limits?: Partial<Limits>; ik?: Reply; model?: Reply; openai?: Reply; prompts?: Record<string, string> } = {}): World {
  const sent: Sent[] = []
  const ledgerNs = fakeLedgerNamespace()
  const allowKv = fakeKv({ ['allow:' + EMAIL]: 'approved' })
  const promptKv = fakeKv(o.prompts ?? {
    'prompt:system.common': promptRecord(PROMPT_TEXT.common),
    'prompt:extract': promptRecord(PROMPT_TEXT.extract),
    'prompt:support_check': promptRecord(PROMPT_TEXT.check),
    'prompt:reading.summary': promptRecord(PROMPT_TEXT.read),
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
    if (url.host === OPENAI_HOST) return (o.openai ?? defaultOpenAI)(s)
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
const paid = (w: World) => w.sent.filter((s) => s.host === IK_HOST || s.host === MODEL_HOST || s.host === OPENAI_HOST)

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



const OPENAI_PRICE_ID = 'model-o-test'
const PRICES_WITH_OPENAI: Prices = { ...PRICES, models: { ...PRICES.models, [OPENAI_PRICE_ID]: { inputUsdPerMTok: 3, outputUsdPerMTok: 13 } } }
const anthropicLight = { provider: 'anthropic', model: 'model-l-test', maxInputTokens: 10_000, thinking: false }
const anthropicDraft = { provider: 'anthropic', model: 'model-d-test', maxInputTokens: 10_000, thinking: false }
const openaiChoice = { provider: 'openai', model: OPENAI_PRICE_ID, maxInputTokens: 20_000, thinking: true, maxOutputTokens: 8_000 }
const modelsJson = (o: Record<string, unknown> = {}) => JSON.stringify({ timeoutMs: 5_000,
  anthropic: { version: '2000-01-01', outputMode: 'json_schema' }, drafting: anthropicDraft, light: anthropicLight, ...o })
const openaiEnv = (o: Record<string, unknown> = {}): EnvPatch => ({ MODELS_JSON: modelsJson(o), OPENAI_API_KEY: OPENAI_KEY,
  PRICES_JSON: JSON.stringify(PRICES_WITH_OPENAI) })
const errorMessage = async (res: Response): Promise<string> =>
  ((await res.clone().json()) as { error: { message: string } }).error.message
const READ_DOC = '6c1f9a2e-3b4d-4e5f-8a7b-9c0d1e2f3a4b'
const readBody = () => ({ task: 'reading_summary', docId: READ_DOC, requestId: 'req-r', part: { index: 0, count: 1 },
  pages: [{ ref: 'page', n: 1, text: MASKED }] })
const extractBody = (matterId = MATTER_A, requestId = 'req-1') => ({ task: 'extract', matterId, requestId, maskedText: MASKED })
const checkBody = (matterId = MATTER_A) => ({ task: 'support_check', matterId, requestId: 'req-2', proposition: 'PARTY_1 was served.', passage: 'the notice was served' })
const openaiPrice = () => {
  const price = PRICES_WITH_OPENAI.models[OPENAI_PRICE_ID]
  if (price === undefined) throw new Error('test prices')
  return price
}
/** T1: the extract call's reservation is the measured request bytes (the ceiling 20_000 is only the hard bound),
 *  plus the whole configured output limit at the output price. */
const extractReserve = (): number => {
  const system = [PROMPT_TEXT.common, PROMPT_TEXT.extract].join('\n\n')
  const tool = toolFor('extract', 'placeholder tool')
  const maxInputTokens = reserveInputTokens({ systemBytes: utf8Bytes(system), userBytes: utf8Bytes(MASKED),
    toolBytes: utf8Bytes(JSON.stringify(tool)), ceiling: openaiChoice.maxInputTokens })
  return estimateMaxCost({ maxInputTokens, maxOutputTokens: openaiChoice.maxOutputTokens, price: openaiPrice() })
}

describe.each(ENTRIES)('MODELS_JSON chooses the provider (%s)', (_name, call) => {
  it('a light use on openai: one call to the fixed Responses address with the OpenAI key, settled on its usage', async () => {
    const w = makeWorld({ env: openaiEnv({ light: openaiChoice }) })
    const res = await call(req('/v1/model', { token: await idToken(), body: extractBody() }), w)
    expect(res.status).toBe(200)
    expect(((await res.json()) as { output: unknown }).output).toEqual(MODEL_OUTPUT)
    const sent = paid(w)
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ host: OPENAI_HOST, path: '/v1/responses', method: 'POST' })
    expect(sent[0]?.headers['authorization']).toBe('Bearer ' + OPENAI_KEY)
    expect(JSON.stringify(sent[0])).not.toContain(MODEL_KEY)
    const body = JSON.parse(sent[0]?.body ?? '{}') as Record<string, unknown>
    expect(body).toMatchObject({ model: OPENAI_PRICE_ID, max_output_tokens: 8_000, store: false })
    expect(String(body.instructions)).toContain(PROMPT_TEXT.extract)
    // Thinking tokens are inside output_tokens: the cost is the usage as reported, once.
    expect(await spend(w)).toBe(costMicroUsd({ inputTokens: 150, outputTokens: 900, cachedInputTokens: 0 }, openaiPrice()))
    expect(count(w.ledgerNs.ops, 'claim')).toBe(1); expect(count(w.ledgerNs.ops, 'settle')).toBe(1)
  })

  it('an anthropic use under MODELS_JSON goes to the fixed Messages address, whatever MODEL_CONFIG_JSON says', async () => {
    const w = makeWorld({ env: { ...openaiEnv(), MODEL_CONFIG_JSON: JSON.stringify({ ...MODEL_CONFIG, messagesUrl: 'https://' + MODEL_HOST + '/v9/other' }) } })
    const res = await call(req('/v1/model', { token: await idToken(), body: extractBody() }), w)
    expect(res.status).toBe(200)
    expect(paid(w).map((s) => s.host + s.path)).toEqual([MODEL_HOST + '/v1/messages'])
    expect(paid(w)[0]?.headers['x-api-key']).toBe(MODEL_KEY)
  })

  it('without OPENAI_API_KEY an openai use is 503 naming the setting, before any claim or call', async () => {
    const w = makeWorld({ env: { ...openaiEnv({ light: openaiChoice }), OPENAI_API_KEY: undefined } })
    const res = await call(req('/v1/model', { token: await idToken(), body: extractBody() }), w)
    expect(res.status).toBe(503)
    expect(await errorCode(res)).toBe('not_configured')
    expect(await errorMessage(res)).toBe(notConfiguredMessage('OPENAI_API_KEY'))
    expect(count(w.ledgerNs.ops, 'claim')).toBe(0)
    expect(paid(w)).toEqual([])
  })

  it('one use without its key leaves the other uses working', async () => {
    const w = makeWorld({ env: { ...openaiEnv({ tasks: { support_check: openaiChoice } }), OPENAI_API_KEY: undefined } })
    const token = await idToken()
    const check = await call(req('/v1/model', { token, body: checkBody() }), w)
    expect(check.status).toBe(503)
    expect(await errorMessage(check)).toBe(notConfiguredMessage('OPENAI_API_KEY'))
    const extract = await call(req('/v1/model', { token, body: extractBody() }), w)
    expect(extract.status).toBe(200)
    expect(paid(w).map((s) => s.host)).toEqual([MODEL_HOST])
  })

  it('a model without a price is 503 naming PRICES_JSON and the use, never the model id', async () => {
    const w = makeWorld({ env: { ...openaiEnv({ light: openaiChoice }), PRICES_JSON: JSON.stringify(PRICES) } })
    const res = await call(req('/v1/model', { token: await idToken(), body: extractBody() }), w)
    expect(res.status).toBe(503)
    const message = await errorMessage(res)
    expect(message).toBe(notConfiguredMessage('PRICES_JSON.models (MODELS_JSON.light)'))
    expect(message).not.toContain(OPENAI_PRICE_ID)
    expect(count(w.ledgerNs.ops, 'claim')).toBe(0); expect(paid(w)).toEqual([])
  })

  it('a thinking model left at the prompt\'s 500 tokens is refused before any claim, never raised in secret', async () => {
    const { maxOutputTokens: _m, ...noLimit } = openaiChoice
    const w = makeWorld({ env: openaiEnv({ light: noLimit }) })
    const res = await call(req('/v1/model', { token: await idToken(), body: extractBody() }), w)
    expect(res.status).toBe(503)
    expect(await errorMessage(res)).toBe(notConfiguredMessage('MODELS_JSON.light.maxOutputTokens'))
    expect(count(w.ledgerNs.ops, 'claim')).toBe(0); expect(paid(w)).toEqual([])
  })

  // An answer nobody saw is a call whose billing is unknown: the money stays settled at the bound (the provider may
  // have worked and charged), and the draft's place goes back, because a draft counts only after a successful answer.
  it('the reservation covers the whole configured output limit: an unknown outcome settles exactly that bound and gives the draft back', async () => {
    silence()
    const w = makeWorld({ env: openaiEnv({ light: openaiChoice }), openai: () => new Response('<html>', { status: 500 }) })
    const res = await call(req('/v1/model', { token: await idToken(), body: extractBody() }), w)
    expect(res.status).toBe(502)
    expect(await spend(w)).toBe(extractReserve())
    expect(count(w.ledgerNs.ops, 'settle')).toBe(1)
    expect(count(w.ledgerNs.ops, 'release')).toBe(0)
    expect((await usage(w)).draftMatterIds).toEqual([])
  })

  it('OpenAI 429 for a used-up credit keeps the reservation and cannot say nothing counted', async () => {
    silence()
    const w = makeWorld({ env: openaiEnv({ light: openaiChoice }),
      openai: () => jsonReply(429, { error: { message: 'UPSTREAM-' + 'DETAIL', type: 'insufficient_quota', code: 'credit_balance_exhausted', param: null } }) })
    const res = await call(req('/v1/model', { token: await idToken(), body: extractBody() }), w)
    // Decision (M2): not_configured promises nothing was billed; an owner failure with unknown billing cannot say that.
    expect(res.status).toBe(502)
    expect(await errorCode(res)).toBe('upstream_error')
    expect(await errorMessage(res)).toBe('The model could not answer this request.')
    expect(await res.text()).not.toContain('UPSTREAM-' + 'DETAIL')
    expect(await spend(w)).toBe(extractReserve())
  })

  it('a reading task can have its own provider', async () => {
    const w = makeWorld({ env: openaiEnv({ tasks: { reading_summary: openaiChoice } }) })
    const res = await call(req('/v1/reading', { token: await idToken(), body: readBody() }), w)
    expect(res.status).toBe(200)
    expect(paid(w).map((s) => s.host + s.path)).toEqual([OPENAI_HOST + '/v1/responses'])
  })

  it('a reading task without the key is 503 naming the setting, and no unit is claimed', async () => {
    const w = makeWorld({ env: { ...openaiEnv({ tasks: { reading_summary: openaiChoice } }), OPENAI_API_KEY: undefined } })
    const res = await call(req('/v1/reading', { token: await idToken(), body: readBody() }), w)
    expect(res.status).toBe(503)
    expect(await errorMessage(res)).toBe(notConfiguredMessage('OPENAI_API_KEY'))
    expect(count(w.ledgerNs.ops, 'claimDoc')).toBe(0); expect(paid(w)).toEqual([])
  })

  it('a MODELS_JSON that is not JSON stops every model call with its name; it never falls back to MODEL_CONFIG_JSON', async () => {
    const w = makeWorld({ env: { MODELS_JSON: '{' } })
    const res = await call(req('/v1/model', { token: await idToken(), body: extractBody() }), w)
    expect(res.status).toBe(503)
    expect(await errorMessage(res)).toBe(notConfiguredMessage('MODELS_JSON'))
    expect(paid(w)).toEqual([])
  })
})

describe.each(ENTRIES)('decision 6: a documented Anthropic refusal is not charged (%s)', (_name, call) => {
  it.each([['MODELS_JSON', openaiEnv()], ['MODEL_CONFIG_JSON', {}]] as const)(
    'under %s a 429 error body without usage releases the reservation and gives the draft back', async (_n, env) => {
      silence()
      const w = makeWorld({ env: env as EnvPatch,
        model: () => jsonReply(429, { type: 'error', error: { type: 'rate_limit_error', message: 'UPSTREAM-' + 'DETAIL' } }) })
      const res = await call(req('/v1/model', { token: await idToken(), body: extractBody() }), w)
      expect(res.status).toBe(503)
      expect(count(w.ledgerNs.ops, 'release')).toBe(1); expect(count(w.ledgerNs.ops, 'settle')).toBe(0)
      expect(await spend(w)).toBe(0)
      expect((await usage(w)).draftMatterIds).toEqual([])
    })

  it('a 500 is not proof: it stays settled at the bound and the draft\'s place goes back', async () => {
    silence()
    const w = makeWorld({ env: openaiEnv(), model: () => jsonReply(500, { type: 'error', error: { type: 'api_error', message: 'x' } }) })
    const res = await call(req('/v1/model', { token: await idToken(), body: extractBody() }), w)
    expect(res.status).toBe(502)
    expect(count(w.ledgerNs.ops, 'release')).toBe(0)
    expect(count(w.ledgerNs.ops, 'settle')).toBe(1)
    expect((await usage(w)).draftMatterIds).toEqual([])
  })
})

// A1: a reply that wrote to the cache in a kind the model's price does not carry. costMicroUsd throws, and the
// route settles the whole reserve (never less than was billed). Placeholder model, prices and counts only.
describe.each(ENTRIES)('A1: a cache write whose price is missing settles the whole reserve (%s)', (_name, call) => {
  it('an unsplit cache write of 500 counts as 1h, its price is missing, and the whole reserve is settled', async () => {
    silence()
    const price = PRICES.models['model-l-test']
    if (price === undefined) throw new Error('test prices')
    const system = [PROMPT_TEXT.common, PROMPT_TEXT.extract].join('\n\n')
    const maxInputTokens = reserveInputTokens({ systemBytes: utf8Bytes(system), userBytes: utf8Bytes(MASKED),
      toolBytes: utf8Bytes(JSON.stringify(toolFor('extract', 'placeholder tool'))),
      ceiling: MODEL_CONFIG.maxInputTokens['model-l-test'] ?? 10_000 })
    const reserve = estimateMaxCost({ maxInputTokens, maxOutputTokens: 500, price })
    const w = makeWorld({ model: () => jsonReply(200, { type: 'message', role: 'assistant',
      content: [{ type: 'text', text: JSON.stringify(MODEL_OUTPUT) }], stop_reason: 'end_turn',
      usage: { input_tokens: 100, output_tokens: 20, cache_creation_input_tokens: 500 } }) })
    const res = await call(req('/v1/model', { token: await idToken(), body: extractBody() }), w)
    expect(res.status).toBe(200)
    expect(((await res.json()) as { output: unknown }).output).toEqual(MODEL_OUTPUT)
    expect(count(w.ledgerNs.ops, 'settle')).toBe(1)
    expect(count(w.ledgerNs.ops, 'release')).toBe(0)
    expect(await spend(w)).toBe(reserve)
  })
})
