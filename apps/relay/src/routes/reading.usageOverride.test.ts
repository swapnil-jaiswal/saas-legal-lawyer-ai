// UX-1: the reading answer's summary/review counter counts against the limits the account really has. While the
// admin is on, the account's stored override replaces the base summaryReview limit (clamped to 4 x base, as /v1/me
// and the claim read it); with no override, or with the admin off, the answer is byte-identical to the one before
// this change and no admin read happens. Invented data only.
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ReadingRequest, ReadingResponse } from '@arzi/core/apiReading'
import type { Limits, Prices, UsageRecord } from '@arzi/core/types'
import type { Env } from '../env'
import type { AdminLaterLedger } from '../signaturesAdminLater'
import type { AnthropicOutcome, AuthorizeResult, ModelConfig, PromptName, PromptRecord } from '../signatures'
import type { DocClaimResult, DocLedger, DocNeed } from '../signaturesReading'
import { handleReading, type ReadingRouteDeps } from './reading'

// The later-ledger client is faked: what this file tests is the route's reading of the override the way /v1/me
// reads it. Counted so a test can prove nothing is created (and no request made) while the admin is off.
const later = vi.hoisted(() => ({ current: null as unknown, created: 0 }))
vi.mock('../ledgerAdminLater', () => ({
  createAdminLaterLedger: (ns: unknown) => {
    void ns
    later.created += 1
    if (later.current === null) throw new Error('no later ledger in this test')
    return later.current
  },
}))

const DOC = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const INPUT = 'Zorvan Quillfeather admits the notice'
const ACCOUNT = 'sub-1'
const MONTH = '2026-12'
const NOW = new Date('2026-12-13T00:00:00Z')
const DAY = '2026-12-13'
const ZERO_BONUS = { drafts: 0, summaryReview: 0, ikMicroUsd: 0, dictationSeconds: 0 }
const limits: Limits = { draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 150, followUpsPerDocument: 15,
  followUpWarnRemaining: 3, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 0 }
const config: ModelConfig = { drafting: 'model-d', light: 'model-l', anthropicVersion: 'v-test', timeoutMs: 30000,
  messagesUrl: 'https://api.anthropic.example/v1/messages', maxInputTokens: { 'model-d': 100000, 'model-l': 50000 },
  outputMode: 'json_schema' }
const prices: Prices = { models: { 'model-d': { inputUsdPerMTok: 3, outputUsdPerMTok: 9 },
  'model-l': { inputUsdPerMTok: 1, outputUsdPerMTok: 2 } },
  ik: { searchMicroUsd: 1, docMicroUsd: 1, fragmentMicroUsd: 1, metaMicroUsd: 1 } }
const OFF_ENV = { ARZI_KV: {}, ARZI_PROMPTS: {}, USAGE_LEDGER: {}, GOOGLE_CLIENT_ID: 'c',
  ALLOWED_ORIGINS: 'https://app.example', LIMITS_JSON: JSON.stringify(limits), RELEASE_VERSION: 't',
  ANTHROPIC_API_KEY: 'placeholder-model-key' } as unknown as Env
/** Admin on: the two secrets alone (adminAuth.adminConfigured). */
const ON_ENV = { ...OFF_ENV, ADMIN_GOOGLE_CLIENT_ID: 'admin-client-1.apps.example',
  ADMIN_NONCE_SECRET: 'fake-secret-1' } as unknown as Env
const record = (n = 3): UsageRecord => ({ month: MONTH, draftMatterIds: [], summaryReview: n, ikSpendMicroUsd: 0 })
const prompt = (text: string): PromptRecord => ({ version: 'pv-' + text, text, tier: 'drafting', maxOutputTokens: 800,
  toolDescription: 'TD-' + text })
const PROMPTS: Partial<Record<PromptName, PromptRecord>> = { 'system.common': prompt('COMMON'),
  'reading.summary': prompt('SUM') }
const BODY: ReadingRequest = { task: 'reading_summary', docId: DOC, requestId: 'r1', part: { index: 0, count: 1 },
  pages: [{ ref: 'page', n: 1, text: INPUT }] }
const success: AnthropicOutcome = { ok: true, toolInput: { points: [] }, usage: { inputTokens: 100, outputTokens: 20 },
  truncated: false }
const req = (): Request => new Request('https://relay.example/v1/reading', { method: 'POST',
  headers: { authorization: 'Bearer t', 'content-type': 'application/json', origin: 'https://app.example' },
  body: JSON.stringify(BODY) })

function setup(): { deps: ReadingRouteDeps; claimDoc: ReturnType<typeof vi.fn> } {
  const claimDoc = vi.fn(async (account: string, month: string, need: DocNeed): Promise<DocClaimResult> =>
    ({ ok: true, countsNew: true, followUpsUsed: 0, record: record(),
      reservation: { id: 'res-1', account, month, microUsd: need.maxCostMicroUsd, docId: need.docId,
        purpose: need.purpose } }))
  const docLedger = { claimDoc, settleDoc: vi.fn(async () => undefined), releaseDoc: vi.fn(async () => undefined) }
  const authorize = vi.fn(async (): Promise<AuthorizeResult> => ({ ok: true, email: 'advocate@example.com',
    account: ACCOUNT, month: MONTH, record: record(0), limits, countsNew: false, reservation: null }))
  const deps: ReadingRouteDeps = {
    verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) }, ledger: null, now: () => NOW,
    authorize,
    respond: vi.fn((status: number, b: unknown) => new Response(JSON.stringify(b), { status })),
    waitUntil: vi.fn(),
    docLedger: docLedger as unknown as DocLedger,
    prompts: { get: vi.fn(async (n: PromptName) => PROMPTS[n] ?? null) },
    callAnthropic: vi.fn(async () => success),
    prices, config, estimate: vi.fn(() => 5000), cost: vi.fn(() => 1234),
    fetchImpl: vi.fn() as unknown as typeof fetch,
  }
  return { deps, claimDoc }
}

function fakeLater(override: Record<string, number> = {}, reject = false) {
  const getMeAdmin = vi.fn(async (account: string, month: string, day: string) => {
    void account; void month; void day
    if (reject) throw new Error('do down')
    return { bonus: ZERO_BONUS, announcement: null, override }
  })
  const ledger = { read: vi.fn(), act: vi.fn(), noteOutcome: vi.fn(async () => undefined), getMeAdmin }
  return { ledger: ledger as unknown as AdminLaterLedger, getMeAdmin }
}

async function run(env: Env) {
  const s = setup()
  const res = await handleReading(req(), env, s.deps)
  const text = await res.text()
  return { status: res.status, text, json: JSON.parse(text) as ReadingResponse, claimDoc: s.claimDoc }
}

afterEach(() => {
  later.current = null
  later.created = 0
})

describe('POST /v1/reading: summary/review counter under an admin override (UX-1)', () => {
  it('admin on: the answer counts against the override (40), not the plan base (15)', async () => {
    const fake = fakeLater({ summaryReviewPerMonth: 40 })
    later.current = fake.ledger
    const r = await run(ON_ENV)
    expect(r.status).toBe(200)
    expect(r.json.summaryReview).toEqual({ used: 3, limit: 40, remaining: 37 })
    expect(fake.getMeAdmin).toHaveBeenCalledTimes(1)
    expect(fake.getMeAdmin).toHaveBeenCalledWith(ACCOUNT, MONTH, DAY)
    expect(r.claimDoc).toHaveBeenCalledTimes(1)
  })

  it('admin on with no override: the answer is byte-identical to the admin-off answer', async () => {
    const base = await run(OFF_ENV)
    expect(later.created).toBe(0)
    expect(base.json.summaryReview).toEqual({ used: 3, limit: 15, remaining: 12 })
    const fake = fakeLater({})
    later.current = fake.ledger
    const over = await run(ON_ENV)
    expect(over.status).toBe(200)
    expect(over.text).toBe(base.text)
    expect(fake.getMeAdmin).toHaveBeenCalledTimes(1)
  })

  it('admin off: no admin read and the plan base stands, whatever is stored', async () => {
    later.current = fakeLater({ summaryReviewPerMonth: 40 }).ledger
    const r = await run(OFF_ENV)
    expect(r.status).toBe(200)
    expect(r.json.summaryReview).toEqual({ used: 3, limit: 15, remaining: 12 })
    expect(later.created).toBe(0)
  })

  it('an override above 4 x base is clamped, as /v1/me and the claim clamp it', async () => {
    const fake = fakeLater({ summaryReviewPerMonth: 400 })
    later.current = fake.ledger
    const r = await run(ON_ENV)
    expect(r.status).toBe(200)
    expect(r.json.summaryReview).toEqual({ used: 3, limit: 60, remaining: 57 })
  })

  it('a failed admin read leaves the plan base and still answers 200', async () => {
    const fake = fakeLater({ summaryReviewPerMonth: 40 }, true)
    later.current = fake.ledger
    const r = await run(ON_ENV)
    expect(r.status).toBe(200)
    expect(r.json.summaryReview).toEqual({ used: 3, limit: 15, remaining: 12 })
    expect(fake.getMeAdmin).toHaveBeenCalledTimes(1)
  })
})
