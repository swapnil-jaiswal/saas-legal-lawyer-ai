// PLAN3 piece A6: POST /v1/model passes the paper of the call in its one claim and hands the reservation it got
// back unchanged to settle and release (its period and paper ride along). Setup copied from model.test.ts.
import { describe, expect, it, vi } from 'vitest'
import type { ModelRequest } from '@arzi/core/api'
import type { Limits, Prices, UsageRecord } from '@arzi/core/types'
import type { Env } from '../env'
import type { AnthropicOutcome, AuthorizeResult, ClaimResult, HandleModel, ModelConfig, ModelRouteDeps, PromptName,
  PromptRecord, Reservation, UsageLedger } from '../signatures'
import { handleModel as impl } from './model'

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
  messagesUrl: 'https://api.anthropic.example/v1/messages', maxInputTokens: { 'model-d': 100000, 'model-l': 50000 }, outputMode: 'json_schema' }
const prices: Prices = { models: { 'model-d': { inputUsdPerMTok: 3, outputUsdPerMTok: 9 }, 'model-l': { inputUsdPerMTok: 1, outputUsdPerMTok: 2 } },
  ik: { searchMicroUsd: 1, docMicroUsd: 1, fragmentMicroUsd: 1, metaMicroUsd: 1 } }
const env = { ARZI_KV: { put: vi.fn() }, ARZI_PROMPTS: { put: vi.fn() }, USAGE_LEDGER: {}, GOOGLE_CLIENT_ID: 'c', ALLOWED_ORIGINS: 'https://app.example',
  LIMITS_JSON: JSON.stringify(limits), RELEASE_VERSION: 't', ANTHROPIC_API_KEY: KEY } as unknown as Env
const record = (ids: string[] = []): UsageRecord => ({ month: MONTH, draftMatterIds: ids, summaryReview: 0, ikSpendMicroUsd: 0 })
const prompt = (text: string, tier: PromptRecord['tier']): PromptRecord => ({ version: 'pv-' + text, text, tier, maxOutputTokens: 800, toolDescription: 'TD-' + text })
const PROMPTS: Partial<Record<PromptName, PromptRecord>> = { 'system.common': prompt('COMMON', 'light'), extract: prompt('EXTRACT', 'light'),
  'section.grounds': prompt('GROUNDS', 'drafting'), revise: prompt('REVISE', 'drafting'), support_check: prompt('SUPPORT', 'light'),
  'doc.condonation_application.application': prompt('DOC-APPLICATION', 'drafting') }

const matter = { parties: [], facts: [{ id: 'f1', text: INPUT }], chronology: [], annexures: [], interview: [], impugnedOrder: null,
  reliefSought: '', stay: { sought: false, interimRelief: '' }, answers: [] }
const bodies: Record<ModelRequest['task'], ModelRequest> = {
  extract: { task: 'extract', matterId: MATTER, requestId: 'r1', maskedText: INPUT },
  draft_section: { task: 'draft_section', matterId: MATTER, requestId: 'r1', sectionId: 'grounds', matter, context: [], authorities: [] },
  revise_section: { task: 'revise_section', matterId: MATTER, requestId: 'r1', sectionId: 'grounds', matter, context: [], authorities: [],
    current: { sectionId: 'grounds', paragraphs: [] }, instruction: INPUT },
  support_check: { task: 'support_check', matterId: MATTER, requestId: 'r1', proposition: INPUT, passage: 'p' },
}
/** A registry document type after version 1 (the doc type id is the paper). */
const DOC_BODY = { ...bodies.draft_section, docType: 'condonation_application', sectionId: 'application', context: [] }
const req = (body: unknown) => new Request('https://relay.example/v1/model', { method: 'POST',
  headers: { authorization: 'Bearer t', 'content-type': 'application/json', origin: 'https://app.example' },
  body: JSON.stringify(body) })
const success: AnthropicOutcome = { ok: true, toolInput: { paragraphs: [] }, usage: { inputTokens: 100, outputTokens: 20 }, truncated: false }

function setup(o: { outcome?: AnthropicOutcome } = {}) {
  const made: Reservation[] = []
  const claim = vi.fn(async (account: string, month: string, need: Parameters<UsageLedger['claim']>[2]): Promise<ClaimResult> => {
    // The reservation carries the new optional fields (PLAN3 K12); they must come back on settle and release.
    const reservation: Reservation = { id: 'res-1', kind: 'model', account, month, microUsd: need.maxCostMicroUsd,
      period: 4, paper: need.paper }
    made.push(reservation)
    return { ok: true, countsNew: true, record: record([OTHER, MATTER]), reservation }
  })
  const settle = vi.fn(async (_r: Reservation, _actual: number, _failed?: 'failed') => undefined)
  const release = vi.fn(async (_r: Reservation) => undefined)
  const ledger = { getUsage: vi.fn(async () => record()), claim, claimIk: vi.fn(), settle, release, totalSpend: vi.fn(async () => 0) }
  const authorize = vi.fn(async (): Promise<AuthorizeResult> => ({ ok: true, email: 'advocate@example.com', account: ACCOUNT,
    month: MONTH, record: record(), limits, countsNew: false, reservation: null }))
  const deps: ModelRouteDeps = {
    verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) }, ledger: ledger as unknown as UsageLedger,
    now: () => new Date('2026-12-13T00:00:00Z'), authorize,
    respond: vi.fn((status: number, body: unknown) => new Response(JSON.stringify(body), { status })), waitUntil: vi.fn(),
    prompts: { get: vi.fn(async (n: PromptName) => PROMPTS[n] ?? null) },
    callAnthropic: vi.fn(async () => o.outcome ?? success),
    toolFor: vi.fn((_t, description: string) => ({ name: 'emit', description, inputSchema: { type: 'object' } })),
    promptNameFor: vi.fn((r: ModelRequest): PromptName => r.task === 'draft_section' ? `section.${r.sectionId}` : r.task === 'revise_section' ? 'revise' : r.task),
    prices, config, estimate: vi.fn(() => 5000), cost: vi.fn(() => 1234), fetchImpl: vi.fn() as unknown as typeof fetch,
  }
  return { deps, ledger, made }
}

const needOf = (s: ReturnType<typeof setup>): Record<string, unknown> =>
  s.ledger.claim.mock.calls[0]?.[2] as unknown as Record<string, unknown>

describe('handleModel: the paper kind rides on the claim', () => {
  it.each(['extract', 'draft_section', 'revise_section', 'support_check'] as const)(
    'a version 1 %s is the paper petition', async (task) => {
      const s = setup()
      const res = await handleModel(req(bodies[task]), env, s.deps)
      expect(res.status).toBe(200)
      expect(needOf(s)).toMatchObject({ kind: 'draft', matterId: MATTER, maxCostMicroUsd: 5000, paper: 'petition' })
    })

  it('a version 1 docType written by the caller is still the petition', async () => {
    const s = setup()
    const res = await handleModel(req({ ...bodies.draft_section, docType: 'petition' }), env, s.deps)
    expect(res.status).toBe(200)
    expect(needOf(s).paper).toBe('petition')
  })

  it('a document type after version 1 is counted under its own registry id', async () => {
    const s = setup()
    const res = await handleModel(req(DOC_BODY), env, s.deps)
    expect(res.status).toBe(200)
    expect(needOf(s)).toMatchObject({ kind: 'draft', matterId: MATTER, paper: 'condonation_application' })
  })

  it('a refused claim still carries the paper and spends nothing', async () => {
    const s = setup()
    s.ledger.claim.mockResolvedValueOnce({ ok: false, reason: 'spend_ceiling_reached', record: record() })
    const res = await handleModel(req(bodies.draft_section), env, s.deps)
    expect(res.status).toBe(429)
    expect(needOf(s).paper).toBe('petition')
    expect(s.deps.callAnthropic).not.toHaveBeenCalled()
  })
})

describe('handleModel: the reservation is handed through unchanged', () => {
  it('settle gets the very reservation the claim returned, with its period and paper', async () => {
    const s = setup()
    const res = await handleModel(req(bodies.draft_section), env, s.deps)
    expect(res.status).toBe(200)
    expect(s.made).toHaveLength(1)
    expect(s.ledger.settle).toHaveBeenCalledTimes(1)
    const passed = s.ledger.settle.mock.calls[0]?.[0]
    expect(passed).toBe(s.made[0])
    expect(passed).toMatchObject({ id: 'res-1', period: 4, paper: 'petition' })
  })

  it('a failed settle (cut-off answer) gets the same reservation and the failed word', async () => {
    const s = setup({ outcome: { ...success, truncated: true } })
    await handleModel(req(bodies.draft_section), env, s.deps)
    expect(s.ledger.settle.mock.calls[0]?.[0]).toBe(s.made[0])
    expect(s.ledger.settle.mock.calls[0]?.[2]).toBe('failed')
  })

  it('a release gets the same reservation, with its period and paper', async () => {
    const s = setup({ outcome: { ok: false, kind: 'http_error', status: 500, retryable: true, billing: 'none' } })
    const res = await handleModel(req(DOC_BODY), env, s.deps)
    expect(res.status).toBe(502)
    expect(s.ledger.release).toHaveBeenCalledTimes(1)
    expect(s.ledger.release.mock.calls[0]?.[0]).toBe(s.made[0])
    expect(s.made[0]).toMatchObject({ period: 4, paper: 'condonation_application' })
  })
})
