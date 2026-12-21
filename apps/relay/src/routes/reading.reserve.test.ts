// PLAN3 3b T1: routes/reading.ts reserves input tokens on the measured request bytes on BOTH configuration paths
// (MODEL_CONFIG_JSON and MODELS_JSON), and answers a capped claimDoc with 429 limit_reached carrying the limit and its end.
import { describe, expect, it, vi } from 'vitest'
import { messageFor } from '@arzi/core/messages'
import { costMicroUsd, estimateMaxCost } from '@arzi/core/prices'
import type { ReadingRequest } from '@arzi/core/apiReading'
import type { Limits, Prices, UsageRecord } from '@arzi/core/types'
import type { Env } from '../env'
import type { AnthropicOutcome, AuthorizeResult, ModelConfig, PromptName, PromptRecord } from '../signatures'
import type { DocClaimResult, DocLimitRefusal, DocLedger, DocNeed } from '../signaturesReading'
import { parseModelsConfig } from '../modelsConfig'
import { readingTool } from '../upstream/readingSchema'
import { handleReading, type ReadingRouteDeps } from './reading'

const DOC = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const ACCOUNT = 'sub-1'
const MONTH = '2026-12'
const limits: Limits = { draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 150, followUpsPerDocument: 15,
  followUpWarnRemaining: 3, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 0 }
const config: ModelConfig = { drafting: 'model-d', light: 'model-l', anthropicVersion: 'v-test', timeoutMs: 30000,
  messagesUrl: 'https://api.anthropic.example/v1/messages', maxInputTokens: { 'model-d': 100000, 'model-l': 50000 },
  outputMode: 'json_schema' }
// Invented rates: 2 and 10 dollars for a million tokens.
const prices: Prices = { models: { 'model-d': { inputUsdPerMTok: 2, outputUsdPerMTok: 10 },
  'model-l': { inputUsdPerMTok: 2, outputUsdPerMTok: 10 } },
  ik: { searchMicroUsd: 1, docMicroUsd: 1, fragmentMicroUsd: 1, metaMicroUsd: 1 } }
const env = { ARZI_KV: {}, ARZI_PROMPTS: {}, USAGE_LEDGER: {}, GOOGLE_CLIENT_ID: 'c', ALLOWED_ORIGINS: 'https://app.example',
  LIMITS_JSON: JSON.stringify(limits), RELEASE_VERSION: 't', ANTHROPIC_API_KEY: 'k-test' } as unknown as Env
const record = (): UsageRecord => ({ month: MONTH, draftMatterIds: [], summaryReview: 1, ikSpendMicroUsd: 0 })
/** Empty common and task records: the system text is the join only, so the request bytes are easy to count. */
const EMPTY_PROMPTS: Partial<Record<PromptName, PromptRecord>> = {
  'system.common': { version: 'pv-1', text: '', tier: 'drafting', maxOutputTokens: 800, toolDescription: '' },
  'reading.summary': { version: 'pv-2', text: '', tier: 'drafting', maxOutputTokens: 800, toolDescription: '' },
  'reading.review': { version: 'pv-3', text: '', tier: 'drafting', maxOutputTokens: 800, toolDescription: '' },
}
/** Prompts for a reading in Hindi: the language record rides in the system text and is measured with it. */
const HINDI_PROMPTS: Partial<Record<PromptName, PromptRecord>> = {
  'system.common': { version: 'pv-1', text: '', tier: 'drafting', maxOutputTokens: 800, toolDescription: '' },
  'reading.summary': { version: 'pv-2', text: '', tier: 'drafting', maxOutputTokens: 800, toolDescription: '' },
  'system.language.hi': { version: 'pv-3', text: 'निर्देश', tier: 'drafting', maxOutputTokens: 800, toolDescription: '' },
}
/** MODELS_JSON for the second configuration path: the same models and invented rates, ceiling 200_000 like the ship. */
const MODELS = (ceiling = 200_000) => ({
  timeoutMs: 30000,
  anthropic: { version: 'v-test', outputMode: 'json_schema' },
  drafting: { provider: 'anthropic', model: 'model-d', maxInputTokens: ceiling, thinking: false },
  light: { provider: 'anthropic', model: 'model-l', maxInputTokens: ceiling, thinking: false },
})
const TOOL_BYTES = Buffer.byteLength(JSON.stringify(readingTool('reading_summary', '',
  { reference: false, ratio: false })))
const PAGE_PREFIX = Buffer.byteLength('Page 1:\n')
const body = (text: string): ReadingRequest => ({ task: 'reading_summary', docId: DOC, requestId: 'r1',
  part: { index: 0, count: 1 }, pages: [{ ref: 'page', n: 1, text }] })
const req = (b: unknown) => new Request('https://relay.example/v1/reading', { method: 'POST',
  headers: { authorization: 'Bearer t', 'content-type': 'application/json', origin: 'https://app.example' },
  body: JSON.stringify(b) })
const success: AnthropicOutcome = { ok: true, toolInput: { points: [] }, usage: { inputTokens: 100, outputTokens: 20 },
  truncated: false }

function setup(o: { claim?: DocClaimResult | DocLimitRefusal; config?: ModelConfig;
  modelsJson?: Record<string, unknown>; prompts?: Partial<Record<PromptName, PromptRecord>> } = {}) {
  const claimDoc = vi.fn(async (account: string, month: string, need: DocNeed): Promise<DocClaimResult> => {
    if (o.claim !== undefined) return o.claim as DocClaimResult
    return { ok: true, countsNew: true, followUpsUsed: 0, record: record(),
      reservation: { id: 'res-1', account, month, microUsd: need.maxCostMicroUsd, docId: need.docId, purpose: need.purpose } }
  })
  const docLedger = { claimDoc, settleDoc: vi.fn(async () => undefined), releaseDoc: vi.fn(async () => undefined) }
  const authorize = vi.fn(async (): Promise<AuthorizeResult> => ({ ok: true, email: 'advocate@example.com', account: ACCOUNT,
    month: MONTH, record: record(), limits, countsNew: false, reservation: null }))
  const prompts = o.prompts ?? EMPTY_PROMPTS
  const deps: ReadingRouteDeps = {
    verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) }, ledger: null,
    now: () => new Date('2026-12-13T00:00:00Z'), authorize,
    respond: vi.fn((status: number, b: unknown) => new Response(JSON.stringify(b), { status })),
    waitUntil: vi.fn(), docLedger: docLedger as unknown as DocLedger,
    prompts: { get: vi.fn(async (n: PromptName) => prompts[n] ?? null) },
    callAnthropic: vi.fn(async () => success), prices, config: o.config ?? config, estimate: vi.fn(estimateMaxCost),
    cost: vi.fn(() => 1234), fetchImpl: vi.fn() as unknown as typeof fetch,
    ...(o.modelsJson === undefined ? {}
      : { models: parseModelsConfig(JSON.stringify(o.modelsJson)), callProvider: vi.fn(async () => success) }),
  }
  return { deps, docLedger, authorize }
}

describe('handleReading: T1 measured reserve', () => {
  it('a 30 KB call at rates 2/10 reserves 31_000 x 2 + out x 10 micro', async () => {
    const s = setup()
    // system '\n\n' = 2 bytes, page prefix and tool schema are known, so the page brings the request to 30_000 bytes.
    const chars = 30_000 - 2 - PAGE_PREFIX - TOOL_BYTES
    const res = await handleReading(req(body('a'.repeat(chars))), env, s.deps)
    expect(res.status).toBe(200)
    expect(s.deps.estimate).toHaveBeenCalledWith({ maxInputTokens: 31_000, maxOutputTokens: 800,
      price: prices.models['model-d'] })
    expect(s.docLedger.claimDoc).toHaveBeenCalledWith(ACCOUNT, MONTH, expect.objectContaining({ maxCostMicroUsd: 70_000 }),
      limits)
  })

  it('a request at the ceiling reserves exactly as today (the whole ceiling)', async () => {
    const tight = { ...config, maxInputTokens: { ...config.maxInputTokens, 'model-d': 5_000 } }
    const s = setup({ config: tight })
    const chars = 4_000 - 2 - PAGE_PREFIX - TOOL_BYTES // bytes + 1000 = 5_000 = ceiling
    const res = await handleReading(req(body('a'.repeat(chars))), env, s.deps)
    expect(res.status).toBe(200)
    expect(s.deps.estimate).toHaveBeenCalledWith({ maxInputTokens: 5_000, maxOutputTokens: 800,
      price: prices.models['model-d'] })
    expect(s.docLedger.claimDoc).toHaveBeenCalledWith(ACCOUNT, MONTH, expect.objectContaining({ maxCostMicroUsd: 18_000 }),
      limits)
  })
})

describe('handleReading: T1 measured reserve on the MODELS_JSON path', () => {
  it.each(['reading_summary', 'reading_review'] as const)(
    'a 30 KB %s call reserves the measured bytes, not the whole 200_000-token ceiling', async (task) => {
      const s = setup({ modelsJson: MODELS() })
      const toolBytes = Buffer.byteLength(JSON.stringify(readingTool(task, '',
        { reference: false, ratio: false })))
      const chars = 30_000 - 2 - PAGE_PREFIX - toolBytes
      const b: ReadingRequest = { task, docId: DOC, requestId: 'r1', part: { index: 0, count: 1 },
        pages: [{ ref: 'page', n: 1, text: 'a'.repeat(chars) }] }
      const res = await handleReading(req(b), env, s.deps)
      expect(res.status).toBe(200)
      expect(s.deps.estimate).toHaveBeenCalledWith({ maxInputTokens: 31_000, maxOutputTokens: 800,
        price: prices.models['model-d'] })
      expect(s.docLedger.claimDoc).toHaveBeenCalledWith(ACCOUNT, MONTH,
        expect.objectContaining({ maxCostMicroUsd: 70_000 }), limits)
      // The whole ceiling would have been 400_000 + 8_000 = 408_000 micro at rates 2/10.
      expect(408_000).toBeGreaterThan(70_000)
    })

  it('a request at the models-path ceiling reserves exactly the whole ceiling', async () => {
    const s = setup({ modelsJson: MODELS(5_000) })
    const chars = 4_000 - 2 - PAGE_PREFIX - TOOL_BYTES // bytes + 1000 = 5_000 = ceiling
    const res = await handleReading(req(body('a'.repeat(chars))), env, s.deps)
    expect(res.status).toBe(200)
    expect(s.deps.estimate).toHaveBeenCalledWith({ maxInputTokens: 5_000, maxOutputTokens: 800,
      price: prices.models['model-d'] })
    expect(s.docLedger.claimDoc).toHaveBeenCalledWith(ACCOUNT, MONTH,
      expect.objectContaining({ maxCostMicroUsd: 18_000 }), limits)
  })

  it('a long Hindi page counts every byte of Devanagari and the Hindi language record, never the character count', async () => {
    const s = setup({ modelsJson: MODELS(), prompts: HINDI_PROMPTS })
    const hindi = 'क'.repeat(20_000) // 20_000 characters, 60_000 UTF-8 bytes
    const b: ReadingRequest = { task: 'reading_summary', docId: DOC, requestId: 'r1', part: { index: 0, count: 1 },
      pages: [{ ref: 'page', n: 1, text: hindi }], language: 'hi' }
    const res = await handleReading(req(b), env, s.deps)
    expect(res.status).toBe(200)
    const system = ['', '', 'निर्देश'].join('\n\n')
    const measured = Buffer.byteLength(system) + Buffer.byteLength(`Page 1:\n${hindi}`) + TOOL_BYTES + 1000
    expect(Buffer.byteLength(hindi)).toBe(60_000)
    expect(measured).toBeGreaterThan(60_000) // bytes, not the 20_000 characters
    expect(measured).toBeLessThan(200_000) // under the ceiling, so the reserve is the measured sum
    expect(s.deps.estimate).toHaveBeenCalledWith({ maxInputTokens: measured, maxOutputTokens: 800,
      price: prices.models['model-d'] })
    expect(s.docLedger.claimDoc).toHaveBeenCalledWith(ACCOUNT, MONTH, expect.objectContaining({
      maxCostMicroUsd: estimateMaxCost({ maxInputTokens: measured, maxOutputTokens: 800,
        price: prices.models['model-d']! }) }), limits)
  })
})

describe('handleReading: the reserve bounds the largest possible answer', () => {
  it('the cost of the biggest answer (all reserved input, the full output limit, cached input at its price) never exceeds the reserve', async () => {
    for (const modelsJson of [undefined, MODELS()]) {
      const s = setup(modelsJson === undefined ? {} : { modelsJson })
      const chars = 30_000 - 2 - PAGE_PREFIX - TOOL_BYTES
      const res = await handleReading(req(body('a'.repeat(chars))), env, s.deps)
      expect(res.status).toBe(200)
      const args = (s.deps.estimate as unknown as { mock: { calls: Array<[{
        maxInputTokens: number; maxOutputTokens: number; price: { inputUsdPerMTok: number; outputUsdPerMTok: number } }]> } })
        .mock.calls[0]![0]
      expect(args.maxInputTokens).toBeLessThanOrEqual(200_000) // never above the ceiling
      const reserved = (s.docLedger.claimDoc.mock.calls[0]![2] as { maxCostMicroUsd: number }).maxCostMicroUsd
      const price = prices.models['model-d']!
      expect(reserved).toBe(estimateMaxCost({ maxInputTokens: args.maxInputTokens,
        maxOutputTokens: args.maxOutputTokens, price }))
      expect(costMicroUsd({ inputTokens: args.maxInputTokens, outputTokens: args.maxOutputTokens }, price))
        .toBeLessThanOrEqual(reserved)
      const cachedPrice = { ...price, cachedInputUsdPerMTok: 0.5 }
      expect(costMicroUsd({ inputTokens: args.maxInputTokens, outputTokens: args.maxOutputTokens,
        cachedInputTokens: args.maxInputTokens }, cachedPrice)).toBeLessThanOrEqual(reserved)
      expect(estimateMaxCost({ maxInputTokens: 200_000, maxOutputTokens: args.maxOutputTokens, price }))
        .toBeGreaterThanOrEqual(reserved)
    }
  })
})

describe('handleReading: limit_reached is 429 with the limit and its end', () => {
  it.each([['day_drafts', 1766000000000], ['period_dollars', null]] as const)(
    'limit %s untilMs %s is carried in the body and nothing is called', async (limit, untilMs) => {
      const claim: DocLimitRefusal = { ok: false, reason: 'limit_reached', stop: { limit, untilMs },
        followUpsUsed: 0, record: record() }
      const s = setup({ claim })
      const res = await handleReading(req(body('page text')), env, s.deps)
      expect(res.status).toBe(429)
      const text = await res.text()
      expect(JSON.parse(text)).toEqual({ error: { code: 'limit_reached', message: messageFor('limit_reached') },
        limit, untilMs })
      expect(s.deps.callAnthropic).not.toHaveBeenCalled()
      expect(s.docLedger.settleDoc).not.toHaveBeenCalled()
    })
})
