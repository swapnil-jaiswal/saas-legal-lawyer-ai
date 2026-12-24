// What the three paid routes answer when the ledger claim itself throws. Invented data only.
import { describe, expect, it, vi } from 'vitest'
import type { IkOperation, ModelRequest } from '@arzi/core/api'
import type { Limits, Prices, UsageRecord } from '@arzi/core/types'
import type { ReadingRequest } from '@arzi/core/apiReading'
import type { Env } from '../env'
import type { AnthropicOutcome, AuthorizeResult, ClaimResult, IkClaimResult, IkConfig, IkRouteDeps, ModelConfig,
  ModelRouteDeps, PromptName, PromptRecord, UsageLedger } from '../signatures'
import type { DocClaimResult, DocLedger, DocNeed } from '../signaturesReading'
import { handleModel } from './model'
import { handleReading, type ReadingRouteDeps } from './reading'
import { handleIk } from './ik'
import { isNotTallied } from '../admin/tally'

const MATTER = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const DOC = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const INPUT = 'Zorvan Quillfeather received the notice'
const ACCOUNT = 'sub-1'
const MONTH = '2026-12'
const limits: Limits = { draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 150, followUpsPerDocument: 15,
  followUpWarnRemaining: 3, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000 }
const prices: Prices = { models: { 'model-d': { inputUsdPerMTok: 3, outputUsdPerMTok: 9 } },
  ik: { searchMicroUsd: 11, docMicroUsd: 22, fragmentMicroUsd: 33, metaMicroUsd: 44 } }
const config: ModelConfig = { drafting: 'model-d', light: 'model-l', anthropicVersion: 'v-test', timeoutMs: 30000,
  messagesUrl: 'https://api.anthropic.example/v1/messages', maxInputTokens: { 'model-d': 100000, 'model-l': 50000 }, outputMode: 'json_schema' }
const ikConfig: IkConfig = { baseUrl: 'https://ik.example', timeoutMs: 2000,
  paths: { search: '/s/', meta: '/m/{docId}/', doc: '/d/{docId}/', fragment: '/f/{docId}/' },
  attribution: { text: 'Source: IK', url: 'https://ik.example/' }, terms: { approved: true, allowModelTransfer: false, allowSessionCache: true } }
const env = { ARZI_KV: { put: vi.fn() }, ARZI_PROMPTS: { put: vi.fn() }, USAGE_LEDGER: {}, GOOGLE_CLIENT_ID: 'c',
  ALLOWED_ORIGINS: 'https://app.example', LIMITS_JSON: JSON.stringify(limits), RELEASE_VERSION: 't',
  ANTHROPIC_API_KEY: ['sk', 'test', 'Mirel', '9913'].join('-'), INDIAN_KANOON_API_TOKEN: 'ik-' + 'tok' } as unknown as Env
const record = (): UsageRecord => ({ month: MONTH, draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 0 })
const prompt = (text: string): PromptRecord => ({ version: 'pv-' + text, text, tier: 'drafting', maxOutputTokens: 800, toolDescription: 'TD-' + text })
const PROMPTS: Partial<Record<PromptName, PromptRecord>> = { 'system.common': prompt('COMMON'), 'section.grounds': prompt('GROUNDS'),
  'reading.summary': prompt('SUM'), 'reading.review': prompt('REV'), 'reading.followup': prompt('FUP'), 'reading.join': prompt('JOIN') }
const success: AnthropicOutcome = { ok: true, toolInput: { paragraphs: [] }, usage: { inputTokens: 100, outputTokens: 20 }, truncated: false }
const auth: AuthorizeResult = { ok: true, email: 'advocate@example.com', account: ACCOUNT, month: MONTH,
  record: record(), limits, countsNew: false, reservation: null }

const modelBody = { task: 'draft_section', matterId: MATTER, requestId: 'r1', sectionId: 'grounds',
  matter: { parties: [], facts: [{ id: 'f1', text: INPUT }], chronology: [], annexures: [], interview: [], impugnedOrder: null,
    reliefSought: '', stay: { sought: false, interimRelief: '' }, answers: [] }, context: [], authorities: [] }
const readingBody: ReadingRequest = { task: 'reading_summary', docId: DOC, requestId: 'r1',
  part: { index: 0, count: 1 }, pages: [{ ref: 'page', n: 1, text: INPUT }] }

const req = (path: string, body: unknown) => new Request(`https://relay.example${path}`, { method: 'POST',
  headers: { authorization: 'Bearer t', 'content-type': 'application/json', origin: 'https://app.example' }, body: JSON.stringify(body) })

describe('a ledger claim that throws', () => {
  it('a draft claim that throws answers 502 upstream_error with fixed words and calls no model', async () => {
    const claim = vi.fn(async (): Promise<ClaimResult> => { throw new Error('ledger unavailable') })
    const ledger = { getUsage: vi.fn(async () => record()), claim, claimIk: vi.fn(), settle: vi.fn(),
      release: vi.fn(async () => undefined), totalSpend: vi.fn(async () => 0) }
    const callAnthropic = vi.fn(async () => success)
    const respond = vi.fn((status: number, body: unknown) => new Response(JSON.stringify(body), { status }))
    const deps: ModelRouteDeps = {
      verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) }, ledger: ledger as unknown as UsageLedger,
      now: () => new Date('2026-12-13T00:00:00Z'), authorize: vi.fn(async () => auth), respond, waitUntil: vi.fn(),
      prompts: { get: vi.fn(async (n: PromptName) => PROMPTS[n] ?? null) }, callAnthropic,
      toolFor: vi.fn((_t: string, description: string) => ({ name: 'emit', description, inputSchema: { type: 'object' } })),
      promptNameFor: vi.fn((r: ModelRequest): PromptName => r.task === 'draft_section' ? `section.${r.sectionId}` : r.task === 'revise_section' ? 'revise' : r.task),
      prices, config, estimate: vi.fn(() => 5000), cost: vi.fn(() => 1234), fetchImpl: vi.fn() as unknown as typeof fetch,
    }
    const res = await handleModel(req('/v1/model', modelBody), env, deps)
    expect(res.status).toBe(502)
    expect(await res.json()).toEqual({ error: { code: 'upstream_error', message: 'The model could not answer this request.' } })
    expect(claim).toHaveBeenCalledTimes(1)
    expect(callAnthropic).not.toHaveBeenCalled()
    expect(ledger.settle).not.toHaveBeenCalled()
    expect(ledger.release).not.toHaveBeenCalled()
    expect(isNotTallied(await handleModel(req('/v1/model', modelBody), env, deps))).toBe(true)
  })

  it('a document claim that throws answers 502 upstream_error with fixed words and calls no model', async () => {
    const claimDoc = vi.fn(async (_account: string, _month: string, _need: DocNeed): Promise<DocClaimResult> => {
      throw new Error('ledger unavailable')
    })
    const docLedger = { claimDoc, settleDoc: vi.fn(async () => undefined), releaseDoc: vi.fn(async () => undefined) }
    const callAnthropic = vi.fn(async () => success)
    const respond = vi.fn((status: number, body: unknown) => new Response(JSON.stringify(body), { status }))
    const deps: ReadingRouteDeps = {
      verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) }, ledger: null,
      now: () => new Date('2026-12-13T00:00:00Z'), authorize: vi.fn(async () => auth), respond, waitUntil: vi.fn(),
      docLedger: docLedger as unknown as DocLedger, prompts: { get: vi.fn(async (n: PromptName) => PROMPTS[n] ?? null) },
      callAnthropic, prices, config, estimate: vi.fn(() => 5000), cost: vi.fn(() => 1234),
      fetchImpl: vi.fn() as unknown as typeof fetch,
    }
    const res = await handleReading(req('/v1/reading', readingBody), env, deps)
    expect(res.status).toBe(502)
    expect(await res.json()).toEqual({ error: { code: 'upstream_error', message: 'The model could not answer this request.' } })
    expect(claimDoc).toHaveBeenCalledTimes(1)
    expect(claimDoc.mock.calls[0]?.[2]).toMatchObject({ docId: DOC, purpose: 'read' })
    expect(callAnthropic).not.toHaveBeenCalled()
    expect(docLedger.settleDoc).not.toHaveBeenCalled()
    expect(docLedger.releaseDoc).not.toHaveBeenCalled()
    expect(isNotTallied(await handleReading(req('/v1/reading', readingBody), env, deps))).toBe(true)
  })

  it.each(['search', 'meta', 'doc', 'fragment'] as IkOperation[])(
    'a lookup claim that throws on %s answers 502 upstream_error with the lookup words and calls no lookup', async (op) => {
      const claimIk = vi.fn(async (): Promise<IkClaimResult> => { throw new Error('ledger unavailable') })
      const ledger = { getUsage: vi.fn(async () => record()), claim: vi.fn(), claimIk, settle: vi.fn(),
        release: vi.fn(async () => undefined), totalSpend: vi.fn(async () => 0) }
      const upstream = { search: vi.fn(), meta: vi.fn(), doc: vi.fn(), fragment: vi.fn() }
      const respond = vi.fn((status: number, body: unknown) => new Response(JSON.stringify(body), { status }))
      const deps: IkRouteDeps = {
        verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) }, ledger: ledger as unknown as UsageLedger,
        now: () => new Date('2026-12-13T00:00:00Z'), authorize: vi.fn(async () => auth), respond, waitUntil: vi.fn(),
        ik: upstream as unknown as IkRouteDeps['ik'], config: ikConfig, prices,
        ikCost: vi.fn(() => 11),
      }
      const bodies: Record<IkOperation, unknown> = { search: { query: 'eviction notice', page: 0 }, meta: { docId: '4521' },
        doc: { docId: '4521' }, fragment: { docId: '4521', query: 'eviction notice' } }
      const res = await handleIk(req(`/v1/ik/${op}`, bodies[op]), env, deps, op)
      expect(res.status).toBe(502)
      expect(await res.json()).toEqual({ error: { code: 'upstream_error', message: 'The lookup service could not answer this request.' } })
      expect(claimIk).toHaveBeenCalledTimes(1)
      for (const fn of Object.values(upstream)) expect(fn).not.toHaveBeenCalled()
      expect(ledger.settle).not.toHaveBeenCalled()
      expect(isNotTallied(await handleIk(req(`/v1/ik/${op}`, bodies[op]), env, deps, op))).toBe(true)
    })
})
