// GX2: a summary, review or follow-up that was cut at the output limit IS given to the advocate, so it counts like a
// success: the unit, the read and the follow-up stay counted, and the counts sent back match the ledger after the
// settling. The real document ledger runs over a fake Durable Object storage. Invented names and text only.
import { describe, expect, it, vi } from 'vitest'
import { FOLLOW_UPS_USED_MESSAGE } from '@arzi/core/apiReading'
import { DOCUMENT_USED_UP } from '@arzi/core/reading/docUsedUp'
import type { Limits, Prices, UsageRecord } from '@arzi/core/types'
import type { Env } from '../env'
import type { AnthropicCall, AnthropicOutcome, AuthorizeResult, ModelConfig, PromptName, PromptRecord } from '../signatures'
import { LEDGER_OBJECT_NAME, UsageLedgerDO, createDocLedger, createDoLedger } from '../ledgerDo'
import { handleReading, type ReadingRouteDeps } from './reading'

const ACCOUNT = 'sub-0001'
const MONTH = '2026-12'
const DOC = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const INPUT = 'Zorvan Quillfeather admits the notice'
const KEY = ['sk', 'test', 'Mirel', '9913'].join('-')
const limits: Limits = { draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 150, followUpsPerDocument: 15,
  followUpWarnRemaining: 3, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 0 }
const config: ModelConfig = { drafting: 'model-d', light: 'model-l', anthropicVersion: 'v-test', timeoutMs: 30000,
  messagesUrl: 'https://api.anthropic.example/v1/messages', maxInputTokens: { 'model-d': 100000, 'model-l': 50000 },
  outputMode: 'json_schema' }
const prices: Prices = { models: { 'model-d': { inputUsdPerMTok: 3, outputUsdPerMTok: 9 },
  'model-l': { inputUsdPerMTok: 1, outputUsdPerMTok: 2 } },
  ik: { searchMicroUsd: 1, docMicroUsd: 1, fragmentMicroUsd: 1, metaMicroUsd: 1 } }
const env = { ANTHROPIC_API_KEY: KEY } as unknown as Env
const record = (n = 0): UsageRecord => ({ month: MONTH, draftMatterIds: [], summaryReview: n, ikSpendMicroUsd: 0 })
const prompt = (text: string): PromptRecord => ({ version: 'pv-' + text, text, tier: 'drafting', maxOutputTokens: 800,
  toolDescription: 'TD-' + text })
const PROMPTS: Partial<Record<PromptName, PromptRecord>> = { 'system.common': prompt('COMMON'),
  'reading.summary': prompt('SUM'), 'reading.review': prompt('REV'), 'reading.followup': prompt('FUP'),
  'reading.join': prompt('JOIN') }
const body = (o: Record<string, unknown> = {}) => ({ task: 'reading_summary', docId: DOC, requestId: 'r1',
  part: { index: 0, count: 1 }, pages: [{ ref: 'page', n: 1, text: INPUT }], ...o })
const req = (b: unknown) => new Request('https://relay.example/v1/reading', { method: 'POST',
  headers: { authorization: 'Bearer t', 'content-type': 'application/json', origin: 'https://app.example' },
  body: JSON.stringify(b) })
const cut: AnthropicOutcome = { ok: true, toolInput: { points: [] },
  usage: { inputTokens: 100, outputTokens: 20 }, truncated: true }
const whole: AnthropicOutcome = { ...cut, truncated: false }

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

function fakeState(data: Map<string, string>): DurableObjectState {
  const storage = {
    async get(key: string | string[]): Promise<unknown> {
      await tick()
      if (Array.isArray(key)) {
        const out = new Map<string, unknown>()
        for (const k of key) {
          const raw = data.get(k)
          if (raw !== undefined) out.set(k, JSON.parse(raw) as unknown)
        }
        return out
      }
      const raw = data.get(key)
      return raw === undefined ? undefined : JSON.parse(raw) as unknown
    },
    async put(key: string | Record<string, unknown>, value?: unknown): Promise<void> {
      await tick()
      if (typeof key === 'string') data.set(key, JSON.stringify(value))
      else for (const [k, v] of Object.entries(key)) data.set(k, JSON.stringify(v))
    },
    async delete(key: string | string[]): Promise<number | boolean> {
      await tick()
      const keys = Array.isArray(key) ? key : [key]
      let n = 0
      for (const k of keys) if (data.delete(k)) n += 1
      return Array.isArray(key) ? n : n > 0
    },
  }
  return { id: { toString: () => 'fake-id', name: LEDGER_OBJECT_NAME }, storage, waitUntil: () => undefined,
    blockConcurrencyWhile: async <T>(fn: () => Promise<T>): Promise<T> => fn() } as unknown as DurableObjectState
}

function fakeNamespace(): DurableObjectNamespace {
  const storages = new Map<string, Map<string, string>>()
  const instances = new Map<string, UsageLedgerDO>()
  const instance = (name: string): UsageLedgerDO => {
    let inst = instances.get(name)
    if (!inst) {
      let data = storages.get(name)
      if (!data) storages.set(name, (data = new Map()))
      inst = new UsageLedgerDO(fakeState(data), {})
      instances.set(name, inst)
    }
    return inst
  }
  const ns = {
    idFromName: (name: string) => ({ name }),
    get: (id: { name: string }) => ({ id,
      async fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
        const request = input instanceof Request ? input : new Request(input, init)
        return instance(id.name).fetch(request)
      } }),
  }
  return ns as unknown as DurableObjectNamespace
}

function harness(o: { limits?: Limits; outcome?: () => AnthropicOutcome } = {}) {
  const ns = fakeNamespace()
  const ledger = createDoLedger(ns)
  const docLedger = createDocLedger(ns)
  const effective = o.limits ?? limits
  const calls: AnthropicCall[] = []
  const authorize = async (): Promise<AuthorizeResult> => ({ ok: true, email: 'advocate@example.com',
    account: ACCOUNT, month: MONTH, record: record(), limits: effective, countsNew: false, reservation: null })
  const deps: ReadingRouteDeps = {
    verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) }, ledger,
    now: () => new Date('2026-12-13T10:00:00Z'), authorize,
    respond: (status: number, b: unknown): Response => new Response(JSON.stringify(b), { status }),
    waitUntil: vi.fn(), docLedger, prompts: { get: vi.fn(async (n: PromptName) => PROMPTS[n] ?? null) },
    callAnthropic: vi.fn(async (call: AnthropicCall): Promise<AnthropicOutcome> => {
      calls.push(call)
      return o.outcome === undefined ? cut : o.outcome()
    }),
    prices, config, estimate: vi.fn(() => 5000), cost: vi.fn(() => 1234), fetchImpl: vi.fn() as unknown as typeof fetch,
  }
  return { deps, ledger, calls }
}

const send = async (h: ReturnType<typeof harness>, b: unknown = body()) => {
  const res = await handleReading(req(b), env, h.deps)
  return { status: res.status, json: await res.json() as Record<string, unknown> }
}

describe('a reading answer cut at the output limit counts like a success', () => {
  it('with a limit of 2, ten cut summaries stop at 2', async () => {
    const h = harness({ limits: { ...limits, summaryReviewPerMonth: 2 } })
    const ids = Array.from({ length: 10 }, (_, i) => `0000000${i.toString(16)}-1111-4111-8111-111111111111`)
    const results = await Promise.all(ids.map((docId) => send(h, body({ docId }))))
    expect(results.filter((r) => r.status === 200)).toHaveLength(2)
    expect(results.filter((r) => r.status === 429)).toHaveLength(8)
    for (const r of results.filter((x) => x.status === 429)) {
      expect((r.json.error as { code: string }).code).toBe('quota_exceeded')
    }
    expect((await h.ledger.getUsage(ACCOUNT, MONTH)).summaryReview).toBe(2)
    expect(await h.ledger.totalSpend(MONTH)).toBe(2 * 1234)
  })

  it('a cut follow-up keeps its follow-up count, and the counts sent back are those after the settling', async () => {
    let first = true
    const h = harness({ limits: { ...limits, followUpsPerDocument: 2 }, outcome: () => {
      if (first) { first = false; return whole }
      return cut
    } })
    expect((await send(h)).status).toBe(200)
    const one = await send(h, body({ task: 'reading_followup', question: 'Was the notice admitted?' }))
    expect(one.status).toBe(200)
    expect(one.json.followUps).toEqual({ used: 1, limit: 2, remaining: 1 })
    expect(one.json.summaryReview).toEqual({ used: 1, limit: 15, remaining: 14 })
    const two = await send(h, body({ task: 'reading_followup', question: 'Was the notice admitted?' }))
    expect(two.status).toBe(200)
    expect(two.json.followUps).toEqual({ used: 2, limit: 2, remaining: 0 })
    const three = await send(h, body({ task: 'reading_followup', question: 'Was the notice admitted?' }))
    expect(three.status).toBe(429)
    expect(three.json).toEqual({ error: { code: 'quota_exceeded', message: FOLLOW_UPS_USED_MESSAGE } })
    expect((await h.ledger.getUsage(ACCOUNT, MONTH)).summaryReview).toBe(1)
  })

  it('a cut read counts as a read, so a document stops after its own calls are used up', async () => {
    const h = harness()
    for (let i = 0; i < 9; i += 1) expect((await send(h)).status, `read ${i + 1}`).toBe(200)
    const tenth = await send(h)
    expect(tenth.status).toBe(429)
    expect((tenth.json.error as { code: string }).code).toBe(DOCUMENT_USED_UP)
    expect(h.calls).toHaveLength(9)
    expect((await h.ledger.getUsage(ACCOUNT, MONTH)).summaryReview).toBe(1)
  })

  it('a follow-up whose only point names page zero is billed but not counted, so it can be asked again', async () => {
    const pageZero: AnthropicOutcome = { ok: true, truncated: false,
      usage: { inputTokens: 100, outputTokens: 20 },
      toolInput: { points: [{ heading: 'answer', text: 'The notice was served.', page: 0,
        quote: 'Zorvan Quillfeather admits the notice' }] } }
    const queue: AnthropicOutcome[] = [whole, pageZero, whole]
    const h = harness({ limits: { ...limits, followUpsPerDocument: 1 }, outcome: () => queue.shift() ?? whole })
    expect((await send(h)).status).toBe(200)
    const bad = await send(h, body({ task: 'reading_followup', question: 'Was the notice admitted?' }))
    expect(bad.status).toBe(502)
    const again = await send(h, body({ task: 'reading_followup', question: 'Was the notice admitted?' }))
    expect(again.status).toBe(200)
    expect(again.json.followUps).toEqual({ used: 1, limit: 1, remaining: 0 })
    const third = await send(h, body({ task: 'reading_followup', question: 'Was the notice admitted?' }))
    expect(third.status).toBe(429)
    expect(await h.ledger.totalSpend(MONTH)).toBe(3 * 1234)
  })

  it('still gives the place back when the advocate gets nothing', async () => {
    const h = harness({ outcome: () => ({ ok: false, kind: 'http_error', status: 500, retryable: true,
      billing: 'none' }) })
    expect((await send(h)).status).toBe(502)
    expect((await h.ledger.getUsage(ACCOUNT, MONTH)).summaryReview).toBe(0)
    expect(await h.ledger.totalSpend(MONTH)).toBe(0)
  })
})
