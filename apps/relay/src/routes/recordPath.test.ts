// M2c: the stored model settings record used in each request. Invented names, prices and text only.
import { describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { ModelPrice, Limits, Prices, UsageRecord } from '@arzi/core/types'
import type { ModelRequest } from '@arzi/core/api'
import type { Env } from '../env'
import type { AnthropicCall, AnthropicOutcome, AuthorizeResult, ClaimResult, ModelConfig, PromptName, PromptRecord, UsageLedger } from '../signatures'
import type { DocClaimResult, DocLedger } from '../signaturesReading'
import { parseModelsConfig } from '../modelsConfig'
import { PROVIDER_ENDPOINTS } from '../signaturesProvider'
import type { ModelTarget, ModelsConfig, ProviderOutcome } from '../signaturesProvider'
import { handleModel } from './model'
import { handleReading, type ReadingRouteDeps } from './reading'
import { handleReadingEstimate, type ReadingEstimateRouteDeps } from './readingEstimate'

const MATTER = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const DOC = MATTER
const ACCOUNT = 'sub-1'
const MONTH = '2026-12'
const KEY = ['sk', 'test', 'Mirel', '9913'].join('-')
const INPUT = 'Zorvan Quillfeather received the notice'
const limits: Limits = { draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 2_000_000 }
const config: ModelConfig = { drafting: 'model-d', light: 'model-l', anthropicVersion: 'v-test', timeoutMs: 30000,
  messagesUrl: PROVIDER_ENDPOINTS.anthropic, maxInputTokens: { 'model-d': 100000, 'model-l': 50000 }, outputMode: 'json_schema' }
const prices: Prices = { models: { 'model-d': { inputUsdPerMTok: 3, outputUsdPerMTok: 9 }, 'model-l': { inputUsdPerMTok: 1, outputUsdPerMTok: 2 } },
  ik: { searchMicroUsd: 1, docMicroUsd: 1, fragmentMicroUsd: 1, metaMicroUsd: 1 } }
const env = { ARZI_KV: { put: vi.fn() }, ARZI_PROMPTS: { put: vi.fn() }, USAGE_LEDGER: undefined, GOOGLE_CLIENT_ID: 'c',
  ALLOWED_ORIGINS: 'https://app.example', LIMITS_JSON: JSON.stringify(limits), RELEASE_VERSION: 't', ANTHROPIC_API_KEY: KEY } as unknown as Env
const usage = (): UsageRecord => ({ month: MONTH, draftMatterIds: [MATTER], summaryReview: 1, ikSpendMicroUsd: 0 })
const prompt = (text: string, tier: PromptRecord['tier']): PromptRecord => ({ version: 'pv-' + text, text, tier, maxOutputTokens: 800, toolDescription: 'TD-' + text })
const PROMPTS: Partial<Record<PromptName, PromptRecord>> = { 'system.common': prompt('COMMON', 'light'), 'system.language.hi': prompt('LANG', 'light'),
  extract: prompt('EXTRACT', 'light'), 'section.grounds': prompt('GROUNDS', 'drafting'), revise: prompt('REVISE', 'drafting'),
  'revise.changes': prompt('CHANGES', 'drafting'), support_check: prompt('SUPPORT', 'light'),
  'reading.summary': prompt('SUM', 'drafting'), 'reading.review': prompt('REV', 'drafting'), 'reading.followup': prompt('FUP', 'drafting'),
  'reading.join': prompt('JOIN', 'drafting') }
const matter = { parties: [], facts: [{ id: 'f1', text: INPUT }], chronology: [], annexures: [], interview: [], impugnedOrder: null,
  reliefSought: '', stay: { sought: false, interimRelief: '' }, answers: [] }
const modelBodies = (): { task: ModelRequest['task']; body: Record<string, unknown> }[] => {
  const base = { task: 'extract' as const, matterId: MATTER, requestId: 'r1' }
  return [
    { task: 'extract', body: { ...base, maskedText: INPUT } },
    { task: 'draft_section', body: { task: 'draft_section', matterId: MATTER, requestId: 'r1', sectionId: 'grounds', matter, context: [], authorities: [] } },
    { task: 'draft_section', body: { task: 'draft_section', matterId: MATTER, requestId: 'r1', sectionId: 'grounds', matter, context: [], authorities: [], language: 'hi' } },
    { task: 'revise_section', body: { task: 'revise_section', matterId: MATTER, requestId: 'r1', sectionId: 'grounds', matter, context: [], authorities: [],
      current: { sectionId: 'grounds', paragraphs: [] }, instruction: INPUT } },
    { task: 'revise_section', body: { task: 'revise_section', matterId: MATTER, requestId: 'r1', sectionId: 'grounds', matter, context: [], authorities: [],
      current: { sectionId: 'grounds', paragraphs: [] }, instruction: INPUT, language: 'hi' } },
    { task: 'support_check', body: { task: 'support_check', matterId: MATTER, requestId: 'r1', proposition: INPUT, passage: 'p' } },
  ]
}
const readingBodies = (): { task: string; body: Record<string, unknown> }[] => ['reading_summary', 'reading_review', 'reading_followup', 'reading_join'].map((task) => ({
  task, body: { task, docId: DOC, requestId: 'r1', part: { index: 0, count: 1 }, pages: [{ ref: 'page', n: 1, text: INPUT }],
    ...(task === 'reading_followup' ? { question: 'Was it admitted?' } : {}), language: 'hi' },
}))
const req = (body: unknown) => new Request('https://relay.example/v1/model', { method: 'POST',
  headers: { authorization: 'Bearer t', 'content-type': 'application/json', origin: 'https://app.example' }, body: JSON.stringify(body) })
const success: AnthropicOutcome = { ok: true, toolInput: { paragraphs: [] }, usage: { inputTokens: 100, outputTokens: 20 }, truncated: false }
const C = { 'model-d': { inputUsdPerMTok: 3, outputUsdPerMTok: 9 }, 'model-l': { inputUsdPerMTok: 1, outputUsdPerMTok: 2 } }
const costOf = (p: ModelPrice | undefined): number => (p === undefined ? -1 : Math.round(p.inputUsdPerMTok * 1000 + p.outputUsdPerMTok * 100))

const recordOf = (model = 'model-r1', price: ModelPrice = { inputUsdPerMTok: 7, outputUsdPerMTok: 11 }): string => JSON.stringify({
  v: 1, rev: 1, versions: { 'ver-a': { family: 'opus', model, maxInputTokens: 90000, thinking: false, price, testedAt: null } },
  groups: { facts: { version: 'ver-a', level: 'low' }, read: { version: 'ver-a', level: 'low' } }, previous: {},
})
const modelsJson = (): ModelsConfig => parseModelsConfig(JSON.stringify({
  timeoutMs: 30000, anthropic: { version: 'v-test', outputMode: 'json_schema' },
  drafting: { provider: 'anthropic', model: 'model-d', maxInputTokens: 100000, thinking: false },
  light: { provider: 'anthropic', model: 'model-l', maxInputTokens: 50000, thinking: false },
})) as ModelsConfig

function modelSetup(o: { models?: ModelsConfig | null; record?: string | Error | null; outcome?: AnthropicOutcome } = {}) {
  const claim = vi.fn(async (account: string, month: string, need: { maxCostMicroUsd: number }): Promise<ClaimResult> => ({
    ok: true, countsNew: true, record: usage(), reservation: { id: 'res-1', kind: 'model', account, month, microUsd: need.maxCostMicroUsd } }))
  const ledger = { getUsage: vi.fn(async () => usage()), claim, claimIk: vi.fn(), settle: vi.fn(async () => undefined),
    release: vi.fn(async () => undefined), totalSpend: vi.fn(async () => 0),
    getModelsRecord: vi.fn(async () => { if (o.record instanceof Error) throw o.record; return o.record ?? null }) }
  const authorize = vi.fn(async (): Promise<AuthorizeResult> => ({ ok: true, email: 'advocate@example.com', account: ACCOUNT, month: MONTH,
    record: usage(), limits, countsNew: false, reservation: null }))
  const callProvider = vi.fn(async (_t: ModelTarget, _c: AnthropicCall): Promise<ProviderOutcome> => o.outcome ?? success)
  const deps = { verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) }, ledger: ledger as unknown as UsageLedger,
    now: () => new Date('2026-12-13T00:00:00Z'), authorize, respond: vi.fn((status: number, body: unknown) => new Response(JSON.stringify(body), { status })),
    waitUntil: vi.fn(), prompts: { get: vi.fn(async (n: PromptName) => PROMPTS[n] ?? null) },
    callAnthropic: vi.fn(async (_c: AnthropicCall) => o.outcome ?? success), callProvider,
    toolFor: vi.fn((_t: unknown, description: string) => ({ name: 'emit', description, inputSchema: { type: 'object' } })),
    promptNameFor: vi.fn((r: ModelRequest): PromptName => r.task === 'draft_section' ? `section.${r.sectionId}` : r.task === 'revise_section' ? (r.reviseVersion === 2 ? 'revise.changes' : 'revise') : r.task),
    prices, config, estimate: vi.fn(() => 5000), cost: vi.fn((u: unknown, p: ModelPrice) => costOf(p)), fetchImpl: vi.fn() as unknown as typeof fetch,
    models: o.models ?? null }
  return { deps, ledger, callProvider }
}

function readingSetup(o: { models?: ModelsConfig | null; record?: string | Error | null; outcome?: AnthropicOutcome } = {}) {
  const claimDoc = vi.fn(async (account: string, month: string, need: { maxCostMicroUsd: number; docId: string; purpose: string }): Promise<DocClaimResult> => ({
    ok: true, countsNew: true, followUpsUsed: 0, record: usage(),
    reservation: { id: 'res-1', account, month, microUsd: need.maxCostMicroUsd, docId: need.docId, purpose: need.purpose } as never }))
  const docLedger = { claimDoc, settleDoc: vi.fn(async () => undefined), releaseDoc: vi.fn(async () => undefined) }
  const ledger = { getUsage: vi.fn(async () => usage()), claim: vi.fn(), claimIk: vi.fn(), settle: vi.fn(async () => undefined),
    release: vi.fn(async () => undefined), totalSpend: vi.fn(async () => 0),
    getModelsRecord: vi.fn(async () => { if (o.record instanceof Error) throw o.record; return o.record ?? null }) }
  const authorize = vi.fn(async (): Promise<AuthorizeResult> => ({ ok: true, email: 'advocate@example.com', account: ACCOUNT, month: MONTH,
    record: usage(), limits, countsNew: false, reservation: null }))
  const callProvider = vi.fn(async (_t: ModelTarget, _c: AnthropicCall): Promise<ProviderOutcome> => o.outcome ?? success)
  const deps: ReadingRouteDeps = { verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) },
    ledger: ledger as unknown as UsageLedger, now: () => new Date('2026-12-13T00:00:00Z'), authorize,
    respond: vi.fn((status: number, body: unknown) => new Response(JSON.stringify(body), { status })), waitUntil: vi.fn(),
    docLedger: docLedger as unknown as DocLedger, prompts: { get: vi.fn(async (n: PromptName) => PROMPTS[n] ?? null) },
    callAnthropic: vi.fn(async (_c: AnthropicCall) => o.outcome ?? success), callProvider, prices, config, estimate: vi.fn(() => 5000),
    cost: vi.fn((u: unknown, p: ModelPrice) => costOf(p)), fetchImpl: vi.fn() as unknown as typeof fetch, models: o.models ?? null }
  return { deps, ledger, docLedger, callProvider }
}

/** Every outgoing body, reserve and bill of both routes for the given setup. */
async function capture(o: { models?: ModelsConfig | null; record?: string | Error | null }): Promise<unknown[]> {
  const out: unknown[] = []
  for (const entry of modelBodies()) {
    const s = modelSetup(o)
    await handleModel(req(entry.body), env, s.deps)
    const call = vi.mocked(s.deps.callAnthropic).mock.calls[0]?.[0]
    const pcall = s.callProvider.mock.calls[0] as unknown as [unknown, { model: string; system: string; maxOutputTokens: number }] | undefined
    const reserve = s.ledger.claim.mock.calls[0]?.[2].maxCostMicroUsd
    const settle = s.ledger.settle.mock.calls[0] as unknown as [unknown, number, unknown, { model: string }] | undefined
    out.push({ route: 'model', task: entry.task, lang: entry.body.language ?? 'en', model: call?.model ?? pcall?.[1].model,
      maxOutputTokens: pcall === undefined ? call?.maxOutputTokens : pcall[1].maxOutputTokens, reserve, bill: settle?.[1] })
  }
  for (const entry of readingBodies()) {
    const s = readingSetup(o)
    await handleReading(req(entry.body), env, s.deps)
    const call = vi.mocked(s.deps.callAnthropic).mock.calls[0]?.[0]
    const pcall = s.callProvider.mock.calls[0] as unknown as [unknown, { model: string; maxOutputTokens: number }] | undefined
    const reserve = s.docLedger.claimDoc.mock.calls[0]?.[2].maxCostMicroUsd
    const settle = s.docLedger.settleDoc.mock.calls[0] as unknown as [unknown, number, unknown, { model: string }] | undefined
    out.push({ route: 'reading', task: entry.task, lang: 'hi', model: call?.model ?? pcall?.[1]?.model,
      maxOutputTokens: pcall === undefined ? call?.maxOutputTokens : pcall[1].maxOutputTokens, reserve, bill: settle?.[1] })
  }
  return out
}

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'm2c-no-record.json')

describe('M2c: no record keeps every request, reserve and bill', () => {
  it('legacy path and MODELS_JSON path equal the fixture taken from the unchanged code', async () => {
    const got = { legacy: await capture({}), models: await capture({ models: modelsJson() }) }
    if (process.env.M2C_FIXTURE_WRITE === '1') {
      mkdirSync(dirname(FIXTURE), { recursive: true })
      writeFileSync(FIXTURE, JSON.stringify(got, null, 1))
      return
    }
    expect(existsSync(FIXTURE)).toBe(true)
    expect(got).toEqual(JSON.parse(readFileSync(FIXTURE, 'utf8')))
  })
})

describe('M2c: record used in each request', () => {
  it('a covered task takes the record model and price, fixed before the claim; the record is read once', async () => {
    const s = modelSetup({ record: recordOf() })
    await handleModel(req({ task: 'extract', matterId: MATTER, requestId: 'r1', maskedText: INPUT }), env, s.deps)
    expect(s.ledger.getModelsRecord).toHaveBeenCalledTimes(1)
    const call = s.callProvider.mock.calls[0] as unknown as [unknown, { model: string }]
    expect(call[1].model).toBe('model-r1')
    const settle = s.ledger.settle.mock.calls[0] as unknown as [unknown, number, unknown, { model: string }]
    expect(settle[1]).toBe(costOf({ inputUsdPerMTok: 7, outputUsdPerMTok: 11 }))
    expect(settle[3].model).toBe('model-r1')
  })

  it('the record changes between resolve and claim: the running call keeps its model AND its price', async () => {
    const s = modelSetup({ record: recordOf('model-r1') })
    s.ledger.claim.mockImplementation(async (account: string, month: string, need: { maxCostMicroUsd: number }) => {
      await s.ledger.getModelsRecord() // the next request would see the new record
      s.ledger.getModelsRecord.mockResolvedValue(recordOf('model-r2', { inputUsdPerMTok: 99, outputUsdPerMTok: 99 }))
      return { ok: true, countsNew: true, record: usage(), reservation: { id: 'res-1', kind: 'model', account, month, microUsd: need.maxCostMicroUsd } }
    })
    await handleModel(req({ task: 'extract', matterId: MATTER, requestId: 'r1', maskedText: INPUT }), env, s.deps)
    expect((s.callProvider.mock.calls[0] as unknown as [unknown, { model: string }])[1].model).toBe('model-r1')
    const settle = s.ledger.settle.mock.calls[0] as unknown as [unknown, number, unknown, { model: string }]
    expect(settle[1]).toBe(costOf({ inputUsdPerMTok: 7, outputUsdPerMTok: 11 }))
    expect(settle[3].model).toBe('model-r1')
  })

  it('ledger cannot be read: the settings file, the call goes on, one neutral log line', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const s = modelSetup({ record: new Error('unreadable storage') })
    const res = await handleModel(req({ task: 'extract', matterId: MATTER, requestId: 'r1', maskedText: INPUT }), env, s.deps)
    expect(res.status).toBe(200)
    expect(vi.mocked(s.deps.callAnthropic).mock.calls[0]?.[0].model).toBe('model-l')
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy.mock.calls[0]).toEqual([JSON.stringify({ event: 'models_record_unreadable' })])
    spy.mockRestore()
  })

  it('a task not covered keeps its legacy path even with a good record', async () => {
    const s = modelSetup({ record: recordOf() })
    await handleModel(req({ task: 'draft_section', matterId: MATTER, requestId: 'r1', sectionId: 'grounds', matter, context: [], authorities: [] }), env, s.deps)
    expect(vi.mocked(s.deps.callAnthropic).mock.calls[0]?.[0].model).toBe('model-d')
    expect(s.callProvider).not.toHaveBeenCalled()
    expect(s.ledger.getModelsRecord).toHaveBeenCalledTimes(1)
  })

  it('the browser sends a model name: ignored, as today', async () => {
    const s = modelSetup({ record: null })
    const res = await handleModel(req({ task: 'extract', matterId: MATTER, requestId: 'r1', maskedText: INPUT, model: 'model-evil' }), env, s.deps)
    expect(res.status).toBe(200)
    expect(vi.mocked(s.deps.callAnthropic).mock.calls[0]?.[0].model).toBe('model-l')
    expect(s.callProvider).not.toHaveBeenCalled()
  })

  it('reading estimate and the reading call use the same price for the record model', async () => {
    const nsFor = (r: string | null) => ({ idFromName: () => 'id', get: () => ({ fetch: async (_u: unknown, init: { body: string }) => {
      const op = JSON.parse(init.body) as { op: string }
      const result = op.op === 'getModelsRecord' ? r : null
      return new Response(JSON.stringify({ result }), { status: 200 })
    } }) })
    const estimateOf = async (r: string | null): Promise<number> => {
      const envEst = { ...env, USAGE_LEDGER: nsFor(r) } as unknown as Env
      const deps: ReadingEstimateRouteDeps = {
        verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) },
        ledger: { getModelsRecord: vi.fn(async () => r) } as unknown as UsageLedger,
        now: () => new Date('2026-12-13T00:00:00Z'),
        authorize: vi.fn(async (): Promise<AuthorizeResult> => ({ ok: true, email: 'advocate@example.com', account: ACCOUNT, month: MONTH,
          record: usage(), limits, countsNew: false, reservation: null })),
        respond: vi.fn((status: number, body: unknown) => new Response(JSON.stringify(body), { status })), waitUntil: vi.fn(),
        prompts: { get: vi.fn(async (n: PromptName) => PROMPTS[n] ?? null) }, prices, config,
        models: null,
      }
      const res = await handleReadingEstimate(req({ pages: 1, purpose: 'summary' }), envEst, deps)
      expect(res.status).toBe(200)
      return ((await res.json()) as { aboutMicroUsd: number }).aboutMicroUsd
    }
    const dear = recordOf('model-r1', { inputUsdPerMTok: 14, outputUsdPerMTok: 22 })
    const plain = await estimateOf(recordOf())
    const doubled = await estimateOf(dear)
    expect(doubled).toBeGreaterThan(plain) // the record's price reaches the estimate
    // The reading call reserves with the same record price (its estimate mock prices the chosen price).
    const s = readingSetup({ record: recordOf() })
    s.deps.estimate = vi.fn((o: { price: ModelPrice }) => costOf(o.price))
    await handleReading(req({ task: 'reading_summary', docId: DOC, requestId: 'r1', part: { index: 0, count: 1 }, pages: [{ ref: 'page', n: 1, text: INPUT }] }), env, s.deps)
    expect(s.docLedger.claimDoc.mock.calls[0]?.[2].maxCostMicroUsd).toBe(costOf({ inputUsdPerMTok: 7, outputUsdPerMTok: 11 }))
    expect((s.callProvider.mock.calls[0] as unknown as [unknown, { model: string }])[1].model).toBe('model-r1')
  })

  it('largest call uses the dearest group price that applies (the record price on a covered group)', async () => {
    const { estimateMaxCost } = await import('@arzi/core/prices')
    const { largestCallMicroUsdOf } = await import('../largestCall')
    const { layModels } = await import('./laidModels')
    const laid = layModels(null, prices, config, recordOf())
    const promptLimits = [
      { name: 'section.grounds', tier: 'drafting' as const, maxOutputTokens: 800 },
      { name: 'extract', tier: 'light' as const, maxOutputTokens: 800 },
      { name: 'revise', tier: 'light' as const, maxOutputTokens: 800 },
      { name: 'support_check', tier: 'light' as const, maxOutputTokens: 800 },
      { name: 'reading.summary', tier: 'drafting' as const, maxOutputTokens: 800 },
    ]
    const got = largestCallMicroUsdOf({ prices: laid.prices, config, models: laid.models, promptLimits })
    const drafting = estimateMaxCost({ maxInputTokens: 100000, maxOutputTokens: 800, price: C['model-d'] })
    const extract = estimateMaxCost({ maxInputTokens: 90000, maxOutputTokens: 800, price: { inputUsdPerMTok: 7, outputUsdPerMTok: 11 } })
    const light = estimateMaxCost({ maxInputTokens: 50000, maxOutputTokens: 800, price: C['model-l'] })
    expect(got).toBe(Math.max(drafting, extract, light))
  })
})

describe('M2d point 1: record read only after sign-in, beside the prompt reads', () => {
  const refusal = (status: number, code: string): Response =>
    new Response(JSON.stringify({ error: { code, message: 'm' } }), { status })
  const modelBody = { task: 'extract', matterId: MATTER, requestId: 'r1', maskedText: INPUT }
  const readingBody = { task: 'reading_summary', docId: DOC, requestId: 'r1', part: { index: 0, count: 1 },
    pages: [{ ref: 'page', n: 1, text: INPUT }] }
  const estimateBody = { pages: 1, purpose: 'summary' }

  const estimateSetup = (log: string[] = []) => {
    const ns = { idFromName: () => 'id', get: () => ({ fetch: async (_u: unknown, init: { body: string }) => {
      const op = JSON.parse(init.body) as { op: string }
      if (op.op === 'getModelsRecord') log.push('record')
      return new Response(JSON.stringify({ result: null }), { status: 200 })
    } }) }
    const envEst = { ...env, USAGE_LEDGER: ns } as unknown as Env
    const deps: ReadingEstimateRouteDeps = {
      verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) },
      ledger: { getModelsRecord: vi.fn(async () => null) } as unknown as UsageLedger,
      now: () => new Date('2026-12-13T00:00:00Z'),
      authorize: vi.fn(async (): Promise<AuthorizeResult> => ({ ok: true, email: 'advocate@example.com', account: ACCOUNT,
        month: MONTH, record: usage(), limits, countsNew: false, reservation: null })),
      respond: vi.fn((status: number, body: unknown) => new Response(JSON.stringify(body), { status })), waitUntil: vi.fn(),
      prompts: { get: vi.fn(async (n: PromptName) => PROMPTS[n] ?? null) }, prices, config, models: null,
    }
    return { envEst, deps, log }
  }

  it.each([
    ['no sign-in', 401, 'unauthenticated'],
    ['bad token', 401, 'invalid_token'],
    ['refused account', 403, 'forbidden'],
  ] as [string, number, string][])('%s: all three routes refuse the same way and read no record', async (_n, status, code) => {
    const blockFor = (): AuthorizeResult => ({ ok: false, response: refusal(status, code) })
    const m = modelSetup(); vi.mocked(m.deps.authorize).mockResolvedValue(blockFor())
    const mr = await handleModel(req(modelBody), env, m.deps)
    expect(mr.status).toBe(status)
    expect(await mr.json()).toEqual({ error: { code, message: 'm' } })
    expect(m.ledger.getModelsRecord).toHaveBeenCalledTimes(0)

    const r = readingSetup(); vi.mocked(r.deps.authorize).mockResolvedValue(blockFor())
    const rr = await handleReading(req(readingBody), env, r.deps)
    expect(rr.status).toBe(status)
    expect(await rr.json()).toEqual({ error: { code, message: 'm' } })
    expect(r.ledger.getModelsRecord).toHaveBeenCalledTimes(0)

    const e = estimateSetup(); vi.mocked(e.deps.authorize).mockResolvedValue(blockFor())
    const er = await handleReadingEstimate(req(estimateBody), e.envEst, e.deps)
    expect(er.status).toBe(status)
    expect(await er.json()).toEqual({ error: { code, message: 'm' } })
    expect(e.log).toEqual([])
  })

  it('every prompt read fails: one plain refusal and no failure left unhandled', async () => {
    const left: unknown[] = []
    const note = (reason: unknown): void => { left.push(reason) }
    process.on('unhandledRejection', note)
    try {
      const m = modelSetup(); const r = readingSetup(); const e = estimateSetup()
      for (const deps of [m.deps, r.deps, e.deps]) {
        // A plain function: a spy would look at the promise itself and so hide an unhandled failure.
        deps.prompts = { get: async () => { throw new Error('store away') } }
      }
      expect((await handleModel(req(modelBody), env, m.deps)).status).toBe(503)
      expect((await handleReading(req({ ...readingBody, language: 'hi' }), env, r.deps)).status).toBe(503)
      expect((await handleReadingEstimate(req(estimateBody), e.envEst, e.deps)).status).toBe(503)
      await new Promise((done) => { setTimeout(done, 20) })
      expect(left).toEqual([])
    } finally { process.off('unhandledRejection', note) }
  })

  it('a valid sign-in: getModelsRecord is called once and starts before the prompt reads answer', async () => {
    for (const route of ['model', 'reading', 'estimate'] as const) {
      const log: string[] = []
      let release: () => void = () => undefined
      const gate = new Promise<void>((resolve) => { release = resolve })
      const getPrompts = async (n: PromptName): Promise<PromptRecord | null> => {
        log.push('prompt:' + n)
        await gate
        return PROMPTS[n] ?? null
      }
      if (route === 'model') {
        const s = modelSetup()
        s.deps.prompts = { get: vi.fn(getPrompts) }
        s.ledger.getModelsRecord.mockImplementation(async () => { log.push('record'); return null })
        const pending = handleModel(req(modelBody), env, s.deps)
        await new Promise((r) => setTimeout(r, 0))
        expect(log[0]).toBe('record')
        expect(s.ledger.getModelsRecord).toHaveBeenCalledTimes(1)
        release()
        expect((await pending).status).toBe(200)
        expect(s.ledger.getModelsRecord).toHaveBeenCalledTimes(1)
      } else if (route === 'reading') {
        const s = readingSetup()
        s.deps.prompts = { get: vi.fn(getPrompts) }
        s.ledger.getModelsRecord.mockImplementation(async () => { log.push('record'); return null })
        const pending = handleReading(req(readingBody), env, s.deps)
        await new Promise((r) => setTimeout(r, 0))
        expect(log[0]).toBe('record')
        expect(s.ledger.getModelsRecord).toHaveBeenCalledTimes(1)
        release()
        expect((await pending).status).toBe(200)
        expect(s.ledger.getModelsRecord).toHaveBeenCalledTimes(1)
      } else {
        const e = estimateSetup(log)
        e.deps.prompts = { get: vi.fn(getPrompts) }
        const pending = handleReadingEstimate(req(estimateBody), e.envEst, e.deps)
        await new Promise((r) => setTimeout(r, 0))
        expect(log[0]).toBe('record')
        release()
        expect((await pending).status).toBe(200)
        expect(log.filter((x) => x === 'record')).toHaveLength(1)
      }
    }
  })

  it('both settings absent: the same not_configured refusal, before any record read', async () => {
    const s = modelSetup()
    Object.assign(s.deps, { config: null, prices: null })
    const res = await handleModel(req(modelBody), env, s.deps)
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: { code: 'not_configured', message: 'The relay is not configured for model calls.' } })
    expect(s.ledger.getModelsRecord).toHaveBeenCalledTimes(0)
  })
})
