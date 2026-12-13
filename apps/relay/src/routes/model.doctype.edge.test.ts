// Piece N-12-relay-doc-prompts: the edges the shared test file does not reach. Setup copied from model.test.ts.
import { describe, expect, it, vi } from 'vitest'
import type { ModelRequest } from '@arzi/core/api'
import type { Limits, Prices, UsageRecord } from '@arzi/core/types'
import type { Env } from '../env'
import type { AnthropicOutcome, AuthorizeResult, ClaimResult, HandleModel, ModelConfig, ModelRouteDeps, PromptName,
  PromptRecord, UsageLedger } from '../signatures'
import { handleModel as impl } from './model'
import { NO_DOC_PROMPT_MESSAGE } from '../signaturesNext'

const handleModel: HandleModel = impl

const MATTER = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const OTHER = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
const INPUT = 'Zorvan Quillfeather received the notice'
const KEY = ['sk', 'test', 'Mirel', '9913'].join('-')
const ACCOUNT = 'sub-1'
const MONTH = '2026-12'
const limits: Limits = { draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 2_000_000 }
const config: ModelConfig = { drafting: 'model-d', light: 'model-l', anthropicVersion: 'v-test', timeoutMs: 30000,
  messagesUrl: 'https://api.anthropic.example/v1/messages', maxInputTokens: { 'model-d': 100000, 'model-l': 50000 },
  outputMode: 'json_schema' }
const prices: Prices = { models: { 'model-d': { inputUsdPerMTok: 3, outputUsdPerMTok: 9 },
  'model-l': { inputUsdPerMTok: 1, outputUsdPerMTok: 2 } },
  ik: { searchMicroUsd: 1, docMicroUsd: 1, fragmentMicroUsd: 1, metaMicroUsd: 1 } }
const env = { ARZI_KV: { put: vi.fn() }, ARZI_PROMPTS: { put: vi.fn() }, USAGE_LEDGER: {}, GOOGLE_CLIENT_ID: 'c',
  ALLOWED_ORIGINS: 'https://app.example', LIMITS_JSON: JSON.stringify(limits), RELEASE_VERSION: 't',
  ANTHROPIC_API_KEY: KEY } as unknown as Env
const record = (ids: string[] = []): UsageRecord => ({ month: MONTH, draftMatterIds: ids, summaryReview: 0, ikSpendMicroUsd: 0 })
const prompt = (text: string, tier: PromptRecord['tier']): PromptRecord => ({ version: 'pv-' + text, text, tier,
  maxOutputTokens: 800, toolDescription: 'TD-' + text })
const PROMPTS: Partial<Record<PromptName, PromptRecord>> = { 'system.common': prompt('COMMON', 'light'),
  extract: prompt('EXTRACT', 'light'), 'section.grounds': prompt('GROUNDS', 'drafting'),
  revise: prompt('REVISE', 'drafting'), support_check: prompt('SUPPORT', 'light') }

const matter = { parties: [], facts: [{ id: 'f1', text: INPUT }], chronology: [], annexures: [], interview: [],
  impugnedOrder: null, reliefSought: '', stay: { sought: false, interimRelief: '' }, answers: [] }
const bodies: Record<ModelRequest['task'], ModelRequest> = {
  extract: { task: 'extract', matterId: MATTER, requestId: 'r1', maskedText: INPUT },
  draft_section: { task: 'draft_section', matterId: MATTER, requestId: 'r1', sectionId: 'grounds', matter, context: [],
    authorities: [] },
  revise_section: { task: 'revise_section', matterId: MATTER, requestId: 'r1', sectionId: 'grounds', matter, context: [],
    authorities: [], current: { sectionId: 'grounds', paragraphs: [] }, instruction: INPUT },
  support_check: { task: 'support_check', matterId: MATTER, requestId: 'r1', proposition: INPUT, passage: 'p' },
}
const req = (body: unknown) => new Request('https://relay.example/v1/model', { method: 'POST',
  headers: { authorization: 'Bearer t', 'content-type': 'application/json', origin: 'https://app.example' },
  body: JSON.stringify(body) })
const success: AnthropicOutcome = { ok: true, toolInput: { paragraphs: [] }, usage: { inputTokens: 100,
  outputTokens: 20 }, truncated: false }

function setup(o: { prompts?: ModelRouteDeps['prompts'] } = {}) {
  const claim = vi.fn(async (account: string, month: string, need: Parameters<UsageLedger['claim']>[2]): Promise<ClaimResult> => ({
    ok: true, countsNew: true, record: record([OTHER, MATTER]),
    reservation: { id: 'res-1', kind: 'model', account, month, microUsd: need.maxCostMicroUsd } }))
  const ledger = { getUsage: vi.fn(async () => record()), claim, claimIk: vi.fn(),
    settle: vi.fn(async () => undefined), release: vi.fn(async () => undefined), totalSpend: vi.fn(async () => 0) }
  const authorize = vi.fn(async (): Promise<AuthorizeResult> => ({ ok: true, email: 'advocate@example.com',
    account: ACCOUNT, month: MONTH, record: record(), limits, countsNew: false, reservation: null }))
  const deps: ModelRouteDeps = {
    verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) },
    ledger: ledger as unknown as UsageLedger, now: () => new Date('2026-12-13T00:00:00Z'), authorize,
    respond: vi.fn((status: number, body: unknown) => new Response(JSON.stringify(body), { status })),
    waitUntil: vi.fn(),
    prompts: o.prompts ?? { get: vi.fn(async (n: PromptName) => PROMPTS[n] ?? null) },
    callAnthropic: vi.fn(async () => success),
    toolFor: vi.fn((_t, description: string) => ({ name: 'emit', description, inputSchema: { type: 'object' } })),
    promptNameFor: vi.fn((r: ModelRequest): PromptName => r.task === 'draft_section' ? `section.${r.sectionId}`
      : r.task === 'revise_section' ? 'revise' : r.task),
    prices, config, estimate: vi.fn(() => 5000), cost: vi.fn(() => 1234), fetchImpl: vi.fn() as unknown as typeof fetch,
  }
  return { deps, ledger }
}
const run = async (s: ReturnType<typeof setup>, body: unknown) => {
  const res = await handleModel(req(body), env, s.deps)
  const text = await res.text()
  expect(text).not.toContain(INPUT); expect(text).not.toContain(KEY)
  return { status: res.status, text, json: JSON.parse(text) as { error?: { code: string; message: string } } }
}
const noSpend = (s: ReturnType<typeof setup>) => {
  expect(s.ledger.claim).not.toHaveBeenCalled(); expect(s.deps.callAnthropic).not.toHaveBeenCalled()
}

const DOC = { ...bodies.draft_section, docType: 'condonation_application', sectionId: 'application', context: [] }
const withDocPrompt = { get: vi.fn(async (n: PromptName) =>
  n === 'doc.condonation_application.application' ? prompt('DOC-APPLICATION', 'drafting') : PROMPTS[n] ?? null) }

describe('a document type on the tasks that have none', () => {
  it.each([['fafo'], ['Fafo'], ['first-appeal']])('ignores docType %s on extract', async (docType) => {
    const s = setup()
    const r = await run(s, { ...bodies.extract, docType })
    expect(r.status).toBe(200)
    expect(s.deps.prompts.get).toHaveBeenCalledWith('extract')
    expect((s.deps.callAnthropic as ReturnType<typeof vi.fn>).mock.calls[0]![0]).toMatchObject({ system: 'COMMON\n\nEXTRACT' })
  })

  it('ignores docType on support_check and asks for the support_check prompt', async () => {
    const s = setup()
    const r = await run(s, { ...bodies.support_check, docType: 'fafo' })
    expect(r.status).toBe(200)
    expect(s.deps.prompts.get).toHaveBeenCalledWith('support_check')
  })
})

describe('version 1 keeps its own names', () => {
  it('a petition draft is named by deps.promptNameFor, never by the document type', async () => {
    const s = setup()
    const r = await run(s, { ...bodies.draft_section, docType: 'petition' })
    expect(r.status).toBe(200)
    expect(s.deps.promptNameFor).toHaveBeenCalledTimes(1)
    expect(s.deps.prompts.get).toHaveBeenCalledWith('section.grounds')
    expect(s.deps.prompts.get).not.toHaveBeenCalledWith('doc.petition.grounds')
  })
})

describe('refusals name nothing from the request', () => {
  it('a document type whose prompt is missing refuses without the type or the section key', async () => {
    const s = setup()
    const r = await run(s, { ...DOC, docType: 'fafo', sectionId: 'grounds_of_appeal' })
    expect(r.status).toBe(503)
    expect(r.json.error).toEqual({ code: 'not_configured', message: NO_DOC_PROMPT_MESSAGE })
    expect(r.text).not.toContain('fafo'); expect(r.text).not.toContain('grounds_of_appeal')
    noSpend(s)
  })

  it('a document type whose prompt exists but system.common is missing refuses the same plain way', async () => {
    const get = vi.fn(async (n: PromptName) => n === 'system.common' ? null : withDocPrompt.get(n))
    const s = setup({ prompts: { get } })
    const r = await run(s, DOC)
    expect(r.status).toBe(503)
    expect(r.json.error).toEqual({ code: 'not_configured', message: NO_DOC_PROMPT_MESSAGE })
    noSpend(s)
  })

  it('a bad request echoes nothing either', async () => {
    const s = setup()
    const r = await run(s, { ...DOC, sectionId: 'the application' })
    expect(r.status).toBe(400)
    expect(r.json.error?.code).toBe('bad_request')
    expect(r.text).not.toContain('the application')
    noSpend(s)
  })
})

describe('every key of a document type request is checked by shape', () => {
  it.each([
    ['a current section with a bad key', { ...bodies.revise_section, docType: 'condonation_application',
      sectionId: 'application', context: [], current: { sectionId: 'Bad', paragraphs: [] } }],
    ['a context key of 41 characters', { ...DOC, context: [{ sectionId: 'a'.repeat(41), paragraphs: [] }] }],
    ['a context entry that is not a section', { ...DOC, context: ['application'] }],
    ['a docType of 41 characters', { ...DOC, docType: 'a'.repeat(41) }],
    ['an empty docType', { ...DOC, docType: '' }],
  ])('%s is 400 and spends nothing', async (_n, body) => {
    const s = setup({ prompts: withDocPrompt })
    const r = await run(s, body)
    expect(r.status).toBe(400)
    expect(r.json.error?.code).toBe('bad_request')
    noSpend(s)
  })

  it('a document type revise with good keys uses the shared revise prompt', async () => {
    const s = setup()
    const r = await run(s, { ...bodies.revise_section, docType: 'condonation_application', sectionId: 'application',
      context: [], current: { sectionId: 'application', paragraphs: [] } })
    expect(r.status).toBe(200)
    expect((s.deps.callAnthropic as ReturnType<typeof vi.fn>).mock.calls[0]![0]).toMatchObject({ system: 'COMMON\n\nREVISE' })
  })
})
