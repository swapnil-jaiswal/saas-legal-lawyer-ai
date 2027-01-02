// Piece M1: one drafted section and one reading through the routes with the real ledger code write one fnSpend row each.
import { describe, expect, it, vi } from 'vitest'
import type { Limits, Prices, UsageRecord } from '@arzi/core/types'
import type { Env } from '../env'
import type { AnthropicOutcome, AuthorizeResult, UsageLedger, ModelConfig } from '../signatures'
import type { DocLedger } from '../signaturesReading'
import type { PromptName, PromptRecord } from '../signatures'
import { applyLedgerOp, ledgerKeys } from '../ledger'
import { applyDocLedgerOp, docLedgerKeys } from '../ledgerDoc'
import { fnSpendKey, readFnSpend } from '../ledgerFunctionSpend'
import type { DocClaimResult, DocLedgerOp, DocNeed, DocReservation } from '../signaturesReading'
import type { LedgerOp, Reservation, UsageNeed } from '../signatures'
import { handleModel } from './model'
import { handleReading, type ReadingRouteDeps } from './reading'

const ACCOUNT = 'sub-1'
const MONTH = '2026-12'
const MATTER = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const DOC = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
const limits: Limits = { draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 0 }
const config: ModelConfig = { drafting: 'model-d', light: 'model-l', anthropicVersion: 'v-test', timeoutMs: 30000,
  messagesUrl: 'https://api.anthropic.example/v1/messages', maxInputTokens: { 'model-d': 100000, 'model-l': 50000 },
  outputMode: 'json_schema' }
const prices: Prices = { models: { 'model-d': { inputUsdPerMTok: 3, outputUsdPerMTok: 9 },
  'model-l': { inputUsdPerMTok: 1, outputUsdPerMTok: 2 } },
  ik: { searchMicroUsd: 1, docMicroUsd: 1, fragmentMicroUsd: 1, metaMicroUsd: 1 } }
const env = { ARZI_KV: {}, ARZI_PROMPTS: {}, USAGE_LEDGER: {}, GOOGLE_CLIENT_ID: 'c', ALLOWED_ORIGINS: 'https://app.example',
  LIMITS_JSON: JSON.stringify(limits), RELEASE_VERSION: 't', ANTHROPIC_API_KEY: 'test-key-invented' } as unknown as Env
const record = (): UsageRecord => ({ month: MONTH, draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 0 })
const prompt = (text: string): PromptRecord => ({ version: 'pv-' + text, text, tier: 'drafting', maxOutputTokens: 800,
  toolDescription: 'TD-' + text })
const PROMPTS: Partial<Record<PromptName, PromptRecord>> = { 'system.common': prompt('COMMON'), 'section.grounds': prompt('G'),
  'reading.summary': prompt('SUM') }
const outcome: AnthropicOutcome = { ok: true, toolInput: { paragraphs: [] }, usage: { inputTokens: 100, outputTokens: 20 },
  truncated: false, answeredModel: 'model-answered-a' }

function readRows(data: Map<string, string>) {
  const raw = data.get(fnSpendKey(MONTH))
  return raw === undefined ? null : readFnSpend(new Map([[fnSpendKey(MONTH), JSON.parse(raw) as unknown]]), MONTH)
}

function memoryLedger() {
  const data = new Map<string, string>()
  let n = 0
  function run<O extends LedgerOp>(op: O) {
    const values = new Map<string, unknown>()
    for (const key of ledgerKeys(op)) {
      const raw = data.get(key)
      if (raw !== undefined) values.set(key, JSON.parse(raw) as unknown)
    }
    const { result, writes } = applyLedgerOp(values, op)
    for (const [key, value] of writes) {
      if (value === null) data.delete(key)
      else data.set(key, JSON.stringify(value))
    }
    return result
  }
  const ledger = {
    getUsage: async () => record(),
    claim: async (account: string, month: string, need: UsageNeed) =>
      run({ op: 'claim', account, month, need, limits, reservationId: 'res-' + String(++n) }),
    claimIk: vi.fn(),
    settle: async (reservation: Reservation, actualMicroUsd: number, failed?: 'failed',
      call?: { fn: string; model: string; answeredModel?: string }) => {
      run({ op: 'settle', reservation, actualMicroUsd, ...(failed === undefined ? {} : { failed }), ...(call ?? {}) })
    },
    release: async () => undefined,
    totalSpend: async () => 0,
  }
  return { data, ledger }
}

function memoryDocLedger() {
  const data = new Map<string, string>()
  let n = 0
  function run<O extends DocLedgerOp>(op: O) {
    const values = new Map<string, unknown>()
    for (const key of docLedgerKeys(op)) {
      const raw = data.get(key)
      if (raw !== undefined) values.set(key, JSON.parse(raw) as unknown)
    }
    const { result, writes } = applyDocLedgerOp(values, op)
    for (const [key, value] of writes) {
      if (value === null) data.delete(key)
      else data.set(key, JSON.stringify(value))
    }
    return result
  }
  const docLedger = {
    claimDoc: async (account: string, month: string, need: DocNeed): Promise<DocClaimResult> =>
      run({ op: 'claimDoc', account, month, need, limits, reservationId: 'doc-res-' + String(++n) }),
    settleDoc: async (reservation: DocReservation, actualMicroUsd: number, failed?: 'failed',
      call?: { fn: string; model: string; answeredModel?: string }) => {
      run({ op: 'settleDoc', reservation, actualMicroUsd, ...(failed === undefined ? {} : { failed }), ...(call ?? {}) })
    },
    releaseDoc: async () => undefined,
  }
  return { data, docLedger }
}

const authorize = async (): Promise<AuthorizeResult> => ({ ok: true, email: 'advocate@example.com', account: ACCOUNT,
  month: MONTH, record: record(), limits, countsNew: false, reservation: null })

describe('M1 route counting: real ledger code writes one row per settled call', () => {
  it('one drafted section through /v1/model writes one row with fn and model and answeredModel', async () => {
    const { data, ledger } = memoryLedger()
    const deps = {
      verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) },
      ledger: ledger as unknown as UsageLedger, now: () => new Date('2026-12-13T00:00:00Z'), authorize,
      respond: vi.fn((status: number, body: unknown) => new Response(JSON.stringify(body), { status })),
      waitUntil: vi.fn(), prompts: { get: vi.fn(async (n: PromptName) => PROMPTS[n] ?? null) },
      callAnthropic: vi.fn(async () => outcome),
      toolFor: vi.fn((_t, description: string) => ({ name: 'emit', description, inputSchema: { type: 'object' } })),
      promptNameFor: vi.fn((r: { task: string; sectionId?: string }) =>
        r.task === 'draft_section' ? `section.${r.sectionId ?? ''}` : r.task) as never,
      prices, config, estimate: vi.fn(() => 5000), cost: vi.fn(() => 1234), fetchImpl: vi.fn() as unknown as typeof fetch,
    }
    const matter = { parties: [], facts: [], chronology: [], annexures: [], interview: [], impugnedOrder: null,
      reliefSought: '', stay: { sought: false, interimRelief: '' }, answers: [] }
    const body = { task: 'draft_section', matterId: MATTER, requestId: 'r1', sectionId: 'grounds', matter, context: [],
      authorities: [] }
    const req = new Request('https://relay.example/v1/model', { method: 'POST',
      headers: { authorization: 'Bearer t', 'content-type': 'application/json', origin: 'https://app.example' },
      body: JSON.stringify(body) })
    const res = await handleModel(req, env, deps)
    expect(res.status).toBe(200)
    expect(readRows(data)).toEqual([
      { fn: 'section.grounds', model: 'model-d', calls: 1, microUsd: 1234, answeredModel: 'model-answered-a' },
    ])
  })

  it('one reading through /v1/reading writes one row with fn and model and answeredModel', async () => {
    const { data, docLedger } = memoryDocLedger()
    const deps: ReadingRouteDeps = {
      verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) }, ledger: null as never,
      now: () => new Date('2026-12-13T00:00:00Z'), authorize,
      respond: vi.fn((status: number, body: unknown) => new Response(JSON.stringify(body), { status })),
      waitUntil: vi.fn(), docLedger: docLedger as unknown as DocLedger,
      prompts: { get: vi.fn(async (n: PromptName) => PROMPTS[n] ?? null) },
      callAnthropic: vi.fn(async () => ({ ...outcome, toolInput: { points: [] } })),
      prices, config, estimate: vi.fn(() => 5000), cost: vi.fn(() => 1234), fetchImpl: vi.fn() as unknown as typeof fetch,
    }
    const body = { task: 'reading_summary', docId: DOC, requestId: 'r1', part: { index: 0, count: 1 },
      pages: [{ ref: 'page', n: 1, text: 'Zorvan Quillfeather admits the notice' }] }
    const req = new Request('https://relay.example/v1/reading', { method: 'POST',
      headers: { authorization: 'Bearer t', 'content-type': 'application/json', origin: 'https://app.example' },
      body: JSON.stringify(body) })
    const res = await handleReading(req, env, deps)
    expect(res.status).toBe(200)
    expect(readRows(data)).toEqual([
      { fn: 'reading.summary', model: 'model-d', calls: 1, microUsd: 1234, answeredModel: 'model-answered-a' },
    ])
  })
})
