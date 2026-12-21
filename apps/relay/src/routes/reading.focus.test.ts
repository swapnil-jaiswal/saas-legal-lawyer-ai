// P7: the optional focus of a summary. Invented text only.
// The REAL /v1/reading route with the REAL Anthropic adapter over a stubbed fetch. A summary may carry `focus` of
// 1..300 characters; the relay adds the ratio instruction to the model request and lets the ratio heading in the
// schema. Without a focus the request is today's, byte for byte.
import { describe, expect, it, vi } from 'vitest'
import type { ReadingWirePage } from '@arzi/core/apiReading'
import { MAX_FOCUS_CHARS } from '@arzi/core/reading/contract'
import type { Limits, Prices, UsageRecord } from '@arzi/core/types'
import type { Env } from '../env'
import type { AuthorizeResult, ModelConfig, PromptName, PromptRecord } from '../signatures'
import type { DocLedger } from '../signaturesReading'
import { LEDGER_OBJECT_NAME, UsageLedgerDO, createDocLedger, createDoLedger } from '../ledgerDo'
import { callAnthropic } from '../upstream/anthropic'
import { handleReading, type ReadingRouteDeps } from './reading'

const ACCOUNT = 'sub-focus-0001'
const MONTH = '2026-12'
const DOC = '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c8d'
const PAPER_ONE = 'The respondent Zorvan Quillfeather denies receiving the notice dated 3 March.'
const KEY = ['sk', 'test', 'Mirel', '9913'].join('-')
const limits: Limits = { draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 150, followUpsPerDocument: 15,
  followUpWarnRemaining: 3, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 0 }
const config: ModelConfig = { drafting: 'model-d', light: 'model-l', anthropicVersion: 'v-test', timeoutMs: 30000,
  messagesUrl: 'https://api.anthropic.example/v1/messages', maxInputTokens: { 'model-d': 100000, 'model-l': 50000 },
  outputMode: 'forced_tool' }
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
const PAPER: ReadingWirePage[] = [{ ref: 'page', n: 1, text: PAPER_ONE }]
const SECRETS = [PAPER_ONE, KEY]
const FOCUS = 'eviction of a tenant who paid rent regularly'

const summary = (o: Record<string, unknown> = {}): Record<string, unknown> => ({ task: 'reading_summary', docId: DOC,
  requestId: 'r1', part: { index: 0, count: 1 }, pages: PAPER, ...o })
const req = (b: unknown): Request => new Request('https://relay.example/v1/reading', { method: 'POST',
  headers: { authorization: 'Bearer t', 'content-type': 'application/json', origin: 'https://app.example' },
  body: JSON.stringify(b) })
const REPLY = JSON.stringify({ id: 'msg-1', type: 'message', role: 'assistant', stop_reason: 'tool_use',
  content: [{ type: 'tool_use', id: 'tu-1', name: 'arzi_reading_summary', input: { points: [] } }],
  usage: { input_tokens: 100, output_tokens: 20 } })
const reply = async (): Promise<Response> => new Response(REPLY, { status: 200 })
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

function harness(o: { prompts?: Partial<Record<PromptName, PromptRecord>> } = {}) {
  const ns = fakeNamespace()
  const ledger = createDoLedger(ns)
  const real = createDocLedger(ns)
  const claimDoc = vi.fn((...a: Parameters<DocLedger['claimDoc']>) => real.claimDoc(...a))
  const docLedger: DocLedger = { claimDoc, settleDoc: (...a) => real.settleDoc(...a),
    releaseDoc: (...a) => real.releaseDoc(...a) }
  const fetchImpl = vi.fn(reply)
  const table = o.prompts ?? PROMPTS
  const authorize = async (): Promise<AuthorizeResult> => ({ ok: true, email: 'advocate@example.com',
    account: ACCOUNT, month: MONTH, record: record(), limits, countsNew: false, reservation: null })
  const deps: ReadingRouteDeps = {
    verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) }, ledger,
    now: () => new Date('2026-12-20T10:00:00Z'), authorize,
    respond: (status: number, b: unknown): Response => new Response(JSON.stringify(b), { status }),
    waitUntil: vi.fn(), docLedger, prompts: { get: vi.fn(async (n: PromptName) => table[n] ?? null) },
    callAnthropic, prices, config, estimate: vi.fn(() => 5000), cost: vi.fn(() => 1234),
    fetchImpl: fetchImpl as unknown as typeof fetch,
  }
  return { deps, ledger, claimDoc, fetchImpl }
}
type Harness = ReturnType<typeof harness>

const send = async (h: Harness, b: unknown) => {
  const res = await handleReading(req(b), env, h.deps)
  const text = await res.text()
  for (const secret of SECRETS) expect(text).not.toContain(secret)
  return { status: res.status, json: JSON.parse(text) as Record<string, unknown> }
}
const upstream = (h: Harness): Record<string, unknown> =>
  JSON.parse(String((h.fetchImpl.mock.calls[0] as unknown[])[1] !== undefined
    ? ((h.fetchImpl.mock.calls[0] as unknown[])[1] as { body?: unknown }).body : undefined)) as Record<string, unknown>
const userOf = (body: Record<string, unknown>): string =>
  String((body.messages as { content: unknown }[] | undefined)?.[0]?.content ?? '')
const schemaOf = (body: Record<string, unknown>): string =>
  JSON.stringify((body.tools as { input_schema: unknown }[] | undefined)?.[0]?.input_schema ?? null)
const used = async (h: Harness): Promise<number> => (await h.ledger.getUsage(ACCOUNT, MONTH)).summaryReview

const expectRefusedEarly = async (h: Harness, r: { status: number; json: Record<string, unknown> }) => {
  expect(r.status).toBe(400)
  expect((r.json.error as { code: string } | undefined)?.code).toBe('bad_request')
  expect(h.claimDoc).not.toHaveBeenCalled()
  expect(h.fetchImpl).not.toHaveBeenCalled()
  expect(await used(h)).toBe(0)
}

describe('POST /v1/reading with an optional focus', () => {
  it('a summary with a focus carries the clearly separated instruction and lets the ratio heading in the schema', async () => {
    const h = harness()
    const r = await send(h, summary({ focus: FOCUS }))
    expect(r.status).toBe(200)
    const body = upstream(h)
    const user = userOf(body)
    expect(user).toContain(PAPER_ONE)
    const instruction = "The advocate's case concerns: " + FOCUS
      + '. Begin the summary with the ratio decidendi relevant to this point, with its paragraph number, before the facts, issues, findings and order. If the judgment holds no ratio on this point, say so in one line.'
    expect(user).toContain(instruction)
    expect(user.indexOf(PAPER_ONE)).toBeLessThan(user.indexOf(instruction))
    // Clearly separated: a blank line stands between the paper block and the instruction.
    expect(user.slice(user.indexOf(PAPER_ONE) + PAPER_ONE.length, user.indexOf(instruction))).toContain('\n\n')
    expect(schemaOf(body)).toContain('"ratio"')
  })

  it('a focus of exactly MAX_FOCUS_CHARS is accepted', async () => {
    const h = harness()
    expect((await send(h, summary({ focus: 'f'.repeat(MAX_FOCUS_CHARS) }))).status).toBe(200)
  })

  it('accepts a space-padded focus whose trimmed text is within MAX_FOCUS_CHARS and stores it trimmed', async () => {
    const h = harness()
    const trimmed = 'g'.repeat(MAX_FOCUS_CHARS)
    expect((await send(h, summary({ focus: `  ${trimmed}  ` }))).status).toBe(200)
    expect(userOf(upstream(h))).toContain(`The advocate's case concerns: ${trimmed}.`)
  })

  it('without a focus the user message and schema are exactly today\'s', async () => {
    const h = harness()
    expect((await send(h, summary())).status).toBe(200)
    const body = upstream(h)
    expect(userOf(body)).toBe(`Page 1:\n${PAPER_ONE}`)
    expect(JSON.stringify(body)).not.toContain('ratio')
    expect(JSON.stringify(body)).not.toContain('The advocate\'s case concerns')
  })

  it.each([
    ['a focus over MAX_FOCUS_CHARS', 'f'.repeat(MAX_FOCUS_CHARS + 1)],
    ['a blank focus', '   '],
    ['a focus that is not a string', 7],
  ])('refuses a summary with %s with 400, before any claim or model call', async (_n, focus) => {
    const h = harness()
    await expectRefusedEarly(h, await send(h, summary({ focus })))
  })

  it.each([
    ['a review', { task: 'reading_review' }],
    ['a follow-up', { task: 'reading_followup', question: 'Was the notice dated 3 March received?' }],
    ['a review join', { task: 'reading_join', pages: [], purpose: 'review',
      partResults: [{ points: [] }, { points: [] }] }],
  ])('refuses %s that carries a focus with 400, before any claim or model call', async (_n, extra) => {
    const h = harness()
    await expectRefusedEarly(h, await send(h, summary({ focus: FOCUS, ...extra })))
  })

  it('a summary join with a focus carries the instruction and allows ratio; one without keeps today\'s schema', async () => {
    const h = harness()
    const join = { task: 'reading_join', docId: DOC, requestId: 'r1', part: { index: 0, count: 1 },
      pages: [], purpose: 'summary', partResults: [{ points: [] }, { points: [] }] }
    expect((await send(h, { ...join, focus: FOCUS })).status).toBe(200)
    expect(userOf(upstream(h))).toContain(FOCUS)
    expect(schemaOf(upstream(h))).toContain('"ratio"')
    const plain = harness()
    expect((await send(plain, join)).status).toBe(200)
    expect(JSON.stringify(upstream(plain))).not.toContain('ratio')
  })
})
