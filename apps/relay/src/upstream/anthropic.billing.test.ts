// PROV-3. Decision 6 for the Anthropic adapter: a documented error body with no usage at a listed status proves the
// call was not charged (billing 'none', the route releases and the draft's count comes back). Everything else stays.
import { describe, expect, it, vi } from 'vitest'
import type { AnthropicCall, AnthropicDeps, AnthropicOutcome } from '../signatures'
import { UNBILLED_ERROR_STATUSES } from '../signaturesProvider'
import { callAnthropic } from './anthropic'

const KEY = ['sk', 'test', 'Quill', '3301'].join('-')
const LEAK = 'UPSTREAM-' + 'TEXT-Feather'
const call: AnthropicCall = { model: 'model-a-test', system: 'S', user: 'U',
  tool: { name: 'emit', description: 'd', inputSchema: { type: 'object' } }, maxOutputTokens: 900 }
const deps = (handler: () => Promise<Response>): AnthropicDeps => ({ apiKey: KEY, version: 'v', timeoutMs: 2_000,
  fetchImpl: vi.fn(handler) as unknown as typeof fetch, messagesUrl: 'https://api.anthropic.example/v1/messages',
  outputMode: 'json_schema' })
const json = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status })
const documented = (type = 'api_error') => ({ type: 'error', error: { type, message: LEAK }, request_id: 'req_x' })
const failed = (o: AnthropicOutcome) => { if (o.ok) throw new Error('expected a failure'); return o }
const LISTED = [400, 401, 402, 403, 404, 413, 429, 503, 529]

describe('callAnthropic: failed calls the provider does not charge', () => {
  it('the listed statuses are the contract\'s', () => {
    expect([...UNBILLED_ERROR_STATUSES.anthropic].sort((a, b) => a - b)).toEqual(LISTED)
  })

  it.each(LISTED)('%i with a documented error body and no usage is billing none', async (status) => {
    const o = failed(await callAnthropic(call, deps(json(status, documented()))))
    expect(o).toMatchObject({ kind: 'http_error', status, billing: 'none' })
    expect(JSON.stringify(o)).not.toContain(LEAK)
  })

  it.each(LISTED)('%i keeps retryable only for 429 and 529', async (status) => {
    const o = failed(await callAnthropic(call, deps(json(status, documented()))))
    expect(o.retryable).toBe(status === 429 || status === 529)
  })

  it.each(LISTED)('%i that reports usage settles on that usage, as now', async (status) => {
    const o = failed(await callAnthropic(call, deps(json(status, { ...documented(), usage: { input_tokens: 5, output_tokens: 1 } }))))
    expect(o).toMatchObject({ billing: 'usage', usage: { inputTokens: 5, outputTokens: 1 } })
  })

  it.each(LISTED)('%i with a usage field of zeros is a reply with usage: never released', async (status) => {
    const o = failed(await callAnthropic(call, deps(json(status, { ...documented(), usage: { input_tokens: 0, output_tokens: 0 } }))))
    expect(o.billing).not.toBe('none')
  })
})

describe('callAnthropic: failed calls that may have run stay as now', () => {
  it.each([500, 502, 504, 408, 409, 422, 520])('%i with a documented body is unknown billing', async (status) => {
    expect(failed(await callAnthropic(call, deps(json(status, documented()))))).toMatchObject({ kind: 'http_error', status,
      billing: 'unknown' })
  })

  it.each([
    ['plain text', async () => new Response('busy ' + LEAK, { status: 429 })],
    ['an empty object', json(429, {})],
    ['no top-level type', json(429, { error: { type: 'rate_limit_error', message: LEAK } })],
    ['another top-level type', json(429, { type: 'message', error: { type: 'rate_limit_error' } })],
    ['an error without a type', json(429, { type: 'error', error: { message: LEAK } })],
    ['an error type that is not a string', json(429, { type: 'error', error: { type: 7 } })],
    ['an error that is a string', json(429, { type: 'error', error: 'rate_limit_error' })],
    ['an array', json(429, [documented()])],
  ])('a listed status with %s is no proof: unknown billing', async (_n, handler) => {
    const o = failed(await callAnthropic(call, deps(handler)))
    expect(o).toMatchObject({ kind: 'http_error', status: 429, billing: 'unknown' })
  })

  it('a timeout and a lost connection are unknown billing', async () => {
    const thrown = failed(await callAnthropic(call, deps(async () => { throw new TypeError('reset') })))
    expect(thrown).toMatchObject({ kind: 'network', billing: 'unknown' })
  })
})

// A1: the whole input is input_tokens + cache_creation_input_tokens + cache_read_input_tokens; a write split into
// 5m and 1h stays split, an unsplit write counts as 1h (the dearer, safe kind), and a reply whose split does not add
// up, or carries a cache field that is negative, fractional or text, is not trusted (null).
describe('callAnthropic: cache counts in a reply', () => {
  const usageOf = async (usage: Record<string, unknown>) => {
    const o = failed(await callAnthropic(call, deps(json(429, { ...documented(), usage }))))
    if (o.billing !== 'usage') throw new Error('expected billing usage, got ' + o.billing)
    return o.usage
  }
  const unknown = async (usage: unknown) => {
    const o = failed(await callAnthropic(call, deps(json(429, { ...documented(), usage }))))
    expect(o.billing).toBe('unknown')
  }

  it('no cache fields: exactly the two counts, no other key', async () => {
    const u = await usageOf({ input_tokens: 100, output_tokens: 20 })
    expect(u).toEqual({ inputTokens: 100, outputTokens: 20 })
    expect(Object.keys(u).sort()).toEqual(['inputTokens', 'outputTokens'])
  })

  it('cache fields present as 0 or null: the same object, no other key', async () => {
    const plain = await usageOf({ input_tokens: 100, output_tokens: 20 })
    for (const extra of [
      { cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
      { cache_read_input_tokens: 0, cache_creation_input_tokens: null },
      { cache_read_input_tokens: null, cache_creation_input_tokens: null },
      { cache_read_input_tokens: 0, cache_creation_input_tokens: 0, cache_creation: null },
      { cache_read_input_tokens: 0, cache_creation_input_tokens: 0,
        cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: null } },
    ]) {
      const u = await usageOf({ input_tokens: 100, output_tokens: 20, ...extra })
      expect(u).toEqual(plain)
      expect(Object.keys(u).sort()).toEqual(['inputTokens', 'outputTokens'])
    }
  })

  it('input 100, read 900: whole input 1000 with 900 cached', async () => {
    expect(await usageOf({ input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 900 }))
      .toEqual({ inputTokens: 1000, outputTokens: 20, cachedInputTokens: 900 })
  })

  it('input 100, creation 500 split 5m 300 and 1h 200: whole input 600, both kinds kept', async () => {
    expect(await usageOf({ input_tokens: 100, output_tokens: 20, cache_creation_input_tokens: 500,
      cache_creation: { ephemeral_5m_input_tokens: 300, ephemeral_1h_input_tokens: 200 } }))
      .toEqual({ inputTokens: 600, outputTokens: 20, cacheWrite5mInputTokens: 300, cacheWrite1hInputTokens: 200 })
  })

  it('input 100, creation 500 with no split: all 500 counted as the 1h kind', async () => {
    expect(await usageOf({ input_tokens: 100, output_tokens: 20, cache_creation_input_tokens: 500 }))
      .toEqual({ inputTokens: 600, outputTokens: 20, cacheWrite1hInputTokens: 500 })
  })

  it('input 0, read 1000 is a positive usage with whole input 1000', async () => {
    expect(await usageOf({ input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 1000 }))
      .toEqual({ inputTokens: 1000, outputTokens: 0, cachedInputTokens: 1000 })
  })

  it('a split that does not add up to the creation count is not trusted', async () => {
    await unknown({ input_tokens: 100, output_tokens: 20, cache_creation_input_tokens: 500,
      cache_creation: { ephemeral_5m_input_tokens: 300, ephemeral_1h_input_tokens: 100 } })
    await unknown({ input_tokens: 100, output_tokens: 20, cache_creation_input_tokens: 500,
      cache_creation: { ephemeral_5m_input_tokens: 300 } })
    await unknown({ input_tokens: 100, output_tokens: 20,
      cache_creation: { ephemeral_5m_input_tokens: 300, ephemeral_1h_input_tokens: 200 } })
  })

  it.each([[-1], [1.5], ['900'], [true]])('a cache count of %s is not trusted', async (bad) => {
    await unknown({ input_tokens: 100, output_tokens: 20, cache_read_input_tokens: bad })
    await unknown({ input_tokens: 100, output_tokens: 20, cache_creation_input_tokens: bad })
    await unknown({ input_tokens: 100, output_tokens: 20, cache_creation_input_tokens: 500,
      cache_creation: { ephemeral_5m_input_tokens: 500, ephemeral_1h_input_tokens: bad } })
  })

  it('a cache_creation that is not an object is not trusted', async () => {
    await unknown({ input_tokens: 100, output_tokens: 20, cache_creation_input_tokens: 500, cache_creation: '500' })
    await unknown({ input_tokens: 100, output_tokens: 20, cache_creation_input_tokens: 500, cache_creation: [500] })
  })
})
