// P7 contract (decision 10, reading/contract.ts): red until the relay accepts the second paper. Invented text only.
//
// The REAL /v1/reading route with the REAL Anthropic adapter (callAnthropic) over a stubbed fetch, so the upstream
// request body is read exactly as it would leave the relay, and the REAL document ledger over a fake Durable Object
// storage, so a unit is counted the way the month counts it. A review may carry `reference`: the masked pages of a
// second paper. Any other task carrying it, or a reference of the wrong shape or size, is 400 before any claim.
import { describe, expect, it, vi } from 'vitest'
import { NO_READING_PROMPT_MESSAGE } from '@arzi/core/apiReading'
import type { ReadingWirePage } from '@arzi/core/apiReading'
import { READING_PART_MAX_CHARS, READING_REFERENCE_MAX_CHARS } from '@arzi/core/reading/contract'
import type { Limits, Prices, UsageRecord } from '@arzi/core/types'
import type { Env } from '../env'
import type { AuthorizeResult, ModelConfig, PromptName, PromptRecord } from '../signatures'
import type { DocLedger } from '../signaturesReading'
import { LEDGER_OBJECT_NAME, UsageLedgerDO, createDocLedger, createDoLedger } from '../ledgerDo'
import { callAnthropic } from '../upstream/anthropic'
import { handleReading, type ReadingRouteDeps } from './reading'

const ACCOUNT = 'sub-ref-0001'
const MONTH = '2026-12'
const DOC = '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c8d'
const PAPER_ONE = 'The respondent Zorvan Quillfeather denies receiving the notice dated 3 March.'
const PAPER_TWO = 'The rent for the shop at Mirelgunj fell due on the first of each month.'
const REF_ONE = 'The petitioner Ilsabet Corrowind sent the notice dated 3 March by registered post.'
const REF_TWO = 'The postal receipt for the notice is annexed as Annexure P-4.'
const KEY = ['sk', 'test', 'Mirel', '9913'].join('-')
const limits: Limits = { draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 150, followUpsPerDocument: 15,
  followUpWarnRemaining: 3, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 0 }
// forced_tool, with a model name the adapter keeps on forced tools, so the schema rides in tools[0].input_schema.
const config: ModelConfig = { drafting: 'model-d', light: 'model-l', anthropicVersion: 'v-test', timeoutMs: 30000,
  messagesUrl: 'https://api.anthropic.example/v1/messages', maxInputTokens: { 'model-d': 100000, 'model-l': 50000 },
  outputMode: 'forced_tool' }
const prices: Prices = { models: { 'model-d': { inputUsdPerMTok: 3, outputUsdPerMTok: 9 },
  'model-l': { inputUsdPerMTok: 1, outputUsdPerMTok: 2 } },
  ik: { searchMicroUsd: 1, docMicroUsd: 1, fragmentMicroUsd: 1, metaMicroUsd: 1 } }
const env = { ANTHROPIC_API_KEY: KEY } as unknown as Env
const record = (n = 0): UsageRecord => ({ month: MONTH, draftMatterIds: [], summaryReview: n, ikSpendMicroUsd: 0 })
const prompt = (text: string): PromptRecord => ({ version: 'pv-' + text, text, tier: 'drafting', maxOutputTokens: 800,
  toolDescription: 'TD-' + text })
const PROMPTS: Partial<Record<PromptName, PromptRecord>> = { 'system.common': prompt('COMMON'),
  'reading.summary': prompt('SUM'), 'reading.review': prompt('REV'), 'reading.followup': prompt('FUP'),
  'reading.join': prompt('JOIN') }
const NO_REVIEW_PROMPTS: Partial<Record<PromptName, PromptRecord>> = Object.fromEntries(
  Object.entries(PROMPTS).filter(([name]) => name !== 'reading.review'))

const PAPER: ReadingWirePage[] = [{ ref: 'page', n: 1, text: PAPER_ONE }, { ref: 'para', n: 2, text: PAPER_TWO }]
const REFERENCE: ReadingWirePage[] = [{ ref: 'page', n: 1, text: REF_ONE }, { ref: 'para', n: 4, text: REF_TWO }]
const SECRETS = [PAPER_ONE, PAPER_TWO, REF_ONE, REF_TWO, KEY]

const review = (o: Record<string, unknown> = {}): Record<string, unknown> => ({ task: 'reading_review', docId: DOC,
  requestId: 'r1', part: { index: 0, count: 1 }, pages: PAPER, ...o })
const withRef = (o: Record<string, unknown> = {}): Record<string, unknown> => review({ reference: REFERENCE, ...o })
const req = (b: unknown): Request => new Request('https://relay.example/v1/reading', { method: 'POST',
  headers: { authorization: 'Bearer t', 'content-type': 'application/json', origin: 'https://app.example' },
  body: JSON.stringify(b) })

/** What the stubbed Messages endpoint answers: one forced tool call with no points, and its usage. */
const REPLY = JSON.stringify({ id: 'msg-1', type: 'message', role: 'assistant', stop_reason: 'tool_use',
  content: [{ type: 'tool_use', id: 'tu-1', name: 'arzi_reading_review', input: { points: [] } }],
  usage: { input_tokens: 100, output_tokens: 20 } })
const reply = async (_url: RequestInfo | URL, _init?: RequestInit): Promise<Response> =>
  new Response(REPLY, { status: 200 })

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

function fakeState(data: Map<string, string>): DurableObjectState {
  const storage = {
    async get(key: string | string[]): Promise<unknown> {
      await tick()
      if (Array.isArray(key)) {
        const out = new Map<string, unknown>()
        for (const k of key) {
          const raw = data.get(k)
          if (raw !== undefined) out.set(k, JSON.parse(raw) as unknown)
        }
        return out
      }
      const raw = data.get(key)
      return raw === undefined ? undefined : JSON.parse(raw) as unknown
    },
    async put(key: string | Record<string, unknown>, value?: unknown): Promise<void> {
      await tick()
      if (typeof key === 'string') data.set(key, JSON.stringify(value))
      else for (const [k, v] of Object.entries(key)) data.set(k, JSON.stringify(v))
    },
    async delete(key: string | string[]): Promise<number | boolean> {
      await tick()
      const keys = Array.isArray(key) ? key : [key]
      let n = 0
      for (const k of keys) if (data.delete(k)) n += 1
      return Array.isArray(key) ? n : n > 0
    },
  }
  return { id: { toString: () => 'fake-id', name: LEDGER_OBJECT_NAME }, storage, waitUntil: () => undefined,
    blockConcurrencyWhile: async <T>(fn: () => Promise<T>): Promise<T> => fn() } as unknown as DurableObjectState
}

function fakeNamespace(): DurableObjectNamespace {
  const storages = new Map<string, Map<string, string>>()
  const instances = new Map<string, UsageLedgerDO>()
  const instance = (name: string): UsageLedgerDO => {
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
      async fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
        const request = input instanceof Request ? input : new Request(input, init)
        return instance(id.name).fetch(request)
      } }),
  }
  return ns as unknown as DurableObjectNamespace
}

function harness(o: { prompts?: Partial<Record<PromptName, PromptRecord>> } = {}) {
  const ns = fakeNamespace()
  const ledger = createDoLedger(ns)
  const real = createDocLedger(ns)
  const claimDoc = vi.fn((...a: Parameters<DocLedger['claimDoc']>) => real.claimDoc(...a))
  const docLedger: DocLedger = { claimDoc, settleDoc: (...a) => real.settleDoc(...a),
    releaseDoc: (...a) => real.releaseDoc(...a) }
  const fetchImpl = vi.fn(reply)
  const table = o.prompts ?? PROMPTS
  const authorize = async (): Promise<AuthorizeResult> => ({ ok: true, email: 'advocate@example.com',
    account: ACCOUNT, month: MONTH, record: record(), limits, countsNew: false, reservation: null })
  const deps: ReadingRouteDeps = {
    verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) }, ledger,
    now: () => new Date('2026-12-20T10:00:00Z'), authorize,
    respond: (status: number, b: unknown): Response => new Response(JSON.stringify(b), { status }),
    waitUntil: vi.fn(), docLedger, prompts: { get: vi.fn(async (n: PromptName) => table[n] ?? null) },
    callAnthropic, prices, config, estimate: vi.fn(() => 5000), cost: vi.fn(() => 1234),
    fetchImpl: fetchImpl as unknown as typeof fetch,
  }
  return { deps, ledger, claimDoc, fetchImpl }
}
type Harness = ReturnType<typeof harness>

const send = async (h: Harness, b: unknown) => {
  const res = await handleReading(req(b), env, h.deps)
  const text = await res.text()
  for (const secret of SECRETS) expect(text).not.toContain(secret)
  return { status: res.status, json: JSON.parse(text) as Record<string, unknown> }
}

/** The JSON body of the n-th upstream call, as the adapter sent it. */
const upstream = (h: Harness, n = 0): Record<string, unknown> =>
  JSON.parse(String((h.fetchImpl.mock.calls[n] as unknown[] | undefined)?.[1] !== undefined
    ? ((h.fetchImpl.mock.calls[n] as unknown[])[1] as { body?: unknown }).body : undefined)) as Record<string, unknown>
const userOf = (body: Record<string, unknown>): string =>
  String((body.messages as { content: unknown }[] | undefined)?.[0]?.content ?? '')
const schemaOf = (body: Record<string, unknown>): string =>
  JSON.stringify((body.tools as { input_schema: unknown }[] | undefined)?.[0]?.input_schema ?? null)

const used = async (h: Harness): Promise<number> => (await h.ledger.getUsage(ACCOUNT, MONTH)).summaryReview

/** Refused before the ledger and the model: 400 bad_request, no claim, no upstream call, nothing counted. */
const expectRefusedEarly = async (h: Harness, r: { status: number; json: Record<string, unknown> }) => {
  expect(r.status).toBe(400)
  expect((r.json.error as { code: string } | undefined)?.code).toBe('bad_request')
  expect(h.claimDoc).not.toHaveBeenCalled()
  expect(h.fetchImpl).not.toHaveBeenCalled()
  expect(await used(h)).toBe(0)
}

const page = (n: number, text: string): ReadingWirePage => ({ ref: 'page', n, text })

describe('POST /v1/reading with a second paper (reference, decision 10)', () => {
  it('a review with a reference is accepted, and the reference text follows the paper text in the upstream body', async () => {
    const h = harness()
    const r = await send(h, withRef())
    expect(r.status).toBe(200)
    expect(r.json).toMatchObject({ task: 'reading_review', requestId: 'r1', output: { points: [] }, truncated: false })
    expect(h.fetchImpl).toHaveBeenCalledTimes(1)
    const user = userOf(upstream(h))
    for (const text of [PAPER_ONE, PAPER_TWO, REF_ONE, REF_TWO]) expect(user).toContain(text)
    // Paper first, in its own order; then the reference, in its own order.
    expect(user.indexOf(PAPER_ONE)).toBeLessThan(user.indexOf(PAPER_TWO))
    expect(user.indexOf(PAPER_TWO)).toBeLessThan(user.indexOf(REF_ONE))
    expect(user.indexOf(REF_ONE)).toBeLessThan(user.indexOf(REF_TWO))
    // Between the paper and the reference stands a marker naming the second paper: more than a page header.
    const between = user.slice(user.indexOf(PAPER_TWO) + PAPER_TWO.length, user.indexOf(REF_ONE))
    expect(between.replace(/(Page|Para) \d+:/g, '').trim().length).toBeGreaterThan(0)
  })

  it('with a reference, the review tool schema lets a point carry refQuote and a place in the reference', async () => {
    const h = harness()
    expect((await send(h, withRef())).status).toBe(200)
    const schema = schemaOf(upstream(h))
    expect(schema).toContain('refQuote')
    expect(schema).toMatch(/refPage|refPara/)
  })

  it('a reference of exactly READING_REFERENCE_MAX_CHARS is accepted and sent whole', async () => {
    const h = harness()
    const big = 'Corrowind'.repeat(Math.ceil(READING_REFERENCE_MAX_CHARS / 9)).slice(0, READING_REFERENCE_MAX_CHARS)
    const r = await send(h, withRef({ reference: [page(1, big)] }))
    expect(r.status).toBe(200)
    const user = userOf(upstream(h))
    expect(user).toContain(big)
    expect(user.indexOf(PAPER_TWO)).toBeLessThan(user.indexOf(big))
  })

  it('without a reference the upstream body is today\'s: no refQuote, no marker, the paper blocks only', async () => {
    const h = harness()
    expect((await send(h, review())).status).toBe(200)
    const body = upstream(h)
    expect(Object.keys(body).sort()).toEqual(['max_tokens', 'messages', 'model', 'system', 'tool_choice', 'tools'])
    expect(userOf(body)).toBe(`Page 1:\n${PAPER_ONE}\n\nPara 2:\n${PAPER_TWO}`)
    const schema = schemaOf(body)
    expect(schema).not.toContain('refQuote')
    expect(schema).not.toContain('refPage')
    expect(schema).not.toContain('refPara')
    expect(JSON.stringify(body)).not.toContain('refQuote')
  })

  it('paper and reference are ONE unit: two review parts of one docId, both with the reference, count 1', async () => {
    const h = harness()
    expect(await used(h)).toBe(0)
    const first = await send(h, withRef({ requestId: 'r1', part: { index: 0, count: 2 }, pages: [PAPER[0]] }))
    const second = await send(h, withRef({ requestId: 'r2', part: { index: 1, count: 2 }, pages: [PAPER[1]] }))
    expect(first.status).toBe(200)
    expect(second.status).toBe(200)
    expect(h.claimDoc).toHaveBeenCalledTimes(2)
    expect(h.claimDoc.mock.calls.map((c) => c[2].docId)).toEqual([DOC, DOC])
    expect(await used(h)).toBe(1)
    expect(second.json.summaryReview).toEqual({ used: 1, limit: 15, remaining: 14 })
    // The reference rides with every review part.
    for (const n of [0, 1]) {
      const user = userOf(upstream(h, n))
      expect(user).toContain(REF_ONE)
      expect(user).toContain(REF_TWO)
    }
  })

  it('a missing reading.review prompt is still 503 not_configured before any claim, also with a reference', async () => {
    const h = harness({ prompts: NO_REVIEW_PROMPTS })
    const r = await send(h, withRef())
    expect(r.status).toBe(503)
    expect(r.json).toEqual({ error: { code: 'not_configured', message: NO_READING_PROMPT_MESSAGE } })
    expect(h.claimDoc).not.toHaveBeenCalled()
    expect(h.fetchImpl).not.toHaveBeenCalled()
    expect(await used(h)).toBe(0)
  })

  it.each([
    ['a summary', { task: 'reading_summary' }],
    ['a follow-up', { task: 'reading_followup', question: 'Was the notice dated 3 March received?' }],
    ['a join', { task: 'reading_join', pages: [], purpose: 'review', partResults: [{ points: [] }, { points: [] }] }],
  ])('refuses %s that carries a reference with 400, before any claim or model call', async (_n, extra) => {
    const h = harness()
    await expectRefusedEarly(h, await send(h, withRef(extra)))
  })

  it.each([
    ['an empty reference', []],
    ['a reference that is not an array', { ref: 'page', n: 1, text: REF_ONE }],
    ['a reference page numbered zero', [page(0, REF_ONE)]],
    ['a reference page with a fractional number', [{ ref: 'page', n: 1.5, text: REF_ONE }]],
    ['a reference place that is neither page nor para', [{ ref: 'section', n: 1, text: REF_ONE }]],
    ['a reference page whose text is not a string', [{ ref: 'page', n: 1, text: 7 }]],
    ['a reference over READING_REFERENCE_MAX_CHARS', [page(1, 'r'.repeat(READING_REFERENCE_MAX_CHARS + 1))]],
  ])('refuses a review with %s with 400, before any claim or model call', async (_n, reference) => {
    const h = harness()
    await expectRefusedEarly(h, await send(h, review({ reference })))
  })

  it('a review join allows the reference fields on its tool schema and keeps them in the part results', async () => {
    const h = harness()
    const partResults = [
      { points: [{ heading: 'admitted', text: 'Served by post.', page: 1, quote: REF_ONE,
        refPage: 1, refQuote: REF_ONE }] },
      { points: [] },
    ]
    const r = await send(h, { task: 'reading_join', docId: DOC, requestId: 'r1', part: { index: 0, count: 1 },
      pages: [], purpose: 'review', partResults })
    expect(r.status).toBe(200)
    const body = upstream(h)
    const schema = schemaOf(body)
    expect(schema).toContain('refQuote')
    expect(schema).toContain('refPage')
    expect(schema).toContain('refPara')
    expect(userOf(body)).toContain(JSON.stringify(partResults))
  })

  it('a review join whose parts carry no second-paper place keeps today\'s schema (TX M1)', async () => {
    const h = harness()
    const plain = [{ points: [{ heading: 'admitted', text: 'Served by post.', page: 1, quote: REF_ONE }] }, { points: [] }]
    const r = await send(h, { task: 'reading_join', docId: DOC, requestId: 'r1', part: { index: 0, count: 1 },
      pages: [], purpose: 'review', partResults: plain })
    expect(r.status).toBe(200)
    const schema = schemaOf(upstream(h))
    expect(schema).not.toContain('refQuote')
    expect(schema).not.toContain('refPage')
    expect(schema).not.toContain('refPara')
  })

  it('a summary join keeps today\'s schema: no refQuote, no refPage, no refPara', async () => {
    const h = harness()
    const r = await send(h, { task: 'reading_join', docId: DOC, requestId: 'r1', part: { index: 0, count: 1 },
      pages: [], purpose: 'summary', partResults: [{ points: [] }, { points: [] }] })
    expect(r.status).toBe(200)
    const schema = schemaOf(upstream(h))
    expect(schema).not.toContain('refQuote')
    expect(schema).not.toContain('refPage')
    expect(schema).not.toContain('refPara')
  })

  it('refuses a review whose pages and reference together pass READING_PART_MAX_CHARS, before any claim', async () => {
    const h = harness()
    const refChars = READING_REFERENCE_MAX_CHARS - 10_000
    const pageChars = READING_PART_MAX_CHARS - refChars + 1
    // Each half is within its own cap; only the sum is over the part cap.
    const r = await send(h, review({ pages: [page(1, 'p'.repeat(pageChars))], reference: [page(1, 'r'.repeat(refChars))] }))
    await expectRefusedEarly(h, r)
  })
})
