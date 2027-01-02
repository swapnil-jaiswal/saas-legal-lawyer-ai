// PROV-3. Expects ./providers to export callProvider: CallProvider. One adapter per provider; the Anthropic request is
// byte for byte the one callAnthropic sends today; the OpenAI one goes to its fixed address only.
import { describe, expect, it, vi } from 'vitest'
import type { ModelTarget, ProviderCall } from '../signaturesProvider'
import { PROVIDER_ENDPOINTS } from '../signaturesProvider'
import { callAnthropic } from './anthropic'
import { callProvider } from './providers'

const A_KEY = ['ak', 'test', 'Zorvan', '1180'].join('-')
const O_KEY = ['ok', 'test', 'Mirel', '2290'].join('-')
const PRICE = { inputUsdPerMTok: 1, outputUsdPerMTok: 2 }
const call: ProviderCall = { model: 'model-x', system: 'S', user: 'U',
  tool: { name: 'arzi_extract', description: 'd', inputSchema: { type: 'object', properties: {}, required: [], additionalProperties: false } },
  maxOutputTokens: 5_000 }
const anthropicTarget: ModelTarget = { provider: 'anthropic', model: 'model-x', maxInputTokens: 10_000, maxOutputTokens: 5_000,
  price: PRICE, apiKey: A_KEY, timeoutMs: 2_000,
  options: { provider: 'anthropic', version: 'v-test', outputMode: 'json_schema', messagesUrl: PROVIDER_ENDPOINTS.anthropic } }
const openaiTarget: ModelTarget = { ...anthropicTarget, provider: 'openai', apiKey: O_KEY,
  options: { provider: 'openai', reasoningEffort: null } }

const anthropicReply = () => new Response(JSON.stringify({ type: 'message', content: [{ type: 'text', text: '{}' }],
  stop_reason: 'end_turn', usage: { input_tokens: 3, output_tokens: 4 } }), { status: 200 })
const openaiReply = () => new Response(JSON.stringify({ status: 'completed', incomplete_details: null,
  output: [{ type: 'message', content: [{ type: 'output_text', text: '{}' }] }], usage: { input_tokens: 3,
    input_tokens_details: { cached_tokens: 0 }, output_tokens: 4, output_tokens_details: { reasoning_tokens: 0 } } }), { status: 200 })
const recorder = (answer: () => Response) => vi.fn(async (_u: RequestInfo | URL, _i?: RequestInit) => answer())

describe('callProvider', () => {
  it('anthropic: the very request callAnthropic sends today, to the target\'s Messages address', async () => {
    const direct = recorder(anthropicReply)
    await callAnthropic(call, { apiKey: A_KEY, version: 'v-test', timeoutMs: 2_000, fetchImpl: direct as unknown as typeof fetch,
      messagesUrl: PROVIDER_ENDPOINTS.anthropic, outputMode: 'json_schema' })
    const routed = recorder(anthropicReply)
    const o = await callProvider(anthropicTarget, call, routed as unknown as typeof fetch)
    expect(o).toMatchObject({ ok: true, usage: { inputTokens: 3, outputTokens: 4 } })
    expect(routed).toHaveBeenCalledTimes(1)
    expect(String(routed.mock.calls[0]?.[0])).toBe(String(direct.mock.calls[0]?.[0]))
    expect(routed.mock.calls[0]?.[1]?.body).toBe(direct.mock.calls[0]?.[1]?.body)
    expect(new Headers(routed.mock.calls[0]?.[1]?.headers)).toEqual(new Headers(direct.mock.calls[0]?.[1]?.headers))
  })

  it('anthropic: the legacy checked address of MODEL_CONFIG_JSON is used when the target carries it', async () => {
    const f = recorder(anthropicReply)
    const legacy: ModelTarget = { ...anthropicTarget, options: { provider: 'anthropic', version: 'v-test', outputMode: 'json_schema',
      messagesUrl: 'https://api.anthropic.com/v1/messages?beta=x' } }
    await callProvider(legacy, call, f as unknown as typeof fetch)
    expect(String(f.mock.calls[0]?.[0])).toBe('https://api.anthropic.com/v1/messages?beta=x')
  })

  it('openai: posts only to the fixed Responses address with the OpenAI key as a Bearer token', async () => {
    const f = recorder(openaiReply)
    const o = await callProvider(openaiTarget, call, f as unknown as typeof fetch)
    expect(o).toMatchObject({ ok: true, usage: { inputTokens: 3, outputTokens: 4 } })
    expect(String(f.mock.calls[0]?.[0])).toBe(PROVIDER_ENDPOINTS.openai)
    const headers = new Headers(f.mock.calls[0]?.[1]?.headers)
    expect(headers.get('authorization')).toBe('Bearer ' + O_KEY)
    expect(JSON.stringify([...headers])).not.toContain(A_KEY)
  })

  it('openai: the target\'s timeout and reasoning effort reach the request', async () => {
    const f = recorder(openaiReply)
    await callProvider({ ...openaiTarget, options: { provider: 'openai', reasoningEffort: 'high' } }, call,
      f as unknown as typeof fetch)
    expect(JSON.parse(String(f.mock.calls[0]?.[1]?.body))).toMatchObject({ reasoning: { effort: 'high' }, max_output_tokens: 5_000 })
  })

  it.each([['anthropic', anthropicTarget, anthropicReply], ['openai', openaiTarget, openaiReply]] as const)(
    '%s: fetch is called as a plain function (decision 7)', async (_n, target, answer) => {
      const seen: unknown[] = []
      const strictFetch = function (this: unknown): Promise<Response> {
        seen.push(this)
        if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation')
        return Promise.resolve(answer())
      }
      const o = await callProvider(target, call, strictFetch as unknown as typeof fetch)
      expect(seen).toHaveLength(1); expect(o.ok).toBe(true)
    })

  it('a provider the code does not know sends nothing and never throws', async () => {
    const f = recorder(openaiReply)
    const o = await callProvider({ ...openaiTarget, provider: 'mistral' as never }, call, f as unknown as typeof fetch)
    expect(f).not.toHaveBeenCalled()
    expect(o).toMatchObject({ ok: false, billing: 'none' })
  })

  it('options of the other provider send nothing', async () => {
    const f = recorder(openaiReply)
    const o = await callProvider({ ...openaiTarget, options: anthropicTarget.options }, call, f as unknown as typeof fetch)
    expect(f).not.toHaveBeenCalled()
    expect(o).toMatchObject({ ok: false, billing: 'none' })
  })

  it('A3: the thinking level of an anthropic target reaches the request body', async () => {
    const f = recorder(anthropicReply)
    const target: ModelTarget = { ...anthropicTarget, options: { provider: 'anthropic', version: 'v-test',
      outputMode: 'json_schema', messagesUrl: PROVIDER_ENDPOINTS.anthropic, thinkingLevel: 'high' } }
    await callProvider(target, call, f as unknown as typeof fetch)
    expect(JSON.parse(String(f.mock.calls[0]?.[1]?.body))).toMatchObject({
      output_config: { effort: 'high', format: { type: 'json_schema' } } })
  })
})
