// Piece N-12-relay-doc-prompts. The setup below is copied from model.test.ts; only the tests after it are new.
// Fails today: docPrompts.ts is a stub and the route knows no document type.
import { describe, expect, it, vi } from 'vitest'
import type { ModelRequest } from '@arzi/core/api'
import type { Limits, Prices, UsageRecord } from '@arzi/core/types'
import type { Env } from '../env'
import type { AnthropicOutcome, AuthorizeResult, ClaimResult, HandleModel, ModelConfig, ModelRouteDeps, PromptName,
  PromptRecord, UsageLedger } from '../signatures'
import { handleModel as impl } from './model'
import { docPromptName, isDocRequest } from '../docPrompts'
import { NO_DOC_PROMPT_MESSAGE } from '../signaturesNext'
import type { AnyModelRequest } from '@arzi/core/apiNext'

const handleModel: HandleModel = impl

const MATTER = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const OTHER = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
const INPUT = 'Zorvan Quillfeather received the notice'
const KEY = ['sk', 'test', 'Mirel', '9913'].join('-')
const LEAK = 'UPSTREAM-' + 'TEXT-Tandakar'
const ACCOUNT = 'sub-1'
const MONTH = '2026-12'
const limits: Limits = { draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 2_000_000 }
const config: ModelConfig = { drafting: 'model-d', light: 'model-l', anthropicVersion: 'v-test', timeoutMs: 30000,
  messagesUrl: 'https://api.anthropic.example/v1/messages', maxInputTokens: { 'model-d': 100000, 'model-l': 50000 }, outputMode: 'json_schema' }
const prices: Prices = { models: { 'model-d': { inputUsdPerMTok: 3, outputUsdPerMTok: 9 }, 'model-l': { inputUsdPerMTok: 1, outputUsdPerMTok: 2 } },
  ik: { searchMicroUsd: 1, docMicroUsd: 1, fragmentMicroUsd: 1, metaMicroUsd: 1 } }
const env = { ARZI_KV: { put: vi.fn() }, ARZI_PROMPTS: { put: vi.fn() }, USAGE_LEDGER: {}, GOOGLE_CLIENT_ID: 'c', ALLOWED_ORIGINS: 'https://app.example',
  LIMITS_JSON: JSON.stringify(limits), RELEASE_VERSION: 't', ANTHROPIC_API_KEY: KEY } as unknown as Env
const record = (ids: string[] = []): UsageRecord => ({ month: MONTH, draftMatterIds: ids, summaryReview: 0, ikSpendMicroUsd: 0 })
const prompt = (text: string, tier: PromptRecord['tier']): PromptRecord => ({ version: 'pv-' + text, text, tier, maxOutputTokens: 800, toolDescription: 'TD-' + text })
const PROMPTS: Partial<Record<PromptName, PromptRecord>> = { 'system.common': prompt('COMMON', 'light'), extract: prompt('EXTRACT', 'light'),
  'section.grounds': prompt('GROUNDS', 'drafting'), revise: prompt('REVISE', 'drafting'), support_check: prompt('SUPPORT', 'light') }

const matter = { parties: [], facts: [{ id: 'f1', text: INPUT }], chronology: [], annexures: [], interview: [], impugnedOrder: null,
  reliefSought: '', stay: { sought: false, interimRelief: '' }, answers: [] }
const bodies: Record<ModelRequest['task'], ModelRequest> = {
  extract: { task: 'extract', matterId: MATTER, requestId: 'r1', maskedText: INPUT },
  draft_section: { task: 'draft_section', matterId: MATTER, requestId: 'r1', sectionId: 'grounds', matter, context: [], authorities: [] },
  revise_section: { task: 'revise_section', matterId: MATTER, requestId: 'r1', sectionId: 'grounds', matter, context: [], authorities: [],
    current: { sectionId: 'grounds', paragraphs: [] }, instruction: INPUT },
  support_check: { task: 'support_check', matterId: MATTER, requestId: 'r1', proposition: INPUT, passage: 'p' },
}
const req = (body: unknown, method = 'POST') => new Request('https://relay.example/v1/model', { method,
  headers: { authorization: 'Bearer t', 'content-type': 'application/json', origin: 'https://app.example' },
  body: method === 'GET' ? undefined : typeof body === 'string' ? body : JSON.stringify(body) })
const success: AnthropicOutcome = { ok: true, toolInput: { paragraphs: [] }, usage: { inputTokens: 100, outputTokens: 20 }, truncated: false }

function setup(o: { outcome?: AnthropicOutcome; claim?: ClaimResult | Error; settle?: () => Promise<void>; deps?: Partial<ModelRouteDeps>; auth?: AuthorizeResult } = {}) {
  const claim = vi.fn(async (account: string, month: string, need: Parameters<UsageLedger['claim']>[2]): Promise<ClaimResult> => {
    if (o.claim instanceof Error) throw o.claim
    return o.claim ?? { ok: true, countsNew: true, record: record([OTHER, MATTER]),
      reservation: { id: 'res-1', kind: 'model', account, month, microUsd: need.maxCostMicroUsd } }
  })
  const ledger = { getUsage: vi.fn(async () => record()), claim, claimIk: vi.fn(), settle: vi.fn(o.settle ?? (async () => undefined)),
    release: vi.fn(async () => undefined), totalSpend: vi.fn(async () => 0) }
  const authorize = vi.fn(async (..._a: Parameters<ModelRouteDeps['authorize']>): Promise<AuthorizeResult> => o.auth ?? { ok: true, email: 'advocate@example.com', account: ACCOUNT, month: MONTH,
    record: record(), limits, countsNew: false, reservation: null })
  const deps: ModelRouteDeps = {
    verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) }, ledger: ledger as unknown as UsageLedger,
    now: () => new Date('2026-12-13T00:00:00Z'), authorize,
    respond: vi.fn((status: number, body: unknown) => new Response(JSON.stringify(body), { status })), waitUntil: vi.fn(),
    prompts: { get: vi.fn(async (n: PromptName) => PROMPTS[n] ?? null) },
    callAnthropic: vi.fn(async () => o.outcome ?? success),
    toolFor: vi.fn((_t, description: string) => ({ name: 'emit', description, inputSchema: { type: 'object' } })),
    promptNameFor: vi.fn((r: ModelRequest): PromptName => r.task === 'draft_section' ? `section.${r.sectionId}` : r.task === 'revise_section' ? 'revise' : r.task),
    prices, config, estimate: vi.fn(() => 5000), cost: vi.fn(() => 1234), fetchImpl: vi.fn() as unknown as typeof fetch, ...o.deps,
  }
  return { deps, ledger, authorize }
}
const run = async (s: ReturnType<typeof setup>, body: unknown = bodies.draft_section, method = 'POST') => {
  const res = await handleModel(req(body, method), env, s.deps)
  const text = await res.text()
  expect(text).not.toContain(INPUT); expect(text).not.toContain(KEY); expect(text).not.toContain(LEAK)
  return { status: res.status, json: JSON.parse(text) as Record<string, unknown> & { error?: { code: string } } }
}
const noSpend = (s: ReturnType<typeof setup>) => {
  expect(s.ledger.claim).not.toHaveBeenCalled(); expect(s.deps.callAnthropic).not.toHaveBeenCalled()
}

// Placeholder prompt text only: the real prompts live in the relay's private store.
const DOC = { ...bodies.draft_section, docType: 'condonation_application', sectionId: 'application', context: [] }
const DOC_REVISE = { ...bodies.revise_section, docType: 'condonation_application', sectionId: 'application',
  context: [], current: { sectionId: 'application', paragraphs: [] } }
const withDocPrompt = { prompts: { get: vi.fn(async (n: PromptName) =>
  n === 'doc.condonation_application.application' ? prompt('DOC-APPLICATION', 'drafting') : PROMPTS[n] ?? null) } }

describe('docPrompts', () => {
  it('names a draft by document type and section, and keeps one shared revise prompt', () => {
    expect(docPromptName(DOC as AnyModelRequest as Parameters<typeof docPromptName>[0])).toBe('doc.condonation_application.application')
    expect(docPromptName(DOC_REVISE as AnyModelRequest as Parameters<typeof docPromptName>[0])).toBe('revise')
  })

  it('treats no docType, petition and stay as version 1, and every task but draft and revise as unchanged', () => {
    expect(isDocRequest(bodies.draft_section)).toBe(false)
    expect(isDocRequest({ ...bodies.draft_section, docType: 'petition' } as AnyModelRequest)).toBe(false)
    expect(isDocRequest({ ...bodies.draft_section, docType: 'stay' } as AnyModelRequest)).toBe(false)
    expect(isDocRequest(DOC as AnyModelRequest)).toBe(true)
    expect(isDocRequest(DOC_REVISE as AnyModelRequest)).toBe(true)
    expect(isDocRequest({ ...bodies.extract, docType: 'fafo' } as unknown as AnyModelRequest)).toBe(false)
  })
})

describe('handleModel with a document type', () => {
  it('drafts with the doc prompt after system.common and claims once', async () => {
    const s = setup({ deps: withDocPrompt })
    const r = await run(s, DOC)
    expect(r.status).toBe(200)
    expect(s.ledger.claim).toHaveBeenCalledTimes(1)
    const call = (s.deps.callAnthropic as ReturnType<typeof vi.fn>).mock.calls[0]![0] as { system: string }
    expect(call.system).toBe('COMMON\n\nDOC-APPLICATION')
  })

  it('refuses a type whose prompt is missing with a plain message, claiming nothing', async () => {
    const s = setup()
    const r = await run(s, { ...DOC, docType: 'fafo', sectionId: 'grounds_of_appeal' })
    expect(r.status).toBe(503)
    expect(r.json.error).toEqual({ code: 'not_configured', message: NO_DOC_PROMPT_MESSAGE })
    noSpend(s)
  })

  it('a missing version 1 prompt keeps the version 1 message', async () => {
    const s = setup({ deps: { prompts: { get: vi.fn(async () => null) } } })
    const r = await run(s, bodies.draft_section)
    expect(r.status).toBe(503)
    expect((r.json.error as unknown as { message: string }).message).not.toBe(NO_DOC_PROMPT_MESSAGE)
  })

  it('a version 1 docType goes through the version 1 rules and names', async () => {
    const s = setup()
    expect((await run(s, { ...bodies.draft_section, docType: 'petition' })).status).toBe(200)
    expect((await run(setup(), { ...bodies.draft_section, docType: 'stay', sectionId: 'application' })).status).toBe(400)
  })

  it.each([
    ['a docType with a capital', { ...DOC, docType: 'Fafo' }],
    ['a docType with a dash', { ...DOC, docType: 'first-appeal' }],
    ['a section key with a space', { ...DOC, sectionId: 'the application' }],
    ['a section key of 41 characters', { ...DOC, sectionId: 'a'.repeat(41) }],
    ['a docType that is not text', { ...DOC, docType: 7 }],
    ['a context section with a bad key', { ...DOC, context: [{ sectionId: 'Bad', paragraphs: [] }] }],
  ])('%s is 400 and spends nothing', async (_n, body) => {
    const s = setup({ deps: withDocPrompt })
    const r = await run(s, body)
    expect(r.status).toBe(400)
    expect(r.json.error?.code).toBe('bad_request')
    noSpend(s)
  })

  it('revising a document type uses the shared revise prompt', async () => {
    const s = setup()
    const r = await run(s, DOC_REVISE)
    expect(r.status).toBe(200)
    const call = (s.deps.callAnthropic as ReturnType<typeof vi.fn>).mock.calls[0]![0] as { system: string }
    expect(call.system).toBe('COMMON\n\nREVISE')
  })

  it.each([
    ['a type no definition knows', { ...DOC, docType: 'condonation_request' }],
    ['a section no definition knows', { ...DOC, sectionId: 'no_such_section' }],
    ['a context section no definition knows', { ...DOC, context: [{ sectionId: 'no_such_section', paragraphs: [] }] }],
  ])('%s is 400 before a prompt is read', async (_n, body) => {
    const s = setup({ deps: withDocPrompt })
    const r = await run(s, body)
    expect(r.status).toBe(400)
    expect(r.json.error?.code).toBe('bad_request')
    expect(s.deps.prompts.get).not.toHaveBeenCalled()
    noSpend(s)
  })

  it('a type a definition knows, with no prompt stored for it, keeps the plain 503', async () => {
    // 'misc_application' is a shipped type; PROMPTS holds no doc prompt for it.
    const s = setup()
    const r = await run(s, { ...DOC, docType: 'misc_application' })
    expect(r.status).toBe(503)
    expect(r.json.error).toEqual({ code: 'not_configured', message: NO_DOC_PROMPT_MESSAGE })
    noSpend(s)
  })

  it('refuses a revision whose current section is not the section it names, spending nothing', async () => {
    const s = setup()
    const r = await run(s, { ...DOC_REVISE, current: { sectionId: 'application_affidavit', paragraphs: [] } })
    expect(r.status).toBe(400)
    expect(r.json.error?.code).toBe('bad_request')
    noSpend(s)
  })

  it('version 1 keeps the rule it has today: a differing current section is accepted', async () => {
    const s = setup()
    const r = await run(s, { ...bodies.revise_section, sectionId: 'grounds', current: { sectionId: 'facts', paragraphs: [] } })
    expect(r.status).toBe(200)
  })
})
