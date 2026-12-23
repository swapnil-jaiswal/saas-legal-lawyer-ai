// Expects ./anthropic to export callAnthropic: CallAnthropic (one bounded, non-streaming Messages call).
import { describe, expect, it, vi } from 'vitest'
import type { AnthropicCall, AnthropicDeps, AnthropicOutcome, CallAnthropic } from '../signatures'
import { callAnthropic as impl } from './anthropic'

const callAnthropic: CallAnthropic = impl

const KEY = ['sk', 'test', 'Zorvan', '0042'].join('-')
const INPUT = 'Mirel Tandakar was served the order on the ninth'
const LEAK = 'UPSTREAM-' + 'TEXT-Quillfeather'
const SCHEMA = { type: 'object', additionalProperties: false, properties: { a: { type: 'string' } }, required: ['a'] }

const call = (o: Partial<AnthropicCall> = {}): AnthropicCall => ({
  model: 'claude-sonnet-4-5', system: 'SYS-PART', user: INPUT,
  tool: { name: 'emit', description: 'Emit the output.', inputSchema: SCHEMA }, maxOutputTokens: 900, ...o,
})

type Handler = (url: string, init: RequestInit) => Promise<Response>
function setup(handler: Handler, o: Partial<AnthropicDeps> = {}) {
  const fetchImpl = vi.fn((url: RequestInfo | URL, init?: RequestInit) => handler(String(url), init ?? {}))
  const deps: AnthropicDeps = { apiKey: KEY, version: '2023-06-01', timeoutMs: 2000,
    fetchImpl: fetchImpl as unknown as typeof fetch, messagesUrl: 'https://api.anthropic.example/v1/messages',
    outputMode: 'json_schema', ...o }
  return { fetchImpl, deps }
}
const json = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status })
const usage = { input_tokens: 120, output_tokens: 34 }
const textReply = (text: string, stop = 'end_turn', extra: Record<string, unknown> = {}) =>
  json(200, { type: 'message', role: 'assistant', content: text === '' ? [] : [{ type: 'text', text }], stop_reason: stop, usage, ...extra })
const sentBody = (f: ReturnType<typeof setup>['fetchImpl']) => JSON.parse(String(f.mock.calls[0]?.[1]?.body)) as Record<string, unknown>
const header = (f: ReturnType<typeof setup>['fetchImpl'], name: string) => new Headers(f.mock.calls[0]?.[1]?.headers).get(name)
const clean = (o: AnthropicOutcome) => {
  const s = JSON.stringify(o)
  expect(s).not.toContain(KEY); expect(s).not.toContain(LEAK); expect(s).not.toContain(INPUT); expect(s).not.toContain('SYS-PART')
}
const failed = (o: AnthropicOutcome) => { if (o.ok) throw new Error('expected a failure'); return o }

describe('callAnthropic request', () => {
  it('posts once to the configured URL with x-api-key and anthropic-version', async () => {
    const { fetchImpl, deps } = setup(textReply('{"a":"x"}'))
    await callAnthropic(call(), deps)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(fetchImpl.mock.calls[0]?.[0] && String(fetchImpl.mock.calls[0][0])).toBe(deps.messagesUrl)
    expect(fetchImpl.mock.calls[0]?.[1]?.method).toBe('POST')
    expect(header(fetchImpl, 'x-api-key')).toBe(KEY)
    expect(header(fetchImpl, 'anthropic-version')).toBe('2023-06-01')
    expect(header(fetchImpl, 'content-type')).toMatch(/application\/json/)
    expect(header(fetchImpl, 'authorization')).toBeNull()
  })

  it('sends model, system, one user message and max_tokens, not streaming', async () => {
    const { fetchImpl, deps } = setup(textReply('{"a":"x"}'))
    await callAnthropic(call(), deps)
    const body = sentBody(fetchImpl)
    expect(body.model).toBe('claude-sonnet-4-5')
    expect(JSON.stringify(body.system)).toContain('SYS-PART')
    expect(body.max_tokens).toBe(900)
    expect(body.stream === undefined || body.stream === false).toBe(true)
    expect(JSON.stringify(body.messages)).toContain(INPUT)
    expect((body.messages as { role: string }[]).map((m) => m.role)).toEqual(['user'])
  })

  it('uses output_config json_schema by default, with no tools', async () => {
    const { fetchImpl, deps } = setup(textReply('{"a":"x"}'))
    await callAnthropic(call(), deps)
    const body = sentBody(fetchImpl)
    expect(body.output_config).toMatchObject({ format: { type: 'json_schema', schema: SCHEMA } })
    expect(body.tool_choice).toBeUndefined()
  })

  it('forces the tool for a compatible model in forced_tool mode', async () => {
    const reply = json(200, { content: [{ type: 'tool_use', id: 't1', name: 'emit', input: { a: 'y' } }], stop_reason: 'tool_use', usage })
    const { fetchImpl, deps } = setup(reply, { outputMode: 'forced_tool' })
    const out = await callAnthropic(call(), deps)
    const body = sentBody(fetchImpl)
    expect(body.tool_choice).toMatchObject({ type: 'tool', name: 'emit' })
    expect(body.tools).toEqual([{ name: 'emit', description: 'Emit the output.', input_schema: SCHEMA }])
    expect(out).toEqual({ ok: true, toolInput: { a: 'y' }, usage: { inputTokens: 120, outputTokens: 34 }, truncated: false })
  })

  it('never sends a forced tool_choice to a 5.5 model', async () => {
    const { fetchImpl, deps } = setup(textReply('{"a":"x"}'), { outputMode: 'forced_tool' })
    await callAnthropic(call({ model: 'claude-opus-5-5' }), deps)
    for (const c of fetchImpl.mock.calls) {
      const tc = (JSON.parse(String(c[1]?.body)) as { tool_choice?: { type?: string } }).tool_choice
      expect(tc?.type === 'tool' || tc?.type === 'any').toBe(false)
    }
  })
})

describe('callAnthropic outcomes', () => {
  it('parses the JSON text block and maps usage', async () => {
    const { deps } = setup(textReply('{"a":"x"}'))
    expect(await callAnthropic(call(), deps)).toEqual({ ok: true, toolInput: { a: 'x' }, usage: { inputTokens: 120, outputTokens: 34 }, truncated: false })
  })

  it('a max_tokens cut with partial JSON is invalid but billed', async () => {
    const { deps } = setup(textReply('{"a":"Quillfea', 'max_tokens'))
    const o = failed(await callAnthropic(call(), deps))
    expect(o).toMatchObject({ billing: 'usage', usage: { inputTokens: 120, outputTokens: 34 } })
  })

  it('a max_tokens cut whose reading JSON cannot be read keeps its cutoff reason', async () => {
    const { deps } = setup(textReply('{"points":[{"heading":"facts"', 'max_tokens'))
    const o = failed(await callAnthropic(call(), deps))
    expect(o).toMatchObject({ kind: 'bad_response', cutoff: true, billing: 'usage',
      usage: { inputTokens: 120, outputTokens: 34 } })
  })

  it('a max_tokens cut with readable JSON but no usage is bad_response and keeps its cutoff reason', async () => {
    const { deps } = setup(json(200, {
      stop_reason: 'max_tokens',
      content: [{ type: 'text', text: '{"a":"x"}' }],
    }))
    expect(failed(await callAnthropic(call(), deps))).toMatchObject({
      kind: 'bad_response', status: 200, billing: 'unknown', cutoff: true,
    })
  })

  it('a truncated tool call is invalid but billed', async () => {
    const reply = json(200, { content: [{ type: 'tool_use', id: 't1', name: 'emit', input: {} }], stop_reason: 'max_tokens', usage })
    const { deps } = setup(reply, { outputMode: 'forced_tool' })
    expect(failed(await callAnthropic(call(), deps))).toMatchObject({ billing: 'usage', usage: { inputTokens: 120, outputTokens: 34 } })
  })

  it('unparseable text on HTTP 200 is bad_response, billed', async () => {
    const { deps } = setup(textReply('not json ' + LEAK))
    const o = failed(await callAnthropic(call(), deps))
    expect(o).toMatchObject({ kind: 'bad_response', billing: 'usage' }); clean(o)
  })

  it('a non-JSON 200 body is bad_response with unknown billing', async () => {
    const { deps } = setup(async () => new Response('<html>' + LEAK + '</html>', { status: 200 }))
    const o = failed(await callAnthropic(call(), deps))
    expect(o).toMatchObject({ kind: 'bad_response', billing: 'unknown' }); clean(o)
  })

  // PROV decision 6 (signatures.ts and signaturesProvider.ts UNBILLED_ERROR_STATUSES): the provider says failed requests
  // are not charged, so a documented error body with no usage at 400, 401, 402, 403, 404, 413, 429, 503 or 529 is
  // billing 'none' and the route releases. These three tests asserted the earlier rule (unknown) and were changed by the
  // PROV contract; the other statuses and shapes are in anthropic.billing.test.ts.
  it('429 with a rate_limit_error body is retryable and released (billing none)', async () => {
    const { fetchImpl, deps } = setup(json(429, { type: 'error', error: { type: 'rate_limit_error', message: LEAK } }))
    const o = failed(await callAnthropic(call(), deps))
    expect(o).toMatchObject({ kind: 'http_error', status: 429, retryable: true, billing: 'none' })
    expect(fetchImpl).toHaveBeenCalledTimes(1); clean(o)
  })

  it('529 with an overloaded_error body is retryable and released (billing none)', async () => {
    const { deps } = setup(json(529, { type: 'error', error: { type: 'overloaded_error', message: LEAK } }))
    expect(failed(await callAnthropic(call(), deps))).toMatchObject({ kind: 'http_error', status: 529, retryable: true, billing: 'none' })
  })

  it.each(['invalid_request_error', 'authentication_error', 'permission_error', 'not_found_error', 'request_too_large',
    'something_new'])('a documented 400 error body naming %s, with no usage, is released (billing none)', async (type) => {
    const { deps } = setup(json(400, { type: 'error', error: { type, message: LEAK } }))
    const o = failed(await callAnthropic(call(), deps))
    expect(o).toMatchObject({ kind: 'http_error', billing: 'none' }); clean(o)
  })

  it('an HTTP error that also reports token counts settles on the counted usage', async () => {
    const { deps } = setup(json(400, { type: 'error', error: { type: 'invalid_request_error', message: LEAK }, usage }))
    expect(failed(await callAnthropic(call(), deps))).toMatchObject({ kind: 'http_error', billing: 'usage',
      usage: { inputTokens: 120, outputTokens: 34 } })
  })

  it('429 without a proving error body is retryable but billing unknown', async () => {
    const { deps } = setup(async () => new Response('busy ' + LEAK, { status: 429 }))
    const o = failed(await callAnthropic(call(), deps))
    expect(o).toMatchObject({ kind: 'http_error', status: 429, retryable: true, billing: 'unknown' }); clean(o)
  })

  it('a 500 with no proof is never treated as free', async () => {
    const { deps } = setup(async () => new Response('<html>' + LEAK, { status: 500 }))
    const o = failed(await callAnthropic(call(), deps))
    expect(o).toMatchObject({ kind: 'http_error', status: 500 })
    expect(o.billing).not.toBe('none'); clean(o)
  })

  it('a thrown fetch is network with unknown billing', async () => {
    const { deps } = setup(async () => { throw new TypeError('socket ' + LEAK) })
    const o = failed(await callAnthropic(call(), deps))
    expect(o).toMatchObject({ kind: 'network', status: null, billing: 'unknown' }); clean(o)
  })

  it('a timeout aborts the call and is billing unknown', async () => {
    const { deps } = setup((_u, init) => new Promise<Response>((_r, reject) => {
      init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
    }), { timeoutMs: 20 })
    const o = failed(await callAnthropic(call(), deps))
    expect(o).toMatchObject({ kind: 'timeout', billing: 'unknown' })
  })

  it('a refusal before output with null category is unbilled', async () => {
    const { deps } = setup(textReply('', 'refusal', { stop_details: { type: 'refusal', category: null, explanation: LEAK } }))
    const o = failed(await callAnthropic(call(), deps))
    expect(o).toMatchObject({ kind: 'refusal', billing: 'none' }); clean(o)
  })

  // Only a complete, documented refusal proves a call was free. A refusal reply with no readable stop_details is
  // incomplete, so its billing is unknown and the route settles the reserved amount in full.
  it.each([
    ['no stop_details', { stop_reason: 'refusal' }],
    ['stop_details of the wrong type', { stop_reason: 'refusal', stop_details: 'refusal' }],
    ['details of another type', { stop_reason: 'refusal', stop_details: { type: 'end_turn', category: null } }],
    ['an unreadable category', { stop_reason: 'refusal', stop_details: { type: 'refusal', category: 7 } }],
  ])('an incomplete refusal (%s) settles in full', async (_label, extra) => {
    const { deps } = setup(json(200, { type: 'message', role: 'assistant', content: [], usage, ...extra }))
    const o = failed(await callAnthropic(call(), deps))
    expect(o).toMatchObject({ kind: 'refusal', billing: 'unknown' }); clean(o)
  })

  // Point 3: a refusal gives the reservation back only when the reply is complete in the documented shape: a
  // content array (it may be empty), stop_reason 'refusal', a readable refusal in stop_details, and no output.
  it.each([
    ['missing', {}],
    ['null', { content: null }],
    ['not an array', { content: '[]' }],
    ['an object', { content: { type: 'text', text: '' } }],
  ])('a refusal whose content is %s settles in full', async (_label, extra) => {
    const { deps } = setup(json(200, { type: 'message', role: 'assistant', stop_reason: 'refusal', usage,
      stop_details: { type: 'refusal', category: null }, ...extra }))
    const o = failed(await callAnthropic(call(), deps))
    expect(o).toMatchObject({ kind: 'refusal', status: 200, billing: 'unknown' }); clean(o)
  })

  it('a refusal with a content array but no stop_reason settles in full', async () => {
    const { deps } = setup(json(200, { type: 'message', role: 'assistant', content: [], usage,
      stop_details: { type: 'refusal', category: null } }))
    const o = failed(await callAnthropic(call(), deps))
    expect(o).toMatchObject({ kind: 'refusal', billing: 'unknown' }); clean(o)
  })

  it('a refusal with the wrong stop_reason settles in full', async () => {
    const { deps } = setup(json(200, { type: 'message', role: 'assistant', content: [], usage, stop_reason: 'end_turn',
      stop_details: { type: 'refusal', category: null } }))
    const o = failed(await callAnthropic(call(), deps))
    expect(o).toMatchObject({ kind: 'refusal', billing: 'unknown' }); clean(o)
  })

  it.each(['bio', 'frontier_llm', 'reasoning_extraction'])('a pre-output %s refusal is billed', async (category) => {
    const { deps } = setup(textReply('', 'refusal', { stop_details: { type: 'refusal', category, explanation: LEAK } }))
    const o = failed(await callAnthropic(call(), deps))
    expect(o).toMatchObject({ kind: 'refusal', billing: 'usage', usage: { inputTokens: 120, outputTokens: 34 } }); clean(o)
  })

  it('a refusal after output began is billed and no partial text is returned', async () => {
    const { deps } = setup(textReply('{"a":"' + LEAK, 'refusal', { stop_details: { type: 'refusal', category: 'cyber', explanation: LEAK } }))
    const o = failed(await callAnthropic(call(), deps))
    expect(o).toMatchObject({ kind: 'refusal', billing: 'usage' }); clean(o)
  })

  // Point 4: a reply with counted usage whose blocks are not every one a recognised object is never free. Only a
  // complete refusal in the documented shape, with no such block, releases the reservation.
  it.each([
    ['a null block', { content: [null] }],
    ['a string block', { content: ['text'] }],
    ['a block of an unknown type', { content: [{ type: 'brand_new_block', value: 1 }] }],
    ['a block with no type', { content: [{ text: '' }] }],
    ['a text block with no text', { content: [{ type: 'text', text: null }] }],
    ['a block beside an unknown one', { content: [{ type: 'text', text: '' }, { type: 'brand_new_block' }] }],
  ])('a refusal with %s and counted usage settles in full', async (_label, extra) => {
    const { deps } = setup(json(200, { type: 'message', role: 'assistant', stop_reason: 'refusal', usage,
      stop_details: { type: 'refusal', category: null }, ...extra }))
    const o = failed(await callAnthropic(call(), deps))
    expect(o).toMatchObject({ kind: 'refusal', status: 200, billing: 'unknown' }); clean(o)
  })

  it('a refusal whose only block is encrypted thinking is billed, not released', async () => {
    const { deps } = setup(json(200, { type: 'message', role: 'assistant', usage, stop_reason: 'refusal',
      content: [{ type: 'redacted_thinking', data: 'ciphertext' }], stop_details: { type: 'refusal', category: null } }))
    const o = failed(await callAnthropic(call(), deps))
    expect(o).toMatchObject({ kind: 'refusal', billing: 'usage', usage: { inputTokens: 120, outputTokens: 34 } }); clean(o)
  })

  it('a refusal whose blocks are all empty text is still released', async () => {
    const { deps } = setup(json(200, { type: 'message', role: 'assistant', usage, stop_reason: 'refusal',
      content: [{ type: 'text', text: '' }], stop_details: { type: 'refusal', category: null } }))
    expect(failed(await callAnthropic(call(), deps))).toMatchObject({ kind: 'refusal', billing: 'none' })
  })
})
