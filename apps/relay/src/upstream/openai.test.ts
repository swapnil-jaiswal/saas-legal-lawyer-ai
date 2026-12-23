// PROV-2. Expects ./openai to export callOpenAI: CallOpenAI (one bounded, non-streaming Responses call).
// Wire facts: briefs/PROV-openai.md. Model ids and keys are invented placeholders.
import { describe, expect, it, vi } from 'vitest'
import type { CallOpenAI, OpenAIDeps, ProviderCall, ProviderOutcome } from '../signaturesProvider'
import { PROVIDER_ENDPOINTS } from '../signaturesProvider'
import { callOpenAI as impl } from './openai'

const callOpenAI: CallOpenAI = impl

const KEY = ['ok', 'test', 'Rovan', '5521'].join('-')
const INPUT = 'Mirel Tandakar was served the order on the ninth'
const LEAK = 'UPSTREAM-' + 'TEXT-Selk'
const SCHEMA = { type: 'object', additionalProperties: false, properties: { a: { type: ['string', 'null'] } }, required: ['a'] }

const call = (o: Partial<ProviderCall> = {}): ProviderCall => ({
  model: 'model-o-test', system: 'SYS-PART', user: INPUT,
  tool: { name: 'arzi_extract', description: 'TOOL-DESCRIPTION', inputSchema: SCHEMA }, maxOutputTokens: 9_000, ...o,
})

type Handler = (url: string, init: RequestInit) => Promise<Response>
function setup(handler: Handler, o: Partial<OpenAIDeps> = {}) {
  const fetchImpl = vi.fn((url: RequestInfo | URL, init?: RequestInit) => handler(String(url), init ?? {}))
  const deps: OpenAIDeps = { apiKey: KEY, timeoutMs: 2_000, fetchImpl: fetchImpl as unknown as typeof fetch,
    reasoningEffort: null, ...o }
  return { fetchImpl, deps }
}
const json = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status })
const usage = { input_tokens: 1_200, input_tokens_details: { cached_tokens: 0 }, output_tokens: 3_400,
  output_tokens_details: { reasoning_tokens: 3_000 }, total_tokens: 4_600 }
const message = (parts: unknown[]) => ({ type: 'message', role: 'assistant', content: parts })
const outText = (text: string) => ({ type: 'output_text', text, annotations: [] })
const reasoning = { type: 'reasoning', summary: [] }
const reply = (o: Record<string, unknown> = {}) => ({ object: 'response', status: 'completed', incomplete_details: null,
  output: [reasoning, message([outText('{"a":"x"}')])], usage, ...o })
const sentBody = (f: ReturnType<typeof setup>['fetchImpl']) => JSON.parse(String(f.mock.calls[0]?.[1]?.body)) as Record<string, unknown>
const header = (f: ReturnType<typeof setup>['fetchImpl'], name: string) => new Headers(f.mock.calls[0]?.[1]?.headers).get(name)
const clean = (o: ProviderOutcome) => {
  const s = JSON.stringify(o)
  for (const word of [KEY, LEAK, INPUT, 'SYS-PART', 'TOOL-DESCRIPTION']) expect(s).not.toContain(word)
}
const failed = (o: ProviderOutcome) => { if (o.ok) throw new Error('expected a failure'); return o }
const error = (code: string | null, type = 'invalid_request_error') =>
  ({ error: { message: LEAK, type, code, param: null } })

describe('callOpenAI request', () => {
  it('posts once to the fixed Responses address with a Bearer key and nothing else that carries it', async () => {
    const { fetchImpl, deps } = setup(json(200, reply()))
    await callOpenAI(call(), deps)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(String(fetchImpl.mock.calls[0]?.[0])).toBe(PROVIDER_ENDPOINTS.openai)
    expect(fetchImpl.mock.calls[0]?.[1]?.method).toBe('POST')
    expect(header(fetchImpl, 'authorization')).toBe('Bearer ' + KEY)
    expect(header(fetchImpl, 'content-type')).toMatch(/application\/json/)
    expect(header(fetchImpl, 'x-api-key')).toBeNull()
    expect(fetchImpl.mock.calls[0]?.[1]?.redirect).toBe('manual')
    expect(fetchImpl.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal)
  })

  it('sends model, instructions, one user input, the output limit, store false and a strict json_schema', async () => {
    const { fetchImpl, deps } = setup(json(200, reply()))
    await callOpenAI(call(), deps)
    expect(sentBody(fetchImpl)).toEqual({
      model: 'model-o-test',
      instructions: 'SYS-PART',
      input: [{ role: 'user', content: INPUT }],
      max_output_tokens: 9_000,
      store: false,
      text: { format: { type: 'json_schema', name: 'arzi_extract', schema: SCHEMA, strict: true } },
    })
  })

  it('adds reasoning.effort only when the configuration sets it', async () => {
    const { fetchImpl, deps } = setup(json(200, reply()), { reasoningEffort: 'low' })
    await callOpenAI(call(), deps)
    expect(sentBody(fetchImpl).reasoning).toEqual({ effort: 'low' })
  })

  it('never streams, never sends tools, temperature or a previous response', async () => {
    const { fetchImpl, deps } = setup(json(200, reply()))
    await callOpenAI(call(), deps)
    const body = sentBody(fetchImpl)
    for (const field of ['stream', 'tools', 'tool_choice', 'temperature', 'previous_response_id', 'background']) {
      expect(body[field]).toBeUndefined()
    }
  })

  it('calls fetch as a plain function, never as a method of another object (decision 7)', async () => {
    const seen: unknown[] = []
    const strictFetch = function (this: unknown): Promise<Response> {
      seen.push(this)
      if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation')
      return Promise.resolve(new Response(JSON.stringify(reply()), { status: 200 }))
    }
    const o = await callOpenAI(call(), { apiKey: KEY, timeoutMs: 2_000, fetchImpl: strictFetch as unknown as typeof fetch,
      reasoningEffort: null })
    expect(seen).toHaveLength(1)
    expect(o.ok).toBe(true)
  })
})

describe('callOpenAI reply', () => {
  it('reads the output_text of the message, ignores reasoning items and counts thinking inside output', async () => {
    const { deps } = setup(json(200, reply()))
    const o = await callOpenAI(call(), deps)
    expect(o).toEqual({ ok: true, toolInput: { a: 'x' }, truncated: false,
      usage: { inputTokens: 1_200, outputTokens: 3_400, cachedInputTokens: 0 } })
  })

  it('reports cached input tokens as the part of input they are', async () => {
    const { deps } = setup(json(200, reply({ usage: { ...usage, input_tokens_details: { cached_tokens: 1_024 } } })))
    const o = await callOpenAI(call(), deps)
    expect(o).toMatchObject({ ok: true, usage: { inputTokens: 1_200, outputTokens: 3_400, cachedInputTokens: 1_024 } })
  })

  it('joins the output_text parts of the message in order', async () => {
    const { deps } = setup(json(200, reply({ output: [message([outText('{"a":'), outText('"y"}')])] })))
    expect(await callOpenAI(call(), deps)).toMatchObject({ ok: true, toolInput: { a: 'y' } })
  })

  it('does not trust the SDK shortcut field output_text', async () => {
    const { deps } = setup(json(200, reply({ output: [reasoning], output_text: '{"a":"x"}' })))
    const o = failed(await callOpenAI(call(), deps))
    expect(o).toMatchObject({ kind: 'bad_response', billing: 'usage' }); clean(o)
  })

  // Decision S6: a length stop sets the same cutoff mark Anthropic sets (anthropic.ts failureCutoff), so the reading
  // route keeps the earlier parts and marks the reading incomplete instead of failing the whole job.
  it('incomplete at max_output_tokens with unreadable JSON is billed bad_response and marked cut off', async () => {
    const { deps } = setup(json(200, reply({ status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' },
      output: [message([outText('{"a":"x')])] })))
    const o = failed(await callOpenAI(call(), deps))
    expect(o).toMatchObject({ kind: 'bad_response', status: 200, billing: 'usage', cutoff: true,
      usage: { inputTokens: 1_200, outputTokens: 3_400 } })
  })

  it('incomplete at max_output_tokens with readable JSON but no usage is bad_response and marked cut off', async () => {
    const { deps } = setup(json(200, {
      status: 'incomplete',
      incomplete_details: { reason: 'max_output_tokens' },
      output: [message([outText('{"a":"x"}')])],
    }))
    const o = failed(await callOpenAI(call(), deps))
    expect(o).toMatchObject({ kind: 'bad_response', status: 200, billing: 'unknown', cutoff: true })
  })

  it('incomplete at max_output_tokens with only thinking is billed bad_response and marked cut off', async () => {
    const { deps } = setup(json(200, reply({ status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' },
      output: [reasoning] })))
    expect(failed(await callOpenAI(call(), deps))).toMatchObject({ kind: 'bad_response', billing: 'usage', cutoff: true })
  })

  it('a completed answer with unreadable JSON is not marked cut off', async () => {
    const { deps } = setup(json(200, reply({ output: [message([outText('{"a":"x')])] })))
    const o = failed(await callOpenAI(call(), deps))
    expect(o).toMatchObject({ kind: 'bad_response', billing: 'usage' })
    expect(o).not.toHaveProperty('cutoff')
  })

  it('incomplete at max_output_tokens with complete JSON is a truncated success', async () => {
    const { deps } = setup(json(200, reply({ status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } })))
    expect(await callOpenAI(call(), deps)).toMatchObject({ ok: true, toolInput: { a: 'x' }, truncated: true })
  })

  it('incomplete for content_filter is a billed refusal, never free', async () => {
    const { deps } = setup(json(200, reply({ status: 'incomplete', incomplete_details: { reason: 'content_filter' },
      output: [message([outText('{"a":')])] })))
    const o = failed(await callOpenAI(call(), deps))
    expect(o).toMatchObject({ kind: 'refusal', status: 200, billing: 'usage' }); clean(o)
  })

  it('a refusal content part is a refusal billed on its usage, and its text is never passed on', async () => {
    const { deps } = setup(json(200, reply({ output: [message([{ type: 'refusal', refusal: LEAK }])] })))
    const o = failed(await callOpenAI(call(), deps))
    expect(o).toMatchObject({ kind: 'refusal', status: 200, billing: 'usage', usage: { inputTokens: 1_200, outputTokens: 3_400 } })
    clean(o)
  })

  it('a refusal without usage is unknown billing: the reservation is kept', async () => {
    const { deps } = setup(json(200, reply({ usage: undefined, output: [message([{ type: 'refusal', refusal: LEAK }])] })))
    expect(failed(await callOpenAI(call(), deps))).toMatchObject({ kind: 'refusal', billing: 'unknown' })
  })

  it.each(['failed', 'in_progress', 'queued', 'cancelled', undefined, 7])('status %s is a bad reply', async (status) => {
    const { deps } = setup(json(200, reply({ status })))
    const o = failed(await callOpenAI(call(), deps))
    expect(o.kind).toBe('bad_response'); expect(o.billing).not.toBe('none'); clean(o)
  })

  it('a completed reply without usage is bad_response with unknown billing', async () => {
    const { deps } = setup(json(200, reply({ usage: undefined })))
    expect(failed(await callOpenAI(call(), deps))).toMatchObject({ kind: 'bad_response', billing: 'unknown' })
  })

  it.each([
    ['negative input', { ...usage, input_tokens: -1 }],
    ['output as a string', { ...usage, output_tokens: '3400' }],
    ['cached above input', { ...usage, input_tokens_details: { cached_tokens: 5_000 } }],
  ])('usage with %s is not trusted', async (_n, bad) => {
    const { deps } = setup(json(200, reply({ usage: bad })))
    expect(failed(await callOpenAI(call(), deps))).toMatchObject({ kind: 'bad_response', billing: 'unknown' })
  })

  it('reasoning tokens are never added to output a second time', async () => {
    const { deps } = setup(json(200, reply({ usage: { ...usage, output_tokens: 10, output_tokens_details: { reasoning_tokens: 9 } } })))
    expect(await callOpenAI(call(), deps)).toMatchObject({ ok: true, usage: { outputTokens: 10 } })
  })

  it('a non-JSON 200 body is bad_response with unknown billing', async () => {
    const { deps } = setup(async () => new Response('<html>' + LEAK, { status: 200 }))
    const o = failed(await callOpenAI(call(), deps))
    expect(o).toMatchObject({ kind: 'bad_response', billing: 'unknown' }); clean(o)
  })

  it('output text that is not JSON is billed bad_response', async () => {
    const { deps } = setup(json(200, reply({ output: [message([outText('Sure, ' + LEAK)])] })))
    const o = failed(await callOpenAI(call(), deps))
    expect(o).toMatchObject({ kind: 'bad_response', billing: 'usage' }); clean(o)
  })
})

describe('callOpenAI errors: a failed call keeps its reservation (no unbilled status is documented)', () => {
  it.each([[400, 'invalid_request_error'], [401, 'invalid_api_key'], [403, 'unsupported_country_region_territory'],
    [404, 'model_not_found'], [500, 'server_error'], [503, 'server_overloaded']])(
    '%i is http_error with unknown billing and no upstream text', async (status, code) => {
      const { deps } = setup(json(status, error(code)))
      const o = failed(await callOpenAI(call(), deps))
      expect(o).toMatchObject({ kind: 'http_error', status, billing: 'unknown' })
      expect(o.ownerAction).toBeUndefined(); clean(o)
    })

  it('429 for speed is retryable and keeps its reservation', async () => {
    const { deps } = setup(json(429, error('rate_limit_exceeded', 'requests')))
    const o = failed(await callOpenAI(call(), deps))
    expect(o).toMatchObject({ kind: 'http_error', status: 429, retryable: true, billing: 'unknown' })
    expect(o.ownerAction).toBeUndefined()
  })

  it.each(['credit_balance_exhausted', 'organization_spend_limit_exceeded', 'project_spend_limit_exceeded',
    'api_key_spend_limit_exceeded'])('429 with %s needs the owner, not a retry', async (code) => {
    const { deps } = setup(json(429, error(code, 'insufficient_quota')))
    const o = failed(await callOpenAI(call(), deps))
    expect(o).toMatchObject({ kind: 'http_error', status: 429, retryable: false, billing: 'unknown', ownerAction: true })
    clean(o)
  })

  it.each([['a string error', { error: 'credit_balance_exhausted' }], ['no error field', {}], ['a code that is a number',
    { error: { code: 7 } }], ['an array', []]])('a 429 with %s is read defensively as a plain 429', async (_n, body) => {
    const { deps } = setup(json(429, body))
    const o = failed(await callOpenAI(call(), deps))
    expect(o).toMatchObject({ kind: 'http_error', status: 429, billing: 'unknown' })
    expect(o.ownerAction).toBeUndefined()
  })

  it('an error reply that reports usage settles on it', async () => {
    const { deps } = setup(json(500, { ...error('server_error'), usage }))
    expect(failed(await callOpenAI(call(), deps))).toMatchObject({ kind: 'http_error', billing: 'usage',
      usage: { inputTokens: 1_200, outputTokens: 3_400 } })
  })

  it('a redirect is no success and its address is never followed', async () => {
    const { fetchImpl, deps } = setup(async () => new Response(null, { status: 307, headers: { location: 'https://evil.example/' } }))
    const o = failed(await callOpenAI(call(), deps))
    expect(o.kind).toBe('http_error'); expect(o.billing).not.toBe('none')
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('a thrown fetch is network with unknown billing', async () => {
    const { deps } = setup(async () => { throw new TypeError('socket ' + LEAK) })
    const o = failed(await callOpenAI(call(), deps))
    expect(o).toMatchObject({ kind: 'network', status: null, billing: 'unknown' }); clean(o)
  })

  it('a timeout aborts the call and is billing unknown', async () => {
    let aborted = false
    const { deps } = setup((_url, init) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => { aborted = true; reject(new DOMException('aborted', 'AbortError')) })
    }), { timeoutMs: 20 })
    const o = failed(await callOpenAI(call(), deps))
    expect(o).toMatchObject({ kind: 'timeout', billing: 'unknown' })
    expect(aborted).toBe(true)
  })

  it('never throws, whatever fetch returns', async () => {
    for (const handler of [async () => null, async () => ({}), async () => ({ status: 200 })] as unknown as Handler[]) {
      const { deps } = setup(handler)
      await expect(callOpenAI(call(), deps)).resolves.toMatchObject({ ok: false })
    }
  })
})

// Decision S6: through the reading route's existing fakes (the MODELS_JSON path with real callOpenAI), a length-stop
// answer whose JSON broke is answered as cut off with no output, exactly as the Anthropic cutoff outcome is, so the
// browser keeps the parts already read and marks the reading incomplete.
describe('reading route with an OpenAI length stop whose JSON broke', () => {
  it('answers 200 with null output and truncated true, never 502', async () => {
    const { handleReading } = await import('../routes/reading')
    const { parseModelsConfig } = await import('../modelsConfig')
    const DOC = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
    const limits = { draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 150,
      followUpsPerDocument: 15, followUpWarnRemaining: 3, modelSpendCeilingMicroUsd: 20_000_000,
      ikSpendCapMicroUsdPerAccount: 0 }
    const prices = { models: { 'model-o-test': { inputUsdPerMTok: 2, outputUsdPerMTok: 10 } },
      ik: { searchMicroUsd: 1, docMicroUsd: 1, fragmentMicroUsd: 1, metaMicroUsd: 1 } }
    const env = { ARZI_KV: {}, ARZI_PROMPTS: {}, USAGE_LEDGER: {}, GOOGLE_CLIENT_ID: 'c',
      ALLOWED_ORIGINS: 'https://app.example', LIMITS_JSON: JSON.stringify(limits), RELEASE_VERSION: 't',
      OPENAI_API_KEY: KEY } as unknown as Parameters<typeof handleReading>[1]
    const prompt = (text: string) => ({ version: 'pv-' + text, text, tier: 'drafting' as const,
      maxOutputTokens: 800, toolDescription: 'TD-' + text })
    const prompts: Record<string, ReturnType<typeof prompt>> = {
      'system.common': prompt('COMMON'), 'reading.summary': prompt('SUM'), 'reading.review': prompt('REV'),
      'reading.followup': prompt('FUP'), 'reading.join': prompt('JOIN') }
    const models = parseModelsConfig(JSON.stringify({ timeoutMs: 30000,
      anthropic: { version: 'v-test', outputMode: 'json_schema' },
      drafting: { provider: 'openai', model: 'model-o-test', maxInputTokens: 200000, thinking: false },
      light: { provider: 'openai', model: 'model-o-test', maxInputTokens: 200000, thinking: false },
      tasks: { reading_summary: { provider: 'openai', model: 'model-o-test', maxInputTokens: 200000,
        thinking: false } } }))
    const record = { month: '2026-12', draftMatterIds: [], summaryReview: 1, ikSpendMicroUsd: 0 }
    const docLedger = { claimDoc: vi.fn(async (account: string, month: string, need: { docId: string;
      maxCostMicroUsd: number; purpose: string }) => ({ ok: true as const, countsNew: true, followUpsUsed: 0,
      record, reservation: { id: 'res-1', account, month, microUsd: need.maxCostMicroUsd, docId: need.docId,
        purpose: need.purpose } })), settleDoc: vi.fn(async () => undefined), releaseDoc: vi.fn(async () => undefined) }
    const deps = {
      verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) }, ledger: null,
      now: () => new Date('2026-12-13T00:00:00Z'),
      authorize: vi.fn(async () => ({ ok: true, email: 'advocate@example.com', account: 'sub-1', month: '2026-12',
        record: { ...record, summaryReview: 0 }, limits, countsNew: false, reservation: null })),
      respond: vi.fn((status: number, b: unknown) => new Response(JSON.stringify(b), { status })),
      waitUntil: vi.fn(), docLedger,
      prompts: { get: vi.fn(async (n: string) => prompts[n] ?? null) },
      callAnthropic: vi.fn(), prices, config: null, estimate: vi.fn(() => 5000), cost: vi.fn(() => 1234),
      fetchImpl: vi.fn(async () => new Response(JSON.stringify(reply({ status: 'incomplete',
        incomplete_details: { reason: 'max_output_tokens' },
        output: [message([outText('{"points":[{"heading":"facts"')])] })), { status: 200 })),
      models, callProvider: vi.fn(async (_target: unknown, c: ProviderCall, f: typeof fetch) =>
        callOpenAI(c, { apiKey: KEY, timeoutMs: 2000, fetchImpl: f, reasoningEffort: null })),
    }
    const b = { task: 'reading_summary', docId: DOC, requestId: 'r1', part: { index: 1, count: 2 },
      pages: [{ ref: 'page', n: 2, text: INPUT }] }
    const res = await handleReading(new Request('https://relay.example/v1/reading', { method: 'POST',
      headers: { authorization: 'Bearer t', 'content-type': 'application/json', origin: 'https://app.example' },
      body: JSON.stringify(b) }), env, deps as never)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ task: 'reading_summary', requestId: 'r1', output: null,
      truncated: true })
    expect(docLedger.settleDoc).toHaveBeenCalledTimes(1)
    expect(docLedger.releaseDoc).not.toHaveBeenCalled()
  })
})
