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
