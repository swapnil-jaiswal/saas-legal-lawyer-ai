// Y1B BREAK: the REAL /v1/reading route, the REAL authorize and the REAL document ledger object (UsageLedgerDO over
// asynchronous storage with no input gates) with a FAKE model. Invented names, ids and page text only.
// Every case here tries to spend more than the allowances: 15 documents a month shared by summaries and reviews,
// 15 follow-ups per document, 150 pages, and a 20 dollar ceiling a month over everything.
import { describe, expect, it, vi } from 'vitest'
import { MAX_MODEL_BODY_BYTES } from '@arzi/core/api'
import { FOLLOW_UPS_USED_MESSAGE } from '@arzi/core/apiReading'
import { READING_MAX_PARTS } from '@arzi/core/reading/contract'
import type { ReadingRequest } from '@arzi/core/apiReading'
import { costMicroUsd, estimateMaxCost } from '@arzi/core/prices'
import { utf8Bytes } from '@arzi/core/reserve'
import type { Limits, Prices } from '@arzi/core/types'
import type { Env } from '../env'
import type { AnthropicCall, AnthropicOutcome, ModelConfig, PromptName, PromptRecord } from '../signatures'
import { LEDGER_OBJECT_NAME, UsageLedgerDO, createDocLedger, createDoLedger } from '../ledgerDo'
import { authorize } from '../router'
import { handleReading, type ReadingRouteDeps } from './reading'
import { readingTool } from '../upstream/readingSchema'

const ACCOUNT = 'sub-assault-1'
const OTHER = 'sub-assault-2'
const DOC = '8c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f'
const DOC2 = '16ab7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c8d'
const PAGE = 'Zorvan Quillfeather admits the notice of demand'
const KEY = ['sk', 'test', 'Mirel', '9913'].join('-')

const limits: Limits = { draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 150,
  followUpsPerDocument: 15, followUpWarnRemaining: 3, modelSpendCeilingMicroUsd: 20_000_000,
  ikSpendCapMicroUsdPerAccount: 0 }
const config: ModelConfig = { drafting: 'model-d', light: 'model-l', anthropicVersion: 'v-test', timeoutMs: 30_000,
  messagesUrl: 'https://api.anthropic.example/v1/messages', maxInputTokens: { 'model-d': 100_000, 'model-l': 50_000 },
  outputMode: 'json_schema' }
const DRAFT = { inputUsdPerMTok: 3, outputUsdPerMTok: 9 }
const prices: Prices = {
  models: { 'model-d': DRAFT, 'model-l': { inputUsdPerMTok: 1, outputUsdPerMTok: 2 } },
  ik: { searchMicroUsd: 1, docMicroUsd: 1, fragmentMicroUsd: 1, metaMicroUsd: 1 },
}
/** What the route reserves for one drafting call of the plain summary body (T1: measured bytes, not the ceiling). */
const RESERVE_INPUT = Math.min(100_000, utf8Bytes('COMMON\n\nSUM') + utf8Bytes('Page 1:\n' + PAGE)
  + utf8Bytes(JSON.stringify(readingTool('reading_summary', 'TD-SUM', { reference: false, ratio: false }))) + 1_000)
const MAX = estimateMaxCost({ maxInputTokens: RESERVE_INPUT, maxOutputTokens: 800, price: DRAFT })
/** What the fake model really used: a settled call replaces its reservation with this. */
const ACTUAL = costMicroUsd({ inputTokens: 100, outputTokens: 20 }, DRAFT)
const prompt = (text: string): PromptRecord => ({ version: 'pv-' + text, text, tier: 'drafting', maxOutputTokens: 800,
  toolDescription: 'TD-' + text })
const PROMPTS: Partial<Record<PromptName, PromptRecord>> = { 'system.common': prompt('COMMON'),
  'reading.summary': prompt('SUM'), 'reading.review': prompt('REV'), 'reading.followup': prompt('FUP'),
  'reading.join': prompt('JOIN'), 'system.language.hi': prompt('LANG') }
const success: AnthropicOutcome = { ok: true, toolInput: { points: [] }, usage: { inputTokens: 100, outputTokens: 20 },
  truncated: false }

const body = (o: Partial<ReadingRequest> = {}): ReadingRequest => ({ task: 'reading_summary', docId: DOC,
  requestId: 'r1', part: { index: 0, count: 1 }, pages: [{ ref: 'page', n: 1, text: PAGE }], ...o })
const req = (b: unknown, token = 't'): Request => new Request('https://relay.example/v1/reading', { method: 'POST',
  headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json', origin: 'https://app.example' },
  body: typeof b === 'string' ? b : JSON.stringify(b) })

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0))
function fakeState(data: Map<string, string>): DurableObjectState {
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
      const copy = (v: unknown) => JSON.parse(JSON.stringify(v)) as unknown
      if (typeof key === 'string') data.set(key, JSON.stringify(copy(value)))
      else for (const [k, v] of Object.entries(key)) data.set(k, JSON.stringify(copy(v)))
    },
    async delete(key: string | string[]) {
      await tick()
      const keys = Array.isArray(key) ? key : [key]
      let n = 0
      for (const k of keys) if (data.delete(k)) n += 1
      return Array.isArray(key) ? n : n > 0
    },
  }
  return { id: { toString: () => 'fake-id', name: LEDGER_OBJECT_NAME }, storage, waitUntil: () => undefined,
    blockConcurrencyWhile: async <T>(fn: () => Promise<T>) => fn() } as unknown as DurableObjectState
}

function fakeNamespace() {
  const storages = new Map<string, Map<string, string>>()
  const instances = new Map<string, UsageLedgerDO>()
  const instance = (name: string) => {
    let inst = instances.get(name)
    if (!inst) {
      let data = storages.get(name)
      if (!data) storages.set(name, (data = new Map()))
      inst = new UsageLedgerDO(fakeState(data), {})
      instances.set(name, inst)
    }
    return inst
  }
  const ns = {
    idFromName: (name: string) => ({ name }),
    get: (id: { name: string }) => ({ id,
      async fetch(input: RequestInfo | URL, init?: RequestInit) {
        const request = input instanceof Request ? input : new Request(input, init)
        return instance(id.name).fetch(request)
      } }),
  }
  return { ns: ns as unknown as DurableObjectNamespace, storages }
}

interface HarnessOptions {
  allowed?: boolean
  limits?: Limits
  docLedger?: DocLedgerChoice
  outcome?: AnthropicOutcome | (() => AnthropicOutcome)
}
type DocLedgerChoice = 'real' | 'missing'

function harness(o: HarnessOptions = {}) {
  const fake = fakeNamespace()
  const ledger = createDoLedger(fake.ns)
  const docLedger = o.docLedger === 'missing' ? null : createDocLedger(fake.ns)
  const effective = o.limits ?? limits
  let now = new Date('2026-12-13T10:00:00Z')
  const calls: AnthropicCall[] = []
  const held: Promise<unknown>[] = []
  const env = { ARZI_KV: {}, ARZI_PROMPTS: {}, USAGE_LEDGER: fake.ns, GOOGLE_CLIENT_ID: 'c',
    ALLOWED_ORIGINS: 'https://app.example', LIMITS_JSON: JSON.stringify(effective), RELEASE_VERSION: 't',
    ANTHROPIC_API_KEY: KEY } as unknown as Env
  const callAnthropic = vi.fn(async (call: AnthropicCall): Promise<AnthropicOutcome> => {
    calls.push(call)
    return typeof o.outcome === 'function' ? o.outcome() : o.outcome ?? success
  })
  const deps: ReadingRouteDeps = {
    verify: vi.fn(async (token: string | null) => token === null
      ? { ok: false as const, reason: 'missing' as const }
      : { ok: true as const, identity: { email: 'advocate@example.com', sub: ACCOUNT } }),
    fetchJwks: vi.fn(async () => []),
    allowList: { isAllowed: vi.fn(async () => o.allowed ?? true) },
    ledger,
    now: () => now,
    // The REAL authorize from router.ts, so the limits, the month and the allow-list are the shipped ones.
    authorize: (request, environment, d) => authorize(request, environment, d),
    respond: (status, b) => new Response(JSON.stringify(b), { status }),
    waitUntil: (p) => { held.push(p) },
    docLedger,
    prompts: { get: vi.fn(async (n: PromptName) => PROMPTS[n] ?? null) },
    callAnthropic,
    prices,
    config,
    estimate: estimateMaxCost,
    cost: costMicroUsd,
    fetchImpl: vi.fn() as unknown as typeof fetch,
  }
  return { env, deps, fake, ledger, calls, held,
    setMonth: (iso: string) => { now = new Date(iso) } }
}

const send = async (h: ReturnType<typeof harness>, b: unknown = body()): Promise<{ status: number; json: Record<string, unknown> }> => {
  const res = await handleReading(req(b), h.env, h.deps)
  const text = await res.text()
  return { status: res.status, json: JSON.parse(text) as Record<string, unknown> }
}

describe('many requests at the same moment against one document allowance', () => {
  it('16 documents at once give exactly 15 units, and the 16th is refused before the model is called', async () => {
    const h = harness()
    const ids = Array.from({ length: 16 }, (_, i) => `0000000${i.toString(16)}-1111-4111-8111-111111111111`)
    const results = await Promise.all(ids.map((docId) => send(h, body({ docId }))))
    expect(results.filter((r) => r.status === 200)).toHaveLength(15)
    expect(results.filter((r) => r.status === 429)).toHaveLength(1)
    expect(h.calls).toHaveLength(15)
    expect((await h.ledger.getUsage(ACCOUNT, '2026-12')).summaryReview).toBe(15)
    expect(await h.ledger.totalSpend('2026-12')).toBe(15 * ACTUAL)
  })

  it('20 follow-ups at once on one document give 15, and the rest carry the contract words', async () => {
    const h = harness()
    expect((await send(h)).status).toBe(200)
    const results = await Promise.all(Array.from({ length: 20 }, () =>
      send(h, body({ task: 'reading_followup', question: 'Was the notice admitted?' }))))
    expect(results.filter((r) => r.status === 200)).toHaveLength(15)
    const refused = results.filter((r) => r.status === 429)
    expect(refused).toHaveLength(5)
    for (const r of refused) expect(r.json).toEqual({ error: { code: 'quota_exceeded', message: FOLLOW_UPS_USED_MESSAGE } })
    expect(h.calls).toHaveLength(16)
  })

  it('20 calls of one document at once count one unit, and only the allowed calls run', async () => {
    // One document is read once: its parts and its join, and as many calls again while earlier ones fail. Twenty calls
    // of one id at the same moment are eighteen calls of an allowance and two refusals, and the month is charged once.
    const h = harness()
    const results = await Promise.all(Array.from({ length: 20 }, () => send(h)))
    const allowed = results.filter((r) => r.status === 200).length
    const refused = results.filter((r) => r.status === 429).length
    expect(allowed).toBe((READING_MAX_PARTS + 1) * 2)
    expect(allowed + refused).toBe(20)
    expect((await h.ledger.getUsage(ACCOUNT, '2026-12')).summaryReview).toBe(1)
    expect(await h.ledger.totalSpend('2026-12')).toBe(allowed * ACTUAL)
  })

  it('a part sent twice counts one unit, and both calls are paid for', async () => {
    const h = harness()
    const part = { index: 0, count: 2 }
    const first = await send(h, body({ part, pages: [{ ref: 'page', n: 1, text: PAGE }] }))
    const twice = await send(h, body({ part, pages: [{ ref: 'page', n: 1, text: PAGE }] }))
    expect([first.status, twice.status]).toEqual([200, 200])
    expect((await h.ledger.getUsage(ACCOUNT, '2026-12')).summaryReview).toBe(1)
    expect(h.calls).toHaveLength(2)
  })

  it('a part number out of range is refused with 400 and costs nothing', async () => {
    const h = harness()
    for (const part of [{ index: 2, count: 2 }, { index: 0, count: 9 }, { index: 8, count: 8 }]) {
      expect((await send(h, body({ part }))).status).toBe(400)
    }
    expect(h.calls).toHaveLength(0)
    expect((await h.ledger.getUsage(ACCOUNT, '2026-12')).summaryReview).toBe(0)
  })

  it('the 20 dollar ceiling holds over documents and every other model call of the month', async () => {
    // Money, not the unit allowance, is the binding limit here: 150 documents a month are allowed, the ceiling is not.
    const h = harness({ limits: { ...limits, summaryReviewPerMonth: 150,
      modelSpendCeilingMicroUsd: 3 * MAX } })
    // A plain summary call of the model route spends the same month record.
    expect(await h.ledger.claim(ACCOUNT, '2026-12', { kind: 'summaryReview', maxCostMicroUsd: MAX }, limits))
      .toMatchObject({ ok: true })
    const ids = Array.from({ length: 4 }, (_, i) => `0000000${i.toString(16)}-2222-4222-8222-222222222222`)
    const results = await Promise.all(ids.map((docId) => send(h, body({ docId }))))
    expect(results.filter((r) => r.status === 200)).toHaveLength(2)
    const refused = results.filter((r) => r.status === 429)
    expect(refused).toHaveLength(2)
    for (const r of refused) {
      expect((r.json.error as { code: string }).code).toBe('spend_ceiling_reached')
    }
    // The plain summary call is never settled, so it keeps its reservation; the two document calls settled actual.
    expect(await h.ledger.totalSpend('2026-12')).toBe(MAX + 2 * ACTUAL)
    expect(h.calls).toHaveLength(2)
  })
})

describe('a document that is not the one the caller pretends it is', () => {
  it('the same id used by two accounts is two documents, one unit each', async () => {
    const h = harness()
    // The second account arrives through the same route with the same docId; a forged id is simply a new document.
    const deps = { ...h.deps, verify: vi.fn(async () => ({ ok: true as const,
      identity: { email: 'advocate@example.com', sub: OTHER } })) }
    expect((await send(h)).status).toBe(200)
    const res = await handleReading(req(body()), h.env, deps as ReadingRouteDeps)
    expect(res.status).toBe(200)
    expect((await h.ledger.getUsage(ACCOUNT, '2026-12')).summaryReview).toBe(1)
    expect((await h.ledger.getUsage(OTHER, '2026-12')).summaryReview).toBe(1)
  })

  it('the same id in the next month is a new document of the new month (never a free second read)', async () => {
    const h = harness()
    expect((await send(h)).status).toBe(200)
    h.setMonth('2027-01-02T10:00:00Z')
    const again = await send(h, body({ docId: DOC }))
    expect(again.status).toBe(200)
    expect((await h.ledger.getUsage(ACCOUNT, '2026-12')).summaryReview).toBe(1)
    expect((await h.ledger.getUsage(ACCOUNT, '2027-01')).summaryReview).toBe(1)
  })

  it('a follow-up for a document that never ran counts a unit and one follow-up, as the contract says', async () => {
    const h = harness()
    const r = await send(h, body({ task: 'reading_followup', docId: DOC2, question: 'Was it admitted?' }))
    expect(r.status).toBe(200)
    expect(r.json.followUps).toEqual({ used: 1, limit: 15, remaining: 14 })
    expect((await h.ledger.getUsage(ACCOUNT, '2026-12')).summaryReview).toBe(1)
  })

  it('an id in another case is refused at the route, so it can never count a second unit', async () => {
    const h = harness()
    expect((await send(h, body({ docId: DOC }))).status).toBe(200)
    expect((await send(h, body({ docId: DOC.toUpperCase() }))).status).toBe(400)
    expect((await h.ledger.getUsage(ACCOUNT, '2026-12')).summaryReview).toBe(1)
    // And the refusal is not the model's: only the one written form was ever called.
    expect(h.calls).toHaveLength(1)
  })
})

describe('a model that fails, timed out or slow, after the money was reserved', () => {
  it('a timed-out call gives its place back and keeps its reserved money, and answers 504', async () => {
    const h = harness({ outcome: { ok: false, kind: 'timeout', status: null, retryable: true, billing: 'unknown' } })
    const r = await send(h)
    expect(r.status).toBe(504)
    expect(await h.ledger.totalSpend('2026-12')).toBe(MAX)
    expect((await h.ledger.getUsage(ACCOUNT, '2026-12')).summaryReview).toBe(0)
  })

  it('a proven unbilled failure gives the money AND the unit back, and the next try counts one unit', async () => {
    let firstTry = true
    const send2 = harness({ outcome: () => {
      if (firstTry) { firstTry = false
        return { ok: false, kind: 'http_error', status: 503, retryable: true, billing: 'none' } }
      return success
    } })
    expect((await send(send2)).status).toBe(502)
    expect(await send2.ledger.totalSpend('2026-12')).toBe(0)
    expect((await send2.ledger.getUsage(ACCOUNT, '2026-12')).summaryReview).toBe(0)
    // The same document, tried again: one unit, never two.
    expect((await send(send2)).status).toBe(200)
    expect((await send2.ledger.getUsage(ACCOUNT, '2026-12')).summaryReview).toBe(1)
    expect(await send2.ledger.totalSpend('2026-12')).toBe(ACTUAL)
  })

  it('a month change between the reservation and the settlement leaves the money in the reserved month', async () => {
    const h = harness()
    const release = h.deps.docLedger
    if (release === null) throw new Error('no document ledger')
    const slow: ReadingRouteDeps = { ...h.deps,
      docLedger: { claimDoc: release.claimDoc.bind(release),
        settleDoc: async (r, actual) => { h.setMonth('2027-01-01T00:10:00Z'); await release.settleDoc(r, actual) },
        releaseDoc: release.releaseDoc.bind(release) } }
    const res = await handleReading(req(body()), h.env, slow)
    expect(res.status).toBe(200)
    // The settled cost lands in the month the reservation was made in, never the month of the settlement.
    expect(await h.ledger.totalSpend('2026-12')).toBe(ACTUAL)
    expect(await h.ledger.totalSpend('2027-01')).toBe(0)
  })
})

describe('callers that should never reach the ledger or the model', () => {
  it('a missing ledger binding answers 503 and calls nothing', async () => {
    const h = harness({ docLedger: 'missing' })
    const r = await send(h)
    expect(r.status).toBe(503)
    expect((r.json.error as { code: string }).code).toBe('upstream_unavailable')
    expect(h.calls).toHaveLength(0)
  })

  it('a user who is not on the list is refused with 403 and claims nothing', async () => {
    const h = harness({ allowed: false })
    const r = await send(h)
    expect(r.status).toBe(403)
    expect((r.json.error as { code: string }).code).toBe('not_allowed')
    expect(h.calls).toHaveLength(0)
    expect(await h.ledger.totalSpend('2026-12')).toBe(0)
  })

  it('a body over the byte limit is refused with 413 before anything is claimed', async () => {
    const h = harness()
    const big = JSON.stringify(body({ pages: [{ ref: 'page', n: 1, text: 'a'.repeat(MAX_MODEL_BODY_BYTES) }] }))
    const r = await send(h, big)
    expect(r.status).toBe(413)
    expect(h.calls).toHaveLength(0)
    expect((await h.ledger.getUsage(ACCOUNT, '2026-12')).summaryReview).toBe(0)
  })

  it('no log line and no reply ever holds the text of the document', async () => {
    const spies = [vi.spyOn(console, 'log'), vi.spyOn(console, 'info'), vi.spyOn(console, 'warn'),
      vi.spyOn(console, 'error')]
    try {
      for (const outcome of [success,
        { ok: false as const, kind: 'network' as const, status: null, retryable: true, billing: 'unknown' as const }]) {
        const h = harness({ outcome })
        const res = await handleReading(req(body()), h.env, h.deps)
        const answer = await res.text()
        expect(answer).not.toContain(PAGE)
        expect(answer).not.toContain(KEY)
      }
      const logged = spies.flatMap((s) => s.mock.calls.map((c) => c.map(String).join(' '))).join('\n')
      expect(logged).not.toContain(PAGE)
      expect(logged).not.toContain(KEY)
    } finally {
      for (const s of spies) s.mockRestore()
    }
  })
})
