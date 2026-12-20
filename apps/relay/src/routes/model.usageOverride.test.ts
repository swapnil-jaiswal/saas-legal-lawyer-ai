// UX-1: the drafting answer's usage counter counts against the limits the account really has. While the admin is
// on, the account's stored override replaces the base drafts limit (clamped to 4 x base, as /v1/me and the claim
// read it); with no override, or with the admin off, the answer is byte-identical to the one before this change and
// no admin read happens. Invented data only.
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ModelRequest, ModelResponse } from '@arzi/core/api'
import type { Limits, Prices, UsageRecord } from '@arzi/core/types'
import type { Env } from '../env'
import type { AdminLaterLedger } from '../signaturesAdminLater'
import type { AnthropicOutcome, AuthorizeResult, ClaimResult, ModelConfig, ModelRouteDeps, PromptName,
  PromptRecord, UsageLedger } from '../signatures'
import { handleModel } from './model'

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

const MATTER = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const OTHER = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
const INPUT = 'Zorvan Quillfeather received the notice'
const ACCOUNT = 'sub-1'
const MONTH = '2026-12'
const NOW = new Date('2026-12-13T00:00:00Z')
const DAY = '2026-12-13'
const ZERO_BONUS = { drafts: 0, summaryReview: 0, ikMicroUsd: 0, dictationSeconds: 0 }
const limits: Limits = { draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 2_000_000 }
const config: ModelConfig = { drafting: 'model-d', light: 'model-l', anthropicVersion: 'v-test', timeoutMs: 30000,
  messagesUrl: 'https://api.anthropic.example/v1/messages', maxInputTokens: { 'model-d': 100000, 'model-l': 50000 },
  outputMode: 'json_schema' }
const prices: Prices = { models: { 'model-d': { inputUsdPerMTok: 3, outputUsdPerMTok: 9 },
  'model-l': { inputUsdPerMTok: 1, outputUsdPerMTok: 2 } },
  ik: { searchMicroUsd: 1, docMicroUsd: 1, fragmentMicroUsd: 1, metaMicroUsd: 1 } }
const OFF_ENV = { ARZI_KV: { put: vi.fn() }, ARZI_PROMPTS: { put: vi.fn() }, USAGE_LEDGER: {},
  GOOGLE_CLIENT_ID: 'c', ALLOWED_ORIGINS: 'https://app.example', LIMITS_JSON: JSON.stringify(limits),
  RELEASE_VERSION: 't', ANTHROPIC_API_KEY: 'placeholder-model-key' } as unknown as Env
/** Admin on: the two secrets alone (adminAuth.adminConfigured). */
const ON_ENV = { ...OFF_ENV, ADMIN_GOOGLE_CLIENT_ID: 'admin-client-1.apps.example',
  ADMIN_NONCE_SECRET: 'fake-secret-1' } as unknown as Env
const record = (ids: string[] = [OTHER, MATTER]): UsageRecord => ({ month: MONTH, draftMatterIds: ids,
  summaryReview: 0, ikSpendMicroUsd: 0 })
const prompt = (text: string, tier: PromptRecord['tier']): PromptRecord => ({ version: 'pv-' + text, text, tier,
  maxOutputTokens: 800, toolDescription: 'TD-' + text })
const PROMPTS: Partial<Record<PromptName, PromptRecord>> = { 'system.common': prompt('COMMON', 'light'),
  'section.grounds': prompt('GROUNDS', 'drafting') }
const matter = { parties: [], facts: [{ id: 'f1', text: INPUT }], chronology: [], annexures: [], interview: [],
  impugnedOrder: null, reliefSought: '', stay: { sought: false, interimRelief: '' }, answers: [] }
const BODY: ModelRequest = { task: 'draft_section', matterId: MATTER, requestId: 'r1', sectionId: 'grounds',
  matter, context: [], authorities: [] }
const success: AnthropicOutcome = { ok: true, toolInput: { paragraphs: [] }, usage: { inputTokens: 100, outputTokens: 20 },
  truncated: false }
const req = (): Request => new Request('https://relay.example/v1/model', { method: 'POST',
  headers: { authorization: 'Bearer t', 'content-type': 'application/json', origin: 'https://app.example' },
  body: JSON.stringify(BODY) })

function setup(): { deps: ModelRouteDeps; ledger: UsageLedger } {
  const claim = vi.fn(async (account: string, month: string, need: Parameters<UsageLedger['claim']>[2]):
    Promise<ClaimResult> => ({ ok: true, countsNew: true, record: record(),
      reservation: { id: 'res-1', kind: 'model', account, month, microUsd: need.maxCostMicroUsd } }))
  const ledger = { getUsage: vi.fn(async () => record([])), claim, claimIk: vi.fn(),
    settle: vi.fn(async () => undefined), release: vi.fn(async () => undefined), totalSpend: vi.fn(async () => 0) }
  const authorize = vi.fn(async (): Promise<AuthorizeResult> => ({ ok: true, email: 'advocate@example.com',
    account: ACCOUNT, month: MONTH, record: record([]), limits, countsNew: false, reservation: null }))
  const deps: ModelRouteDeps = {
    verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) },
    ledger: ledger as unknown as UsageLedger, now: () => NOW, authorize,
    respond: vi.fn((status: number, body: unknown) => new Response(JSON.stringify(body), { status })),
    waitUntil: vi.fn(),
    prompts: { get: vi.fn(async (n: PromptName) => PROMPTS[n] ?? null) },
    callAnthropic: vi.fn(async () => success),
    toolFor: vi.fn((_t: string, description: string) => ({ name: 'emit', description, inputSchema: { type: 'object' } })),
    promptNameFor: vi.fn(() => 'section.grounds' as PromptName),
    prices, config, estimate: vi.fn(() => 5000), cost: vi.fn(() => 1234),
    fetchImpl: vi.fn() as unknown as typeof fetch,
  }
  return { deps, ledger }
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
  const res = await handleModel(req(), env, s.deps)
  const text = await res.text()
  return { status: res.status, text, json: JSON.parse(text) as ModelResponse, ledger: s.ledger }
}

afterEach(() => {
  later.current = null
  later.created = 0
})

describe('POST /v1/model: drafts counter under an admin override (UX-1)', () => {
  it('admin on: the answer counts against the override (40), not the plan base (10)', async () => {
    const fake = fakeLater({ draftsPerMonth: 40 })
    later.current = fake.ledger
    const r = await run(ON_ENV)
    expect(r.status).toBe(200)
    expect(r.json.drafts).toEqual({ used: 2, limit: 40, remaining: 38 })
    expect(fake.getMeAdmin).toHaveBeenCalledTimes(1)
    expect(fake.getMeAdmin).toHaveBeenCalledWith(ACCOUNT, MONTH, DAY)
    expect(r.ledger.claim).toHaveBeenCalledTimes(1)
  })

  it('admin on with no override: the answer is byte-identical to the admin-off answer', async () => {
    const base = await run(OFF_ENV)
    expect(later.created).toBe(0)
    const fake = fakeLater({})
    later.current = fake.ledger
    const over = await run(ON_ENV)
    expect(over.status).toBe(200)
    expect(over.text).toBe(base.text)
    expect(over.json.drafts).toEqual({ used: 2, limit: 10, remaining: 8 })
    expect(fake.getMeAdmin).toHaveBeenCalledTimes(1)
  })

  it('admin off: no admin read and the plan base stands, whatever is stored', async () => {
    later.current = fakeLater({ draftsPerMonth: 40 }).ledger
    const r = await run(OFF_ENV)
    expect(r.status).toBe(200)
    expect(r.json.drafts).toEqual({ used: 2, limit: 10, remaining: 8 })
    expect(later.created).toBe(0)
  })

  it('an override above 4 x base is clamped, as /v1/me and the claim clamp it', async () => {
    const fake = fakeLater({ draftsPerMonth: 400 })
    later.current = fake.ledger
    const r = await run(ON_ENV)
    expect(r.status).toBe(200)
    expect(r.json.drafts).toEqual({ used: 2, limit: 40, remaining: 38 })
  })

  it('a failed admin read leaves the plan base and still answers 200', async () => {
    const fake = fakeLater({ draftsPerMonth: 40 }, true)
    later.current = fake.ledger
    const r = await run(ON_ENV)
    expect(r.status).toBe(200)
    expect(r.json.drafts).toEqual({ used: 2, limit: 10, remaining: 8 })
    expect(fake.getMeAdmin).toHaveBeenCalledTimes(1)
  })
})
