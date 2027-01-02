// PLAN3 3c: POST /v1/reading/estimate through the real router and the real Durable Object queue.
// It signs in like the reading route, makes no claim, calls no model and writes no key; left is the smallest room
// of the allowance, the India day and a new document's whole cap, null when the rule is off or no dollar limit
// applies (rule off answers null whatever is stored). Invented rates, pages and numbers only.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { parseLimits } from '@arzi/core/quota'
import { indiaDay } from '@arzi/core/indiaTime'
import { estimateReading } from '@arzi/core/readingEstimate'
import { utf8Bytes } from '@arzi/core/reserve'
import type { Limits, Prices } from '@arzi/core/types'
import type { Env } from '../env'
import type { ModelConfig, RouterDeps } from '../signatures'
import { UsageLedgerDO, createDoLedger } from '../ledgerDo'
import { periodKey, periodOnClaim } from '../ledgerPeriod'
import { advPlanKey } from '../ledgerAdvPlan'
import { throttleKey } from '../ledgerCaps'
import { readingTool } from '../upstream/readingSchema'
import { handleRequest } from '../router'

const BASE = 'https://relay.example'
const ORIGIN = 'https://app.example'
const EMAIL = 'advocate@example.com'
const ACCOUNT = 'sub-4242'
const TOKEN = 'tok-test'
const MATTER = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const NOW_MS = Date.UTC(2030, 0, 15, 12, 0, 0)
const NOW = new Date(NOW_MS)
const DAY = indiaDay(NOW_MS)

// Invented rates: 2 and 10 dollars for a million tokens.
const PRICES: Prices = {
  models: { 'model-d-test': { inputUsdPerMTok: 2, outputUsdPerMTok: 10 },
    'model-l-test': { inputUsdPerMTok: 2, outputUsdPerMTok: 10 } },
  ik: { searchMicroUsd: 1, docMicroUsd: 1, fragmentMicroUsd: 1, metaMicroUsd: 1 },
}
const MODEL_CONFIG: ModelConfig = {
  drafting: 'model-d-test', light: 'model-l-test', anthropicVersion: '2000-01-01', timeoutMs: 5000,
  messagesUrl: 'https://api.anthropic.com/v1/messages',
  maxInputTokens: { 'model-d-test': 100_000, 'model-l-test': 100_000 }, outputMode: 'json_schema',
}
const baseLimits: Limits = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 150, followUpsPerDocument: 15,
  followUpWarnRemaining: 3, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 0,
}
const DRAFT_PERIOD = {
  microUsd: 5_000_000, drafts: 100, days: 30, perDocumentMicroUsd: 3_000_000,
  perHourMicroUsd: 2_000_000, perDayMicroUsd: 6_000_000, draftsPerDay: 10, autoRenew: false,
}
const limitsJson = (rule: 'on' | 'off', overrides: Record<string, unknown> = {}): string =>
  JSON.stringify({ ...baseLimits, draftPeriod: { rule, ...DRAFT_PERIOD, ...overrides } })

const promptRecord = (text: string, tier: 'drafting' | 'light' = 'light') =>
  JSON.stringify({ version: 'v-test-1', text, tier, maxOutputTokens: 800, toolDescription: 'placeholder tool' })

function fakeKv(initial: Record<string, string>) {
  const data = new Map(Object.entries(initial))
  return {
    async get(key: string) { return data.get(key) ?? null },
    async put() { return undefined },
    async delete() { return true },
  }
}

/** A Durable Object namespace over the real UsageLedgerDO, recording ops and every write. */
function fakeLedgerNs() {
  const data = new Map<string, string>()
  const ops: string[] = []
  const writes: string[] = []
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
      writes.push('put')
      if (typeof key === 'string') data.set(key, JSON.stringify(value))
      else for (const [k, v] of Object.entries(key)) data.set(k, JSON.stringify(v))
    },
    async delete(key: string | string[]) {
      writes.push('delete')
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
        ops.push((JSON.parse(text) as { op: string }).op)
        instance ??= new UsageLedgerDO(state, {})
        return instance.fetch(new Request(req.url, { method: 'POST', headers: req.headers, body: text }))
      },
    }),
  }
  return { ns: ns as unknown as DurableObjectNamespace, data, ops, writes }
}

function setup(o: { rule?: 'on' | 'off'; overrides?: Record<string, unknown>; prompts?: Record<string, string>;
  modelsCeiling?: number } = {}) {
  const ledger = fakeLedgerNs()
  const rule = o.rule ?? 'on'
  const limitsText = limitsJson(rule, o.overrides)
  const promptKv = fakeKv(o.prompts ?? {
    'prompt:system.common': promptRecord('COMMON'),
    'prompt:reading.summary': promptRecord('SUMMARY'),
    'prompt:reading.review': promptRecord('REVIEW'),
  })
  const env: Env = {
    ARZI_KV: {} as KVNamespace,
    ARZI_PROMPTS: promptKv as unknown as KVNamespace,
    USAGE_LEDGER: ledger.ns,
    GOOGLE_CLIENT_ID: 'client-test.apps.example',
    ALLOWED_ORIGINS: ORIGIN,
    LIMITS_JSON: limitsText,
    RELEASE_VERSION: 't',
    ANTHROPIC_API_KEY: 'k-test',
    PRICES_JSON: JSON.stringify(PRICES),
    MODEL_CONFIG_JSON: JSON.stringify(MODEL_CONFIG),
    // The second configuration path: MODELS_JSON chooses the use's model and ceiling; the same invented rates apply.
    ...(o.modelsCeiling === undefined ? {} : { MODELS_JSON: JSON.stringify({
      timeoutMs: 5000,
      anthropic: { version: '2000-01-01', outputMode: 'json_schema' },
      drafting: { provider: 'anthropic', model: 'model-l-test', maxInputTokens: o.modelsCeiling, thinking: false },
      light: { provider: 'anthropic', model: 'model-l-test', maxInputTokens: o.modelsCeiling, thinking: false },
    }) }),
  } as unknown as Env
  const deps: RouterDeps = {
    verify: async (token) => token === TOKEN
      ? { ok: true, identity: { email: EMAIL, sub: ACCOUNT } }
      : { ok: false, reason: 'missing' },
    fetchJwks: async () => [],
    allowList: { isAllowed: async () => true },
    ledger: createDoLedger(ledger.ns),
    now: () => NOW,
  }
  const parsedLimits = parseLimits(limitsText)
  const seedPeriod = (reservedMicroUsd: number, settledMicroUsd: number): void => {
    const claimed = periodOnClaim(new Map(), ACCOUNT, { matterId: MATTER, paper: 'summary', max: 0 },
      parsedLimits, NOW_MS)
    const record = claimed.writes.get(periodKey(ACCOUNT)) as Record<string, unknown>
    ledger.data.set(periodKey(ACCOUNT), JSON.stringify({ ...record, reservedMicroUsd, settledMicroUsd }))
  }
  const seedThrottle = (dayMicroUsd: number): void => {
    ledger.data.set(throttleKey(ACCOUNT), JSON.stringify({
      day: DAY, dayMicroUsd, dayDrafts: 0, dayDraftIds: [], slots: [],
    }))
  }
  const seedPlan = (own: Record<string, unknown>): void => {
    ledger.data.set(advPlanKey(ACCOUNT), JSON.stringify({ v: 1, ...own }))
  }
  const request = (body: unknown, opts: { method?: string; path?: string; token?: string | null; origin?: string | null;
    raw?: string } = {}): Request => {
    const headers: Record<string, string> = {}
    const origin = opts.origin === undefined ? ORIGIN : opts.origin
    if (origin !== null) headers.Origin = origin
    const token = opts.token === undefined ? TOKEN : opts.token
    if (token !== null) headers.Authorization = 'Bearer ' + token
    const method = opts.method ?? 'POST'
    const text = opts.raw ?? (method === 'GET' ? undefined : JSON.stringify(body))
    if (text !== undefined) headers['Content-Type'] = 'application/json'
    return new Request(BASE + (opts.path ?? '/v1/reading/estimate'),
      { method, headers, ...(text === undefined ? {} : { body: text }) })
  }
  const call = async (body: unknown, opts: Parameters<typeof request>[1] = {}) => {
    const res = await handleRequest(request(body, opts), env, deps)
    const text = await res.text()
    return { status: res.status, json: text === '' ? null : JSON.parse(text) as Record<string, unknown> }
  }
  return { env, deps, ledger, call, seedPeriod, seedThrottle, seedPlan }
}

const BODY = { pages: 51, purpose: 'summary' }

describe('POST /v1/reading/estimate through the router', () => {
  it('answers the estimate and the smallest room, with no claim, no model call and no key write', async () => {
    const s = setup()
    s.seedPeriod(1_000_000, 2_000_000) // 3.00 used of 5.00 -> 2.00 left of the allowance (the smallest)
    s.seedThrottle(1_000_000) // 5.00 left of the day
    const before = new Map(s.ledger.data)
    const r = await s.call(BODY)
    expect(r.status).toBe(200)
    const body = r.json as { aboutMicroUsd: number; leftMicroUsd: number | null }
    expect(Object.keys(body).sort()).toEqual(['aboutMicroUsd', 'leftMicroUsd'])
    expect(Number.isSafeInteger(body.aboutMicroUsd)).toBe(true)
    expect(body.aboutMicroUsd).toBeGreaterThan(0)
    expect(body.leftMicroUsd).toBe(2_000_000)
    // No key changed, no model call, and the ledger saw only the usage read and the read-only estimate op.
    expect([...s.ledger.data.entries()]).toEqual([...before.entries()])
    expect(s.ledger.writes).toEqual([])
    expect(s.ledger.ops).toEqual(['getUsage', 'getModelsRecord', 'reading-estimate'])
    expect(s.ledger.ops.some((op) => /claim|settle|release/.test(op))).toBe(false)
  })

  it('left is the day room when the India day is the smallest, and a new day starts at zero', async () => {
    const s = setup()
    s.seedPeriod(0, 0)
    s.seedThrottle(5_500_000) // 500_000 left of 6_000_000
    const used = await s.call(BODY)
    expect(used.status).toBe(200)
    expect(used.json?.leftMicroUsd).toBe(500_000)
    // Another day: the stored day money does not count.
    const s2 = setup()
    s2.seedPeriod(0, 0)
    s2.ledger.data.set(throttleKey(ACCOUNT), JSON.stringify({
      day: '2020-01-01', dayMicroUsd: 5_999_999, dayDrafts: 0, dayDraftIds: [], slots: [],
    }))
    const fresh = await s2.call(BODY)
    expect(fresh.status).toBe(200)
    expect(fresh.json?.leftMicroUsd).toBe(3_000_000) // the new document's whole cap is the smallest
  })

  it('left is the new document whole cap when nothing has been spent on it', async () => {
    const s = setup({ overrides: { perDocumentMicroUsd: 1_250_000 } })
    s.seedPeriod(0, 0)
    s.seedThrottle(0)
    const r = await s.call(BODY)
    expect(r.status).toBe(200)
    expect(r.json?.leftMicroUsd).toBe(1_250_000)
  })

  it('left is null when the rule is off and no period runs', async () => {
    const s = setup({ rule: 'off' })
    s.seedThrottle(1_000_000)
    const r = await s.call(BODY)
    expect(r.status).toBe(200)
    expect(r.json?.leftMicroUsd).toBeNull()
  })

  it('H2: rule off with a counted period running answers null (no fake limit in the cost notice)', async () => {
    const s = setup({ rule: 'off' })
    s.seedPeriod(1_000_000, 1_000_000)
    const r = await s.call(BODY)
    expect(r.status).toBe(200)
    expect(r.json?.leftMicroUsd).toBeNull()
  })

  it('left is null when none of the three dollar limits is set (advocate values all 0)', async () => {
    const s = setup()
    // No period yet, rule on: the plan in force has no dollar limit of these three kinds.
    s.seedPlan({ microUsd: 0, perDayMicroUsd: 0, perDocumentMicroUsd: 0 })
    const r = await s.call(BODY)
    expect(r.status).toBe(200)
    expect(r.json?.leftMicroUsd).toBeNull()
  })

  it('the route header comment states the rule-off answer the code gives (null with or without a period)', () => {
    const source = readFileSync(new URL('./readingEstimate.ts', import.meta.url), 'utf8')
    const header = source.split('\n').filter((line) => line.startsWith('//'))
      .map((line) => line.slice(2)).join(' ').replace(/\s+/g, ' ')
    expect(header).not.toContain('rule is off and no period runs')
    expect(header).toContain('null when the rule is off or no dollar limit applies')
  })

  it('a damaged period key refuses with 503 when the rule is on, never lifting a limit', async () => {
    const s = setup({ rule: 'on' })
    s.ledger.data.set(periodKey(ACCOUNT), JSON.stringify('garbage'))
    const r = await s.call(BODY)
    expect(r.status).toBe(503)
    expect((r.json as { error: { code: string } }).error.code).toBe('upstream_unavailable')
    expect(s.ledger.writes).toEqual([])
  })

  it('uses the purpose prompt and a larger document costs more', async () => {
    const s = setup()
    s.seedPeriod(0, 0)
    const small = await s.call({ pages: 51, purpose: 'summary' })
    const large = await s.call({ pages: 150, purpose: 'summary' })
    const review = await s.call({ pages: 51, purpose: 'review' })
    expect(small.status).toBe(200)
    expect(large.status).toBe(200)
    expect(review.status).toBe(200)
    expect((large.json?.aboutMicroUsd as number)).toBeGreaterThan(small.json?.aboutMicroUsd as number)
  })

  it('refuses a wrong method, a bad body, a missing token and a wrong origin', async () => {
    const s = setup()
    expect((await s.call(undefined, { method: 'GET' })).status).toBe(405)
    expect((await s.call({ pages: 0, purpose: 'summary' })).status).toBe(400)
    expect((await s.call(BODY, { raw: '{' })).status).toBe(400)
    expect((await s.call(BODY, { token: null })).status).toBe(401)
    expect((await s.call(BODY, { origin: 'https://other.example' })).status).toBe(403)
    expect((await s.call(BODY, { path: '/v1/reading/estimates' })).status).toBe(404)
  })

  it('a missing prompt is 503 not_configured and nothing is read from the ledger', async () => {
    const s = setup({ prompts: { 'prompt:system.common': promptRecord('COMMON') } })
    const r = await s.call(BODY)
    expect(r.status).toBe(503)
    expect((r.json as { error: { code: string } }).error.code).toBe('not_configured')
    expect(s.ledger.ops).not.toContain('reading-estimate')
  })
})

/** The estimate the route must give for 51 pages: per call the T1 reserve min(ceiling, system + tool + part bytes +
 *  1000) at the input rate plus the output limit at the output rate; a join call is added for the two parts. */
function expectedAbout(pages: number, ceiling: number): number {
  const pageChars = Math.ceil(400_000 / 150)
  const total = pages * pageChars
  const count = Math.max(1, Math.min(8, Math.ceil(total / 120_000)))
  const parts: Array<{ chars: number; bytes: number }> = []
  let left = total
  for (let i = 0; i < count; i += 1) {
    const chars = Math.ceil(left / (count - i))
    parts.push({ chars, bytes: chars })
    left -= chars
  }
  const system = ['COMMON', 'SUMMARY'].join('\n\n')
  const tool = readingTool('reading_summary', 'placeholder tool', { reference: false, ratio: false })
  return estimateReading({ parts, referenceBytes: 0 },
    { systemBytes: utf8Bytes(system), toolBytes: utf8Bytes(JSON.stringify(tool)), ceilingTokens: ceiling,
      maxOutputTokens: 800 },
    { inPerMillion: 2, outPerMillion: 10 }).aboutMicroUsd
}

describe('POST /v1/reading/estimate: T1 measured reserve on both configuration paths', () => {
  it('MODEL_CONFIG_JSON: the estimate is the sum of per-call measured reserves, never the whole ceiling', async () => {
    const s = setup()
    s.seedPeriod(0, 0)
    const r = await s.call(BODY)
    expect(r.status).toBe(200)
    expect(BODY.pages).toBe(51)
    // Two 68k-byte parts, ceiling 100_000: each call reserves its measured bytes (about 70k tokens), not the ceiling.
    expect(r.json?.aboutMicroUsd).toBe(expectedAbout(51, 100_000))
    expect(r.json?.aboutMicroUsd as number).toBeLessThan(2 * 100_000 * 2) // below two whole ceilings at the input rate
  })

  it('MODELS_JSON with the same ceiling answers the same measured estimate', async () => {
    const s = setup({ modelsCeiling: 100_000 })
    s.seedPeriod(0, 0)
    const r = await s.call(BODY)
    expect(r.status).toBe(200)
    expect(r.json?.aboutMicroUsd).toBe(expectedAbout(51, 100_000))
    expect(r.json?.aboutMicroUsd).toBe(expectedAbout(51, 100_000))
    expect(s.ledger.writes).toEqual([])
    expect(s.ledger.ops).toEqual(['getUsage', 'getModelsRecord', 'reading-estimate'])
  })

  it('MODELS_JSON: a small ceiling caps each call at the ceiling, never above it and never below its measured bytes', async () => {
    const s = setup({ modelsCeiling: 3_000 })
    s.seedPeriod(0, 0)
    const r = await s.call(BODY)
    expect(r.status).toBe(200)
    // Each call reserves min(3000, measured bytes + 1000): the measured sum far exceeds 3000, so the ceiling caps it.
    expect(r.json?.aboutMicroUsd).toBe(expectedAbout(51, 3_000))
    expect(r.json?.aboutMicroUsd as number).toBeLessThan(expectedAbout(51, 100_000) as number)
  })
})

describe('POST /v1/reading/estimate: M3 planned parts and total bytes', () => {
  const expectedPlanned = (count: number, totalBytes: number, ceiling: number): number => {
    const base = Math.floor(totalBytes / count)
    const extra = totalBytes % count
    const parts = Array.from({ length: count }, (_, i) => ({
      chars: base + (i < extra ? 1 : 0), bytes: base + (i < extra ? 1 : 0),
    }))
    const system = ['COMMON', 'SUMMARY'].join('\n\n')
    const tool = readingTool('reading_summary', 'placeholder tool', { reference: false, ratio: false })
    return estimateReading({ parts, referenceBytes: 0 },
      { systemBytes: utf8Bytes(system), toolBytes: utf8Bytes(JSON.stringify(tool)), ceilingTokens: ceiling,
        maxOutputTokens: 800 },
      { inPerMillion: 2, outPerMillion: 10 }).aboutMicroUsd
  }

  it('a Hindi 150-page estimate uses the planned part count and total bytes', async () => {
    const s = setup()
    s.seedPeriod(0, 0)
    const old = await s.call({ pages: 150, purpose: 'summary' })
    const planned = await s.call({ pages: 150, purpose: 'summary', plannedParts: 7, totalBytes: 1_028_000 })
    expect(old.status).toBe(200)
    expect(planned.status).toBe(200)
    expect(old.json?.aboutMicroUsd).toBe(expectedAbout(150, 100_000))
    expect(planned.json?.aboutMicroUsd).toBe(expectedPlanned(7, 1_028_000, 100_000))
    // Seven byte-sized parts at Devanagari cost about 2.5 times the four English-like parts of the old rule.
    expect(planned.json?.aboutMicroUsd as number).toBeGreaterThan((old.json?.aboutMicroUsd as number) * 2)
  })

  it('an old request without the optional fields is unchanged', async () => {
    const s = setup()
    s.seedPeriod(0, 0)
    const r = await s.call(BODY)
    expect(r.status).toBe(200)
    expect(r.json?.aboutMicroUsd).toBe(expectedAbout(51, 100_000))
  })

  it.each([
    { plannedParts: -1, totalBytes: 100 },
    { plannedParts: 9, totalBytes: 100 },
    { plannedParts: 1, totalBytes: -5 },
    { plannedParts: 1, totalBytes: 2_000_000 },
    { plannedParts: 2, totalBytes: 300_001 },
    { plannedParts: 3, totalBytes: 450_001 },
    { plannedParts: 1.5, totalBytes: 100 },
    { plannedParts: 2, totalBytes: 100.5 },
    { plannedParts: '2', totalBytes: 100 },
    { plannedParts: 2, totalBytes: '100' },
  ])('ignores a bogus planned field %j and falls back to the pages rule', async (bogus) => {
    const s = setup()
    s.seedPeriod(0, 0)
    const r = await s.call({ pages: 51, purpose: 'summary', ...bogus })
    expect(r.status).toBe(200)
    expect(r.json?.aboutMicroUsd).toBe(expectedAbout(51, 100_000))
  })

  it('ignores planned fields whose per-part bytes exceed READING_PART_MAX_BYTES, and accepts exactly the cap', async () => {
    const s = setup()
    s.seedPeriod(0, 0)
    const over = await s.call({ pages: 51, purpose: 'summary', plannedParts: 2, totalBytes: 300_001 })
    expect(over.status).toBe(200)
    expect(over.json?.aboutMicroUsd).toBe(expectedAbout(51, 100_000))
    const onCap = await s.call({ pages: 51, purpose: 'summary', plannedParts: 2, totalBytes: 300_000 })
    expect(onCap.status).toBe(200)
    expect(onCap.json?.aboutMicroUsd).toBe(expectedPlanned(2, 300_000, 100_000))
  })
})
