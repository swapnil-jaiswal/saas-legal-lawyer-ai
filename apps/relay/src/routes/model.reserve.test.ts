// PLAN3 3b T1: routes/model.ts reserves input tokens on the measured request bytes on BOTH configuration paths
// (MODEL_CONFIG_JSON and MODELS_JSON), and answers a capped claim with 429 limit_reached carrying the limit and its end.
import { describe, expect, it, vi } from 'vitest'
import { messageFor } from '@arzi/core/messages'
import { costMicroUsd, estimateMaxCost } from '@arzi/core/prices'
import type { Limits, Prices, UsageRecord } from '@arzi/core/types'
import type { Env } from '../env'
import type { AnthropicOutcome, AuthorizeResult, ClaimResult, ModelConfig, ModelRouteDeps, PromptName,
  PromptRecord, UsageLedger } from '../signatures'
import { parseModelsConfig } from '../modelsConfig'
import { handleModel } from './model'

const MATTER = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const ACCOUNT = 'sub-1'
const MONTH = '2026-12'
const limits: Limits = { draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 2_000_000 }
const config: ModelConfig = { drafting: 'model-d', light: 'model-l', anthropicVersion: 'v-test', timeoutMs: 30000,
  messagesUrl: 'https://api.anthropic.example/v1/messages', maxInputTokens: { 'model-d': 100000, 'model-l': 50000 },
  outputMode: 'json_schema' }
// Invented rates: 2 and 10 dollars for a million tokens.
const prices: Prices = { models: { 'model-d': { inputUsdPerMTok: 2, outputUsdPerMTok: 10 },
  'model-l': { inputUsdPerMTok: 2, outputUsdPerMTok: 10 } },
  ik: { searchMicroUsd: 1, docMicroUsd: 1, fragmentMicroUsd: 1, metaMicroUsd: 1 } }
/** MODELS_JSON for the second configuration path: the same models and invented rates, ceiling 200_000 like the ship. */
const MODELS = (ceiling = 200_000) => ({
  timeoutMs: 30000,
  anthropic: { version: 'v-test', outputMode: 'json_schema' },
  drafting: { provider: 'anthropic', model: 'model-d', maxInputTokens: ceiling, thinking: false },
  light: { provider: 'anthropic', model: 'model-l', maxInputTokens: ceiling, thinking: false },
})
const env = { ARZI_KV: { put: vi.fn() }, ARZI_PROMPTS: { put: vi.fn() }, USAGE_LEDGER: {}, GOOGLE_CLIENT_ID: 'c',
  ALLOWED_ORIGINS: 'https://app.example', LIMITS_JSON: JSON.stringify(limits), RELEASE_VERSION: 't',
  ANTHROPIC_API_KEY: 'k-test' } as unknown as Env
const record = (): UsageRecord => ({ month: MONTH, draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 0 })
/** Empty common and task records: the system text is the join only, so the request bytes are easy to count. */
const EMPTY_PROMPTS: Partial<Record<PromptName, PromptRecord>> = {
  'system.common': { version: 'pv-1', text: '', tier: 'light', maxOutputTokens: 800, toolDescription: '' },
  extract: { version: 'pv-2', text: '', tier: 'light', maxOutputTokens: 800, toolDescription: '' },
}
/** Prompts for a draft in Hindi: the language record rides in the system text and is measured with it. */
const HINDI_PROMPTS: Partial<Record<PromptName, PromptRecord>> = {
  'system.common': { version: 'pv-1', text: 'COMMON', tier: 'light', maxOutputTokens: 800, toolDescription: '' },
  'section.synopsis': { version: 'pv-2', text: 'TASK', tier: 'light', maxOutputTokens: 4000, toolDescription: '' },
  'system.language.hi': { version: 'pv-3', text: 'निर्देश', tier: 'light', maxOutputTokens: 800, toolDescription: '' },
}
/** The serialized tool the route sends, measured so the total request size is exact. */
const TOOL_BYTES = Buffer.byteLength(JSON.stringify({ name: 't' }))
const body = (chars: number) => ({ task: 'extract', matterId: MATTER, requestId: 'r1', maskedText: 'a'.repeat(chars) })
const req = (b: unknown) => new Request('https://relay.example/v1/model', { method: 'POST',
  headers: { authorization: 'Bearer t', 'content-type': 'application/json', origin: 'https://app.example' },
  body: JSON.stringify(b) })
const success: AnthropicOutcome = { ok: true, toolInput: { paragraphs: [] }, usage: { inputTokens: 100, outputTokens: 20 },
  truncated: false }

function setup(o: { claim?: ClaimResult; config?: ModelConfig; modelsJson?: Record<string, unknown>;
  prompts?: Partial<Record<PromptName, PromptRecord>> } = {}) {
  const claim = vi.fn(async (account: string, month: string, need: Parameters<UsageLedger['claim']>[2]):
    Promise<ClaimResult> => o.claim ?? { ok: true, countsNew: true, record: record(),
      reservation: { id: 'res-1', kind: 'model', account, month, microUsd: need.maxCostMicroUsd } })
  const ledger = { getUsage: vi.fn(async () => record()), claim, claimIk: vi.fn(),
    settle: vi.fn(async () => undefined), release: vi.fn(async () => undefined), totalSpend: vi.fn(async () => 0) }
  const authorize = vi.fn(async (): Promise<AuthorizeResult> => ({ ok: true, email: 'advocate@example.com', account: ACCOUNT,
    month: MONTH, record: record(), limits, countsNew: false, reservation: null }))
  const prompts = o.prompts ?? EMPTY_PROMPTS
  const deps: ModelRouteDeps = {
    verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) },
    ledger: ledger as unknown as UsageLedger, now: () => new Date('2026-12-13T00:00:00Z'), authorize,
    respond: vi.fn((status: number, body: unknown) => new Response(JSON.stringify(body), { status })),
    waitUntil: vi.fn(), prompts: { get: vi.fn(async (n: PromptName) => prompts[n] ?? null) },
    callAnthropic: vi.fn(async () => success), toolFor: vi.fn(() => ({ name: 't' } as never)),
    promptNameFor: vi.fn((r): PromptName =>
      r.task === 'draft_section' ? 'section.synopsis' : r.task), prices, config: o.config ?? config,
    estimate: vi.fn(estimateMaxCost),
    cost: vi.fn(() => 1234), fetchImpl: vi.fn() as unknown as typeof fetch,
    ...(o.modelsJson === undefined ? {}
      : { models: parseModelsConfig(JSON.stringify(o.modelsJson)), callProvider: vi.fn(async () => success) }),
  }
  return { deps, ledger, authorize }
}

describe('handleModel: T1 measured reserve on the MODEL_CONFIG_JSON path', () => {
  it('a 30 KB call at rates 2/10 reserves 31_000 x 2 + out x 10 micro', async () => {
    const s = setup()
    // system '\n\n' = 2 bytes, tool = TOOL_BYTES, so maskedText brings the request to exactly 30_000 bytes.
    const masked = 30_000 - 2 - TOOL_BYTES
    const res = await handleModel(req(body(masked)), env, s.deps)
    expect(res.status).toBe(200)
    expect(s.deps.estimate).toHaveBeenCalledWith({ maxInputTokens: 31_000, maxOutputTokens: 800,
      price: prices.models['model-l'] })
    expect(s.ledger.claim).toHaveBeenCalledWith(ACCOUNT, MONTH, expect.objectContaining({ maxCostMicroUsd: 70_000 }),
      limits)
  })

  it('a request at the ceiling reserves exactly as today (the whole ceiling)', async () => {
    const tight = { ...config, maxInputTokens: { ...config.maxInputTokens, 'model-l': 5_000 } }
    const s = setup({ config: tight })
    const masked = 4_000 - 2 - TOOL_BYTES // bytes + 1000 = 5_000 = ceiling
    const res = await handleModel(req(body(masked)), env, s.deps)
    expect(res.status).toBe(200)
    expect(s.deps.estimate).toHaveBeenCalledWith({ maxInputTokens: 5_000, maxOutputTokens: 800,
      price: prices.models['model-l'] })
    expect(s.ledger.claim).toHaveBeenCalledWith(ACCOUNT, MONTH, expect.objectContaining({ maxCostMicroUsd: 18_000 }),
      limits)
  })
})

describe('handleModel: T1 measured reserve on the MODELS_JSON path', () => {
  it('a 30 KB call reserves the measured bytes, not the whole 200_000-token ceiling', async () => {
    const s = setup({ modelsJson: MODELS() })
    const masked = 30_000 - 2 - TOOL_BYTES
    const res = await handleModel(req(body(masked)), env, s.deps)
    expect(res.status).toBe(200)
    expect(s.deps.estimate).toHaveBeenCalledWith({ maxInputTokens: 31_000, maxOutputTokens: 800,
      price: prices.models['model-l'] })
    expect(s.ledger.claim).toHaveBeenCalledWith(ACCOUNT, MONTH, expect.objectContaining({ maxCostMicroUsd: 70_000 }),
      limits)
    // The whole ceiling would have been 400_000 + 8_000 = 408_000 micro at rates 2/10.
    expect(408_000).toBeGreaterThan(70_000)
    expect(s.deps.callProvider).toHaveBeenCalledTimes(1)
    expect(s.deps.callAnthropic).not.toHaveBeenCalled()
  })

  it('a request at the models-path ceiling reserves exactly the whole ceiling', async () => {
    const s = setup({ modelsJson: MODELS(5_000) })
    const masked = 4_000 - 2 - TOOL_BYTES // bytes + 1000 = 5_000 = ceiling
    const res = await handleModel(req(body(masked)), env, s.deps)
    expect(res.status).toBe(200)
    expect(s.deps.estimate).toHaveBeenCalledWith({ maxInputTokens: 5_000, maxOutputTokens: 800,
      price: prices.models['model-l'] })
    expect(s.ledger.claim).toHaveBeenCalledWith(ACCOUNT, MONTH, expect.objectContaining({ maxCostMicroUsd: 18_000 }),
      limits)
  })

  it('a long Hindi draft counts the language record and every byte of Devanagari, never the character count', async () => {
    const s = setup({ modelsJson: MODELS(), prompts: HINDI_PROMPTS })
    const hindi = 'क'.repeat(20_000) // 20_000 characters, 60_000 UTF-8 bytes
    const matter = { parties: [], facts: [], chronology: [], annexures: [], interview: [], answers: [],
      reliefSought: hindi, impugnedOrder: null, stay: { sought: false, interimRelief: '' } }
    const draft = { task: 'draft_section', matterId: MATTER, requestId: 'r1', sectionId: 'synopsis', matter,
      context: [], authorities: [], language: 'hi' }
    const res = await handleModel(req(draft), env, s.deps)
    expect(res.status).toBe(200)
    const systemBytes = Buffer.byteLength(['COMMON', 'TASK', 'निर्देश'].join('\n\n'))
    const userBytes = Buffer.byteLength(JSON.stringify({ matter, context: [], authorities: [] }))
    const measured = systemBytes + userBytes + TOOL_BYTES + 1000
    expect(Buffer.byteLength(hindi)).toBe(60_000)
    expect(measured).toBeGreaterThan(60_000) // bytes, not the 20_000 characters
    expect(measured).toBeLessThan(200_000) // under the ceiling, so the reserve is the measured sum
    expect(s.deps.estimate).toHaveBeenCalledWith({ maxInputTokens: measured, maxOutputTokens: 4000,
      price: prices.models['model-l'] })
    const expectedCost = estimateMaxCost({ maxInputTokens: measured, maxOutputTokens: 4000,
      price: prices.models['model-l']! })
    expect(s.ledger.claim).toHaveBeenCalledWith(ACCOUNT, MONTH, expect.objectContaining({ maxCostMicroUsd: expectedCost }),
      limits)
  })
})

describe('handleModel: the reserve bounds the largest possible answer', () => {
  it('the cost of the biggest answer (all reserved input, the full output limit, cached input at its price) never exceeds the reserve', async () => {
    for (const modelsJson of [undefined, MODELS()]) {
      const s = setup(modelsJson === undefined ? {} : { modelsJson })
      const masked = 30_000 - 2 - TOOL_BYTES
      const res = await handleModel(req(body(masked)), env, s.deps)
      expect(res.status).toBe(200)
      const args = (s.deps.estimate as unknown as { mock: { calls: Array<[{
        maxInputTokens: number; maxOutputTokens: number; price: { inputUsdPerMTok: number; outputUsdPerMTok: number } }]> } })
        .mock.calls[0]![0]
      expect(args.maxInputTokens).toBeLessThanOrEqual(200_000) // never above the ceiling
      const reserved = (s.ledger.claim.mock.calls[0]![2] as { maxCostMicroUsd: number }).maxCostMicroUsd
      const price = prices.models['model-l']!
      expect(reserved).toBe(estimateMaxCost({ maxInputTokens: args.maxInputTokens,
        maxOutputTokens: args.maxOutputTokens, price }))
      // The largest answer the limits allow: every reserved input token and the whole output limit.
      expect(costMicroUsd({ inputTokens: args.maxInputTokens, outputTokens: args.maxOutputTokens }, price))
        .toBeLessThanOrEqual(reserved)
      // Cached input at a valid cached price (not above the input price) can only cost less.
      const cachedPrice = { ...price, cachedInputUsdPerMTok: 0.5 }
      expect(costMicroUsd({ inputTokens: args.maxInputTokens, outputTokens: args.maxOutputTokens,
        cachedInputTokens: args.maxInputTokens }, cachedPrice)).toBeLessThanOrEqual(reserved)
      // And the whole ceiling would have reserved more, never less.
      expect(estimateMaxCost({ maxInputTokens: 200_000, maxOutputTokens: args.maxOutputTokens, price }))
        .toBeGreaterThanOrEqual(reserved)
    }
  })
})

describe('handleModel: limit_reached is 429 with the limit and its end', () => {
  it.each([[1766000000000], [null]])('untilMs %s is carried in the body and nothing is called', async (untilMs) => {
    const claim: ClaimResult = { ok: false, reason: 'limit_reached',
      stop: { limit: 'day_dollars', untilMs }, record: record() }
    const s = setup({ claim })
    const res = await handleModel(req(body(100)), env, s.deps)
    expect(res.status).toBe(429)
    const text = await res.text()
    expect(JSON.parse(text)).toEqual({ error: { code: 'limit_reached', message: messageFor('limit_reached') },
      limit: 'day_dollars', untilMs })
    expect(s.deps.callAnthropic).not.toHaveBeenCalled()
    expect(s.ledger.settle).not.toHaveBeenCalled()
  })
})
