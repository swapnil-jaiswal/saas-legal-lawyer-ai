// Fault hunt H3: a model answer whose shape is not a reading result at all ('malformed') is a failed call, like one
// whose every point is unusable: it is billed, the unit is given back, and the advocate is told it failed.
import { describe, expect, it, vi } from 'vitest'
import type { Limits, Prices, UsageRecord } from '@arzi/core/types'
import type { Env } from '../env'
import type { AnthropicOutcome, AuthorizeResult, ModelConfig, PromptName, PromptRecord } from '../signatures'
import type { DocClaimResult, DocLedger, DocNeed } from '../signaturesReading'
import { handleReading, type ReadingRouteDeps } from './reading'

const DOC = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const INPUT = 'Zorvan Quillfeather admits the notice'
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
  ANTHROPIC_API_KEY: 'test-key' } as unknown as Env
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

describe('POST /v1/reading: a malformed model answer is a failed call', () => {
  it('settles a points field that is not a list as failed, billed, and answers 502 upstream_error', async () => {
    const s = setup({ ok: true, toolInput: { points: 'not-a-list' }, usage: { inputTokens: 100, outputTokens: 20 },
      truncated: false })
    const r = await run(s)
    expect(r.status).toBe(502)
    expect(r.json).toMatchObject({ error: { code: 'upstream_error' } })
    expect(s.docLedger.settleDoc).toHaveBeenCalledTimes(1)
    expect(s.docLedger.settleDoc).toHaveBeenCalledWith(expect.objectContaining({ id: 'res-1' }), 1234, 'failed')
    expect(s.docLedger.releaseDoc).not.toHaveBeenCalled()
  })

  it('settles a null model answer as failed and gives a follow-up back', async () => {
    const s = setup({ ok: true, toolInput: null, usage: { inputTokens: 100, outputTokens: 20 }, truncated: false })
    const r = await run(s, body({ task: 'reading_followup', question: 'Was the notice admitted?' }))
    expect(r.status).toBe(502)
    expect(s.docLedger.settleDoc).toHaveBeenCalledWith(expect.objectContaining({ id: 'res-1' }), 1234, 'failed')
    expect(r.json).toMatchObject({ error: { code: 'upstream_error' } })
  })
})
