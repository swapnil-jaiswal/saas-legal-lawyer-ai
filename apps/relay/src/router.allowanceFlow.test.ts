// PLAN3 E-FLOW: one advocate's whole drafting life through the REAL router (handleRequest), the REAL Durable
// Object queue (UsageLedgerDO behind an in-memory namespace) and a made-up model upstream that counts every paid
// call. Involved rates 2/10 micro-USD per token; invented ids and amounts only.
//
// Life under draftPeriod.rule 'on' with small limits: first draft starts period 1; the document cap stops a second
// call on the same matter while another matter goes on; the hour cap stops and frees itself after its time; the day
// cap and drafts per day; the period's money used up (429 limit_reached period_dollars, no time); Request more; the
// admin sees it in more-requests and renews (the request closes); drafting goes on in period 2 with period 1 in
// history; the admin sets the advocate's own caps; removal and adding again; auto-renew on. Then the switch-over
// from rule 'off' with an old month's figures, and rule back to 'off': nothing is refused. Then fifty calls at once
// with room for three. After every step the admin spend answer and /v1/me carry exactly what was charged.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { AdminSpendResponse } from '@arzi/core/period'
import type { MeResponse } from '@arzi/core/api'
import type { Limits } from '@arzi/core/types'
import type { Env } from './env'
import type { ModelConfig, RouterDeps, UsageLedger } from './signatures'
import { LEDGER_OBJECT_NAME, UsageLedgerDO, createDoLedger } from './ledgerDo'
import { createKvAllowList } from './allowList'
import { issueAdminNonce } from './admin/adminNonce'
import { handleRequest } from './router'

const BASE = 'https://relay.example'
const ORIGIN = 'https://app.example'
const EMAIL = 'advocate@example.com'
const SUB = 'sub-0001'
const ADMIN_EMAIL = 'admin' + '@' + 'example.com'
const ADMIN_SUB = 'admin-sub-1'
const CLIENT_ID = 'client-1.apps.example'
const ADMIN_CLIENT_ID = 'admin-client-1.apps.example'
const NONCE_KEY = 'fake-secret-1'
const MODEL_HOST = 'api.anthropic.com'
const MODEL_KEY = 'mk-test-key'
const DAY_MS = 86_400_000
const IST_OFFSET_MS = 19_800_000 // UTC+5:30
const ID_RENEW = '0f0e0d0c-0b0a-4908-8706-050403020100'
const ID_SET = '1f0e0d0c-0b0a-4908-8706-050403020101'
const ID_REMOVE = '2f0e0d0c-0b0a-4908-8706-050403020102'
const ID_ADD = '3f0e0d0c-0b0a-4908-8706-050403020103'
const MASKED = 'PARTY_1 let the premises.'
const matter = (n: number): string => 'aaaaaaaa-0000-4000-8000-' + String(n).padStart(12, '0')
const nextIstMidnight = (ms: number): number => Math.ceil((ms + IST_OFFSET_MS) / DAY_MS) * DAY_MS - IST_OFFSET_MS

// Invented rates: 2 micro-USD per input token, 10 per output token. The fake upstream answers 10 / 5 tokens:
// every paid call costs 10 * 2 + 5 * 10 = 70 micro-USD (the reserve is much larger; see R below).
const COST = 10 * 2 + 5 * 10
const PRICES = { models: { 'model-d-test': { inputUsdPerMTok: 2, outputUsdPerMTok: 10 },
  'model-l-test': { inputUsdPerMTok: 2, outputUsdPerMTok: 10 } },
ik: { searchMicroUsd: 100, docMicroUsd: 200, fragmentMicroUsd: 300, metaMicroUsd: 400 } }
const MODEL_CONFIG: ModelConfig = {
  drafting: 'model-d-test', light: 'model-l-test', anthropicVersion: '2000-01-01', timeoutMs: 2_000,
  messagesUrl: 'https://' + MODEL_HOST + '/v1/messages', maxInputTokens: { 'model-d-test': 10_000, 'model-l-test': 10_000 },
  outputMode: 'json_schema',
}
const promptRecord = (text: string): string =>
  JSON.stringify({ version: 'v-test-1', text, tier: 'light', maxOutputTokens: 500, toolDescription: 'placeholder tool' })

const BASE_LIMITS: Limits = {
  draftsPerMonth: 3, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 100_000_000, ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
}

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

const clock = { now: Date.UTC(2030, 0, 15, 4, 0, 0) } // 09:30 IST, 5-minute aligned
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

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

function memoryKv(entries: Record<string, string>, wait = false) {
  const store = new Map<string, string>(Object.entries(entries))
  const kv = {
    async get(key: string) { if (wait) await tick(); return store.get(key) ?? null },
    async put(key: string, value: string) { if (wait) await tick(); store.set(key, value) },
    async delete(key: string) { if (wait) await tick(); store.delete(key) },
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
  ns: DurableObjectNamespace
  prompts: KVNamespace
  data: Map<string, string>
  paid: () => number
  charged: () => number
  /** The reserve of the last (or any) model claim, read out of the DO's stored reservation while it is open. */
  reserve: () => number | null
  withLimits: (draftPeriod: Record<string, unknown> | null) => Env
}

function makeWorld(draftPeriod: Record<string, unknown> | null = null, wait = false): World {
  const data = new Map<string, string>()
  const instance = new UsageLedgerDO(fakeState(data), {})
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
  const kv = memoryKv({
    ['admin:' + ADMIN_EMAIL]: JSON.stringify({ sub: ADMIN_SUB }),
    ['allow:' + EMAIL]: 'approved',
    ['bind:' + EMAIL]: JSON.stringify({ sub: SUB }),
  })
  const prompts = memoryKv({
    'prompt:system.common': promptRecord('COMMON-PLACEHOLDER'),
    'prompt:extract': promptRecord('EXTRACT-PLACEHOLDER'),
  })
  const limitsJson = (dp: Record<string, unknown> | null): string =>
    JSON.stringify({ ...BASE_LIMITS, ...(dp === null ? {} : { draftPeriod: dp }) })
  let paidCalls = 0
  let chargedMicro = 0
  let reserveMicro: number | null = null
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), {
    status, headers: { 'content-type': 'application/json' } })
  const fakeFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const req = input instanceof Request ? input : new Request(input, init)
    const url = new URL(req.url)
    await req.text()
    if (url.host !== MODEL_HOST) throw new Error('unexpected host in test')
    paidCalls += 1
    // The reservation is open while the upstream is called: read its micro-USD for the cap arithmetic.
    for (const [k, v] of data) {
      if (k.startsWith('reservation:')) {
        const rec = JSON.parse(v) as { microUsd?: number }
        if (typeof rec.microUsd === 'number') reserveMicro = rec.microUsd
      }
    }
    chargedMicro += COST
    return json(200, { type: 'message', role: 'assistant', stop_reason: 'end_turn',
      content: [{ type: 'text', text: JSON.stringify({ facts: [] }) }], usage: { input_tokens: 10, output_tokens: 5 } })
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
  } as unknown as Env)
  const env = envBase(draftPeriod)
  const ledger: UsageLedger = createDoLedger(ns)
  const deps: RouterDeps = {
    verify,
    fetchJwks: async () => [],
    allowList: createKvAllowList(env.ARZI_KV),
    ledger,
    now: () => new Date(clock.now),
  }
  return {
    env, deps, ns, prompts: prompts.kv, data,
    paid: () => paidCalls, charged: () => chargedMicro, reserve: () => reserveMicro,
    withLimits: (dp) => envBase(dp),
  }
}

const advToken = (): string => b64urlJson({ alg: 'RS256', kid: 'k1' }) + '.' +
  b64urlJson({ sub: SUB, email: EMAIL, email_verified: true, exp: Date.UTC(2099, 0, 1) / 1000 }) + '.sig'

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

const modelReq = (w: World, matterId: string, requestId: string): Request =>
  jsonReq('/v1/model', 'POST', advToken(), { task: 'extract', matterId, requestId, maskedText: MASKED })

async function draft(w: World, env: Env, n: number, requestId: string): Promise<Response> {
  return handleRequest(modelReq(w, matter(n), requestId), env, w.deps)
}

async function adminCall(w: World, path: string, body: unknown): Promise<Response> {
  return handleRequest(jsonReq('/v1/admin/' + path, 'POST', await adminToken(), body), w.env, w.deps)
}

async function meCall(w: World, env: Env = w.env): Promise<Response> {
  return handleRequest(jsonReq('/v1/me', 'GET', advToken()), env, w.deps)
}

/** The limit_reached body: 429, error.code limit_reached, plus the limit and its untilMs at the top level. */
async function expectLimit(res: Response, limit: string, untilMs: number | null | undefined): Promise<void> {
  expect(res.status).toBe(429)
  const body = (await res.json()) as { error: { code: string }; limit?: string; untilMs?: number | null }
  expect(body.error.code).toBe('limit_reached')
  expect(body.limit).toBe(limit)
  if (untilMs !== undefined) expect(body.untilMs).toBe(untilMs)
}

interface Books { monthMicro: number; periodMicro?: number; periodN?: number }

/** After a step: the admin spend answer and /v1/me carry exactly the micro-USD charged, to the last unit. */
async function checkBooks(w: World, env: Env, exp: Books): Promise<void> {
  expect(w.charged(), 'the fake upstream charged what the test expects').toBe(exp.monthMicro)
  const res = await adminCall(w, 'spend', {})
  expect(res.status).toBe(200)
  const spend = (await res.json()) as AdminSpendResponse
  const mine = spend.byAdvocate.find((a) => a.email === EMAIL)
  expect(mine?.microUsd ?? 0, 'admin spend byAdvocate microUsd').toBe(exp.monthMicro)
  expect(spend.byPaper.reduce((n, p) => n + p.microUsd, 0), 'admin spend byPaper sum').toBe(exp.monthMicro)
  expect(spend.days.reduce((n, d) => n + d.microUsd, 0), 'admin spend days sum').toBe(exp.monthMicro)
  const line = spend.periods.find((p) => p.email === EMAIL)
  if (exp.periodMicro !== undefined) {
    expect(line?.period?.spentMicroUsd ?? 0, 'admin spend period spentMicroUsd').toBe(exp.periodMicro)
  }
  if (exp.periodN !== undefined) expect(line?.period?.n ?? null, 'admin spend period n').toBe(exp.periodN)
  const meRes = await meCall(w, env)
  expect(meRes.status).toBe(200)
  const me = (await meRes.json()) as MeResponse
  expect(me.allowance, '/v1/me allowance present while draftPeriod is set').toBeDefined()
  const allowance = me.allowance
  if (allowance === undefined) return
  if (exp.periodMicro !== undefined) {
    expect(allowance.period?.spentMicroUsd ?? 0, '/v1/me allowance period spentMicroUsd').toBe(exp.periodMicro)
    expect(allowance.period?.settledMicroUsd ?? 0, '/v1/me allowance period settledMicroUsd').toBe(exp.periodMicro)
  }
  if (exp.periodN !== undefined) expect(allowance.period?.n ?? null, '/v1/me allowance period n').toBe(exp.periodN)
}

/** One probe call on a throwaway world to learn R, the reserve of one measured extract call. */
async function probeReserve(): Promise<number> {
  const w = makeWorld({ rule: 'on', microUsd: 50_000_000, drafts: 10, days: 30, autoRenew: false,
    perDocumentMicroUsd: 50_000_000, perHourMicroUsd: 50_000_000, perDayMicroUsd: 50_000_000, draftsPerDay: 10 })
  setClock(Date.UTC(2030, 0, 15, 4, 0, 0))
  const res = await draft(w, w.env, 1, 'probe-1')
  expect(res.status).toBe(200)
  const r = w.reserve()
  expect(r, 'a reservation microUsd is readable while the upstream is called').not.toBeNull()
  return r as number
}

const NOW0 = Date.UTC(2030, 0, 15, 4, 0, 0)
/** The shared clock: deps.now, and Date.now (the DO client stamps its ops from it), both follow clock.now. */
const setClock = (ms: number): void => {
  clock.now = ms
  vi.spyOn(Date, 'now').mockImplementation(() => clock.now)
}
beforeAll(() => { setClock(NOW0) })
afterEach(() => {
  clock.now = NOW0
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('one advocate whole life under draftPeriod.rule on, through the real router and Durable Object', () => {
  it('periods, every cap, Request more, renewal, own caps, removal and re-add, auto-renew; books exact at each step', async () => {
    const R = await probeReserve()
    const A = COST
    expect(R).toBeGreaterThan(A * 5) // the measured reserve is far above the actual: the caps below lean on it
    // Small limits in units of R and A. Reserve R+A lets a matter take two calls and refuses the third; the hour
    // cap R+A lets two settled calls in a rolling hour and refuses the third; the day cap R+3A lets three calls;
    // the period cap R+8A-1 lets eight calls, the ninth is period_dollars.
    const PLAN = {
      rule: 'on', microUsd: R + 8 * A - 1, drafts: 10, days: 30, autoRenew: false,
      perDocumentMicroUsd: R + A, perHourMicroUsd: R + A, perDayMicroUsd: R + 3 * A, draftsPerDay: 3,
    }
    const w = makeWorld(PLAN)
    const env = w.env

    // 1. First draft starts period 1.
    setClock(NOW0)
    expect((await draft(w, env, 1, 'req-1')).status).toBe(200)
    await checkBooks(w, env, { monthMicro: A, periodMicro: A, periodN: 1 })
    const p1 = (await (await meCall(w)).json()) as MeResponse
    expect(p1.allowance?.period?.n).toBe(1)
    expect(p1.allowance?.period?.enforced).toBe(true)
    expect(p1.allowance?.period?.startMs).toBe(NOW0)

    // 2. The document cap stops a second, longer call on the same matter; another matter goes on.
    setClock(NOW0)
    const longer = handleRequest(jsonReq('/v1/model', 'POST', advToken(),
      { task: 'extract', matterId: matter(1), requestId: 'req-2', maskedText: MASKED + 'x' }), env, w.deps)
    await expectLimit(await longer, 'paper_dollars', null)
    expect((await draft(w, env, 2, 'req-3')).status).toBe(200)
    await checkBooks(w, env, { monthMicro: 2 * A, periodMicro: 2 * A, periodN: 1 })

    // 3. The hour cap stops the third call of the hour, exact to the slot; moving the clock frees it.
    await expectLimit(await draft(w, env, 3, 'req-4'), 'hour_dollars', NOW0 + 3_600_000)
    setClock(NOW0 + 3_600_000)
    expect((await draft(w, env, 3, 'req-5')).status).toBe(200)
    await checkBooks(w, env, { monthMicro: 3 * A, periodMicro: 3 * A, periodN: 1 })

    // 4. Drafts per day: three new matters in this IST day, the fourth is day_drafts until next IST midnight.
    await expectLimit(await draft(w, env, 4, 'req-6'), 'day_drafts', nextIstMidnight(clock.now))

    // 5. The day cap: the next IST day starts at zero; two calls on one matter and two on another fit, the fifth is
    // day_dollars (the two-call document room is the plan's R+A; calls are spaced so the rolling hour is empty).
    const day2 = nextIstMidnight(clock.now)
    setClock(day2)
    expect((await draft(w, env, 4, 'req-7')).status).toBe(200)
    expect((await draft(w, env, 4, 'req-8')).status).toBe(200)
    setClock(day2 + 7_200_000)
    expect((await draft(w, env, 5, 'req-9')).status).toBe(200)
    expect((await draft(w, env, 5, 'req-10')).status).toBe(200)
    setClock(day2 + 14_400_000)
    await expectLimit(await draft(w, env, 6, 'req-11'), 'day_dollars', nextIstMidnight(clock.now))
    await checkBooks(w, env, { monthMicro: 7 * A, periodMicro: 7 * A, periodN: 1 })

    // 6. The period's money is used up: the eighth call passes, the ninth is period_dollars with no time.
    setClock(nextIstMidnight(clock.now))
    expect((await draft(w, env, 6, 'req-12')).status).toBe(200)
    await checkBooks(w, env, { monthMicro: 8 * A, periodMicro: 8 * A, periodN: 1 })
    await expectLimit(await draft(w, env, 7, 'req-13'), 'period_dollars', null)
    expect(w.paid()).toBe(8)

    // 7. Request more; the admin sees it in more-requests and renews; the request closes in the same act.
    const asked = await handleRequest(jsonReq('/v1/me/request-more', 'POST', advToken(),
      { limit: 'period_dollars', note: 'Please renew my period.' }), env, w.deps)
    expect(asked.status).toBe(200)
    expect(await asked.json()).toEqual({ state: 'open', askedMs: clock.now })
    const open = await adminCall(w, 'more-requests', {})
    expect(open.status).toBe(200)
    const rows = ((await open.json()) as { rows: Array<{ email: string; askedMs: number; limit: string | null; note: string }> }).rows
    expect(rows).toEqual([{ email: EMAIL, askedMs: clock.now, limit: 'period_dollars', note: 'Please renew my period.' }])
    const renewed = await adminCall(w, 'renew-period', { idempotencyId: ID_RENEW, email: EMAIL, seenN: 1 })
    expect(renewed.status).toBe(200)
    expect(((await renewed.json()) as { result: string }).result).toBe('applied')
    const closed = await adminCall(w, 'more-requests', {})
    expect(closed.status).toBe(200)
    expect(await closed.json()).toEqual({ rows: [] })

    // History has period 1; drafting goes on in period 2.
    const hist = await adminCall(w, 'period-history', { email: EMAIL })
    expect(hist.status).toBe(200)
    const periods = ((await hist.json()) as { periods: Array<{ n: number; endedBy: string | null }> }).periods
    expect(periods).toHaveLength(1)
    expect(periods[0]).toMatchObject({ n: 1, endedBy: 'renewed' })
    expect((await draft(w, env, 7, 'req-14')).status).toBe(200)
    await checkBooks(w, env, { monthMicro: 9 * A, periodMicro: A, periodN: 2 })

    // 8. The admin sets the advocate's own caps: one draft a period, auto-renew on, wide windows.
    const own = {
      drafts: 1, autoRenew: true, microUsd: R * 100, days: 30,
      perDocumentMicroUsd: 50_000_000, perHourMicroUsd: 50_000_000, perDayMicroUsd: 50_000_000, draftsPerDay: 10,
    }
    const setRes = await adminCall(w, 'set-advocate-plan', { idempotencyId: ID_SET, email: EMAIL, change: own })
    expect(setRes.status).toBe(200)
    expect(((await setRes.json()) as { result: string }).result).toBe('applied')

    // 9. Removal and adding again: the removed period goes to history as 'removed', the own caps stay.
    expect((await adminCall(w, 'allow-remove', { idempotencyId: ID_REMOVE, email: EMAIL })).status).toBe(200)
    const gone = await draft(w, env, 8, 'req-15')
    expect(gone.status).not.toBe(200)
    expect(w.paid()).toBe(9)
    expect((await adminCall(w, 'allow-add', { idempotencyId: ID_ADD, email: EMAIL })).status).toBe(200)
    expect((await draft(w, env, 8, 'req-16')).status).toBe(200)
    await checkBooks(w, env, { monthMicro: 10 * A, periodMicro: A, periodN: 3 })
    const hist2 = await adminCall(w, 'period-history', { email: EMAIL })
    const periods2 = ((await hist2.json()) as { periods: Array<{ n: number; endedBy: string | null }> }).periods
    expect(periods2.some((p) => p.endedBy === 'removed')).toBe(true)
    const me3 = (await (await meCall(w)).json()) as MeResponse
    expect(me3.allowance?.period?.plan.drafts).toBe(1) // the admin's own value survived the remove and re-add

    // 10. Auto-renew on: the next new matter finds period 3 ended by drafts and starts period 4 in the same step.
    const auto = await draft(w, env, 9, 'req-17')
    expect(auto.status).toBe(200)
    await checkBooks(w, env, { monthMicro: 11 * A, periodMicro: A, periodN: 4 })
    const hist3 = await adminCall(w, 'period-history', { email: EMAIL })
    const periods3 = ((await hist3.json()) as { periods: Array<{ n: number; endedBy: string | null }> }).periods
    expect(periods3.some((p) => p.n === 3 && p.endedBy === 'drafts')).toBe(true)
    // PeriodView carries no renewedBy; the stored history record does.
    const stored3 = JSON.parse(w.data.get('periodHist:' + SUB + ':3') ?? '{}') as { renewedBy?: string | null }
    expect(stored3.renewedBy).toBe('auto')
  })

  it('switch-over from rule off with an old month figures, then rule back to off: nothing is refused', async () => {
    const R = await probeReserve()
    const A = COST
    const OFF = { ...BASE_LIMITS.draftPeriod, rule: 'off', microUsd: R + A - 1, drafts: 1, days: 30, autoRenew: false,
      perDocumentMicroUsd: 50_000_000, perHourMicroUsd: 50_000_000, perDayMicroUsd: 50_000_000, draftsPerDay: 10 } as Record<string, unknown>
    const limitsOff = { ...OFF, rule: 'off' }
    const w = makeWorld(limitsOff)
    const envOff = w.env
    const ON = { ...OFF, rule: 'on' }

    // Old month (December 2030): a counted window under rule off, spend in December.
    setClock(Date.UTC(2030, 11, 20, 4, 0, 0))
    expect((await draft(w, envOff, 1, 'off-1')).status).toBe(200)
    const decMonth = await adminCall(w, 'spend', {})
    expect(decMonth.status).toBe(200)
    expect(((await decMonth.json()) as AdminSpendResponse).byAdvocate.find((a) => a.email === EMAIL)?.microUsd).toBe(A)

    // New month (January 2030 is before December in this clock; use February): one more call under rule off.
    setClock(Date.UTC(2031, 0, 15, 4, 0, 0))
    expect((await draft(w, envOff, 2, 'off-2')).status).toBe(200)

    // Rule on: the first claim closes the counted window (endedBy switch) and starts an enforced period whose
    // drafts are max(plan.drafts, effective draftsPerMonth - drafted this month) = max(1, 4 - 1) = 3.
    setClock(Date.UTC(2031, 0, 15, 5, 0, 0))
    const envOn = w.withLimits(ON)
    expect((await draft(w, envOn, 3, 'sw-1')).status).toBe(200)
    const hist = await adminCall(w, 'period-history', { email: EMAIL })
    const hb = (await hist.json()) as { periods: Array<{ n: number; endedBy: string | null }> }
    expect(hb.periods.some((p) => p.endedBy === 'switch')).toBe(true)
    const me = (await (await meCall(w, envOn)).json()) as MeResponse
    expect(me.allowance?.period?.enforced).toBe(true)
    expect(me.allowance?.period?.plan.drafts).toBe(2)

    // The next claim would meet period_dollars under the rule on.
    await expectLimit(await draft(w, envOn, 4, 'on-2'), 'period_dollars', null)
    expect(w.paid()).toBe(3)

    // Rule back to off: the same call is not refused; the would-be stop is counted dry only.
    const backOff = await draft(w, envOff, 4, 'off-3')
    expect(backOff.status).toBe(200)
    expect(w.paid()).toBe(4)
    const hits = JSON.parse(w.data.get('limitHits:' + SUB) ?? '{}') as Record<string, { dry: boolean }>
    expect(hits.period_dollars?.dry).toBe(true)
  })

  it('fifty calls at once with room for three: exactly three pass, books agree to the micro-dollar', async () => {
    const R = await probeReserve()
    const A = COST
    const PLAN = {
      rule: 'on', microUsd: R * 100, drafts: 3, days: 30, autoRenew: false,
      perDocumentMicroUsd: R * 100, perHourMicroUsd: R * 100, perDayMicroUsd: R * 100, draftsPerDay: 50,
    }
    const w = makeWorld(PLAN, true)
    setClock(NOW0)
    const responses = await Promise.all(Array.from({ length: 50 }, (_, i) => draft(w, w.env, 100 + i, 'burst-' + String(i))))
    expect(responses.filter((r) => r.status === 200)).toHaveLength(3)
    const refused = responses.filter((r) => r.status !== 200)
    expect(refused).toHaveLength(47)
    for (const res of refused) await expectLimit(res, 'period_drafts', null)
    expect(w.paid()).toBe(3)
    expect(w.charged()).toBe(3 * A)
    await checkBooks(w, w.env, { monthMicro: 3 * A, periodMicro: 3 * A, periodN: 1 })
  })
})

