// PLAN3 piece A6: POST /v1/reading passes the paper of the call in its one claimDoc and hands the reservation it
// got back unchanged to settleDoc and releaseDoc (its period and paper ride along). Setup copied from reading.test.ts.
import { describe, expect, it, vi } from 'vitest'
import type { ReadingRequest } from '@arzi/core/apiReading'
import type { Limits, Prices, UsageRecord } from '@arzi/core/types'
import type { Env } from '../env'
import type { AnthropicOutcome, AuthorizeResult, ModelConfig, PromptName, PromptRecord } from '../signatures'
import type { DocClaimResult, DocLedger, DocNeed, DocReservation } from '../signaturesReading'
import { handleReading, type ReadingRouteDeps } from './reading'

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
const joinBody = (purpose: 'summary' | 'review') => ({ task: 'reading_join', docId: DOC, requestId: 'r1',
  part: { index: 0, count: 1 }, pages: [], purpose, partResults: [{ points: [] }, { points: [] }] })
const req = (b: unknown) => new Request('https://relay.example/v1/reading', { method: 'POST',
  headers: { authorization: 'Bearer t', 'content-type': 'application/json', origin: 'https://app.example' },
  body: JSON.stringify(b) })
const success: AnthropicOutcome = { ok: true, toolInput: { points: [] }, usage: { inputTokens: 100, outputTokens: 20 }, truncated: false }

function setup(o: { outcome?: AnthropicOutcome } = {}) {
  const made: DocReservation[] = []
  const claimDoc = vi.fn(async (account: string, month: string, need: DocNeed & { paper?: string }): Promise<DocClaimResult> => {
    // The reservation carries the new optional fields (PLAN3 K12); they must come back on settleDoc and releaseDoc.
    const reservation: DocReservation = { id: 'res-1', account, month, microUsd: need.maxCostMicroUsd, docId: need.docId,
      purpose: need.purpose, period: 2, paper: need.paper }
    made.push(reservation)
    return { ok: true, countsNew: true, followUpsUsed: need.purpose === 'followup' ? 1 : 0, record: record(), reservation }
  })
  const settleDoc = vi.fn(async (_r: DocReservation, _actual: number, _failed?: 'failed') => undefined)
  const releaseDoc = vi.fn(async (_r: DocReservation) => undefined)
  const docLedger = { claimDoc, settleDoc, releaseDoc }
  const authorize = vi.fn(async (): Promise<AuthorizeResult> => ({ ok: true, email: 'advocate@example.com', account: ACCOUNT,
    month: MONTH, record: record(0), limits, countsNew: false, reservation: null }))
  const deps: ReadingRouteDeps = {
    verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) }, ledger: null,
    now: () => new Date('2026-12-13T00:00:00Z'), authorize,
    respond: vi.fn((status: number, b: unknown) => new Response(JSON.stringify(b), { status })), waitUntil: vi.fn(),
    docLedger: docLedger as DocLedger, prompts: { get: vi.fn(async (n: PromptName) => PROMPTS[n] ?? null) },
    callAnthropic: vi.fn(async () => o.outcome ?? success), prices, config, estimate: vi.fn(() => 5000), cost: vi.fn(() => 1234),
    fetchImpl: vi.fn() as unknown as typeof fetch,
  }
  return { deps, docLedger, made }
}

const needOf = (s: ReturnType<typeof setup>): Record<string, unknown> =>
  s.docLedger.claimDoc.mock.calls[0]?.[2] as unknown as Record<string, unknown>

describe('handleReading: the paper kind rides on the claimDoc need', () => {
  it('a summary is the paper summary', async () => {
    const s = setup()
    const res = await handleReading(req(body()), env, s.deps)
    expect(res.status).toBe(200)
    expect(needOf(s)).toMatchObject({ docId: DOC, purpose: 'read', maxCostMicroUsd: 5000, paper: 'summary' })
  })

  it('a review is the paper review', async () => {
    const s = setup()
    const res = await handleReading(req(body({ task: 'reading_review' })), env, s.deps)
    expect(res.status).toBe(200)
    expect(needOf(s).paper).toBe('review')
  })

  it('a follow-up is the paper followup whatever its question', async () => {
    const s = setup()
    const res = await handleReading(req(body({ task: 'reading_followup', question: 'Was the notice admitted?' })), env, s.deps)
    expect(res.status).toBe(200)
    expect(needOf(s)).toMatchObject({ purpose: 'followup', paper: 'followup' })
  })

  it('a join is counted under the reading it joins', async () => {
    const review = setup()
    expect((await handleReading(req(joinBody('review')), env, review.deps)).status).toBe(200)
    expect(needOf(review).paper).toBe('review')
    const summary = setup()
    expect((await handleReading(req(joinBody('summary')), env, summary.deps)).status).toBe(200)
    expect(needOf(summary).paper).toBe('summary')
  })
})

describe('handleReading: the reservation is handed through unchanged', () => {
  it('settleDoc gets the very reservation the claim returned, with its period and paper', async () => {
    const s = setup()
    const res = await handleReading(req(body({ task: 'reading_review' })), env, s.deps)
    expect(res.status).toBe(200)
    expect(s.made).toHaveLength(1)
    expect(s.docLedger.settleDoc).toHaveBeenCalledTimes(1)
    const passed = s.docLedger.settleDoc.mock.calls[0]?.[0]
    expect(passed).toBe(s.made[0])
    expect(passed).toMatchObject({ id: 'res-1', period: 2, paper: 'review' })
  })

  it('a failed settleDoc (unknown billing) gets the same reservation and the failed word', async () => {
    const s = setup({ outcome: { ok: false, kind: 'timeout', status: null, retryable: true, billing: 'unknown' } })
    await handleReading(req(body()), env, s.deps)
    expect(s.docLedger.settleDoc.mock.calls[0]?.[0]).toBe(s.made[0])
    expect(s.docLedger.settleDoc.mock.calls[0]?.[2]).toBe('failed')
  })

  it('a releaseDoc gets the same reservation, with its period and paper', async () => {
    const s = setup({ outcome: { ok: false, kind: 'http_error', status: 500, retryable: true, billing: 'none' } })
    const res = await handleReading(req(body({ task: 'reading_followup', question: 'Any more?' })), env, s.deps)
    expect(res.status).toBe(502)
    expect(s.docLedger.releaseDoc).toHaveBeenCalledTimes(1)
    expect(s.docLedger.releaseDoc.mock.calls[0]?.[0]).toBe(s.made[0])
    expect(s.made[0]).toMatchObject({ period: 2, paper: 'followup' })
  })
})
