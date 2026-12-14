// @vitest-environment jsdom
// S1-FIN: the whole chain in one process. The browser hook (useReading, the real one), the real route (handleReading),
// the real document ledger over the real Durable Object, and a fake model. What it proves, in order:
//  - every point on the screen names a page and quotes words that are really on that page AFTER the masking is undone;
//  - a point with an invented page or a changed quotation is never shown as checked;
//  - fields the model adds, such as a prediction of the outcome, never reach the record;
//  - a run that failed and was never billed costs no unit of the fifteen a month;
//  - a retry of the same document (the same docId) does not count twice;
//  - the sixteenth follow-up of a document is refused before anything is sent.
// The hook is imported through a computed specifier because the web program and the relay program are built for
// different globals; the module loaded at runtime is the real one, not a stand-in. Invented names and text only.
import { describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { buildMaskMap } from '@arzi/core/masking'
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract'
import { FOLLOW_UPS_USED_MESSAGE } from '@arzi/core/apiReading'
import type { Limits, Prices, UsageRecord } from '@arzi/core/types'
import type { Env } from './env'
import type { AnthropicCall, AnthropicOutcome, AuthorizeResult, ModelConfig, PromptName, PromptRecord } from './signatures'
import { LEDGER_OBJECT_NAME, UsageLedgerDO, createDocLedger, createDoLedger } from './ledgerDo'
import { handleReading, type ReadingRouteDeps } from './routes/reading'

// ---- the account and the month ------------------------------------------------------------------------------------
const ACCOUNT = 'sub-0001'
const MONTH = '2026-12'
const KEY = ['key', 'test', 'Mirel'].join('-')
const limits: Limits = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 150, followUpsPerDocument: 15,
  followUpWarnRemaining: 3, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 0,
}
const config: ModelConfig = {
  drafting: 'model-d', light: 'model-l', anthropicVersion: 'v-test', timeoutMs: 30_000,
  messagesUrl: 'https://api.anthropic.example/v1/messages',
  maxInputTokens: { 'model-d': 200_000, 'model-l': 200_000 }, outputMode: 'json_schema',
}
const prices: Prices = {
  models: { 'model-d': { inputUsdPerMTok: 3, outputUsdPerMTok: 9 }, 'model-l': { inputUsdPerMTok: 1, outputUsdPerMTok: 2 } },
  ik: { searchMicroUsd: 1, docMicroUsd: 1, fragmentMicroUsd: 1, metaMicroUsd: 1 },
}
const env = { ANTHROPIC_API_KEY: KEY } as unknown as Env
const prompt = (name: string): PromptRecord => ({ version: `pv-${name}`, text: `PROMPT ${name}`, tier: 'drafting',
  maxOutputTokens: 800, toolDescription: `TD ${name}` })
const PROMPTS: Partial<Record<PromptName, PromptRecord>> = {
  'system.common': prompt('common'), 'reading.summary': prompt('summary'), 'reading.review': prompt('review'),
  'reading.followup': prompt('followup'), 'reading.join': prompt('join'),
}
const record = (summaryReview: number, month = MONTH): UsageRecord =>
  ({ month, draftMatterIds: [], summaryReview, ikSpendMicroUsd: 0 })

// ---- the real ledger, in a fake Durable Object storage -------------------------------------------------------------
const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

function fakeState(data: Map<string, string>): DurableObjectState {
  const copy = (v: unknown): unknown => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)) as unknown)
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
      if (typeof key === 'string') data.set(key, JSON.stringify(copy(value)))
      else for (const [k, v] of Object.entries(key)) data.set(k, JSON.stringify(copy(v)))
    },
    async delete(key: string | string[]): Promise<number | boolean> {
      await tick()
      const keys = Array.isArray(key) ? key : [key]
      let n = 0
      for (const k of keys) if (data.delete(k)) n += 1
      return Array.isArray(key) ? n : n > 0
    },
  }
  return {
    id: { toString: () => 'fake-id', name: LEDGER_OBJECT_NAME },
    storage,
    waitUntil: () => undefined,
    blockConcurrencyWhile: async <T>(fn: () => Promise<T>): Promise<T> => fn(),
  } as unknown as DurableObjectState
}

function fakeNamespace(): { ns: DurableObjectNamespace; restart(): void } {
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
    idFromName: (name: string) => ({ name, toString: () => `id-${name}`, equals: (o: { name?: string }) => o.name === name }),
    get: (id: { name: string }) => ({
      id,
      async fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
        const req = input instanceof Request ? input : new Request(input, init)
        return instance(id.name).fetch(req)
      },
    }),
  }
  return { ns: ns as unknown as DurableObjectNamespace, restart: () => instances.clear() }
}

// ---- the fake model -------------------------------------------------------------------------------------------------
interface Model {
  calls: AnthropicCall[]
  /** What the next call answers: a tool input, or a failure of the shape the adapter reports. */
  queue: (AnthropicOutcome | ((call: AnthropicCall) => AnthropicOutcome))[]
}

const answer = (toolInput: unknown): AnthropicOutcome =>
  ({ ok: true, toolInput, usage: { inputTokens: 900, outputTokens: 120 }, truncated: false })
const unbilled = (): AnthropicOutcome =>
  ({ ok: false, kind: 'http_error', status: 503, retryable: true, billing: 'none' })

const model = (queue: Model['queue']): { model: Model; callAnthropic: (call: AnthropicCall) => Promise<AnthropicOutcome> } => {
  const m: Model = { calls: [], queue }
  return {
    model: m,
    callAnthropic: async (call: AnthropicCall): Promise<AnthropicOutcome> => {
      m.calls.push(call)
      const next = m.queue.shift()
      if (next === undefined) return answer({ points: [] })
      return typeof next === 'function' ? next(call) : next
    },
  }
}

// ---- the relay, wired to the real route and the real ledger --------------------------------------------------------
const meBody = {
  email: 'advocate' + '@' + 'example.com', month: MONTH,
  usage: { month: MONTH, drafts: { used: 0, limit: 10, remaining: 10 },
    summaryReview: { used: 0, limit: 15, remaining: 15 } },
  limits: { pagesPerDocument: 150, followUpsPerDocument: 15, followUpWarnRemaining: 3 },
}

function relay(callAnthropic: (call: AnthropicCall) => Promise<AnthropicOutcome>) {
  const ledger = fakeNamespace()
  const docLedger = createDocLedger(ledger.ns)
  const usage = createDoLedger(ledger.ns)
  const authorize = async (): Promise<AuthorizeResult> => ({ ok: true, email: 'advocate@example.com', account: ACCOUNT,
    month: MONTH, record: record(0), limits, countsNew: false, reservation: null })
  const deps: ReadingRouteDeps = {
    verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) }, ledger: null,
    now: () => new Date('2026-12-13T00:00:00Z'), authorize,
    respond: (status: number, body: unknown): Response =>
      new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }),
    waitUntil: vi.fn(), docLedger, prompts: { get: async (name: PromptName) => PROMPTS[name] ?? null },
    callAnthropic, prices, config, estimate: () => 5_000, cost: () => 1_234, fetchImpl: vi.fn() as unknown as typeof fetch,
  }
  const sent: { path: string; body: string }[] = []
  /** The fetch the hook really uses: /v1/me is read, and every reading goes through the real route. */
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input)
    const path = new URL(url).pathname
    const body = typeof init?.body === 'string' ? init.body : ''
    if (path === '/v1/me') return new Response(JSON.stringify(meBody), { status: 200 })
    sent.push({ path, body })
    const req = new Request(url, { method: init?.method ?? 'POST', headers: init?.headers as HeadersInit, body })
    return handleReading(req, env, deps)
  }) as typeof fetch
  return { fetchImpl, usage, sent, ledger }
}

// ---- the hook, the real one -----------------------------------------------------------------------------------------
type Hook = { reading: { open: boolean; onToggle(): void; busy: boolean; noticeKey: string | null
  fault: { code: string } | null; maxPages: number
  onRun(args: { doc: ReadDocument; docHidden: string[]; task: 'summary' | 'review' }): void
  onAsk(question: string): void }, readings: ReadingRecord[] }

interface HookOptions { relayBaseUrl: string; getIdToken(): string | null; fetchImpl: typeof fetch
  maskMap: ReturnType<typeof buildMaskMap>; readings: readonly ReadingRecord[]
  onReadings(next: ReadingRecord[]): void; newUuid(): string; now?(): string }

// A specifier read as a plain string, so the compiler does not build the web program (which is built for the DOM).
const HOOK_PATH: string = '../../web/src/app/useReading'
const CLIENT_PATH: string = '../../web/src/reading/readingClient'

const loadHook = async (): Promise<(o: HookOptions) => Hook['reading']> =>
  ((await import(HOOK_PATH)) as { useReading: (o: HookOptions) => Hook['reading'] }).useReading

const uuids = (...list: string[]): (() => string) => {
  let at = 0
  return () => list[at++] ?? 'ffffffff-ffff-4fff-8fff-ffffffffffff'
}

const setupHook = async (relayOf: ReturnType<typeof relay>, name: string, docs: () => string) => {
  const useReading = await loadHook()
  return renderHook((): Hook => {
    const [readings, setReadings] = useState<ReadingRecord[]>([])
    const reading = useReading({
      relayBaseUrl: 'https://relay.example', getIdToken: () => 'token-test', fetchImpl: relayOf.fetchImpl,
      maskMap: buildMaskMap([name]), readings, onReadings: setReadings, newUuid: docs,
    })
    return { reading, readings }
  })
}

// ---- the document ---------------------------------------------------------------------------------------------------
const NAME = 'Zorvan Quillfeather'
const PAGE_ONE = `${NAME} filed the suit for recovery of rent in the year 2018. The defendant denied it.`
const DOC_UUID = '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f'

const doc = (): ReadDocument => ({
  name: 'judgment.pdf', source: 'pdf',
  pages: [
    { ref: { kind: 'page', n: 1 }, status: 'read', text: PAGE_ONE },
    { ref: { kind: 'page', n: 2 }, status: 'scanned', text: '' },
  ],
})

describe('the whole chain: the hook, the route and the ledger, with a fake model', () => {
  it('shows only points whose page and quotation are on the real page after unmasking, and drops a prediction', async () => {
    const modelOf = model([answer({ points: [
      // Good: the quote is on page 1, and the name in it is masked for the model and put back for the screen.
      { heading: 'facts', text: '[[PARTY_1]] sued for rent.', page: 1, quote: 'filed the suit for recovery of rent' },
      // Invented page: page 9 does not exist. Changed quotation: these words are not on page 1.
      { heading: 'order', text: 'The suit was decreed.', page: 9, quote: 'the suit is decreed with costs' },
      { heading: 'findings', text: 'Rent was paid.', page: 1, quote: 'the rent was paid in full' },
      // A field the model was not asked for: it must not reach the record.
      { heading: 'issues', text: 'Whether rent is due.', page: 1, quote: 'filed the suit for recovery of rent',
        prediction: 'The appeal will be allowed.' },
    ], prediction: 'The appeal will be allowed.' })])
    const relayOf = relay(modelOf.callAnthropic)
    const h = await setupHook(relayOf, NAME, uuids(DOC_UUID))

    h.result.current.reading.onRun({ doc: doc(), docHidden: [], task: 'summary' })
    await waitFor(() => expect(h.result.current.readings).toHaveLength(1))
    const stored = h.result.current.readings[0]
    const result = stored?.results[0]
    expect(result?.task).toBe('summary')

    // What the model was sent: the masked page, and never the name.
    expect(modelOf.model.calls).toHaveLength(1)
    expect(modelOf.model.calls[0]?.user).toContain('[[PARTY_1]]')
    expect(modelOf.model.calls[0]?.user).not.toContain(NAME)
    expect(relayOf.sent.every((s) => !s.body.includes(NAME))).toBe(true)

    // Every shown point: the place exists, was read, and the quote is on that page of the ORIGINAL document.
    expect(result?.points.length).toBeGreaterThan(0)
    for (const point of result?.points ?? []) {
      const page = doc().pages.find((p) => p.ref.kind === point.ref.kind && p.ref.n === point.ref.n)
      expect(page?.status, `page ${point.ref.n}`).toBe('read')
      expect(page?.text.toLowerCase() ?? '').toContain(point.quote.toLowerCase())
    }
    // The name is put back, and the quotation is the document's own words.
    expect(result?.points[0]).toEqual({ heading: 'facts', text: `${NAME} sued for rent.`,
      ref: { kind: 'page', n: 1 }, quote: 'filed the suit for recovery of rent' })

    // The invented page and the changed quotation are apart, never among the checked points.
    expect(result?.notFound.map((p) => p.ref.n)).toEqual([9, 1])
    expect(result?.points.some((p) => p.text === 'The suit was decreed.')).toBe(false)
    expect(result?.notFound.some((p) => p.quote === 'the suit is decreed with costs')).toBe(true)

    // No prediction of an outcome anywhere in what was kept.
    expect(JSON.stringify(stored)).not.toContain('will be allowed')
    expect(result?.points.some((p) => p.text.includes('will be allowed'))).toBe(false)
    // And the model was never asked for one.
    const tool = JSON.stringify(modelOf.model.calls[0]?.tool ?? {})
    expect(tool).not.toContain('prediction')
    expect(tool).toContain('quote')

    // One document, one unit of the month.
    expect((await relayOf.usage.getUsage(ACCOUNT, MONTH)).summaryReview).toBe(1)
  })

  it('a run that was never billed costs no unit of the fifteen', async () => {
    const modelOf = model([unbilled()])
    const relayOf = relay(modelOf.callAnthropic)
    const h = await setupHook(relayOf, NAME, uuids(DOC_UUID))

    h.result.current.reading.onRun({ doc: doc(), docHidden: [], task: 'summary' })
    // The failed run says so on the screen, in the words its code reads as; nothing is kept.
    await waitFor(() => expect(h.result.current.reading.fault?.code).toBe('upstream_error'))
    expect(h.result.current.reading.noticeKey).toBeNull()
    expect(h.result.current.readings).toHaveLength(0)
    // The reservation was released: the month still holds no unit for this document.
    expect((await relayOf.usage.getUsage(ACCOUNT, MONTH)).summaryReview).toBe(0)
    expect(await relayOf.usage.totalSpend(MONTH)).toBe(0)
  })

  it('counts a document once, however many parts and however often it is retried', async () => {
    // A first attempt that was not billed, then two that were: one document, one unit.
    const modelOf = model([unbilled(), answer({ points: [] }), answer({ points: [] })])
    const relayOf = relay(modelOf.callAnthropic)
    const transport = {
      post: async (body: unknown) => {
        const res = await relayOf.fetchImpl('https://relay.example/v1/reading', { method: 'POST',
          headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
        const json = await res.json() as Record<string, unknown>
        return res.ok ? { ok: true as const, body: json } : { ok: false as const, status: res.status,
          code: (json['error'] as { code?: string } | undefined)?.code ?? 'internal',
          message: (json['error'] as { message?: string } | undefined)?.message ?? '' }
      },
    }
    // The real browser client, twice with the SAME docId (a retry of the same document), and once with another part.
    // The real browser client, loaded the same way as the hook: a computed specifier keeps the two programs apart.
    const { runReading } = await import(CLIENT_PATH) as {
      runReading: (args: unknown, deps: unknown) => Promise<{ ok: boolean }> }
    const base = { task: 'summary', docId: DOC_UUID, doc: doc(), map: buildMaskMap([NAME]), docHidden: [],
      newRequestId: uuids('r1', 'r2', 'r3', 'r4', 'r5') }
    // The first attempt was not billed; the retry of the same document succeeded, and so did a second one after it.
    expect((await runReading(base, { transport, approve: async () => true })).ok).toBe(false)
    expect((await runReading(base, { transport, approve: async () => true })).ok).toBe(true)
    expect((await runReading({ ...base, task: 'review' }, { transport, approve: async () => true })).ok).toBe(true)
    expect((await relayOf.usage.getUsage(ACCOUNT, MONTH)).summaryReview).toBe(1)
  })

  it('refuses the sixteenth follow-up before anything is sent, and keeps asking one unit', async () => {
    const modelOf = model([answer({ points: [] })])
    const relayOf = relay(modelOf.callAnthropic)
    const ask = async (n: number): Promise<Response> => relayOf.fetchImpl('https://relay.example/v1/reading', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ task: 'reading_followup', docId: DOC_UUID, requestId: `q${n}`,
        part: { index: 0, count: 1 }, pages: [{ ref: 'page', n: 1, text: '[[PARTY_1]] filed the suit.' }],
        question: 'What was ordered?' }),
    })
    // A read first, so the document is counted, then its fifteen follow-ups.
    expect((await relayOf.fetchImpl('https://relay.example/v1/reading', { method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ task: 'reading_summary', docId: DOC_UUID, requestId: 's0', part: { index: 0, count: 1 },
        pages: [{ ref: 'page', n: 1, text: '[[PARTY_1]] filed the suit.' }] }) })).status).toBe(200)
    for (let n = 1; n <= 15; n += 1) expect((await ask(n)).status, `follow-up ${n}`).toBe(200)

    const before = modelOf.model.calls.length
    const sixteenth = await ask(16)
    const body = await sixteenth.json() as { error: { code: string; message: string } }
    expect(sixteenth.status).toBe(429)
    expect(body.error).toEqual({ code: 'quota_exceeded', message: FOLLOW_UPS_USED_MESSAGE })
    // Nothing was sent to the model for it, and the month still holds one unit for the document.
    expect(modelOf.model.calls.length).toBe(before)
    expect((await relayOf.usage.getUsage(ACCOUNT, MONTH)).summaryReview).toBe(1)
  })
})

// A retry of a part: the route takes one part on its own under the same docId, so a part that failed can be sent
// again alone. The proof is the ledger: one unit for the document whatever the number of attempts.
describe('one part can be repeated alone', () => {
  it('repeating one part under the same docId costs no second unit and sends only that part', async () => {
    const modelOf = model([answer({ points: [] }), unbilled(), answer({ points: [] })])
    const relayOf = relay(modelOf.callAnthropic)
    const post = async (index: number, text: string): Promise<Response> => relayOf.fetchImpl('https://relay.example/v1/reading', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ task: 'reading_summary', docId: DOC_UUID, requestId: `p${index}`,
        part: { index, count: 3 }, pages: [{ ref: 'page', n: index + 1, text }] }),
    })
    expect((await post(0, '[[PARTY_1]] filed the suit.')).status).toBe(200)
    expect((await post(1, 'The second page.')).status).toBe(502)
    // The same part again, alone: same docId, same part slice, only its own page.
    const again = await post(1, 'The second page.')
    expect(again.status).toBe(200)
    expect((await relayOf.usage.getUsage(ACCOUNT, MONTH)).summaryReview).toBe(1)
    // The repeated request carried one page, its own.
    const repeated = relayOf.sent.at(-1)
    expect(JSON.parse(repeated?.body ?? '{}')).toMatchObject({ part: { index: 1, count: 3 },
      pages: [{ ref: 'page', n: 2, text: 'The second page.' }] })
    expect(modelOf.model.calls).toHaveLength(3)
    expect(LEDGER_OBJECT_NAME).toBe('usage-ledger')
  })
})
