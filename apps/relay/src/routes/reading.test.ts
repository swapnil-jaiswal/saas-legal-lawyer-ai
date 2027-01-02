// S1-7 ROUTE: must turn green. Expects ./reading to export handleReading (POST /v1/reading). Placeholder prompts only.
import { describe, expect, it, vi } from 'vitest'
import { MAX_MODEL_BODY_BYTES } from '@arzi/core/api'
import { FOLLOW_UPS_USED_MESSAGE, NO_READING_PROMPT_MESSAGE } from '@arzi/core/apiReading'
import type { ReadingRequest } from '@arzi/core/apiReading'
import type { Limits, Prices, UsageRecord } from '@arzi/core/types'
import type { Env } from '../env'
import type { AnthropicOutcome, AuthorizeResult, ModelConfig, PromptName, PromptRecord } from '../signatures'
import type { DocClaimResult, DocLedger, DocNeed } from '../signaturesReading'
import { handleReading, type ReadingRouteDeps } from './reading'
import { isNotTallied } from '../admin/tally'
import { callAnthropic as realCallAnthropic } from '../upstream/anthropic'

const DOC = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const INPUT = 'Zorvan Quillfeather admits the notice'
const KEY = ['sk', 'test', 'Mirel', '9913'].join('-')
const ACCOUNT = 'sub-1'
const MONTH = '2026-12'
const limits: Limits = { draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 150, followUpsPerDocument: 15,
  followUpWarnRemaining: 3, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 0 }
const config: ModelConfig = { drafting: 'model-d', light: 'model-l', anthropicVersion: 'v-test', timeoutMs: 30000,
  messagesUrl: 'https://api.anthropic.example/v1/messages', maxInputTokens: { 'model-d': 100000, 'model-l': 50000 }, outputMode: 'json_schema' }
const prices: Prices = { models: { 'model-d': { inputUsdPerMTok: 3, outputUsdPerMTok: 9 }, 'model-l': { inputUsdPerMTok: 1, outputUsdPerMTok: 2 } },
  ik: { searchMicroUsd: 1, docMicroUsd: 1, fragmentMicroUsd: 1, metaMicroUsd: 1 } }
const env = { ARZI_KV: {}, ARZI_PROMPTS: {}, USAGE_LEDGER: {}, GOOGLE_CLIENT_ID: 'c', ALLOWED_ORIGINS: 'https://app.example',
  LIMITS_JSON: JSON.stringify(limits), RELEASE_VERSION: 't', ANTHROPIC_API_KEY: KEY } as unknown as Env
const record = (n = 1): UsageRecord => ({ month: MONTH, draftMatterIds: [], summaryReview: n, ikSpendMicroUsd: 0 })
const prompt = (text: string): PromptRecord => ({ version: 'pv-' + text, text, tier: 'drafting', maxOutputTokens: 800, toolDescription: 'TD-' + text })
const PROMPTS: Partial<Record<PromptName, PromptRecord>> = { 'system.common': prompt('COMMON'), 'reading.summary': prompt('SUM'),
  'reading.review': prompt('REV'), 'reading.followup': prompt('FUP'), 'reading.join': prompt('JOIN') }
const body = (o: Partial<ReadingRequest> = {}): ReadingRequest => ({ task: 'reading_summary', docId: DOC, requestId: 'r1',
  part: { index: 0, count: 1 }, pages: [{ ref: 'page', n: 1, text: INPUT }], ...o })
const req = (b: unknown, method = 'POST') => new Request('https://relay.example/v1/reading', { method,
  headers: { authorization: 'Bearer t', 'content-type': 'application/json', origin: 'https://app.example' },
  body: method === 'GET' ? undefined : typeof b === 'string' ? b : JSON.stringify(b) })
const success: AnthropicOutcome = { ok: true, toolInput: { points: [] }, usage: { inputTokens: 100, outputTokens: 20 }, truncated: false }

function setup(o: { outcome?: AnthropicOutcome; claim?: DocClaimResult | Error; deps?: Partial<ReadingRouteDeps> } = {}) {
  const claimDoc = vi.fn(async (account: string, month: string, need: DocNeed): Promise<DocClaimResult> => {
    if (o.claim instanceof Error) throw o.claim
    return o.claim ?? { ok: true, countsNew: true, followUpsUsed: need.purpose === 'followup' ? 1 : 0, record: record(),
      reservation: { id: 'res-1', account, month, microUsd: need.maxCostMicroUsd, docId: need.docId, purpose: need.purpose } }
  })
  const docLedger = { claimDoc, settleDoc: vi.fn(async () => undefined), releaseDoc: vi.fn(async () => undefined) }
  const authorize = vi.fn(async (): Promise<AuthorizeResult> => ({ ok: true, email: 'advocate@example.com', account: ACCOUNT,
    month: MONTH, record: record(0), limits, countsNew: false, reservation: null }))
  const deps: ReadingRouteDeps = {
    verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) }, ledger: null,
    now: () => new Date('2026-12-13T00:00:00Z'), authorize,
    respond: vi.fn((status: number, b: unknown) => new Response(JSON.stringify(b), { status })), waitUntil: vi.fn(),
    docLedger: docLedger as DocLedger, prompts: { get: vi.fn(async (n: PromptName) => PROMPTS[n] ?? null) },
    callAnthropic: vi.fn(async () => o.outcome ?? success), prices, config, estimate: vi.fn(() => 5000), cost: vi.fn(() => 1234),
    fetchImpl: vi.fn() as unknown as typeof fetch, ...o.deps,
  }
  return { deps, docLedger, authorize }
}
const run = async (s: ReturnType<typeof setup>, b: unknown = body(), method = 'POST') => {
  const res = await handleReading(req(b, method), env, s.deps)
  const text = await res.text()
  expect(text).not.toContain(INPUT); expect(text).not.toContain(KEY)
  return { status: res.status, json: JSON.parse(text) as Record<string, unknown> }
}

describe('POST /v1/reading', () => {
  it('summary: one claimDoc with purpose read, one call with the reading.summary prompt after system.common, one settle', async () => {
    const s = setup()
    const r = await run(s)
    expect(r.status).toBe(200)
    expect(s.docLedger.claimDoc).toHaveBeenCalledTimes(1)
    expect(s.docLedger.claimDoc.mock.calls[0]?.[2]).toEqual({ docId: DOC, purpose: 'read', maxCostMicroUsd: 5000, pages: [1], paper: 'summary' })
    expect(s.deps.prompts.get).toHaveBeenCalledWith('reading.summary')
    const call = vi.mocked(s.deps.callAnthropic).mock.calls[0]?.[0]
    expect(call?.system.indexOf('COMMON')).toBeLessThan(call?.system.indexOf('SUM') ?? -1)
    expect(call?.user).toContain(INPUT)
    expect(s.docLedger.settleDoc).toHaveBeenCalledWith(expect.objectContaining({ id: 'res-1' }), 1234, undefined, { fn: 'reading.summary', model: 'model-d' })
    expect(r.json).toMatchObject({ task: 'reading_summary', requestId: 'r1', output: { points: [] }, truncated: false,
      followUps: { used: 0, limit: 15, remaining: 15 } })
  })
  it('follow-up: purpose followup and the question goes to the model', async () => {
    const s = setup()
    const r = await run(s, body({ task: 'reading_followup', question: 'Was the notice admitted?' }))
    expect(r.status).toBe(200)
    expect(s.docLedger.claimDoc.mock.calls[0]?.[2].purpose).toBe('followup')
    expect(vi.mocked(s.deps.callAnthropic).mock.calls[0]?.[0].user).toContain('Was the notice admitted?')
    expect(r.json.followUps).toEqual({ used: 1, limit: 15, remaining: 14 })
  })
  it('a missing reading prompt is 503 not_configured with its message, and nothing is claimed', async () => {
    const s = setup({ deps: { prompts: { get: vi.fn(async (n: PromptName) => n === 'reading.review' ? null : PROMPTS[n] ?? null) } } })
    const r = await run(s, body({ task: 'reading_review' }))
    expect(r.status).toBe(503)
    expect(r.json).toEqual({ error: { code: 'not_configured', message: NO_READING_PROMPT_MESSAGE } })
    expect(s.docLedger.claimDoc).not.toHaveBeenCalled()
    expect(s.deps.callAnthropic).not.toHaveBeenCalled()
  })
  it('follow_up_limit is 429 quota_exceeded with the fixed message and no call', async () => {
    const s = setup({ claim: { ok: false, reason: 'follow_up_limit', followUpsUsed: 15, record: record() } })
    const r = await run(s, body({ task: 'reading_followup', question: 'Any more?' }))
    expect(r.status).toBe(429)
    expect(r.json).toEqual({ error: { code: 'quota_exceeded', message: FOLLOW_UPS_USED_MESSAGE } })
    expect(s.deps.callAnthropic).not.toHaveBeenCalled()
  })
  it('a missing ledger rejects is 503 upstream_unavailable, a rejected claim is 502 upstream_error, and no call', async () => {
    const missing = setup({ deps: { docLedger: null } })
    const r1 = await run(missing)
    expect(r1.status).toBe(503)
    expect((r1.json as { error?: { code?: string } }).error?.code).toBe('upstream_unavailable')
    expect(missing.deps.callAnthropic).not.toHaveBeenCalled()
    // Decision: the claim may have been recorded before it failed, so it cannot say nothing counted.
    const rejected = setup({ claim: new Error('down') })
    const r2 = await run(rejected)
    expect(r2.status).toBe(502)
    expect((r2.json as { error?: { code?: string } }).error?.code).toBe('upstream_error')
    expect(rejected.deps.callAnthropic).not.toHaveBeenCalled()
    // The ledger claim failed, so the answer adds no tally request to the ledger.
    expect(isNotTallied(await handleReading(req(body()), env, rejected.deps))).toBe(true)
  })
  it('M3: a settle above the reservation writes one over_reserve line with fixed fields only', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const s = setup({ deps: { cost: vi.fn(() => 9000) } })
      const r = await run(s)
      expect(r.status).toBe(200)
      expect(s.docLedger.settleDoc).toHaveBeenCalledWith(expect.anything(), 9000, undefined, { fn: 'reading.summary', model: 'model-d' })
      const lines = spy.mock.calls.map((args) => String(args[0])).filter((line) => line.includes('over_reserve'))
      expect(lines).toHaveLength(1)
      expect(JSON.parse(lines[0] ?? '{}')).toEqual({ event: 'over_reserve', task: 'reading_summary',
        reservedMicroUsd: 5000, actualMicroUsd: 9000 })
      expect(lines[0]).not.toContain('advocate@example.com')
      expect(lines[0]).not.toContain(ACCOUNT)
      expect(lines[0]).not.toContain(DOC)
      expect(lines[0]).not.toContain(INPUT)
      spy.mockClear()
      const normal = setup()
      await run(normal)
      expect(spy.mock.calls.map((args) => String(args[0])).filter((line) => line.includes('over_reserve'))).toHaveLength(0)
    } finally {
      spy.mockRestore()
    }
  })
  it('a proven unbilled failure releases; an unknown one settles the reserved amount', async () => {
    const none = setup({ outcome: { ok: false, kind: 'http_error', status: 500, retryable: true, billing: 'none' } })
    expect((await run(none)).status).toBe(502)
    expect(none.docLedger.releaseDoc).toHaveBeenCalledTimes(1)
    const unknown = setup({ outcome: { ok: false, kind: 'timeout', status: null, retryable: true, billing: 'unknown' } })
    expect((await run(unknown)).status).toBe(504)
    expect(unknown.docLedger.settleDoc).toHaveBeenCalledWith(expect.objectContaining({ id: 'res-1' }), 5000, 'failed', { fn: 'reading.summary', model: 'model-d' })
  })
  it.each([
    ['not a UUID docId', body({ docId: 'Quillfeather case' })],
    ['unknown task', { ...body(), task: 'reading_predict' }],
    ['no pages', body({ pages: [] })],
    ['bad part', body({ part: { index: 2, count: 2 } })],
    ['too many parts', body({ part: { index: 0, count: 9 } })],
    ['page zero', body({ pages: [{ ref: 'page', n: 0, text: 'x' }] })],
    ['follow-up without question', body({ task: 'reading_followup' })],
    ['question on a summary', body({ question: 'x' })],
    ['too long page text', body({ pages: [{ ref: 'page', n: 1, text: 'a'.repeat(120_001) }] })],
    ['bad language', body({ language: 'en' as 'hi' })],
    ['not JSON', '{'],
  ])('refuses %s with 400 before sign-in work is spent', async (_n, b) => {
    const s = setup()
    const r = await run(s, b)
    expect(r.status).toBe(400)
    expect(s.docLedger.claimDoc).not.toHaveBeenCalled()
  })
  it('refuses GET with 405 and a body over the byte limit with 413', async () => {
    expect((await run(setup(), undefined, 'GET')).status).toBe(405)
    const big = JSON.stringify(body({ pages: [{ ref: 'page', n: 1, text: 'a'.repeat(MAX_MODEL_BODY_BYTES) }] }))
    expect((await run(setup(), big)).status).toBe(413)
  })
})

describe('A2: a schema_enforcement_failed answer on /v1/reading', () => {
  it('one call sent, none repeated, settled as failed, the browser gets today\'s upstream_error', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const answer = JSON.stringify({ type: 'message', role: 'assistant', model: 'model-answered-z',
        content: [{ type: 'text', text: JSON.stringify({ points: [{ heading: 'facts', text: 'P-ANSWER-LEAK',
          page: 1, quote: 'admits the notice' }] }) }],
        stop_reason: 'schema_enforcement_failed', usage: { input_tokens: 100, output_tokens: 20 } })
      const fetchImpl = vi.fn(async () => new Response(answer, { status: 200 })) as unknown as typeof fetch
      const s = setup({ deps: { callAnthropic: realCallAnthropic, fetchImpl } })
      const r = await run(s)
      expect(fetchImpl).toHaveBeenCalledTimes(1)
      expect(s.docLedger.settleDoc).toHaveBeenCalledTimes(1)
      expect(s.docLedger.settleDoc).toHaveBeenCalledWith(expect.objectContaining({ id: 'res-1' }), 1234, 'failed', { fn: 'reading.summary', model: 'model-d', answeredModel: 'model-answered-z' })
      expect(s.docLedger.releaseDoc).not.toHaveBeenCalled()
      expect(r.status).toBe(502)
      expect((r.json as { error?: { code?: string } }).error?.code).toBe('upstream_error')
      const shown = JSON.stringify(r.json)
      expect(shown).not.toContain('P-ANSWER-LEAK')
      expect(shown).not.toContain('model-answered-z')
      const logged = spy.mock.calls.map((args) => String(args[0])).join('\n')
      expect(logged).not.toContain('model-answered-z')
    } finally {
      spy.mockRestore()
    }
  })
})
