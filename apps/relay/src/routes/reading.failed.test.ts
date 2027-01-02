// GX2: every failed call on POST /v1/reading settles with the word 'failed', so its money stays counted while its
// place goes back. A good answer and a cut answer (still given to the advocate) settle without that word. Invented text only.
import { describe, expect, it, vi } from 'vitest'
import type { Limits, Prices, UsageRecord } from '@arzi/core/types'
import type { Env } from '../env'
import type { AnthropicOutcome, AuthorizeResult, ModelConfig, PromptName, PromptRecord } from '../signatures'
import type { DocClaimResult, DocLedger, DocNeed } from '../signaturesReading'
import { handleReading, type ReadingRouteDeps } from './reading'

const DOC = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const INPUT = 'Zorvan Quillfeather admits the notice'
const KEY = ['sk', 'test', 'Mirel', '9913'].join('-')
const ACCOUNT = 'sub-1'
const MONTH = '2026-12'
const limits: Limits = { draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 150, followUpsPerDocument: 15,
  followUpWarnRemaining: 3, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 0 }
const config: ModelConfig = { drafting: 'model-d', light: 'model-l', anthropicVersion: 'v-test', timeoutMs: 30000,
  messagesUrl: 'https://api.anthropic.example/v1/messages', maxInputTokens: { 'model-d': 100000, 'model-l': 50000 },
  outputMode: 'json_schema' }
const prices: Prices = { models: { 'model-d': { inputUsdPerMTok: 3, outputUsdPerMTok: 9 },
  'model-l': { inputUsdPerMTok: 1, outputUsdPerMTok: 2 } },
  ik: { searchMicroUsd: 1, docMicroUsd: 1, fragmentMicroUsd: 1, metaMicroUsd: 1 } }
const env = { ARZI_KV: {}, ARZI_PROMPTS: {}, USAGE_LEDGER: {}, GOOGLE_CLIENT_ID: 'c',
  ALLOWED_ORIGINS: 'https://app.example', LIMITS_JSON: JSON.stringify(limits), RELEASE_VERSION: 't',
  ANTHROPIC_API_KEY: KEY } as unknown as Env
const record = (n = 1): UsageRecord => ({ month: MONTH, draftMatterIds: [], summaryReview: n, ikSpendMicroUsd: 0 })
const prompt = (text: string): PromptRecord => ({ version: 'pv-' + text, text, tier: 'drafting', maxOutputTokens: 800,
  toolDescription: 'TD-' + text })
const PROMPTS: Partial<Record<PromptName, PromptRecord>> = { 'system.common': prompt('COMMON'),
  'reading.summary': prompt('SUM'), 'reading.review': prompt('REV'), 'reading.followup': prompt('FUP'),
  'reading.join': prompt('JOIN') }
const body = (o: Record<string, unknown> = {}) => ({ task: 'reading_summary', docId: DOC, requestId: 'r1',
  part: { index: 0, count: 1 }, pages: [{ ref: 'page', n: 1, text: INPUT }], ...o })
const req = (b: unknown) => new Request('https://relay.example/v1/reading', { method: 'POST',
  headers: { authorization: 'Bearer t', 'content-type': 'application/json', origin: 'https://app.example' },
  body: JSON.stringify(b) })

function setup(outcome: AnthropicOutcome) {
  const claimDoc = vi.fn(async (account: string, month: string, need: DocNeed): Promise<DocClaimResult> => ({
    ok: true, countsNew: true, followUpsUsed: need.purpose === 'followup' ? 1 : 0, record: record(),
    reservation: { id: 'res-1', account, month, microUsd: need.maxCostMicroUsd, docId: need.docId,
      purpose: need.purpose },
  }))
  const docLedger = { claimDoc, settleDoc: vi.fn(async () => undefined), releaseDoc: vi.fn(async () => undefined) }
  const authorize = vi.fn(async (): Promise<AuthorizeResult> => ({ ok: true, email: 'advocate@example.com',
    account: ACCOUNT, month: MONTH, record: record(0), limits, countsNew: false, reservation: null }))
  const deps: ReadingRouteDeps = {
    verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) }, ledger: null,
    now: () => new Date('2026-12-13T00:00:00Z'), authorize,
    respond: vi.fn((status: number, b: unknown) => new Response(JSON.stringify(b), { status })),
    waitUntil: vi.fn(), docLedger: docLedger as DocLedger,
    prompts: { get: vi.fn(async (n: PromptName) => PROMPTS[n] ?? null) },
    callAnthropic: vi.fn(async () => outcome), prices, config, estimate: vi.fn(() => 5000), cost: vi.fn(() => 1234),
    fetchImpl: vi.fn() as unknown as typeof fetch,
  }
  return { deps, docLedger }
}

const run = async (s: ReturnType<typeof setup>, b: unknown = body()) => {
  const res = await handleReading(req(b), env, s.deps)
  return { status: res.status, json: await res.json() as Record<string, unknown> }
}
const success = (truncated: boolean): AnthropicOutcome => ({ ok: true, toolInput: { points: [] },
  usage: { inputTokens: 100, outputTokens: 20 }, truncated })

describe('POST /v1/reading settles a failed call with the word failed', () => {
  it('a good summary settles the real cost without the word', async () => {
    const s = setup(success(false))
    const r = await run(s)
    expect(r.status).toBe(200)
    expect(s.docLedger.settleDoc).toHaveBeenCalledTimes(1)
    expect(s.docLedger.settleDoc).toHaveBeenCalledWith(expect.objectContaining({ id: 'res-1' }), 1234, undefined, { fn: 'reading.summary', model: 'model-d' })
  })

  it('a billed failure settles its real cost with the word failed for summary, review and follow-up', async () => {
    for (const extra of [{}, { task: 'reading_review' },
      { task: 'reading_followup', question: 'Was the notice admitted?' }]) {
      const s = setup({ ok: false, kind: 'refusal', status: 200, retryable: false, billing: 'usage',
        usage: { inputTokens: 40, outputTokens: 0 } })
      const r = await run(s, body(extra))
      expect(r.status).toBe(502)
      expect(s.docLedger.settleDoc).toHaveBeenCalledTimes(1)
      expect(s.docLedger.settleDoc).toHaveBeenCalledWith(expect.objectContaining({ id: 'res-1' }), 1234, 'failed', { fn: extra.task === 'reading_review' ? 'reading.review' : extra.task === 'reading_followup' ? 'reading.followup' : 'reading.summary', model: 'model-d' })
      expect(s.docLedger.releaseDoc).not.toHaveBeenCalled()
    }
  })

  it('a failure of unknown billing settles the reserved money with the word failed', async () => {
    const s = setup({ ok: false, kind: 'timeout', status: null, retryable: true, billing: 'unknown' })
    const r = await run(s)
    expect(r.status).toBe(504)
    expect(s.docLedger.settleDoc).toHaveBeenCalledWith(expect.objectContaining({ id: 'res-1' }), 5000, 'failed', { fn: 'reading.summary', model: 'model-d' })
    expect(s.docLedger.releaseDoc).not.toHaveBeenCalled()
  })

  it('a proven unbilled failure still releases and never settles', async () => {
    const s = setup({ ok: false, kind: 'http_error', status: 500, retryable: true, billing: 'none' })
    const r = await run(s)
    expect(r.status).toBe(502)
    expect(s.docLedger.releaseDoc).toHaveBeenCalledTimes(1)
    expect(s.docLedger.settleDoc).not.toHaveBeenCalled()
  })

  it('a cut answer settles its real cost like a success and is still given as cut', async () => {
    const s = setup(success(true))
    const r = await run(s)
    expect(r.status).toBe(200)
    expect(r.json).toMatchObject({ task: 'reading_summary', requestId: 'r1', output: { points: [] },
      truncated: true })
    expect(s.docLedger.settleDoc).toHaveBeenCalledTimes(1)
    // GX2: a cut answer is still handed to the advocate, so its unit, read and follow-up count like a success.
    expect(s.docLedger.settleDoc).toHaveBeenCalledWith(expect.objectContaining({ id: 'res-1' }), 1234, undefined, { fn: 'reading.summary', model: 'model-d' })
  })

  it('a cut answer with unreadable JSON is still answered as cut off and bills its real tokens', async () => {
    const s = setup({ ok: false, kind: 'bad_response', status: 200, retryable: false, billing: 'usage',
      usage: { inputTokens: 100, outputTokens: 20 }, cutoff: true })
    const r = await run(s)
    expect(r.status).toBe(200)
    expect(r.json).toMatchObject({ task: 'reading_summary', requestId: 'r1', output: null, truncated: true })
    expect(s.docLedger.settleDoc).toHaveBeenCalledTimes(1)
    expect(s.docLedger.settleDoc).toHaveBeenCalledWith(expect.objectContaining({ id: 'res-1' }), 1234, 'failed', { fn: 'reading.summary', model: 'model-d' })
    expect(s.docLedger.releaseDoc).not.toHaveBeenCalled()
  })

  it('a follow-up whose every point names an unusable place fails, is billed, and is not counted as used', async () => {
    const s = setup({ ok: true, truncated: false, usage: { inputTokens: 100, outputTokens: 20 },
      toolInput: { points: [{ heading: 'answer', text: 'The notice was served.', page: 0,
        quote: 'Zorvan Quillfeather admits the notice' }] } })
    const r = await run(s, body({ task: 'reading_followup', question: 'Was the notice admitted?' }))
    expect(r.status).toBe(502)
    expect(r.json).toMatchObject({ error: { code: 'upstream_error' } })
    expect(s.docLedger.settleDoc).toHaveBeenCalledTimes(1)
    expect(s.docLedger.settleDoc).toHaveBeenCalledWith(expect.objectContaining({ id: 'res-1' }), 1234, 'failed', { fn: 'reading.followup', model: 'model-d' })
    expect(s.docLedger.releaseDoc).not.toHaveBeenCalled()
  })

  it('a cut answer whose every point names an unusable place is answered as cut off and billed as failed', async () => {
    const s = setup({ ok: true, truncated: true, usage: { inputTokens: 100, outputTokens: 20 },
      toolInput: { points: [{ heading: 'facts', text: 'Incomplete.', quote: 'Incomplete', page: 0 }] } })
    const r = await run(s)
    expect(r.status).toBe(200)
    expect(r.json).toMatchObject({ task: 'reading_summary', requestId: 'r1', output: null, truncated: true })
    expect(s.docLedger.settleDoc).toHaveBeenCalledTimes(1)
    expect(s.docLedger.settleDoc).toHaveBeenCalledWith(expect.objectContaining({ id: 'res-1' }), 1234, 'failed', { fn: 'reading.summary', model: 'model-d' })
    expect(s.docLedger.releaseDoc).not.toHaveBeenCalled()
  })

  it('a genuinely empty points list is still a success and settles without the word failed', async () => {
    const s = setup(success(false))
    const r = await run(s, body({ task: 'reading_followup', question: 'Was the notice admitted?' }))
    expect(r.status).toBe(200)
    expect(s.docLedger.settleDoc).toHaveBeenCalledWith(expect.objectContaining({ id: 'res-1' }), 1234, undefined, { fn: 'reading.followup', model: 'model-d' })
  })
})

describe('POST /v1/reading says what stopped the service', () => {
  it('L7: a cut-off reading call writes one fixed content-free model_call_cut_off line in both cut-off shapes', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      for (const outcome of [success(true),
        { ok: false as const, kind: 'bad_response' as const, status: 200, retryable: false,
          billing: 'usage' as const, usage: { inputTokens: 100, outputTokens: 20 }, cutoff: true as const }]) {
        const s = setup(outcome)
        const r = await run(s)
        expect(r.status).toBe(200)
        const lines = log.mock.calls.map((args) => String(args[0])).filter((line) => line.includes('model_call_cut_off'))
        expect(lines).toHaveLength(1)
        expect(JSON.parse(lines[0] ?? '{}')).toEqual({ event: 'model_call_cut_off', task: 'reading_summary', model: 'model-d' })
        expect(lines[0]).not.toContain(INPUT)
        expect(lines[0]).not.toContain(KEY)
        log.mockClear()
      }
    } finally {
      log.mockRestore()
    }
  })

  it('writes the single model_call_failed log line with task, model, kind and status, never the request text', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const s = setup({ ok: false, kind: 'timeout', status: null, retryable: true, billing: 'unknown' })
      const r = await run(s)
      expect(r.status).toBe(504)
      expect(log).toHaveBeenCalledTimes(1)
      expect(log.mock.calls[0]).toEqual([JSON.stringify({
        event: 'model_call_failed', task: 'reading_summary', model: 'model-d', kind: 'timeout', status: null,
      })])
      const line = String(log.mock.calls[0]?.[0] ?? '')
      expect(line).not.toContain(INPUT)
      expect(line).not.toContain(KEY)
    } finally {
      log.mockRestore()
    }
  })

  it.each([[401, 503, 'not_configured'], [402, 503, 'not_configured'], [403, 503, 'not_configured'],
    [404, 503, 'not_configured'], [429, 503, 'upstream_unavailable'], [529, 503, 'upstream_unavailable'],
    [400, 502, 'upstream_error']] as const)('status %i of the service is answered %i %s and costs nothing', async (status, answered, code) => {
    const s = setup({ ok: false, kind: 'http_error', status, retryable: false, billing: 'none' })
    const r = await run(s)
    expect(r.status).toBe(answered)
    expect(r.json).toMatchObject({ error: { code } })
    expect(s.docLedger.releaseDoc).toHaveBeenCalledTimes(1)
    expect(s.docLedger.settleDoc).not.toHaveBeenCalled()
  })

  it.each([[429, 'unknown'], [529, 'usage']] as const)(
    'a busy %i answer with billing %s is 503 upstream_busy and never upstream_unavailable', async (status, billing) => {
      // Decision: upstream_unavailable says nothing was billed; a busy answer that may have billed is busy and unknown.
      const s = setup(billing === 'usage'
        ? { ok: false, kind: 'http_error', status, retryable: true, billing: 'usage', usage: { inputTokens: 40, outputTokens: 0 } }
        : { ok: false, kind: 'http_error', status, retryable: true, billing: 'unknown' })
      const r = await run(s)
      expect(r.status).toBe(503); expect(r.json).toMatchObject({ error: { code: 'upstream_busy' } })
      expect(s.docLedger.releaseDoc).not.toHaveBeenCalled()
    })

  it.each([[401, 'unknown'], [402, 'usage'], [403, 'unknown'], [404, 'usage']] as const)(
    'a settings status %i with billing %s is 502 upstream_error, never not_configured', async (status, billing) => {
      // Decision: not_configured promises nothing was billed; a failure that may have counted cannot say that.
      const s = setup(billing === 'usage'
        ? { ok: false, kind: 'http_error', status, retryable: false, billing: 'usage', usage: { inputTokens: 40, outputTokens: 0 } }
        : { ok: false, kind: 'http_error', status, retryable: false, billing: 'unknown' })
      const r = await run(s)
      expect(r.status).toBe(502); expect(r.json).toMatchObject({ error: { code: 'upstream_error' } })
      expect(s.docLedger.releaseDoc).not.toHaveBeenCalled()
    })

  it.each([['none', 503, 'not_configured'], ['unknown', 502, 'upstream_error'], ['usage', 502, 'upstream_error']] as const)(
    'an ownerAction failure with billing %s is %i %s', async (billing, answered, code) => {
      const outcome = (billing === 'usage'
        ? { ok: false, kind: 'http_error', status: 429, retryable: false, billing: 'usage', ownerAction: true,
          usage: { inputTokens: 40, outputTokens: 0 } }
        : { ok: false, kind: 'http_error', status: 429, retryable: false, billing, ownerAction: true }) as unknown as AnthropicOutcome
      const s = setup(outcome)
      const r = await run(s)
      expect(r.status).toBe(answered); expect(r.json).toMatchObject({ error: { code } })
      if (billing === 'none') expect(s.docLedger.releaseDoc).toHaveBeenCalledTimes(1)
    })
})
