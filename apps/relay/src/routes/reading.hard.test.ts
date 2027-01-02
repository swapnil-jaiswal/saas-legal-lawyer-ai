// S1-7 ROUTE: my own hard cases, beyond the planner's reading.test.ts. Invented names and text only.
import { describe, expect, it, vi } from 'vitest'
import { MAX_MODEL_BODY_BYTES } from '@arzi/core/api'
import { FOLLOW_UPS_USED_MESSAGE, NO_READING_PROMPT_MESSAGE } from '@arzi/core/apiReading'
import type { ReadingRequest } from '@arzi/core/apiReading'
import type { Limits, Prices, UsageRecord } from '@arzi/core/types'
import type { Env } from '../env'
import type { AnthropicOutcome, AuthorizeResult, ModelConfig, PromptName, PromptRecord } from '../signatures'
import type { DocClaimResult, DocLedger, DocNeed } from '../signaturesReading'
import { handleReading, type ReadingRouteDeps } from './reading'

const DOC = '8c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f'
const PAGE = 'Zorvan Quillfeather admits the notice of demand'
const PARA = 'The rent fell due on the first of the month'
const KEY = ['sk', 'test', 'Mirel', '9913'].join('-')
const ACCOUNT = 'sub-1'
const MONTH = '2026-12'
const limits: Limits = { draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 150, followUpsPerDocument: 15,
  followUpWarnRemaining: 3, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 0 }
const config: ModelConfig = { drafting: 'model-d', light: 'model-l', anthropicVersion: 'v-test', timeoutMs: 30000,
  messagesUrl: 'https://api.anthropic.example/v1/messages', maxInputTokens: { 'model-d': 100000, 'model-l': 50000 },
  outputMode: 'json_schema' }
const prices: Prices = { models: { 'model-d': { inputUsdPerMTok: 3, outputUsdPerMTok: 9 }, 'model-l': { inputUsdPerMTok: 1, outputUsdPerMTok: 2 } },
  ik: { searchMicroUsd: 1, docMicroUsd: 1, fragmentMicroUsd: 1, metaMicroUsd: 1 } }
const env = { ARZI_KV: {}, ARZI_PROMPTS: {}, USAGE_LEDGER: {}, GOOGLE_CLIENT_ID: 'c', ALLOWED_ORIGINS: 'https://app.example',
  LIMITS_JSON: JSON.stringify(limits), RELEASE_VERSION: 't', ANTHROPIC_API_KEY: KEY } as unknown as Env
const record = (n = 1): UsageRecord => ({ month: MONTH, draftMatterIds: [], summaryReview: n, ikSpendMicroUsd: 0 })
const prompt = (text: string): PromptRecord => ({ version: 'pv-' + text, text, tier: 'drafting', maxOutputTokens: 800,
  toolDescription: 'TD-' + text })
const PROMPTS: Partial<Record<PromptName, PromptRecord>> = { 'system.common': prompt('COMMON'), 'reading.summary': prompt('SUM'),
  'reading.review': prompt('REV'), 'reading.followup': prompt('FUP'), 'reading.join': prompt('JOIN'),
  'system.language.hi': prompt('LANG') }
const body = (o: Partial<ReadingRequest> = {}): ReadingRequest => ({ task: 'reading_summary', docId: DOC, requestId: 'r1',
  part: { index: 0, count: 1 }, pages: [{ ref: 'page', n: 1, text: PAGE }], ...o })
const req = (b: unknown): Request => new Request('https://relay.example/v1/reading', { method: 'POST',
  headers: { authorization: 'Bearer t', 'content-type': 'application/json', origin: 'https://app.example' },
  body: typeof b === 'string' ? b : JSON.stringify(b) })
const success: AnthropicOutcome = { ok: true, toolInput: { points: [] }, usage: { inputTokens: 100, outputTokens: 20 },
  truncated: false }

function setup(o: { outcome?: AnthropicOutcome; claim?: DocClaimResult | Error; settle?: () => Promise<void>;
  deps?: Partial<ReadingRouteDeps> } = {}) {
  const claimDoc = vi.fn(async (account: string, month: string, need: DocNeed): Promise<DocClaimResult> => {
    if (o.claim instanceof Error) throw o.claim
    return o.claim ?? { ok: true, countsNew: true, followUpsUsed: need.purpose === 'followup' ? 1 : 0, record: record(),
      reservation: { id: 'res-1', account, month, microUsd: need.maxCostMicroUsd, docId: need.docId, purpose: need.purpose } }
  })
  const settleDoc = vi.fn(o.settle ?? (async () => undefined))
  const docLedger = { claimDoc, settleDoc, releaseDoc: vi.fn(async () => undefined) }
  const authorize = vi.fn(async (): Promise<AuthorizeResult> => ({ ok: true, email: 'advocate@example.com', account: ACCOUNT,
    month: MONTH, record: record(), limits, countsNew: false, reservation: null }))
  const deps: ReadingRouteDeps = {
    verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) }, ledger: null,
    now: () => new Date('2026-12-13T00:00:00Z'), authorize,
    respond: vi.fn((status: number, b: unknown) => new Response(JSON.stringify(b), { status })), waitUntil: vi.fn(),
    docLedger: docLedger as DocLedger, prompts: { get: vi.fn(async (n: PromptName) => PROMPTS[n] ?? null) },
    callAnthropic: vi.fn(async () => o.outcome ?? success), prices, config, estimate: vi.fn(() => 5000), cost: vi.fn(() => 1234),
    fetchImpl: vi.fn() as unknown as typeof fetch, ...o.deps,
  }
  return { deps, docLedger }
}
const run = async (s: ReturnType<typeof setup>, b: unknown = body()) => {
  const res = await handleReading(req(b), env, s.deps)
  const text = await res.text()
  expect(text).not.toContain(PAGE)
  expect(text).not.toContain(PARA)
  expect(text).not.toContain(KEY)
  return { status: res.status, json: JSON.parse(text) as Record<string, unknown>, text }
}

describe('reading route hard cases', () => {
  it('writes page and para blocks into the user text, numbered, in the order given', async () => {
    const s = setup()
    const r = await run(s, body({ pages: [{ ref: 'page', n: 3, text: PAGE }, { ref: 'para', n: 12, text: PARA }] }))
    expect(r.status).toBe(200)
    const user = vi.mocked(s.deps.callAnthropic).mock.calls[0]?.[0].user ?? ''
    expect(user).toContain('Page 3:\n' + PAGE)
    expect(user).toContain('Para 12:\n' + PARA)
    expect(user.indexOf('Page 3:')).toBeLessThan(user.indexOf('Para 12:'))
    expect(user).not.toContain('Question:')
  })

  it('puts the follow-up question after the pages, and sends part {0,1} only', async () => {
    const s = setup()
    const r = await run(s, body({ task: 'reading_followup', question: 'Was the notice admitted?',
      pages: [{ ref: 'page', n: 1, text: PAGE }] }))
    expect(r.status).toBe(200)
    const user = vi.mocked(s.deps.callAnthropic).mock.calls[0]?.[0].user ?? ''
    expect(user.indexOf(PAGE)).toBeLessThan(user.indexOf('Was the notice admitted?'))
    expect(s.docLedger.claimDoc.mock.calls[0]?.[2].purpose).toBe('followup')
    // A follow-up of a long document looks at ONE part, so it never claims to be part 2 of 3.
    const bad = await run(setup(), body({ task: 'reading_followup', question: 'Any more?', part: { index: 1, count: 2 } }))
    expect(bad.status).toBe(400)
  })

  it('counts a follow-up as read for its unit and reports the count the ledger gives', async () => {
    const s = setup()
    const r = await run(s, body({ task: 'reading_followup', question: 'Any more?' }))
    expect(r.json.followUps).toEqual({ used: 1, limit: 15, remaining: 14 })
  })

  it('never shows a negative number of follow-ups left', async () => {
    const s = setup({ claim: { ok: true, countsNew: false, followUpsUsed: 20, record: record(),
      reservation: { id: 'res-1', account: ACCOUNT, month: MONTH, microUsd: 5000, docId: DOC, purpose: 'followup' } } })
    const r = await run(s, body({ task: 'reading_followup', question: 'One more?' }))
    expect(r.status).toBe(200)
    expect(r.json.followUps).toEqual({ used: 20, limit: 15, remaining: 0 })
  })

  it('joins two to eight part results, with pages empty, a purpose, and part {0,1}', async () => {
    const s = setup()
    const partResults = [{ points: [{ heading: 'facts', text: 'a', page: 1, quote: 'q' }] }, { points: [] }]
    const r = await run(s, body({ task: 'reading_join', pages: [], purpose: 'summary', partResults }))
    expect(r.status).toBe(200)
    expect(s.docLedger.claimDoc.mock.calls[0]?.[2]).toEqual({ docId: DOC, purpose: 'read', maxCostMicroUsd: 5000, pages: [], paper: 'summary' })
    const user = vi.mocked(s.deps.callAnthropic).mock.calls[0]?.[0].user ?? ''
    expect(user).toContain('Purpose: summary')
    expect(user).toContain(JSON.stringify(partResults))
    expect(r.json).toMatchObject({ task: 'reading_join', followUps: { used: 0, limit: 15, remaining: 15 } })
  })

  it.each([
    ['a join without a purpose', { task: 'reading_join', pages: [], partResults: [{}, {}] }],
    ['a join with one part', { task: 'reading_join', pages: [], purpose: 'review', partResults: [{}] }],
    ['a join with nine parts', { task: 'reading_join', pages: [], purpose: 'review', partResults: [{}, {}, {}, {}, {}, {}, {}, {}, {}] }],
    ['a join that also sends pages', { task: 'reading_join', purpose: 'review', partResults: [{}, {}] }],
    ['a join that asks a question', { task: 'reading_join', pages: [], purpose: 'review', partResults: [{}, {}], question: 'x' }],
    ['a join split into two parts', { task: 'reading_join', pages: [], purpose: 'review', partResults: [{}, {}], part: { index: 0, count: 2 } }],
    ['a summary that sends part results', { task: 'reading_summary', partResults: [{}, {}] }],
    ['a summary that sends a purpose', { task: 'reading_summary', purpose: 'review' }],
    ['a page with an empty ref', { pages: [{ ref: 'section', n: 1, text: 'x' }] }],
    ['a page with a fractional number', { pages: [{ ref: 'page', n: 1.5, text: 'x' }] }],
    ['a page whose text is not a string', { pages: [{ ref: 'page', n: 1, text: 3 }] }],
    ['a blank question', { task: 'reading_followup', question: '   ' }],
    ['a question over 1000 characters', { task: 'reading_followup', question: 'q'.repeat(1_001) }],
    ['a request id over 128 characters', { requestId: 'r'.repeat(129) }],
    ['a part count of zero', { part: { index: 0, count: 0 } }],
    ['a language the app cannot ask for', { language: 'en' }],
  ])('refuses %s with 400 before anything is claimed', async (_n, extra) => {
    const s = setup()
    const r = await run(s, body(extra as Partial<ReadingRequest>))
    expect(r.status).toBe(400)
    expect(s.docLedger.claimDoc).not.toHaveBeenCalled()
    expect(s.deps.callAnthropic).not.toHaveBeenCalled()
  })

  it('refuses page text over the part limit with 400, and the same text within it only at the input ceiling', async () => {
    const over = await run(setup(), body({ pages: [{ ref: 'page', n: 1, text: 'a'.repeat(120_001) }] }))
    expect(over.status).toBe(400)
    // 120000 characters pass the shape check, but the default drafting ceiling is 100000 tokens: refused before a claim.
    const s = setup()
    const at = await run(s, body({ pages: [{ ref: 'page', n: 1, text: 'a'.repeat(120_000) }] }))
    expect(at.status).toBe(413)
    expect(s.docLedger.claimDoc).not.toHaveBeenCalled()
    expect((at.json.error as { code: string }).code).toBe('payload_too_large')
  })

  it('stops a chunked body past the limit and does not wait for a cancel that never ends', async () => {
    const s = setup()
    let pulled = 0
    const chunk = new Uint8Array(64_000).fill(0x41)
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += chunk.byteLength
        controller.enqueue(chunk)
      },
      cancel() {
        return new Promise<void>(() => undefined)
      },
    })
    const request = new Request('https://relay.example/v1/reading', {
      method: 'POST',
      headers: { authorization: 'Bearer t', 'content-type': 'application/json', origin: 'https://app.example' },
      body: stream,
      duplex: 'half',
    } as RequestInit)
    const answer = await Promise.race([
      handleReading(request, env, s.deps),
      new Promise<'held'>((resolve) => {
        setTimeout(() => resolve('held'), 100)
      }),
    ])
    expect(answer).not.toBe('held')
    expect(answer instanceof Response && answer.status).toBe(413)
    expect(pulled).toBeLessThan(2_000_000)
    expect(s.docLedger.claimDoc).not.toHaveBeenCalled()
  })

  it('adds the Hindi language record last, and a missing one is 503 with nothing claimed', async () => {
    const s = setup()
    const r = await run(s, body({ language: 'hi' }))
    expect(r.status).toBe(200)
    expect(s.deps.prompts.get).toHaveBeenCalledWith('system.language.hi')
    const system = vi.mocked(s.deps.callAnthropic).mock.calls[0]?.[0].system ?? ''
    expect(system.indexOf('COMMON')).toBeLessThan(system.indexOf('SUM'))
    expect(system.indexOf('SUM')).toBeLessThan(system.indexOf('LANG'))

    const noLang = setup({ deps: { prompts: { get: vi.fn(async (n: PromptName) => n === 'system.language.hi' ? null : PROMPTS[n] ?? null) } } })
    const refused = await run(noLang, body({ language: 'hi' }))
    expect(refused.status).toBe(503)
    expect(refused.json).toEqual({ error: { code: 'not_configured', message: NO_READING_PROMPT_MESSAGE } })
    expect(noLang.docLedger.claimDoc).not.toHaveBeenCalled()
  })

  it('estimates from the prompt output limit and the chosen model input ceiling', async () => {
    const s = setup()
    await run(s)
    // T1: on the MODEL_CONFIG_JSON path the reserve is measured on the request bytes, below the ceiling.
    expect(s.deps.estimate).toHaveBeenCalledWith({ maxInputTokens: 1778, maxOutputTokens: 800,
      price: prices.models['model-d'] })
    // The pages of the request go with the claim, so the ledger counts the pages of the document it has seen.
    expect(s.docLedger.claimDoc.mock.calls[0]?.[2]).toEqual({ docId: DOC, purpose: 'read', maxCostMicroUsd: 5000, pages: [1], paper: 'summary' })
  })

  it('works the model and its description out of the prompt record, never from the body', async () => {
    const s = setup()
    await run(s)
    const call = vi.mocked(s.deps.callAnthropic).mock.calls[0]?.[0]
    expect(call?.model).toBe('model-d')
    expect(call?.maxOutputTokens).toBe(800)
    expect(call?.tool.name).toBe('arzi_reading_summary')
    expect(call?.tool.description).toBe('TD-SUM')
  })

  it('refuses an upper case docId before the ledger, because one document has one written form', async () => {
    const s = setup()
    const r = await run(s, body({ docId: DOC.toUpperCase() }))
    expect(r.status).toBe(400)
    expect(s.docLedger.claimDoc).not.toHaveBeenCalled()
    // The one form still goes through, unchanged and folded once.
    const same = await run(s)
    expect(same.status).toBe(200)
    expect(s.docLedger.claimDoc.mock.calls[0]?.[2].docId).toBe(DOC)
  })

  it('returns the answer even when the settlement write rejects', async () => {
    const s = setup({ settle: async () => { throw new Error('storage down') } })
    const r = await run(s)
    expect(r.status).toBe(200)
    expect(r.json).toMatchObject({ task: 'reading_summary', output: { points: [] }, truncated: false })
    expect(s.docLedger.settleDoc).toHaveBeenCalledTimes(1)
  })

  it('settles the reserved amount when the call answered with no input count', async () => {
    const s = setup({ outcome: { ok: true, toolInput: { points: [] }, usage: { inputTokens: 0, outputTokens: 9 }, truncated: false } })
    const r = await run(s)
    expect(r.status).toBe(200)
    expect(s.docLedger.settleDoc).toHaveBeenCalledWith(expect.objectContaining({ id: 'res-1' }), 5000, undefined, { fn: 'reading.summary', model: 'model-d' })
  })

  it('settles the billed usage of a billed failure, and reports no part of the upstream text', async () => {
    const s = setup({ outcome: { ok: false, kind: 'refusal', status: 200, retryable: false, billing: 'usage',
      usage: { inputTokens: 40, outputTokens: 0 } } })
    const r = await run(s)
    expect(r.status).toBe(502)
    expect(s.docLedger.settleDoc).toHaveBeenCalledWith(expect.objectContaining({ id: 'res-1' }), 1234, 'failed', { fn: 'reading.summary', model: 'model-d' })
    expect(s.docLedger.releaseDoc).not.toHaveBeenCalled()
  })

  it('reports the month counter the ledger returned', async () => {
    const s = setup({ claim: { ok: true, countsNew: true, followUpsUsed: 0, record: record(7),
      reservation: { id: 'res-1', account: ACCOUNT, month: MONTH, microUsd: 5000, docId: DOC, purpose: 'read' } } })
    const r = await run(s)
    expect(r.json.summaryReview).toEqual({ used: 7, limit: 15, remaining: 8 })
  })

  it('sends the pages of the request with the claim, once each, and no para as a page', async () => {
    const s = setup()
    await run(s, body({ pages: [
      { ref: 'page', n: 4, text: PAGE },
      { ref: 'para', n: 7, text: PARA },
      { ref: 'page', n: 4, text: PAGE },
      { ref: 'page', n: 9, text: PAGE },
    ] }))
    // The need carries the pages beside the fields the contract fixes: the ledger is told what this call can see.
    expect((s.docLedger.claimDoc.mock.calls[0]?.[2] as DocNeed & { pages?: number[] }).pages).toEqual([4, 9])
  })

  it('refuses a read of a document whose reading is complete with the reading limit error', async () => {
    // The ledger refuses the claim once the parts and the join of one document are read: the answer is the limit
    // sentence the advocate already knows, and no model call is made.
    const s = setup({ claim: { ok: false, reason: 'quota_exceeded', followUpsUsed: 0, record: record() } })
    const r = await run(s, body({ task: 'reading_summary' }))
    expect(r.status).toBe(429)
    expect(r.json).toEqual({ error: { code: 'quota_exceeded',
      message: 'The monthly allowance for reading documents is used up.' } })
    expect(s.deps.callAnthropic).not.toHaveBeenCalled()
  })

  it('refuses a quota or a spend ceiling refusal with a fixed sentence, and calls nothing', async () => {
    for (const reason of ['quota_exceeded', 'spend_ceiling_reached'] as const) {
      const s = setup({ claim: { ok: false, reason, followUpsUsed: 0, record: record(15) } })
      const r = await run(s)
      expect(r.status).toBe(429)
      expect((r.json.error as { code: string }).code).toBe(reason === 'quota_exceeded' ? 'quota_exceeded' : 'spend_ceiling_reached')
      expect((r.json.error as { message: string }).message.length).toBeGreaterThan(0)
      expect(s.deps.callAnthropic).not.toHaveBeenCalled()
    }
    // The fixed message of a used-up follow-up allowance is the contract's own words.
    const s = setup({ claim: { ok: false, reason: 'follow_up_limit', followUpsUsed: 15, record: record() } })
    const r = await run(s, body({ task: 'reading_followup', question: 'Any more?' }))
    expect(r.json).toEqual({ error: { code: 'quota_exceeded', message: FOLLOW_UPS_USED_MESSAGE } })
  })

  it('refuses when the relay has no configuration or no price for the model, before a claim', async () => {
    for (const deps of [{ config: null }, { prices: null }, { prices: { models: {}, ik: prices.ik } }]) {
      const s = setup({ deps })
      const r = await run(s)
      expect(r.status).toBe(503)
      expect((r.json.error as { code: string }).code).toBe('not_configured')
      expect(s.docLedger.claimDoc).not.toHaveBeenCalled()
    }
  })

  it('refuses a body that only just passes the byte limit but fails the input ceiling, and one that fails the bytes', async () => {
    const s = setup()
    const big = JSON.stringify(body({ pages: [{ ref: 'page', n: 1, text: 'a'.repeat(MAX_MODEL_BODY_BYTES) }] }))
    expect((await run(s, big)).status).toBe(413)
    expect(s.docLedger.claimDoc).not.toHaveBeenCalled()
  })

  it('sends nothing when the prompt store itself throws', async () => {
    const s = setup({ deps: { prompts: { get: vi.fn(async () => { throw new Error('kv down') }) } } })
    const r = await run(s)
    expect(r.status).toBe(503)
    expect(s.docLedger.claimDoc).not.toHaveBeenCalled()
  })

  it('registers the paid work with waitUntil before answering', async () => {
    const s = setup()
    await run(s)
    expect(s.deps.waitUntil).toHaveBeenCalledTimes(1)
  })
})
