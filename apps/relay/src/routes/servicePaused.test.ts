// Admin page v1 piece P2: a service paused by the owner is 503 service_paused on /v1/dictate, /v1/ik/* and /v1/reading
// with fixed words, and nothing is called upstream. Made-up values only.
import { describe, expect, it, vi } from 'vitest'
import type { DictationConfig, DictationLanguage, DictationLimits } from '@arzi/core/apiDictation'
import type { ReadingRequest } from '@arzi/core/apiReading'
import type { Limits, Prices, UsageRecord } from '@arzi/core/types'
import type { Env } from '../env'
import type { AnthropicOutcome, AuthorizeResult, DictationRouteDeps, IkRouteDeps, PromptName, PromptRecord,
  SpeechOutcome, UsageLedger } from '../signatures'
import type { DocClaimResult, DocLedger, DocNeed } from '../signaturesReading'
import type { DictationClaimResult, DictationLedgerWithSettle } from '../ledgerDictation'
import { buildWebm } from '../dictationTestAudio'
import { handleDictate } from './dictate'
import { handleIk } from './ik'
import { handleReading, type ReadingRouteDeps } from './reading'

const WORD = 'This service is paused for now by the person who runs the app. Try again later.'
const ACCOUNT = 'sub-1'
const MONTH = '2026-12'
const limits: Limits = { draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000 }
const prices: Prices = { models: { 'model-d': { inputUsdPerMTok: 3, outputUsdPerMTok: 9 },
  'model-l': { inputUsdPerMTok: 1, outputUsdPerMTok: 2 } },
ik: { searchMicroUsd: 11, docMicroUsd: 22, fragmentMicroUsd: 33, metaMicroUsd: 44 } }
const record = (): UsageRecord => ({ month: MONTH, draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 0 })
const env = { ALLOWED_ORIGINS: 'https://app.example', LIMITS_JSON: JSON.stringify(limits),
  ANTHROPIC_API_KEY: 'test-key-placeholder' } as unknown as Env
const now = (): Date => new Date('2026-12-13T00:00:00Z')
const respond = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status })
const authorize = vi.fn(async (): Promise<AuthorizeResult> => ({ ok: true, email: 'advocate@example.com', account: ACCOUNT,
  month: MONTH, record: record(), limits, countsNew: false, reservation: null }))

const DICTATION_LIMITS: DictationLimits = { secondsPerDayPerAccount: 100, secondsPerDayTotal: 500 }
const DICTATION_CONFIG: DictationConfig = { enabled: true, model: 'model-test', maxChunkMs: 30_000,
  maxAudioBase64Chars: 4_000, allowedMime: ['audio/webm'], timeoutMs: 5_000 }
const AUDIO = Buffer.from(buildWebm({ durationMs: 1_000, defaultDurationMs: 20 })).toString('base64')

describe('a paused service is 503 service_paused and calls nothing upstream', () => {
  it('POST /v1/dictate: the claim answers service_paused, the answer is 503 with fixed words and no speech call', async () => {
    const claimDictation = vi.fn(async (): Promise<DictationClaimResult> =>
      ({ ok: false, secondsLeft: 0, reason: 'service_paused' as const }))
    const dispatchDictation = vi.fn(async () => true)
    const releaseDictation = vi.fn(async () => undefined)
    const settleDictation = vi.fn(async () => undefined)
    const dictationLedger: DictationLedgerWithSettle = { claimDictation, dispatchDictation, releaseDictation,
      settleDictation, dictationLeft: vi.fn(async () => 0), markDictationRefund: vi.fn(async () => undefined) }
    const callSpeech = vi.fn(async (): Promise<SpeechOutcome> => ({ ok: true, text: 'made-up words' }))
    const promptFor = vi.fn((_language: DictationLanguage): string => 'PROMPT')
    const deps: DictationRouteDeps = {
      verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) }, ledger: null,
      now, authorize, waitUntil: vi.fn(), respond, ai: { run: vi.fn() } as never, config: DICTATION_CONFIG,
      limits: DICTATION_LIMITS, dictationLedger, callSpeech, promptFor,
    }
    const req = new Request('https://relay.example/v1/dictate', { method: 'POST',
      headers: { authorization: 'Bearer t', 'content-type': 'application/json' },
      body: JSON.stringify({ audio: AUDIO, mime: 'audio/webm', language: 'en', durationMs: 1_200 }) })
    const res = await handleDictate(req, env, deps)
    const text = await res.text()
    expect(res.status).toBe(503)
    expect(JSON.parse(text)).toEqual({ error: { code: 'service_paused', message: WORD, retryable: false },
      secondsLeftToday: 0 })
    expect(dictationLedger.claimDictation).toHaveBeenCalledTimes(1)
    expect(callSpeech).not.toHaveBeenCalled()
    expect(dispatchDictation).not.toHaveBeenCalled()
    expect(settleDictation).not.toHaveBeenCalled()
    expect(releaseDictation).not.toHaveBeenCalled()
  })

  it('POST /v1/ik/*: the claim answers service_paused, the answer is 503 with fixed words and no lookup', async () => {
    const ik = { search: vi.fn(), meta: vi.fn(), doc: vi.fn(), fragment: vi.fn() }
    const ledger = {
      getUsage: vi.fn(async () => record()),
      claim: vi.fn(),
      claimIk: vi.fn(async () => ({ ok: false, reason: 'service_paused' as const, record: record() })),
      settle: vi.fn(), release: vi.fn(), totalSpend: vi.fn(),
    }
    const deps: IkRouteDeps = {
      verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) },
      ledger: ledger as unknown as UsageLedger, now, authorize, waitUntil: vi.fn(), respond,
      ik: ik as never, prices, ikCost: vi.fn(() => 22),
      config: { baseUrl: 'https://ik.example', timeoutMs: 2000,
        paths: { search: '/s/', meta: '/m/{docId}/', doc: '/d/{docId}/', fragment: '/f/{docId}/' },
        attribution: { text: 'Source: IK', url: 'https://ik.example/' },
        terms: { approved: true, allowModelTransfer: false, allowSessionCache: true } },
    }
    const req = new Request('https://relay.example/v1/ik/doc', { method: 'POST',
      headers: { authorization: 'Bearer t', 'content-type': 'application/json' },
      body: JSON.stringify({ docId: '4521' }) })
    const res = await handleIk(req, env, deps, 'doc')
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: { code: 'service_paused', message: WORD } })
    expect(ledger.claimIk).toHaveBeenCalledTimes(1)
    expect(ledger.settle).not.toHaveBeenCalled()
    for (const call of Object.values(ik)) expect(call).not.toHaveBeenCalled()
  })

  it('POST /v1/reading: the claim answers service_paused, the answer is 503 with fixed words and no model call', async () => {
    const prompt = (text: string): PromptRecord =>
      ({ version: 'pv-' + text, text, tier: 'drafting', maxOutputTokens: 800, toolDescription: 'TD-' + text })
    const prompts: Partial<Record<PromptName, PromptRecord>> = { 'system.common': prompt('COMMON'),
      'reading.summary': prompt('SUM') }
    const docLedger: DocLedger = {
      claimDoc: vi.fn(async (): Promise<DocClaimResult> =>
        ({ ok: false, reason: 'service_paused' as const, followUpsUsed: 0, record: record() })),
      settleDoc: vi.fn(), releaseDoc: vi.fn(),
    }
    const callAnthropic = vi.fn(async (): Promise<AnthropicOutcome> =>
      ({ ok: true, toolInput: { points: [] }, usage: { inputTokens: 1, outputTokens: 1 }, truncated: false }))
    const deps: ReadingRouteDeps = {
      verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) }, ledger: null,
      now, authorize, respond, waitUntil: vi.fn(), docLedger,
      prompts: { get: vi.fn(async (n: PromptName) => prompts[n] ?? null) }, callAnthropic, prices,
      config: { drafting: 'model-d', light: 'model-l', anthropicVersion: 'v-test', timeoutMs: 30000,
        messagesUrl: 'https://api.anthropic.example/v1/messages', maxInputTokens: { 'model-d': 100000, 'model-l': 50000 },
        outputMode: 'json_schema' },
      estimate: vi.fn(() => 5000), cost: vi.fn(() => 1234), fetchImpl: vi.fn() as unknown as typeof fetch,
    }
    const body: ReadingRequest = { task: 'reading_summary', docId: '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f',
      requestId: 'r1', part: { index: 0, count: 1 }, pages: [{ ref: 'page', n: 1, text: 'made-up text' }] }
    const req = new Request('https://relay.example/v1/reading', { method: 'POST',
      headers: { authorization: 'Bearer t', 'content-type': 'application/json', origin: 'https://app.example' },
      body: JSON.stringify(body) })
    const res = await handleReading(req, env, deps)
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: { code: 'service_paused', message: WORD } })
    expect(docLedger.claimDoc).toHaveBeenCalledTimes(1)
    expect(docLedger.claimDoc).toHaveBeenCalledWith(ACCOUNT, MONTH, expect.objectContaining({
      docId: body.docId, purpose: 'read' }) as DocNeed, limits)
    expect(callAnthropic).not.toHaveBeenCalled()
    expect(docLedger.settleDoc).not.toHaveBeenCalled()
    expect(docLedger.releaseDoc).not.toHaveBeenCalled()
  })
})
