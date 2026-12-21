// R-STORY: the owner's drafting-rule promises as tests, rule ON, through the REAL router (handleRequest) and the
// REAL UsageLedgerDO over a fake storage with a movable clock. Invented values only, rates 2/10 micro-USD per token,
// sample addresses only. One test for each numbered rule of the brief:
//  1. a period starts at the first draft (not the 1st), lasts 30 days over a month's end; shared monthly limits reset
//     on the 1st.
//  2. the period ends at $25, at 100 drafts (a repeat of one matter is not a new draft) and at 30 days, whichever
//     comes first; after that a new draft is refused limit_reached with the right name until the admin renews.
//  3. nobody but the admin renews (40 days pass, still refused); autoRenew on for one advocate lets that one go on and
//     not the other; history keeps every past period with how it ended.
//  4. $3 a document, $2 an hour, $6 a day, 10 drafts a day: each stops at its limit, names its time (India midnight
//     for a day) and opens again at that time.
//  5. the admin changes one advocate's limits: only that one changes; 0 = no limit of that kind.
//  6. reset of each counter opens that limit only.
//  7. a reading summary/review counts for dollars but never as a draft; dictation counts for neither.
//  8. Request more: noted once, shown in more-requests, gone after a renewal; the sixth in a day refused.
//  9. the rule switched from off to on in the middle of a period, and back to off.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { AllowanceView, MoreRequestsResponse, PeriodHistoryResponse } from '@arzi/core/limits'
import { PERIOD_DEFAULTS } from '@arzi/core/period'
import type { PeriodPlan, PeriodView } from '@arzi/core/period'
import type { MeResponse } from '@arzi/core/api'
import type { Limits } from '@arzi/core/types'
import type { Env } from './env'
import type { ModelConfig, RouterDeps, UsageLedger } from './signatures'
import { LEDGER_OBJECT_NAME, UsageLedgerDO, createDoLedger } from './ledgerDo'
import { createKvAllowList } from './allowList'
import { issueAdminNonce } from './admin/adminNonce'
import { handleRequest } from './router'
import { buildWebm } from './dictationTestAudio'

const BASE = 'https://relay.example'
const ORIGIN = 'https://app.example'
const CLIENT_ID = 'client-1.apps.example'
const ADMIN_CLIENT_ID = 'admin-client-1.apps.example'
const NONCE_KEY = 'fake-secret-1'
const MODEL_HOST = 'api.anthropic.com'
const MODEL_KEY = 'mk-test-key'
const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000
const IST_OFFSET_MS = 19_800_000 // UTC+5:30
const MASKED = 'PARTY_1 let the premises.'
const ADMIN_EMAIL = 'admin' + '@' + 'example.com'
const ADMIN_SUB = 'admin-sub-1'
const ADV1 = { email: 'advocate@example.com', sub: 'sub-0001' }
const ADV2 = { email: 'advocate2' + '@' + 'example.com', sub: 'sub-0002' }
type Acc = { email: string; sub: string }

const NOW0 = Date.UTC(2030, 0, 15, 4, 0, 0) // 09:30 IST, 5-minute aligned
const matter = (n: number): string => 'aaaaaaaa-0000-4000-8000-' + String(n).padStart(12, '0')
const docOf = (n: number): string => 'bbbbbbbb-0000-4000-8000-' + String(n).padStart(12, '0')
const nextIstMidnight = (ms: number): number => Math.ceil((ms + IST_OFFSET_MS) / DAY_MS) * DAY_MS - IST_OFFSET_MS

let idSeq = 0
const nextId = (): string => '0f0e0d0c-0b0a-4908-8706-' + String(++idSeq).padStart(12, '0')

// The owner's defaults for every limit (period.ts PERIOD_DEFAULTS).
const OWNER_PLAN: PeriodPlan = {
  microUsd: PERIOD_DEFAULTS.microUsd, drafts: PERIOD_DEFAULTS.drafts, days: PERIOD_DEFAULTS.days,
  perDocumentMicroUsd: PERIOD_DEFAULTS.perDocumentMicroUsd, perHourMicroUsd: PERIOD_DEFAULTS.perHourMicroUsd,
  perDayMicroUsd: PERIOD_DEFAULTS.perDayMicroUsd, draftsPerDay: PERIOD_DEFAULTS.draftsPerDay,
  autoRenew: false,
}

// Invented rates: 2 micro-USD per input token, 10 per output token. One paid call costs
// inputTokens * 2 + outputTokens * 10 micro-USD. A tiny world answers 1 / 1 (12 micro-USD a call, reserve a few
// thousand); the dollar world answers 1 / 98_000 (980_002 micro-USD a call, reserve just under a million), so
// the owner's $3/$2/$6/$25 stop a counter in a few calls.
const TINY = { promptOutputTokens: 1, usage: { inputTokens: 1, outputTokens: 1 } }
const TINY_COST = 1 * 2 + 1 * 10
const DOLLAR = { promptOutputTokens: 98_000, usage: { inputTokens: 1, outputTokens: 98_000 } }
const DOLLAR_COST = 1 * 2 + 98_000 * 10

const PRICES = {
  models: {
    'model-d-test': { inputUsdPerMTok: 2, outputUsdPerMTok: 10 },
    'model-l-test': { inputUsdPerMTok: 2, outputUsdPerMTok: 10 },
  },
  ik: { searchMicroUsd: 100, docMicroUsd: 200, fragmentMicroUsd: 300, metaMicroUsd: 400 },
}
const MODEL_CONFIG: ModelConfig = {
  drafting: 'model-d-test', light: 'model-l-test', anthropicVersion: '2000-01-01', timeoutMs: 2_000,
  messagesUrl: 'https://' + MODEL_HOST + '/v1/messages', maxInputTokens: { 'model-d-test': 10_000, 'model-l-test': 10_000 },
  outputMode: 'json_schema',
}
const promptRecord = (text: string, maxOutputTokens: number): string =>
  JSON.stringify({ version: 'v-test-1', text, tier: 'light', maxOutputTokens, toolDescription: 'placeholder tool' })

// Shared monthly limits wide enough not to interfere (spend ceiling 100 USD); draftsPerMonth 4 only feeds the
// switch-over count of rule 9. Dictation fields are read by the dictation parser, never by the drafting limits.
const BASE_LIMITS: Limits = {
  draftsPerMonth: 4, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 100_000_000, ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
}
const DICTATION_CONFIG = {
  enabled: true, model: 'model-test', maxChunkMs: 35_000, maxAudioBase64Chars: 1_000_000,
  allowedMime: ['audio/webm', 'audio/mp4', 'audio/ogg'], timeoutMs: 60_000,
}
const AUDIO = Buffer.from(buildWebm({ durationMs: 1_000, defaultDurationMs: 20 })).toString('base64')

const enc = new TextEncoder()
const b64urlJson = (value: unknown): string => {
  let binary = ''
  for (const b of enc.encode(JSON.stringify(value))) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const decodeJson = (segment: string): Record<string, unknown> => {
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
  const binary = atob(padded)
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)))) as Record<string, unknown>
}

const clock = { now: NOW0 }
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0))
/** The shared clock: deps.now, and Date.now (the DO client stamps its ops from it), both follow clock.now. */
const setClock = (ms: number): void => {
  clock.now = ms
  vi.spyOn(Date, 'now').mockImplementation(() => clock.now)
}

/** Fake DurableObjectState over a Map: async storage, a transaction and alarms (the admin gate uses them). */
function fakeState(data: Map<string, string>): DurableObjectState {
  const raw = (v: unknown) => JSON.parse(JSON.stringify(v)) as unknown
  const alarms = { at: null as number | null }
  const storage: Record<string, unknown> = {
    async get(key: string | string[]) {
      if (Array.isArray(key)) {
        const out = new Map<string, unknown>()
        for (const k of key) if (data.has(k)) out.set(k, JSON.parse(data.get(k) as string))
        return out
      }
      return data.has(key) ? JSON.parse(data.get(key) as string) : undefined
    },
    async put(key: string | Record<string, unknown>, value?: unknown) {
      if (typeof key === 'string') data.set(key, JSON.stringify(raw(value)))
      else for (const [k, v] of Object.entries(key)) data.set(k, JSON.stringify(raw(v)))
    },
    async delete(key: string | string[]) {
      for (const k of Array.isArray(key) ? key : [key]) data.delete(k)
    },
    async list(opts: { prefix: string }) {
      const out = new Map<string, unknown>()
      for (const [k, v] of data) if (k.startsWith(opts.prefix)) out.set(k, JSON.parse(v))
      return out
    },
    async transaction<T>(fn: (txn: unknown) => Promise<T>): Promise<T> {
      const snapshot = new Map(data)
      const txn = {
        put: (entries: Record<string, unknown>) => {
          for (const [k, v] of Object.entries(entries)) data.set(k, JSON.stringify(raw(v)))
        },
        delete: (keys: string | string[]) => {
          for (const k of Array.isArray(keys) ? keys : [keys]) data.delete(k)
        },
      }
      try {
        return await fn(txn)
      } catch (error) {
        data.clear()
        for (const [k, v] of snapshot) data.set(k, v)
        throw error
      }
    },
    async getAlarm() { return alarms.at },
    async setAlarm(at: number) { alarms.at = at },
  }
  return {
    id: { toString: () => 'fake-id', name: LEDGER_OBJECT_NAME },
    storage,
    waitUntil: () => undefined,
    blockConcurrencyWhile: async <T>(fn: () => Promise<T>) => fn(),
  } as unknown as DurableObjectState
}

function memoryKv(entries: Record<string, string>) {
  const store = new Map<string, string>(Object.entries(entries))
  const kv = {
    async get(key: string) { return store.get(key) ?? null },
    async put(key: string, value: string) { store.set(key, value) },
    async delete(key: string) { store.delete(key) },
    async list(options?: { prefix?: string }) {
      const prefix = options?.prefix ?? ''
      return { keys: [...store.keys()].filter((name) => name.startsWith(prefix)).map((name) => ({ name })),
        list_complete: true, cacheStatus: null }
    },
  }
  return { kv: kv as unknown as KVNamespace, store }
}

const verify: RouterDeps['verify'] = async (token) => {
  if (token === null) return { ok: false, reason: 'malformed' }
  const parts = token.split('.')
  if (parts.length !== 3) return { ok: false, reason: 'malformed' }
  const claims = decodeJson(parts[1] as string)
  return {
    ok: true,
    identity: {
      email: String(claims.email), sub: String(claims.sub),
      nonce: typeof claims.nonce === 'string' ? claims.nonce : undefined,
      iatSec: typeof claims.iat === 'number' ? claims.iat : undefined,
    },
  }
}

interface World {
  env: Env
  deps: RouterDeps
  data: Map<string, string>
  paid: () => number
  charged: () => number
  /** The reserve of the last model claim, read out of the stored reservation while it is open. */
  reserve: () => number | null
  withLimits: (draftPeriod: Record<string, unknown> | null) => Env
}

interface WorldOpts {
  accounts?: Acc[]
  limits?: Partial<Limits>
  /** draftPeriod of LIMITS_JSON; default { rule: 'on' }; null leaves it out. */
  draftPeriod?: Record<string, unknown> | null
  promptOutputTokens?: number
  usage?: { inputTokens: number; outputTokens: number }
  dictation?: boolean
  wait?: boolean
}

const ANSWER_SUMMARY = {
  facts: [],
  points: [{ heading: 'facts', text: 'The suit was filed.', page: 1, quote: 'filed the suit' }],
}
const ANSWER_REVIEW = {
  facts: [],
  points: [{ heading: 'admitted', text: 'The notice was admitted.', page: 1, quote: 'notice was admitted' }],
}

function makeWorld(opts: WorldOpts = {}): World {
  const accounts = opts.accounts ?? [ADV1]
  const promptOutputTokens = opts.promptOutputTokens ?? 1
  const usage = opts.usage ?? { inputTokens: 1, outputTokens: 1 }
  const data = new Map<string, string>()
  const instance = new UsageLedgerDO(fakeState(data), {})
  const wait = opts.wait === true
  const ns = {
    idFromName(name: string) { return { name, toString: () => 'id-' + name } },
    get(id: { name: string }) {
      return {
        id,
        async fetch(input: RequestInfo | URL, init?: RequestInit) {
          if (wait) await tick()
          const req = input instanceof Request ? input : new Request(input, init)
          return instance.fetch(req)
        },
      }
    },
  } as unknown as DurableObjectNamespace
  const kvEntries: Record<string, string> = { ['admin:' + ADMIN_EMAIL]: JSON.stringify({ sub: ADMIN_SUB }) }
  for (const acc of accounts) {
    kvEntries['allow:' + acc.email] = 'approved'
    kvEntries['bind:' + acc.email] = JSON.stringify({ sub: acc.sub })
  }
  const kv = memoryKv(kvEntries)
  const prompts = memoryKv({
    'prompt:system.common': promptRecord('COMMON-PLACEHOLDER', promptOutputTokens),
    'prompt:extract': promptRecord('EXTRACT-PLACEHOLDER', promptOutputTokens),
    'prompt:reading.summary': promptRecord('READING-SUMMARY-PLACEHOLDER', promptOutputTokens),
    'prompt:reading.review': promptRecord('READING-REVIEW-PLACEHOLDER', promptOutputTokens),
  })
  const mergedLimits = { ...BASE_LIMITS, ...(opts.limits ?? {}) }
  const dpDefault: Record<string, unknown> | null = opts.draftPeriod === undefined ? { rule: 'on' } : opts.draftPeriod
  const limitsJson = (dp: Record<string, unknown> | null): string => JSON.stringify({
    ...mergedLimits,
    dictationSecondsPerDayPerAccount: 1_800,
    dictationSecondsPerDayTotal: 12_000,
    ...(dp === null ? {} : { draftPeriod: dp }),
  })
  let paidCalls = 0
  let chargedMicro = 0
  let reserveMicro: number | null = null
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), {
    status, headers: { 'content-type': 'application/json' } })
  const fakeFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const req = input instanceof Request ? input : new Request(input, init)
    const url = new URL(req.url)
    const body = await req.text()
    if (url.host !== MODEL_HOST) throw new Error('unexpected host in test')
    paidCalls += 1
    // The reservation is open while the upstream is called: read its micro-USD for the arithmetic checks.
    for (const [k, v] of data) {
      if (k.startsWith('reservation:')) {
        const rec = JSON.parse(v) as { microUsd?: number }
        if (typeof rec.microUsd === 'number') reserveMicro = rec.microUsd
      }
    }
    chargedMicro += usage.inputTokens * 2 + usage.outputTokens * 10
    const answer = body.includes('"admitted"') ? ANSWER_REVIEW : ANSWER_SUMMARY
    return json(200, { type: 'message', role: 'assistant', stop_reason: 'end_turn',
      content: [{ type: 'text', text: JSON.stringify(answer) }],
      usage: { input_tokens: usage.inputTokens, output_tokens: usage.outputTokens } })
  })
  vi.stubGlobal('fetch', fakeFetch)
  const envBase = (dp: Record<string, unknown> | null): Env => ({
    ARZI_KV: kv.kv,
    USAGE_LEDGER: ns,
    ARZI_PROMPTS: prompts.kv,
    GOOGLE_CLIENT_ID: CLIENT_ID,
    ADMIN_GOOGLE_CLIENT_ID: ADMIN_CLIENT_ID,
    ADMIN_NONCE_SECRET: 'fake-secret-1',
    ALLOWED_ORIGINS: ORIGIN,
    LIMITS_JSON: limitsJson(dp),
    RELEASE_VERSION: '0.1.0-test',
    ANTHROPIC_API_KEY: MODEL_KEY,
    PRICES_JSON: JSON.stringify(PRICES),
    MODEL_CONFIG_JSON: JSON.stringify(MODEL_CONFIG),
    ...(opts.dictation === true
      ? { AI: { run: async () => ({ text: 'made-up words' }) }, DICTATION_CONFIG_JSON: JSON.stringify(DICTATION_CONFIG) }
      : {}),
  } as unknown as Env)
  const env = envBase(dpDefault)
  const ledger: UsageLedger = createDoLedger(ns)
  const deps: RouterDeps = {
    verify,
    fetchJwks: async () => [],
    allowList: createKvAllowList(env.ARZI_KV),
    ledger,
    now: () => new Date(clock.now),
  }
  return {
    env, deps, data,
    paid: () => paidCalls, charged: () => chargedMicro, reserve: () => reserveMicro,
    withLimits: (dp) => envBase(dp),
  }
}

const advToken = (acc: Acc = ADV1): string => b64urlJson({ alg: 'RS256', kid: 'k1' }) + '.' +
  b64urlJson({ sub: acc.sub, email: acc.email, email_verified: true, exp: Date.UTC(2099, 0, 1) / 1000 }) + '.sig'

async function adminToken(): Promise<string> {
  const nonce = (await issueAdminNonce(NONCE_KEY, clock.now - 60_000)).nonce
  const nowS = Math.floor(clock.now / 1000)
  const claims = { sub: ADMIN_SUB, email: ADMIN_EMAIL, nonce, iat: nowS - 30, exp: nowS + 3600 }
  return b64urlJson({ alg: 'RS256', kid: 'k1' }) + '.' + b64urlJson(claims) + '.sig'
}

function jsonReq(path: string, method: string, token: string, body?: unknown): Request {
  const headers: Record<string, string> = { Origin: ORIGIN, Authorization: 'Bearer ' + token }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  return new Request(BASE + path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
}

async function draft(w: World, env: Env, matterId: string, requestId: string, acc: Acc = ADV1): Promise<Response> {
  return handleRequest(jsonReq('/v1/model', 'POST', advToken(acc),
    { task: 'extract', matterId, requestId, maskedText: MASKED }), env, w.deps)
}

async function adminCall(w: World, path: string, body: unknown): Promise<Response> {
  return handleRequest(jsonReq('/v1/admin/' + path, 'POST', await adminToken(), body), w.env, w.deps)
}

async function meCall(w: World, env: Env = w.env, acc: Acc = ADV1): Promise<Response> {
  return handleRequest(jsonReq('/v1/me', 'GET', advToken(acc)), env, w.deps)
}

/** The limit_reached body: 429, error.code limit_reached, plus the limit and its untilMs at the top level. */
async function expectLimit(res: Response, limit: string, untilMs?: number | null): Promise<void> {
  expect(res.status).toBe(429)
  const body = (await res.json()) as { error: { code: string }; limit?: string; untilMs?: number | null }
  expect(body.error.code).toBe('limit_reached')
  expect(body.limit).toBe(limit)
  if (untilMs !== undefined) expect(body.untilMs).toBe(untilMs)
}

async function allowanceOf(w: World, env: Env = w.env, acc: Acc = ADV1): Promise<AllowanceView> {
  const res = await meCall(w, env, acc)
  expect(res.status).toBe(200)
  const body = (await res.json()) as MeResponse
  expect(body.allowance, '/v1/me allowance').toBeDefined()
  return body.allowance as AllowanceView
}

async function historyOf(w: World, email: string = ADV1.email): Promise<PeriodView[]> {
  const res = await adminCall(w, 'period-history', { email })
  expect(res.status).toBe(200)
  return ((await res.json()) as PeriodHistoryResponse).periods
}

async function renew(w: World, email: string, seenN: number, plan?: Record<string, unknown>): Promise<Response> {
  return adminCall(w, 'renew-period', {
    idempotencyId: nextId(), email, seenN, ...(plan === undefined ? {} : { plan }),
  })
}

async function setPlan(w: World, email: string, change: Record<string, unknown>): Promise<Response> {
  return adminCall(w, 'set-advocate-plan', { idempotencyId: nextId(), email, change })
}

async function resetCounter(w: World, email: string, counter: string): Promise<Response> {
  return adminCall(w, 'reset-counter', { idempotencyId: nextId(), email, counter })
}

const storedJson = <T>(w: World, key: string): T => JSON.parse(w.data.get(key) ?? 'null') as T

/** One probe call on a throwaway world to learn R, the reserve of one draft call with these settings. */
async function probeReserve(cfg: Omit<WorldOpts, 'accounts' | 'limits' | 'draftPeriod'>): Promise<number> {
  const w = makeWorld({ ...cfg, accounts: [ADV1] })
  setClock(NOW0)
  const res = await draft(w, w.env, matter(1), 'probe-1')
  expect(res.status).toBe(200)
  const r = w.reserve()
  expect(r, 'a reservation microUsd is readable while the upstream is called').not.toBeNull()
  return r as number
}

beforeAll(() => { setClock(NOW0) })
afterEach(() => {
  clock.now = NOW0
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the owner\'s drafting rules, rule on, through the real router and Durable Object', () => {
  it('1. a period starts at the first draft, not on the 1st; lasts 30 days over a month\'s end; monthly limits start again on the 1st', async () => {
    const R = await probeReserve(TINY)
    expect(R).toBeLessThan(1_000_000)
    const JAN20 = Date.UTC(2030, 0, 20, 4, 0, 0) // 09:30 IST on the 20th
    const FEB1 = Date.UTC(2030, 1, 1, 0, 5, 0) // 00:05 UTC on the 1st (05:35 IST)
    setClock(JAN20)
    // The shared monthly spend ceiling fits one call: R + A - 1.
    const w = makeWorld({ ...TINY, limits: { modelSpendCeilingMicroUsd: R + TINY_COST - 1 } })
    const env = w.env

    expect((await draft(w, env, matter(1), 'd-1')).status).toBe(200)
    const day1 = await meCall(w, env)
    expect(day1.status).toBe(200)
    const body1 = (await day1.json()) as MeResponse
    expect(body1.month).toBe('2030-01')
    expect(body1.usage.drafts.used).toBe(1)
    const a1 = body1.allowance as AllowanceView
    expect(a1.period).toMatchObject({ n: 1, startMs: JAN20, endsMs: JAN20 + 30 * DAY_MS, drafts: 1,
      spentMicroUsd: TINY_COST, enforced: true })
    // The shared monthly ceiling refuses the next draft in January (the period itself has room).
    const refused = await draft(w, env, matter(2), 'd-2')
    expect(refused.status).toBe(429)
    expect(((await refused.json()) as { error: { code: string } }).error.code).toBe('spend_ceiling_reached')

    // February 1: the shared monthly figures start again; the period still runs from January 20.
    setClock(FEB1)
    const day2 = await meCall(w, env)
    expect(day2.status).toBe(200)
    const body2 = (await day2.json()) as MeResponse
    expect(body2.month).toBe('2030-02')
    expect(body2.usage.drafts.used).toBe(0)
    expect(body2.allowance?.period).toMatchObject({ n: 1, startMs: JAN20, endsMs: JAN20 + 30 * DAY_MS,
      drafts: 1, spentMicroUsd: TINY_COST })
    expect((await draft(w, env, matter(2), 'd-3')).status).toBe(200)
    const a2 = await allowanceOf(w, env)
    expect(a2.period).toMatchObject({ n: 1, startMs: JAN20, drafts: 2, spentMicroUsd: 2 * TINY_COST })
  })

  it('2. ends at $25, at 100 drafts (a repeat is not a new draft) and at 30 days, whichever comes first; refused until the admin renews', async () => {
    // (a) the dollars end: $25 at 980_002 micro-USD a call, six calls an IST day (two an hour, three hours).
    {
      setClock(NOW0)
      const w = makeWorld({ ...DOLLAR })
      const env = w.env
      expect((await draft(w, env, matter(1), '25-first')).status).toBe(200)
      const R = w.reserve() as number
      expect(R).toBeGreaterThan(DOLLAR_COST)
      expect(R).toBeLessThanOrEqual(1_000_000)
      const hoursOfCall = [0, 0, 1, 1, 2, 2]
      for (let i = 1; i < 25; i += 1) {
        const day = Math.floor(i / 6)
        const hour = hoursOfCall[i % 6] as number
        setClock(NOW0 + day * DAY_MS + hour * HOUR_MS)
        const res = await draft(w, env, matter(i + 1), '25-' + String(i + 1))
        expect(res.status, 'call ' + String(i + 1)).toBe(200)
      }
      // Call 26 on the same day at 09:30 IST: used 25 * A + this reserve is above $25.
      setClock(NOW0 + 4 * DAY_MS)
      await expectLimit(await draft(w, env, matter(26), '25-26'), 'period_dollars', null)
      expect(w.paid()).toBe(25)
      const before = await allowanceOf(w, env)
      expect(before.period).toMatchObject({ n: 1, drafts: 25, spentMicroUsd: 25 * DOLLAR_COST })
      const renewed = await renew(w, ADV1.email, 1)
      expect(renewed.status).toBe(200)
      expect((await draft(w, env, matter(26), '25-26b')).status).toBe(200)
      const after = await allowanceOf(w, env)
      expect(after.period).toMatchObject({ n: 2, drafts: 1, spentMicroUsd: DOLLAR_COST })
      const hist = await historyOf(w)
      expect(hist[0]).toMatchObject({ n: 1, endedBy: 'renewed', renewedBy: 'admin', drafts: 25 })
    }

    // (b) the drafts end: 100 distinct matters over ten IST days (ten a day); a repeat of one matter is not a new draft.
    {
      setClock(NOW0)
      const w = makeWorld({ ...TINY })
      const env = w.env
      expect((await draft(w, env, matter(1), '100-first')).status).toBe(200)
      // The same matter again: a call, not a new draft.
      setClock(NOW0 + 60_000)
      expect((await draft(w, env, matter(1), '100-repeat')).status).toBe(200)
      expect((await allowanceOf(w, env)).period?.drafts).toBe(1)
      // 99 more distinct matters: 99 already counted when the tenth day starts.
      let n = 2
      for (let i = 1; i < 100; i += 1) {
        const day = Math.floor(i / 10)
        const hour = Math.floor((i % 10) / 2) // two calls an hour at most
        setClock(NOW0 + day * DAY_MS + hour * HOUR_MS)
        const res = await draft(w, env, matter(n), '100-' + String(n))
        expect(res.status, 'draft ' + String(n)).toBe(200)
        n += 1
      }
      // 100 distinct drafts done (matter(1)..matter(100)): the next new matter is refused period_drafts.
      setClock(NOW0 + 9 * DAY_MS + 5 * HOUR_MS)
      await expectLimit(await draft(w, env, matter(101), '100-101'), 'period_drafts', null)
      // The same matter drafted again is not a new draft: allowed, and the count stays 100.
      expect((await draft(w, env, matter(100), '100-again')).status).toBe(200)
      const p = await allowanceOf(w, env)
      expect(p.period?.drafts).toBe(100)
      const renewed = await renew(w, ADV1.email, 1)
      expect(renewed.status).toBe(200)
      // The period is lifted; the day's own count of 10 drafts still waits for the next IST midnight.
      setClock(nextIstMidnight(clock.now))
      expect((await draft(w, env, matter(101), '100-101b')).status).toBe(200)
      expect((await allowanceOf(w, env)).period).toMatchObject({ n: 2, drafts: 1 })
      const hist = await historyOf(w)
      expect(hist[0]).toMatchObject({ n: 1, endedBy: 'renewed', renewedBy: 'admin', drafts: 100 })
    }

    // (c) the days end: 30 days after the first draft, one millisecond before is allowed, at the moment refused.
    {
      setClock(NOW0)
      const w = makeWorld({ ...TINY })
      const env = w.env
      expect((await draft(w, env, matter(1), '30-first')).status).toBe(200)
      setClock(NOW0 + 30 * DAY_MS - 1)
      expect((await draft(w, env, matter(2), '30-before')).status).toBe(200)
      setClock(NOW0 + 30 * DAY_MS)
      await expectLimit(await draft(w, env, matter(3), '30-at'), 'period_days', null)
      const renewed = await renew(w, ADV1.email, 1)
      expect(renewed.status).toBe(200)
      expect((await draft(w, env, matter(3), '30-after')).status).toBe(200)
      expect((await allowanceOf(w, env)).period).toMatchObject({ n: 2, drafts: 1 })
      const hist = await historyOf(w)
      expect(hist[0]).toMatchObject({ n: 1, endedBy: 'renewed', renewedBy: 'admin' })
    }
  })

  it('3. nobody but the admin renews (40 days, still refused); autoRenew on for one advocate lets that one go on; history keeps how each period ended', async () => {
    setClock(NOW0)
    const w = makeWorld({ ...TINY, accounts: [ADV1, ADV2] })
    expect((await draft(w, w.env, matter(1), 'a1-1', ADV1)).status).toBe(200)
    expect((await draft(w, w.env, matter(1), 'a2-1', ADV2)).status).toBe(200)
    // autoRenew on for ADV2 only.
    const setRes = await setPlan(w, ADV2.email, { autoRenew: true })
    expect(setRes.status).toBe(200)

    // 40 days pass: ADV1 is still refused, its period untouched and not in history.
    const DAY40 = NOW0 + 40 * DAY_MS
    setClock(DAY40)
    await expectLimit(await draft(w, w.env, matter(2), 'a1-2', ADV1), 'period_days', null)
    await expectLimit(await draft(w, w.env, matter(3), 'a1-3', ADV1), 'period_days', null)
    expect(await historyOf(w, ADV1.email)).toEqual([])
    expect((await allowanceOf(w, w.env, ADV1)).period).toMatchObject({ n: 1, startMs: NOW0, drafts: 1 })

    // ADV2 goes on by itself in the same step; period 1 is in history, ended by days, renewed by auto.
    expect((await draft(w, w.env, matter(2), 'a2-2', ADV2)).status).toBe(200)
    expect((await allowanceOf(w, w.env, ADV2)).period).toMatchObject({ n: 2, startMs: DAY40, drafts: 1,
      plan: { ...OWNER_PLAN, autoRenew: true } })
    const h2 = await historyOf(w, ADV2.email)
    expect(h2).toHaveLength(1)
    expect(h2[0]).toMatchObject({ n: 1, endedBy: 'days', renewedBy: 'auto', drafts: 1, startMs: NOW0 })

    // Still later, 70 days after the start: ADV1 still refused; the admin renews it at last and it goes on.
    const DAY70 = NOW0 + 70 * DAY_MS
    setClock(DAY70)
    await expectLimit(await draft(w, w.env, matter(4), 'a1-4', ADV1), 'period_days', null)
    expect((await renew(w, ADV1.email, 1)).status).toBe(200)
    expect((await draft(w, w.env, matter(4), 'a1-4b', ADV1)).status).toBe(200)
    const h1 = await historyOf(w, ADV1.email)
    expect(h1).toHaveLength(1)
    expect(h1[0]).toMatchObject({ n: 1, endedBy: 'renewed', renewedBy: 'admin', drafts: 1 })

    // ADV2's period 2 also ends by days, 30 days after it began: a third period starts; history keeps both rows.
    const DAY80 = DAY40 + 40 * DAY_MS
    setClock(DAY80)
    expect((await draft(w, w.env, matter(3), 'a2-3', ADV2)).status).toBe(200)
    const h2b = await historyOf(w, ADV2.email)
    expect(h2b.map((p) => ({ n: p.n, endedBy: p.endedBy, renewedBy: p.renewedBy }))).toEqual([
      { n: 2, endedBy: 'days', renewedBy: 'auto' },
      { n: 1, endedBy: 'days', renewedBy: 'auto' },
    ])
    expect((await allowanceOf(w, w.env, ADV2)).period).toMatchObject({ n: 3, startMs: DAY80, drafts: 1 })
  })

  it('4. $3 a document, $2 an hour, $6 a day, 10 drafts a day: each stops at its limit, names its time and opens again at it', async () => {
    // The owner's defaults are in force (LIMITS_JSON sets draftPeriod.rule alone).
    // (a) $3 for one document: three calls of $0.98, the fourth is paper_dollars with no time.
    {
      setClock(NOW0)
      const w = makeWorld({ ...DOLLAR })
      const env = w.env
      expect((await draft(w, env, matter(1), 'p-1')).status).toBe(200)
      expect((await allowanceOf(w, env)).period?.plan).toEqual(OWNER_PLAN)
      // Calls 2 and 3 an hour apart so the hour window is empty.
      setClock(NOW0 + HOUR_MS)
      expect((await draft(w, env, matter(1), 'p-2')).status).toBe(200)
      setClock(NOW0 + 2 * HOUR_MS)
      expect((await draft(w, env, matter(1), 'p-3')).status).toBe(200)
      setClock(NOW0 + 3 * HOUR_MS)
      await expectLimit(await draft(w, env, matter(1), 'p-4'), 'paper_dollars', null)
    }

    // (b) $2 in an hour: two calls in one 5-minute slot fit, the third names the slot's end and opens again there.
    {
      setClock(NOW0)
      const w = makeWorld({ ...DOLLAR })
      const env = w.env
      expect((await draft(w, env, matter(1), 'h-1')).status).toBe(200)
      expect((await draft(w, env, matter(2), 'h-2')).status).toBe(200)
      await expectLimit(await draft(w, env, matter(3), 'h-3'), 'hour_dollars', NOW0 + HOUR_MS)
      setClock(NOW0 + HOUR_MS)
      expect((await draft(w, env, matter(3), 'h-3b')).status).toBe(200)
    }

    // (c) $6 in a day (India time): six calls over three hours fit; the next day starts at midnight IST.
    {
      setClock(NOW0)
      const w = makeWorld({ ...DOLLAR })
      const env = w.env
      for (let i = 0; i < 6; i += 1) {
        const hour = Math.floor(i / 2)
        setClock(NOW0 + hour * HOUR_MS)
        expect((await draft(w, env, matter(i + 1), 'day-' + String(i + 1))).status, 'call ' + String(i + 1)).toBe(200)
      }
      setClock(NOW0 + 2 * HOUR_MS) // still the same hour as calls 5 and 6
      const midnight = nextIstMidnight(clock.now)
      await expectLimit(await draft(w, env, matter(7), 'day-7'), 'day_dollars', midnight)
      setClock(midnight)
      expect((await draft(w, env, matter(7), 'day-7b')).status).toBe(200)
    }

    // (d) 10 drafts in a day (India time): the eleventh new matter waits for the next midnight IST.
    {
      setClock(NOW0)
      const w = makeWorld({ ...TINY })
      const env = w.env
      for (let i = 1; i <= 10; i += 1) {
        expect((await draft(w, env, matter(i), 'dd-' + String(i))).status, 'draft ' + String(i)).toBe(200)
      }
      const midnight = nextIstMidnight(NOW0)
      await expectLimit(await draft(w, env, matter(11), 'dd-11'), 'day_drafts', midnight)
      setClock(midnight)
      expect((await draft(w, env, matter(11), 'dd-11b')).status).toBe(200)
    }
  })

  it('5. the admin changes one advocate\'s limits: only that one changes; 0 = no limit of that kind', async () => {
    // (a) drafts per day: 2 for ADV1 only, then 0 (no limit of that kind) for ADV1 only.
    {
      setClock(NOW0)
      const w = makeWorld({ ...TINY, accounts: [ADV1, ADV2] })
      const env = w.env
      const set1 = await setPlan(w, ADV1.email, { draftsPerDay: 2 })
      expect(set1.status).toBe(200)
      const setBody = (await set1.json()) as { result: string; before: unknown; after: unknown }
      expect(setBody.result).toBe('applied')
      expect(setBody.after).toEqual({ draftsPerDay: 2 })
      expect((await draft(w, env, matter(1), 'pl-1')).status).toBe(200)
      expect((await draft(w, env, matter(2), 'pl-2')).status).toBe(200)
      await expectLimit(await draft(w, env, matter(3), 'pl-3'), 'day_drafts', nextIstMidnight(NOW0))
      // ADV2 is untouched: three new matters this day still fit its default of 10.
      expect((await draft(w, env, matter(1), 'p2-1', ADV2)).status).toBe(200)
      expect((await draft(w, env, matter(2), 'p2-2', ADV2)).status).toBe(200)
      expect((await draft(w, env, matter(3), 'p2-3', ADV2)).status).toBe(200)

      const spend = await adminCall(w, 'spend', {})
      expect(spend.status).toBe(200)
      const spendBody = (await spend.json()) as { periods: Array<{ email: string; ownPlan?: unknown }> }
      expect(spendBody.periods.find((p) => p.email === ADV1.email)?.ownPlan).toEqual({ draftsPerDay: 2 })
      expect(spendBody.periods.find((p) => p.email === ADV2.email)?.ownPlan).toEqual({})

      // 0 = no limit of that kind.
      expect((await setPlan(w, ADV1.email, { draftsPerDay: 0 })).status).toBe(200)
      expect((await draft(w, env, matter(3), 'pl-3b')).status).toBe(200)
      for (let i = 4; i <= 11; i += 1) {
        expect((await draft(w, env, matter(i), 'pl-' + String(i))).status, 'ADV1 draft ' + String(i)).toBe(200)
      }
      // ADV2 still has its default 10 a day: its eleventh new matter is refused.
      for (let i = 4; i <= 10; i += 1) {
        expect((await draft(w, env, matter(i), 'p2-' + String(i), ADV2)).status, 'ADV2 draft ' + String(i)).toBe(200)
      }
      await expectLimit(await draft(w, env, matter(11), 'p2-11', ADV2), 'day_drafts', nextIstMidnight(NOW0))

      // A period-end value (drafts a period) is part of the limits too: 5 for ADV1's next period only.
      expect((await setPlan(w, ADV1.email, { drafts: 5 })).status).toBe(200)
      expect((await renew(w, ADV1.email, 1)).status).toBe(200)
      for (let i = 0; i < 5; i += 1) {
        expect((await draft(w, env, matter(20 + i), 'p1-' + String(i))).status, 'ADV1 period 2 draft ' + String(i + 1)).toBe(200)
      }
      await expectLimit(await draft(w, env, matter(25), 'p1-6'), 'period_drafts', null)
      expect((await allowanceOf(w, env, ADV1)).period).toMatchObject({ n: 2, drafts: 5, plan: { drafts: 5 } })
      // ADV2's renewed period keeps the owner's 100: only ADV1's limits changed.
      expect((await renew(w, ADV2.email, 1)).status).toBe(200)
      expect((await allowanceOf(w, env, ADV2)).period).toMatchObject({ n: 2, plan: { drafts: OWNER_PLAN.drafts } })
    }

    // (b) a dollar limit: perDocumentMicroUsd 0 for ADV1 only, so one document goes past $3 while ADV2's stops.
    {
      setClock(NOW0)
      const w = makeWorld({ ...DOLLAR, accounts: [ADV1, ADV2] })
      const env = w.env
      expect((await setPlan(w, ADV1.email, { perDocumentMicroUsd: 0 })).status).toBe(200)
      for (let i = 0; i < 4; i += 1) {
        setClock(NOW0 + i * HOUR_MS)
        expect((await draft(w, env, matter(1), 'pd-' + String(i))).status, 'ADV1 call ' + String(i + 1)).toBe(200)
      }
      expect((await allowanceOf(w, env, ADV1)).period?.spentMicroUsd).toBe(4 * DOLLAR_COST)
      for (let i = 0; i < 3; i += 1) {
        setClock(NOW0 + i * HOUR_MS)
        expect((await draft(w, env, matter(1), 'p2d-' + String(i), ADV2)).status, 'ADV2 call ' + String(i + 1)).toBe(200)
      }
      setClock(NOW0 + 3 * HOUR_MS)
      await expectLimit(await draft(w, env, matter(1), 'p2d-3', ADV2), 'paper_dollars', null)
      const spend = await adminCall(w, 'spend', {})
      const spendBody = (await spend.json()) as { periods: Array<{ email: string; ownPlan?: unknown }> }
      expect(spendBody.periods.find((p) => p.email === ADV1.email)?.ownPlan).toEqual({ perDocumentMicroUsd: 0 })
      expect(spendBody.periods.find((p) => p.email === ADV2.email)?.ownPlan).toEqual({})
    }
  })

  it('6. reset of each counter opens that limit only', async () => {
    // (a) day_drafts (tiny world): ten new matters, the eleventh waits for midnight; only its own reset opens it.
    {
      setClock(NOW0)
      const w = makeWorld({ ...TINY })
      const env = w.env
      for (let i = 1; i <= 10; i += 1) expect((await draft(w, env, matter(i), 'r1-' + String(i))).status).toBe(200)
      const midnight = nextIstMidnight(NOW0)
      await expectLimit(await draft(w, env, matter(11), 'r1-11'), 'day_drafts', midnight)
      expect((await resetCounter(w, ADV1.email, 'hour_dollars')).status).toBe(200)
      await expectLimit(await draft(w, env, matter(11), 'r1-11b'), 'day_drafts', midnight)
      expect((await resetCounter(w, ADV1.email, 'day_drafts')).status).toBe(200)
      expect((await draft(w, env, matter(11), 'r1-11c')).status).toBe(200)
    }

    // (b) hour_dollars (dollar world): two calls in one slot, the third waits an hour; only hour_dollars opens it.
    {
      setClock(NOW0)
      const w = makeWorld({ ...DOLLAR })
      const env = w.env
      expect((await draft(w, env, matter(1), 'r2-1')).status).toBe(200)
      expect((await draft(w, env, matter(2), 'r2-2')).status).toBe(200)
      await expectLimit(await draft(w, env, matter(3), 'r2-3'), 'hour_dollars', NOW0 + HOUR_MS)
      expect((await resetCounter(w, ADV1.email, 'day_dollars')).status).toBe(200)
      await expectLimit(await draft(w, env, matter(3), 'r2-3b'), 'hour_dollars', NOW0 + HOUR_MS)
      expect((await resetCounter(w, ADV1.email, 'paper_dollars')).status).toBe(200)
      await expectLimit(await draft(w, env, matter(3), 'r2-3c'), 'hour_dollars', NOW0 + HOUR_MS)
      expect((await resetCounter(w, ADV1.email, 'hour_dollars')).status).toBe(200)
      expect((await draft(w, env, matter(3), 'r2-3d')).status).toBe(200)
    }

    // (c) day_dollars (dollar world): six calls in the day, the seventh waits for midnight; only day_dollars opens it.
    {
      setClock(NOW0)
      const w = makeWorld({ ...DOLLAR })
      const env = w.env
      for (let i = 0; i < 6; i += 1) {
        setClock(NOW0 + Math.floor(i / 2) * HOUR_MS)
        expect((await draft(w, env, matter(i + 1), 'r3-' + String(i + 1))).status).toBe(200)
      }
      setClock(NOW0 + 2 * HOUR_MS)
      const midnight = nextIstMidnight(clock.now)
      await expectLimit(await draft(w, env, matter(7), 'r3-7'), 'day_dollars', midnight)
      expect((await resetCounter(w, ADV1.email, 'day_drafts')).status).toBe(200)
      await expectLimit(await draft(w, env, matter(7), 'r3-7b'), 'day_dollars', midnight)
      expect((await resetCounter(w, ADV1.email, 'paper_dollars')).status).toBe(200)
      await expectLimit(await draft(w, env, matter(7), 'r3-7c'), 'day_dollars', midnight)
      expect((await resetCounter(w, ADV1.email, 'hour_dollars')).status).toBe(200)
      await expectLimit(await draft(w, env, matter(7), 'r3-7d'), 'day_dollars', midnight)
      expect((await resetCounter(w, ADV1.email, 'day_dollars')).status).toBe(200)
      expect((await draft(w, env, matter(7), 'r3-7e')).status).toBe(200)
    }

    // (d) paper_dollars (dollar world): three calls on one document, the fourth waits for the admin; only its own reset opens it.
    {
      setClock(NOW0)
      const w = makeWorld({ ...DOLLAR })
      const env = w.env
      for (let i = 0; i < 3; i += 1) {
        setClock(NOW0 + i * HOUR_MS)
        expect((await draft(w, env, matter(1), 'r4-' + String(i))).status).toBe(200)
      }
      setClock(NOW0 + 3 * HOUR_MS)
      await expectLimit(await draft(w, env, matter(1), 'r4-4'), 'paper_dollars', null)
      expect((await resetCounter(w, ADV1.email, 'day_drafts')).status).toBe(200)
      await expectLimit(await draft(w, env, matter(1), 'r4-4b'), 'paper_dollars', null)
      expect((await resetCounter(w, ADV1.email, 'hour_dollars')).status).toBe(200)
      await expectLimit(await draft(w, env, matter(1), 'r4-4c'), 'paper_dollars', null)
      expect((await resetCounter(w, ADV1.email, 'day_dollars')).status).toBe(200)
      await expectLimit(await draft(w, env, matter(1), 'r4-4d'), 'paper_dollars', null)
      expect((await resetCounter(w, ADV1.email, 'paper_dollars')).status).toBe(200)
      expect((await draft(w, env, matter(1), 'r4-4e')).status).toBe(200)
    }
  })

  it('7. a summary or a review counts for dollars but never as a draft; dictation counts for neither', async () => {
    setClock(NOW0)
    const w = makeWorld({ ...TINY, dictation: true })
    const env = w.env
    // First draft starts period 1: one draft, 12 micro-USD.
    expect((await draft(w, env, matter(1), 'doc-first')).status).toBe(200)
    const start = await allowanceOf(w, env)
    expect(start.period).toMatchObject({ n: 1, drafts: 1, settledMicroUsd: TINY_COST })
    expect((await allowanceOf(w, env)).leftMicroUsd).toBeDefined()

    // A reading summary: money in the period, the day and the hour; drafts and drafts-per-day unchanged.
    const summaryRes = await handleRequest(jsonReq('/v1/reading', 'POST', advToken(), {
      task: 'reading_summary', docId: docOf(1), requestId: 'read-1', part: { index: 0, count: 1 },
      pages: [{ ref: 'page', n: 1, text: 'The plaintiff filed the suit.' }],
    }), env, w.deps)
    expect(summaryRes.status).toBe(200)
    const afterSummary = await allowanceOf(w, env)
    expect(afterSummary.period).toMatchObject({ n: 1, drafts: 1, settledMicroUsd: 2 * TINY_COST })
    let period = storedJson<{ drafts: number; draftIds: string[]; papers: Record<string, { calls: number; drafts: number; microUsd: number }> }>(
      w, 'period:' + ADV1.sub)
    expect(period.drafts).toBe(1)
    expect(period.draftIds).toEqual([matter(1)])
    expect(period.papers.summary).toEqual({ calls: 1, microUsd: TINY_COST, drafts: 0 })

    // A reading review of a second document: money again, still no draft, and its own per-document key.
    const reviewRes = await handleRequest(jsonReq('/v1/reading', 'POST', advToken(), {
      task: 'reading_review', docId: docOf(2), requestId: 'read-2', part: { index: 0, count: 1 },
      pages: [{ ref: 'page', n: 1, text: 'The notice was admitted.' }],
    }), env, w.deps)
    expect(reviewRes.status).toBe(200)
    const afterReview = await allowanceOf(w, env)
    expect(afterReview.period).toMatchObject({ n: 1, drafts: 1, settledMicroUsd: 3 * TINY_COST })
    period = storedJson(w, 'period:' + ADV1.sub)
    expect(period.drafts).toBe(1)
    expect(period.papers.review).toEqual({ calls: 1, microUsd: TINY_COST, drafts: 0 })
    const throttle = storedJson<{ dayDrafts: number; dayDraftIds: string[]; dayMicroUsd: number }>(w, 'throttle:' + ADV1.sub)
    expect(throttle.dayDrafts).toBe(1)
    expect(throttle.dayDraftIds).toEqual([matter(1)])
    expect(throttle.dayMicroUsd).toBe(3 * TINY_COST)
    expect(storedJson<unknown>(w, 'paperCost:' + ADV1.sub + ':' + docOf(1))).toMatchObject({ settledMicroUsd: TINY_COST })

    // Dictation: no dollars and no drafts. Its own dictation keys and the days-used marker (the admin's Days
    // column) may change; every money, usage and draft counter stays exactly as it was.
    const before = new Map(w.data)
    const isMoneyOrDraft = (key: string): boolean => [
      'usage:', 'spend:', 'spendBy:', 'spendSplit:', 'period:', 'periodHist:', 'throttle:', 'paperCost:', 'advPlan:',
      'limitHits:',
    ].some((prefix) => key.startsWith(prefix))
    const dictateRes = await handleRequest(jsonReq('/v1/dictate', 'POST', advToken(), {
      audio: AUDIO, mime: 'audio/webm', language: 'en', durationMs: 1_500,
    }), env, w.deps)
    expect(dictateRes.status).toBe(200)
    for (const [key, value] of w.data) {
      if (!isMoneyOrDraft(key)) continue
      expect(value, 'key ' + key + ' unchanged by dictation').toBe(before.get(key))
    }
    for (const key of before.keys()) {
      if (!isMoneyOrDraft(key)) continue
      expect(w.data.has(key), 'key ' + key + ' still there').toBe(true)
    }
    expect([...w.data.keys()].some((key) => key.startsWith('dictation:'))).toBe(true)
    const afterDictation = await allowanceOf(w, env)
    expect(afterDictation.period).toMatchObject({ n: 1, drafts: 1, settledMicroUsd: 3 * TINY_COST })
  })

  it('8. Request more: noted once, shown in more-requests, gone after a renewal; the sixth in a day refused', async () => {
    setClock(NOW0)
    const w = makeWorld({ ...TINY })
    const env = w.env
    expect((await draft(w, env, matter(1), 'more-draft')).status).toBe(200)

    const ask = (body: unknown): Promise<Response> =>
      handleRequest(jsonReq('/v1/me/request-more', 'POST', advToken(), body), env, w.deps)
    const rowsOf = async (): Promise<MoreRequestsResponse['rows']> => {
      const res = await adminCall(w, 'more-requests', {})
      expect(res.status).toBe(200)
      return ((await res.json()) as MoreRequestsResponse).rows
    }

    const first = await ask({ limit: 'period_dollars', note: 'Please renew my period.' })
    expect(first.status).toBe(200)
    expect(await first.json()).toEqual({ state: 'open', askedMs: NOW0 })
    // A second request the same day: one stored request (noted once), the first askedMs kept.
    setClock(NOW0 + 30_000)
    const second = await ask({ limit: 'period_drafts', note: 'A second note.' })
    expect(second.status).toBe(200)
    expect(await second.json()).toEqual({ state: 'open', askedMs: NOW0 })
    expect(await rowsOf()).toEqual([
      { email: ADV1.email, askedMs: NOW0, limit: 'period_drafts', note: 'A second note.' },
    ])

    // The renewal closes it: more-requests is empty and the stored request is done.
    const renewed = await renew(w, ADV1.email, 1)
    expect(renewed.status).toBe(200)
    expect(await rowsOf()).toEqual([])
    expect(storedJson<{ state: string }>(w, 'moreReq:' + ADV1.sub).state).toBe('done')

    // Five asks an India day pass (two above are two of the five); the sixth is refused rate_limited.
    for (let i = 3; i <= 5; i += 1) {
      setClock(NOW0 + i * 60_000)
      const res = await ask({ limit: null, note: 'ask number ' + String(i) })
      expect(res.status, 'ask ' + String(i)).toBe(200)
    }
    setClock(NOW0 + 6 * 60_000)
    const sixth = await ask({ limit: null, note: 'ask number 6' })
    expect(sixth.status).toBe(429)
    expect(((await sixth.json()) as { error: { code: string } }).error.code).toBe('rate_limited')
    expect(storedJson<{ note: string }>(w, 'moreReq:' + ADV1.sub).note).toBe('ask number 5')
    expect(storedJson<{ n: number }>(w, 'moreReqDay:' + ADV1.sub).n).toBe(5)
  })

  it('9. the rule switched from off to on in the middle of a period, and back to off', async () => {
    setClock(NOW0)
    const R = await probeReserve(TINY)
    const limitsBase: Record<string, unknown> = {
      rule: 'off', microUsd: R + TINY_COST - 1, drafts: 2, days: 30, autoRenew: false,
      perDocumentMicroUsd: 50_000_000, perHourMicroUsd: 50_000_000, perDayMicroUsd: 50_000_000, draftsPerDay: 50,
    }
    const w = makeWorld({ ...TINY, draftPeriod: limitsBase })
    const envOff = w.withLimits(limitsBase)
    const envOn = w.withLimits({ ...limitsBase, rule: 'on' })

    // Rule off: the first draft starts a counted window (enforced false).
    expect((await draft(w, envOff, matter(1), 'sw-1')).status).toBe(200)
    const p1 = await allowanceOf(w, envOff)
    expect(p1.period).toMatchObject({ n: 1, enforced: false, startMs: NOW0, drafts: 1, spentMicroUsd: TINY_COST })
    expect(p1.stops).toEqual([])

    // Rule on in the middle of that period: the counted window closes as 'switch'; a new enforced period starts with
    // max(plan.drafts 2, effective draftsPerMonth 4 - drafted 1) = 3 drafts.
    setClock(NOW0 + HOUR_MS)
    expect((await draft(w, envOn, matter(2), 'sw-2')).status).toBe(200)
    const hist = await historyOf(w)
    expect(hist).toHaveLength(1)
    expect(hist[0]).toMatchObject({ n: 1, enforced: false, endedBy: 'switch' })
    const p2 = await allowanceOf(w, envOn)
    expect(p2.period).toMatchObject({ n: 2, enforced: true, startMs: NOW0 + HOUR_MS, drafts: 1,
      spentMicroUsd: TINY_COST })
    expect(p2.period?.plan.drafts).toBe(3)
    expect(p2.period?.plan.microUsd).toBe(R + TINY_COST - 1)

    // Under the rule the next draft would be refused: used 12 + reserve R is above R + 12 - 1.
    await expectLimit(await draft(w, envOn, matter(3), 'sw-3'), 'period_dollars', null)

    // Rule back off: the same draft goes on; the would-be stop is counted dry only.
    expect((await draft(w, envOff, matter(3), 'sw-3b')).status).toBe(200)
    const hits = storedJson<Record<string, { dry: boolean }>>(w, 'limitHits:' + ADV1.sub)
    expect(hits.period_dollars?.dry).toBe(true)
    const p3 = await allowanceOf(w, envOff)
    expect(p3.stops).toEqual([])
    expect(p3.pct).toBe(0)
  })
})
