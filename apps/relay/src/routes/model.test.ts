// Expects ./model to export handleModel: HandleModel (POST /v1/model).
import { describe, expect, it, vi } from 'vitest'
import { MAX_MODEL_BODY_BYTES } from '@arzi/core/api'
import type { ModelRequest, ModelResponse } from '@arzi/core/api'
import type { Limits, Prices, UsageRecord } from '@arzi/core/types'
import type { Env } from '../env'
import type { AnthropicOutcome, AuthorizeResult, ClaimResult, HandleModel, ModelConfig, ModelRouteDeps, PromptName,
  PromptRecord, Reservation, UsageLedger } from '../signatures'
import { handleModel as impl } from './model'
import { isNotTallied } from '../admin/tally'
import { callAnthropic as realCallAnthropic } from '../upstream/anthropic'

const handleModel: HandleModel = impl

const MATTER = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const OTHER = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
const INPUT = 'Zorvan Quillfeather received the notice'
const KEY = ['sk', 'test', 'Mirel', '9913'].join('-')
const LEAK = 'UPSTREAM-' + 'TEXT-Tandakar'
const ACCOUNT = 'sub-1'
const MONTH = '2026-12'
const limits: Limits = { draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 2_000_000 }
const config: ModelConfig = { drafting: 'model-d', light: 'model-l', anthropicVersion: 'v-test', timeoutMs: 30000,
  messagesUrl: 'https://api.anthropic.example/v1/messages', maxInputTokens: { 'model-d': 100000, 'model-l': 50000 }, outputMode: 'json_schema' }
const prices: Prices = { models: { 'model-d': { inputUsdPerMTok: 3, outputUsdPerMTok: 9 }, 'model-l': { inputUsdPerMTok: 1, outputUsdPerMTok: 2 } },
  ik: { searchMicroUsd: 1, docMicroUsd: 1, fragmentMicroUsd: 1, metaMicroUsd: 1 } }
const env = { ARZI_KV: { put: vi.fn() }, ARZI_PROMPTS: { put: vi.fn() }, USAGE_LEDGER: {}, GOOGLE_CLIENT_ID: 'c', ALLOWED_ORIGINS: 'https://app.example',
  LIMITS_JSON: JSON.stringify(limits), RELEASE_VERSION: 't', ANTHROPIC_API_KEY: KEY } as unknown as Env
const record = (ids: string[] = []): UsageRecord => ({ month: MONTH, draftMatterIds: ids, summaryReview: 0, ikSpendMicroUsd: 0 })
const prompt = (text: string, tier: PromptRecord['tier']): PromptRecord => ({ version: 'pv-' + text, text, tier, maxOutputTokens: 800, toolDescription: 'TD-' + text })
const PROMPTS: Partial<Record<PromptName, PromptRecord>> = { 'system.common': prompt('COMMON', 'light'), extract: prompt('EXTRACT', 'light'),
  'section.grounds': prompt('GROUNDS', 'drafting'), revise: prompt('REVISE', 'drafting'),
  'revise.changes': prompt('CHANGES', 'drafting'), support_check: prompt('SUPPORT', 'light') }

const matter = { parties: [], facts: [{ id: 'f1', text: INPUT }], chronology: [], annexures: [], interview: [], impugnedOrder: null,
  reliefSought: '', stay: { sought: false, interimRelief: '' }, answers: [] }
const bodies: Record<ModelRequest['task'], ModelRequest> = {
  extract: { task: 'extract', matterId: MATTER, requestId: 'r1', maskedText: INPUT },
  draft_section: { task: 'draft_section', matterId: MATTER, requestId: 'r1', sectionId: 'grounds', matter, context: [], authorities: [] },
  revise_section: { task: 'revise_section', matterId: MATTER, requestId: 'r1', sectionId: 'grounds', matter, context: [], authorities: [],
    current: { sectionId: 'grounds', paragraphs: [] }, instruction: INPUT },
  support_check: { task: 'support_check', matterId: MATTER, requestId: 'r1', proposition: INPUT, passage: 'p' },
}
const req = (body: unknown, method = 'POST') => new Request('https://relay.example/v1/model', { method,
  headers: { authorization: 'Bearer t', 'content-type': 'application/json', origin: 'https://app.example' },
  body: method === 'GET' ? undefined : typeof body === 'string' ? body : JSON.stringify(body) })
const success: AnthropicOutcome = { ok: true, toolInput: { paragraphs: [] }, usage: { inputTokens: 100, outputTokens: 20 }, truncated: false }

function setup(o: { outcome?: AnthropicOutcome; claim?: ClaimResult | Error; settle?: () => Promise<void>; deps?: Partial<ModelRouteDeps>; auth?: AuthorizeResult } = {}) {
  const claim = vi.fn(async (account: string, month: string, need: Parameters<UsageLedger['claim']>[2]): Promise<ClaimResult> => {
    if (o.claim instanceof Error) throw o.claim
    return o.claim ?? { ok: true, countsNew: true, record: record([OTHER, MATTER]),
      reservation: { id: 'res-1', kind: 'model', account, month, microUsd: need.maxCostMicroUsd } }
  })
  const ledger = { getUsage: vi.fn(async () => record([OTHER, MATTER])), claim, claimIk: vi.fn(), settle: vi.fn(o.settle ?? (async () => undefined)),
    release: vi.fn(async () => undefined), totalSpend: vi.fn(async () => 0) }
  const authorize = vi.fn(async (..._a: Parameters<ModelRouteDeps['authorize']>): Promise<AuthorizeResult> => o.auth ?? { ok: true, email: 'advocate@example.com', account: ACCOUNT, month: MONTH,
    record: record(), limits, countsNew: false, reservation: null })
  const deps: ModelRouteDeps = {
    verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) }, ledger: ledger as unknown as UsageLedger,
    now: () => new Date('2026-12-13T00:00:00Z'), authorize,
    respond: vi.fn((status: number, body: unknown) => new Response(JSON.stringify(body), { status })), waitUntil: vi.fn(),
    prompts: { get: vi.fn(async (n: PromptName) => PROMPTS[n] ?? null) },
    callAnthropic: vi.fn(async () => o.outcome ?? success),
    toolFor: vi.fn((_t, description: string) => ({ name: 'emit', description, inputSchema: { type: 'object' } })),
    promptNameFor: vi.fn((r: ModelRequest): PromptName => r.task === 'draft_section' ? `section.${r.sectionId}` : r.task === 'revise_section' ? (r.reviseVersion === 2 ? 'revise.changes' : 'revise') : r.task),
    prices, config, estimate: vi.fn(() => 5000), cost: vi.fn(() => 1234), fetchImpl: vi.fn() as unknown as typeof fetch, ...o.deps,
  }
  return { deps, ledger, authorize }
}
const run = async (s: ReturnType<typeof setup>, body: unknown = bodies.draft_section, method = 'POST') => {
  const res = await handleModel(req(body, method), env, s.deps)
  const text = await res.text()
  expect(text).not.toContain(INPUT); expect(text).not.toContain(KEY); expect(text).not.toContain(LEAK)
  return { status: res.status, json: JSON.parse(text) as Record<string, unknown> & { error?: { code: string } } }
}
const noSpend = (s: ReturnType<typeof setup>) => {
  expect(s.ledger.claim).not.toHaveBeenCalled(); expect(s.deps.callAnthropic).not.toHaveBeenCalled()
}

describe('handleModel: before the call', () => {
  it('GET is 405 and spends nothing', async () => {
    const s = setup(); const r = await run(s, undefined, 'GET')
    expect(r.status).toBe(405); noSpend(s)
  })

  it('a body over the byte limit is 413 before sign-in, counted in bytes', async () => {
    const s = setup()
    const big = { ...bodies.extract, maskedText: 'é'.repeat(Math.ceil(MAX_MODEL_BODY_BYTES / 2) + 10) }
    expect((await run(s, big)).status).toBe(413)
    expect(s.authorize).not.toHaveBeenCalled(); noSpend(s)
  })

  it('stops a chunked body past the limit and does not wait for a cancel that never ends', async () => {
    const s = setup()
    let pulled = 0
    const chunk = new Uint8Array(64_000).fill(0x41)
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += chunk.byteLength
        controller.enqueue(chunk)
      },
      cancel() {
        return new Promise<void>(() => undefined)
      },
    })
    const request = new Request('https://relay.example/v1/model', {
      method: 'POST',
      headers: { authorization: 'Bearer t', 'content-type': 'application/json', origin: 'https://app.example' },
      body,
      duplex: 'half',
    } as RequestInit)
    const answer = await Promise.race([
      handleModel(request, env, s.deps),
      new Promise<'held'>((resolve) => {
        setTimeout(() => resolve('held'), 100)
      }),
    ])
    expect(answer).not.toBe('held')
    expect(answer instanceof Response && answer.status).toBe(413)
    expect(pulled).toBeLessThan(2_000_000)
    expect(s.authorize).not.toHaveBeenCalled(); noSpend(s)
  })

  it.each([['not json', '{'], ['unknown task', { ...bodies.extract, task: 'chat' }], ['name as matterId', { ...bodies.extract, matterId: 'Zorvan matter' }],
    ['missing field', { task: 'extract', matterId: MATTER, requestId: 'r1' }]])('%s is 400 and spends nothing', async (_n, body) => {
    const s = setup(); const r = await run(s, body)
    expect(r.status).toBe(400); expect(r.json.error?.code).toBe('bad_request'); noSpend(s)
  })

  it('signs in without a need and returns its refusal unchanged', async () => {
    const refusal = new Response(JSON.stringify({ error: { code: 'unauthenticated', message: 'm' } }), { status: 401 })
    const s = setup({ auth: { ok: false, response: refusal } })
    const res = await handleModel(req(bodies.extract), env, s.deps)
    expect(res).toBe(refusal); expect(s.authorize.mock.calls[0]?.[3]).toBeUndefined(); noSpend(s)
  })

  it.each([['config', { config: null }], ['prices', { prices: null }], ['model price', { prices: { ...prices, models: {} } }],
    ['input bound', { config: { ...config, maxInputTokens: {} } }], ['prompt', { prompts: { get: vi.fn(async () => null) } }],
    ['estimate', { estimate: vi.fn(() => { throw new Error('no bound') }) }]] as [string, Partial<ModelRouteDeps>][])(
    'missing %s is 503 not_configured with no claim', async (_n, deps) => {
      const s = setup({ deps }); const r = await run(s)
      expect(r.status).toBe(503); expect(r.json.error?.code).toBe('not_configured'); noSpend(s)
    })

  it('a missing API key is 503 not_configured', async () => {
    const s = setup()
    const res = await handleModel(req(bodies.extract), { ...env, ANTHROPIC_API_KEY: undefined }, s.deps)
    expect(res.status).toBe(503); noSpend(s)
  })

  it.each(['quota_exceeded', 'spend_ceiling_reached'] as const)('claim refusal %s is 429 and calls nothing', async (reason) => {
    const s = setup({ claim: { ok: false, reason, record: record() } }); const r = await run(s)
    expect(r.status).toBe(429); expect(r.json.error?.code).toBe(reason); expect(s.deps.callAnthropic).not.toHaveBeenCalled()
  })

  it('a paused service claim refusal is 503 service_paused with the pause words and calls nothing', async () => {
    const s = setup({ claim: { ok: false, reason: 'service_paused', record: record() } }); const r = await run(s)
    expect(r.status).toBe(503)
    expect(r.json.error?.code).toBe('service_paused')
    expect((r.json.error as { message?: string }).message)
      .toBe('This service is paused for now by the person who runs the app. Try again later.')
    expect((r.json.error as { message?: string }).message).not.toContain('spend ceiling')
    expect(s.deps.callAnthropic).not.toHaveBeenCalled()
    expect(s.ledger.settle).not.toHaveBeenCalled()
    expect(s.ledger.release).not.toHaveBeenCalled()
  })

  it('a rejected claim is 502 upstream_error (cannot tell) and calls nothing', async () => {
    // Decision: the claim may have been recorded before it failed, so the code must not promise nothing counted.
    const s = setup({ claim: new Error('do down') }); const r = await run(s)
    expect(r.status).toBe(502); expect(r.json.error?.code).toBe('upstream_error'); expect(s.deps.callAnthropic).not.toHaveBeenCalled()
    // The ledger claim failed, so the answer adds no tally request to the ledger.
    const res = await handleModel(req(bodies.draft_section), env, s.deps)
    expect(isNotTallied(res)).toBe(true)
  })

  it('a null ledger is 503 and calls nothing', async () => {
    const s = setup(); s.deps.ledger = null
    expect((await run(s)).status).toBe(503); expect(s.deps.callAnthropic).not.toHaveBeenCalled()
  })
})

describe('handleModel: claim and call', () => {
  it.each(Object.keys(bodies) as ModelRequest['task'][])('%s makes exactly one draft claim for the matter at the estimate', async (task) => {
    const s = setup(); await run(s, bodies[task])
    expect(s.ledger.claim).toHaveBeenCalledTimes(1)
    expect(s.ledger.claim).toHaveBeenCalledWith(ACCOUNT, MONTH, { kind: 'draft', matterId: MATTER, maxCostMicroUsd: 5000, paper: 'petition' }, limits)
    expect(s.deps.callAnthropic).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(s.ledger.claim.mock.calls)).not.toContain(INPUT)
  })

  it('bounds the cost with the tier model, its input bound, the prompt output limit and its price', async () => {
    const s = setup(); await run(s, bodies.support_check)
    // T1: on the MODEL_CONFIG_JSON path the reserve is measured on the request bytes, below the ceiling.
    expect(s.deps.estimate).toHaveBeenCalledWith({ maxInputTokens: 1160, maxOutputTokens: 800, price: prices.models['model-l'] })
  })

  it('calls with common system text first, the task prompt, the tool and the configured deps', async () => {
    const s = setup(); await run(s, bodies.draft_section)
    const [call, d] = vi.mocked(s.deps.callAnthropic).mock.calls[0] ?? []
    expect(call?.model).toBe('model-d'); expect(call?.maxOutputTokens).toBe(800)
    expect(call?.system.indexOf('COMMON')).toBe(0); expect(call?.system).toContain('GROUNDS')
    expect(call?.user).toContain(INPUT)
    expect(s.deps.toolFor).toHaveBeenCalledWith('draft_section', 'TD-GROUNDS')
    expect(d).toMatchObject({ apiKey: KEY, version: 'v-test', timeoutMs: 30000, messagesUrl: config.messagesUrl, outputMode: 'json_schema', fetchImpl: s.deps.fetchImpl })
  })

  it('a version 2 revision names the change prompt and asks for the change-only tool schema', async () => {
    const s = setup(); const r = await run(s, { ...bodies.revise_section, reviseVersion: 2 })
    expect(r.status).toBe(200)
    const [call] = vi.mocked(s.deps.callAnthropic).mock.calls[0] ?? []
    expect(call?.system).toContain('CHANGES')
    expect(s.deps.toolFor).toHaveBeenCalledWith('revise_section', 'TD-CHANGES', 2)
  })

  it('answers the output, usage and the draft counter from claim.record', async () => {
    const s = setup(); const r = await run(s)
    const body = r.json as unknown as ModelResponse
    expect(r.status).toBe(200)
    expect(body).toMatchObject({ task: 'draft_section', requestId: 'r1', output: { paragraphs: [] }, truncated: false,
      usage: { model: 'model-d', promptVersion: 'pv-GROUNDS', inputTokens: 100, outputTokens: 20, costMicroUsd: 1234 },
      drafts: { used: 2, limit: 10, remaining: 8 } })
    // The answer's own draft counts when the screen re-reads /v1/me, so no extra read is made on a success.
    expect(s.ledger.getUsage).not.toHaveBeenCalled()
  })

  it('L6: the cut-off 200 reports the drafts count after the failed settle gave the place back', async () => {
    // The claim-time record held this matter; the failed settle gave its place back, so getUsage now holds only OTHER.
    const s = setup({ outcome: { ...success, truncated: true } })
    s.ledger.getUsage.mockResolvedValue(record([OTHER]))
    const r = await run(s)
    expect(r.status).toBe(200)
    expect(r.json.drafts).toEqual({ used: 1, limit: 10, remaining: 9 })
    expect(s.ledger.getUsage).toHaveBeenCalledWith(ACCOUNT, MONTH)
  })

  it('writes nothing to KV', async () => {
    const s = setup(); await run(s)
    expect(vi.mocked(env.ARZI_KV.put)).not.toHaveBeenCalled(); expect(vi.mocked(env.ARZI_PROMPTS!.put)).not.toHaveBeenCalled()
  })
})

describe('handleModel: the reserved amount is the most a call can cost', () => {
  it('refuses a request larger than the input ceiling before any claim, counted in bytes', async () => {
    const tight = { ...config, maxInputTokens: { ...config.maxInputTokens, 'model-l': 5000 } }
    const fits = setup({ deps: { config: tight } })
    expect((await run(fits, { ...bodies.extract, maskedText: 'a'.repeat(3000) })).status).toBe(200)
    const s = setup({ deps: { config: tight } })
    const r = await run(s, { ...bodies.extract, maskedText: '\u0915'.repeat(2000) })
    expect(r.status).toBe(413); expect(r.json.error?.code).toBe('payload_too_large'); noSpend(s)
  })

  it('treats a call that would cost nothing as a broken config, so no call goes uncounted', async () => {
    const s = setup({ deps: { estimate: vi.fn(() => 0) } })
    const r = await run(s)
    expect(r.status).toBe(503); expect(r.json.error?.code).toBe('not_configured'); noSpend(s)
  })

  it('settles the full reservation when the answer reports no input at all', async () => {
    const s = setup({ outcome: { ...success, usage: { ...(success as { usage: object }).usage, inputTokens: 0, outputTokens: 0 } } as typeof success })
    await run(s)
    expect(s.ledger.settle).toHaveBeenCalledTimes(1)
    expect(s.ledger.settle).toHaveBeenCalledWith(expect.anything(), 5000, undefined, { fn: 'section.grounds', model: 'model-d' })
  })

  it('counts one draft for one id in capitals and in small letters', async () => {
    const s = setup(); await run(s, { ...bodies.extract, matterId: MATTER.toUpperCase() })
    expect(s.ledger.claim).toHaveBeenCalledWith(ACCOUNT, MONTH, expect.objectContaining({ matterId: MATTER.toLowerCase() }), limits)
  })
})

describe('handleModel: settlement', () => {
  const res1 = (s: ReturnType<typeof setup>) => s.ledger.claim.mock.results[0] as unknown as { value: Promise<{ reservation: Reservation }> }

  it('success settles at cost(usage), awaited and handed to waitUntil', async () => {
    let done = (): void => undefined
    const s = setup({ settle: () => new Promise<void>((r) => { done = r }) })
    let answered = false
    const p = handleModel(req(bodies.draft_section), env, s.deps).then((r) => { answered = true; return r })
    await vi.waitFor(() => expect(s.ledger.settle).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 10))
    expect(answered).toBe(false)
    done(); expect((await p).status).toBe(200)
    expect(s.ledger.settle).toHaveBeenCalledWith((await res1(s).value).reservation, 1234, undefined, { fn: 'section.grounds', model: 'model-d' })
    expect(s.deps.cost).toHaveBeenCalledWith({ inputTokens: 100, outputTokens: 20 }, prices.models['model-d'])
    expect(s.deps.waitUntil).toHaveBeenCalledTimes(1); expect(s.ledger.release).not.toHaveBeenCalled()
  })

  it('M3: a settle above the reservation writes one over_reserve line with fixed fields only', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const s = setup({ deps: { cost: vi.fn(() => 9000) } })
      const r = await run(s)
      expect(r.status).toBe(200)
      expect(r.json.output).toEqual({ paragraphs: [] })
      expect(s.ledger.settle).toHaveBeenCalledWith(expect.anything(), 9000, undefined, { fn: 'section.grounds', model: 'model-d' })
      const lines = spy.mock.calls.map((args) => String(args[0])).filter((line) => line.includes('over_reserve'))
      expect(lines).toHaveLength(1)
      expect(JSON.parse(lines[0] ?? '{}')).toEqual({ event: 'over_reserve', task: 'draft_section',
        reservedMicroUsd: 5000, actualMicroUsd: 9000 })
      expect(lines[0]).not.toContain('advocate@example.com')
      expect(lines[0]).not.toContain(ACCOUNT)
      expect(lines[0]).not.toContain(MATTER)
      expect(lines[0]).not.toContain(INPUT)
      // A settle at or below the reservation logs nothing.
      spy.mockClear()
      const normal = setup()
      await run(normal)
      expect(spy.mock.calls.map((args) => String(args[0])).filter((line) => line.includes('over_reserve'))).toHaveLength(0)
    } finally {
      spy.mockRestore()
    }
  })

  it('a rejected settle still returns the text, and the waitUntil promise is caught', async () => {
    const s = setup({ settle: async () => { throw new Error('do down') } })
    const r = await run(s); expect(r.status).toBe(200); expect(r.json.output).toEqual({ paragraphs: [] })
    expect(s.deps.waitUntil).toHaveBeenCalledTimes(1)
    await vi.mocked(s.deps.waitUntil).mock.calls[0]?.[0]   // must not reject
  })

  it('a billed failure settles at cost(usage) and is 502', async () => {
    const s = setup({ outcome: { ok: false, kind: 'bad_response', status: 200, retryable: false, billing: 'usage', usage: { inputTokens: 7, outputTokens: 800 } } })
    const r = await run(s)
    expect(r.status).toBe(502); expect(r.json.error?.code).toBe('upstream_error')
    expect(s.ledger.settle).toHaveBeenCalledWith(expect.objectContaining({ id: 'res-1' }), 1234, 'failed', { fn: 'section.grounds', model: 'model-d' }); expect(s.ledger.release).not.toHaveBeenCalled()
  })

  it.each([[429, 'unknown'], [529, 'usage'], [429, 'usage']] as const)(
    'a busy %i answer with billing %s is 503 upstream_busy, never upstream_unavailable', async (status, billing) => {
      // Decision: upstream_unavailable says nothing was billed; a busy answer that may have billed is busy and unknown.
      const outcome: AnthropicOutcome = billing === 'usage'
        ? { ok: false, kind: 'http_error', status, retryable: true, billing: 'usage', usage: { inputTokens: 7, outputTokens: 0 } }
        : { ok: false, kind: 'http_error', status, retryable: true, billing: 'unknown' }
      const s = setup({ outcome })
      const r = await run(s)
      expect(r.status).toBe(503); expect(r.json.error?.code).toBe('upstream_busy')
      expect(s.ledger.release).not.toHaveBeenCalled()
    })

  it.each([[401, 'none', 503, 'not_configured'], [403, 'unknown', 502, 'upstream_error'],
    [402, 'usage', 502, 'upstream_error'], [404, 'none', 503, 'not_configured']] as const)(
    'a settings status %i with billing %s is %i %s', async (status, billing, answered, code) => {
      const outcome = (billing === 'usage'
        ? { ok: false, kind: 'http_error', status, retryable: false, billing: 'usage', usage: { inputTokens: 7, outputTokens: 0 } }
        : { ok: false, kind: 'http_error', status, retryable: false, billing }) as unknown as AnthropicOutcome
      const s = setup({ outcome })
      const r = await run(s)
      expect(r.status).toBe(answered); expect(r.json.error?.code).toBe(code)
    })

  it.each([['none', 503, 'not_configured'], ['unknown', 502, 'upstream_error'], ['usage', 502, 'upstream_error']] as const)(
    'an ownerAction failure with billing %s is %i %s', async (billing, answered, code) => {
      const outcome = (billing === 'usage'
        ? { ok: false, kind: 'http_error', status: 429, retryable: false, billing: 'usage', ownerAction: true,
          usage: { inputTokens: 7, outputTokens: 0 } }
        : { ok: false, kind: 'http_error', status: 429, retryable: false, billing, ownerAction: true }) as unknown as AnthropicOutcome
      const s = setup({ outcome })
      const r = await run(s)
      expect(r.status).toBe(answered); expect(r.json.error?.code).toBe(code)
    })

  it('a cut-off answer settles at its cost with the place given back, and is 200 with truncated', async () => {
    // max_tokens truncation is billed, but no draft was drafted: the money stays, the draft's place goes back.
    const s = setup({ outcome: { ...success, truncated: true } })
    const r = await run(s)
    expect(r.status).toBe(200); expect(r.json.truncated).toBe(true)
    expect(s.ledger.settle).toHaveBeenCalledWith(expect.objectContaining({ id: 'res-1' }), 1234, 'failed', { fn: 'section.grounds', model: 'model-d' })
    expect(s.ledger.release).not.toHaveBeenCalled()
  })

  it('a cut-off answer whose JSON could not be read is 200 with null output and truncated, billed at its real cost', async () => {
    // The adapter marks a max_tokens cut with cutoff: true. The route passes the mark on like the reading route does:
    // the real tokens are settled as failed, so the draft place goes back, and the answer is 200 truncated.
    const s = setup({ outcome: { ok: false, kind: 'bad_response', status: 200, retryable: false, billing: 'usage',
      usage: { inputTokens: 7, outputTokens: 800 }, cutoff: true } })
    const r = await run(s)
    expect(r.status).toBe(200)
    expect(r.json).toMatchObject({ task: 'draft_section', requestId: 'r1', output: null, truncated: true,
      usage: { model: 'model-d', promptVersion: 'pv-GROUNDS', inputTokens: 7, outputTokens: 800, costMicroUsd: 1234 } })
    expect(s.ledger.settle).toHaveBeenCalledWith(expect.objectContaining({ id: 'res-1' }), 1234, 'failed', { fn: 'section.grounds', model: 'model-d' })
    expect(s.ledger.release).not.toHaveBeenCalled()
  })

  it('L5: a cut-off with unknown usage settles the whole reservation and reports it as the cost, tokens 0', async () => {
    const s = setup({ outcome: { ok: false, kind: 'bad_response', status: 200, retryable: false, billing: 'unknown',
      cutoff: true } })
    const r = await run(s)
    expect(r.status).toBe(200)
    expect(r.json).toMatchObject({ task: 'draft_section', requestId: 'r1', output: null, truncated: true,
      usage: { model: 'model-d', promptVersion: 'pv-GROUNDS', inputTokens: 0, outputTokens: 0, costMicroUsd: 5000 } })
    expect(s.ledger.settle).toHaveBeenCalledWith(expect.objectContaining({ id: 'res-1', microUsd: 5000 }), 5000, 'failed', { fn: 'section.grounds', model: 'model-d' })
    expect(s.ledger.release).not.toHaveBeenCalled()
  })

  it('L7: a cut-off model call writes one fixed content-free model_call_cut_off line', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      for (const outcome of [{ ...success, truncated: true },
        { ok: false as const, kind: 'bad_response' as const, status: 200, retryable: false,
          billing: 'usage' as const, usage: { inputTokens: 7, outputTokens: 800 }, cutoff: true as const }]) {
        const s = setup({ outcome })
        await run(s)
        const lines = spy.mock.calls.map((args) => String(args[0])).filter((line) => line.includes('model_call_cut_off'))
        expect(lines).toHaveLength(1)
        expect(JSON.parse(lines[0] ?? '{}')).toEqual({ event: 'model_call_cut_off', task: 'draft_section', model: 'model-d' })
        expect(lines[0]).not.toContain(INPUT)
        expect(lines[0]).not.toContain(KEY)
        expect(lines[0]).not.toContain('advocate@example.com')
        expect(lines[0]).not.toContain(MATTER)
        spy.mockClear()
      }
    } finally {
      spy.mockRestore()
    }
  })

  it('a timeout with unknown billing settles the full reservation and is 504', async () => {
    const s = setup({ outcome: { ok: false, kind: 'timeout', status: null, retryable: true, billing: 'unknown' } })
    const r = await run(s)
    expect(r.status).toBe(504); expect(r.json.error?.code).toBe('upstream_timeout')
    expect(s.ledger.settle).toHaveBeenCalledWith(expect.objectContaining({ id: 'res-1', microUsd: 5000 }), 5000, 'failed', { fn: 'section.grounds', model: 'model-d' }); expect(s.ledger.release).not.toHaveBeenCalled()
  })

  it('a network failure with unknown billing settles in full and is 502', async () => {
    const s = setup({ outcome: { ok: false, kind: 'network', status: null, retryable: true, billing: 'unknown' } })
    expect((await run(s)).status).toBe(502); expect(s.ledger.settle).toHaveBeenCalledWith(expect.anything(), 5000, 'failed', { fn: 'section.grounds', model: 'model-d' })
  })

  it('only a proven unbilled failure releases the reservation', async () => {
    // The one documented unbilled outcome is a complete refusal before output (signatures.ts:149-151). It is the only
    // outcome the adapter reports as billing 'none' now, so this is what exercises the route's release path.
    const s = setup({ outcome: { ok: false, kind: 'refusal', status: 200, retryable: false, billing: 'none' } })
    const r = await run(s)
    expect(r.status).toBe(502)
    expect(s.ledger.release).toHaveBeenCalledWith((await res1(s).value).reservation); expect(s.ledger.settle).not.toHaveBeenCalled()
  })

  it('an HTTP error from the adapter settles in full, never releases, and says cannot tell', async () => {
    // Decision: a 529 with unknown billing may have been billed, so the code is upstream_busy (cannot tell), not 503.
    const s = setup({ outcome: { ok: false, kind: 'http_error', status: 529, retryable: true, billing: 'unknown' } })
    expect((await run(s)).status).toBe(503)
    expect(s.ledger.settle).toHaveBeenCalledWith(expect.objectContaining({ id: 'res-1', microUsd: 5000 }), 5000, 'failed', { fn: 'section.grounds', model: 'model-d' })
    expect(s.ledger.release).not.toHaveBeenCalled()
  })

  // The paid work is one bounded promise that is registered with waitUntil BEFORE it is awaited, so a client that goes
  // away cannot stop the settlement (Cloudflare may cancel outstanding work on disconnect).
  it('registers the paid operation with waitUntil before the upstream call finishes', async () => {
    let open = (): void => undefined
    const gate = new Promise<void>((r) => { open = r })
    const s = setup({ deps: { callAnthropic: vi.fn(async () => { await gate; return success }) } })
    const answered = handleModel(req(bodies.draft_section), env, s.deps)
    await vi.waitFor(() => expect(s.deps.callAnthropic).toHaveBeenCalled())
    expect(s.deps.waitUntil).toHaveBeenCalledTimes(1)   // registered while the call is still in flight
    expect(s.ledger.settle).not.toHaveBeenCalled()
    open()
    expect((await answered).status).toBe(200)
    expect(s.deps.waitUntil).toHaveBeenCalledTimes(1)   // exactly one registration on the whole path
    expect(s.ledger.settle).toHaveBeenCalledTimes(1)
  })
})

// Part B finding 5: a Hindi draft asks for its text in Hindi, so the route reads one more prompt record and puts it
// between the common text and the task text. An English draft reads nothing more and sends the same bytes as before.
describe('handleModel: the language the text is asked for in', () => {
  const languageDeps = (text: string | null) => ({
    prompts: { get: vi.fn(async (n: PromptName) => {
      if (n === 'system.language.hi') return text === null ? null : prompt(text, 'drafting')
      if (n === 'doc.notice_tpa_106.notice_subject') return prompt('DOC-SUBJECT', 'drafting')
      return PROMPTS[n] ?? null
    }) },
  })
  const hindi = { ...bodies.draft_section, language: 'hi' }

  it('puts the language text after the common text and before the task text, and claims once', async () => {
    const s = setup({ deps: languageDeps('LANGUAGE-HI') })
    expect((await run(s, hindi)).status).toBe(200)
    const [call] = vi.mocked(s.deps.callAnthropic).mock.calls[0] ?? []
    expect(call?.system).toBe('COMMON\n\nGROUNDS\n\nLANGUAGE-HI')
    expect(s.ledger.claim).toHaveBeenCalledTimes(1)
    // The user text is the data of the request and nothing more: the language never reaches it.
    expect(call?.user).not.toContain('LANGUAGE-HI')
  })

  it('asks a revision and a document type draft in Hindi the same way', async () => {
    const revised = setup({ deps: languageDeps('LANGUAGE-HI') })
    await run(revised, { ...bodies.revise_section, language: 'hi' })
    const [revisionCall] = vi.mocked(revised.deps.callAnthropic).mock.calls[0] ?? []
    expect(revisionCall?.system).toBe('COMMON\n\nREVISE\n\nLANGUAGE-HI')

    const typed = setup({ deps: languageDeps('LANGUAGE-HI') })
    await run(typed, { ...hindi, docType: 'notice_tpa_106', sectionId: 'notice_subject' })
    const [docCall] = vi.mocked(typed.deps.callAnthropic).mock.calls[0] ?? []
    expect(docCall?.system).toBe('COMMON\n\nDOC-SUBJECT\n\nLANGUAGE-HI')
  })

  it('reads no language record for an English draft and builds the system text exactly as before', async () => {
    const s = setup({ deps: languageDeps('LANGUAGE-HI') })
    await run(s, bodies.draft_section)
    const [call] = vi.mocked(s.deps.callAnthropic).mock.calls[0] ?? []
    expect(call?.system).toBe('COMMON\n\nGROUNDS')
    const asked = vi.mocked(s.deps.prompts.get).mock.calls.map(([name]) => name)
    expect(asked).not.toContain('system.language.hi')
  })

  it('refuses any language but the exact hi before reading a prompt or claiming a draft', async () => {
    for (const language of ['en', 'HI', 'hi-IN', 'hindi', true, 1, null]) {
      const s = setup({ deps: languageDeps('LANGUAGE-HI') })
      const r = await run(s, { ...bodies.draft_section, language })
      expect(r.status).toBe(400)
      expect(r.json.error?.code).toBe('bad_request')
      expect(s.deps.prompts.get).not.toHaveBeenCalled()
      noSpend(s)
    }
    // A task that asks for no language refuses the field rather than passing it on.
    const other = setup({ deps: languageDeps('LANGUAGE-HI') })
    expect((await run(other, { ...bodies.extract, language: 'hi' })).status).toBe(400)
    noSpend(other)
  })

  it('a missing language record is answered like any other missing prompt, before any claim of spend', async () => {
    const s = setup({ deps: languageDeps(null) })
    const r = await run(s, hindi)
    expect(r.status).toBe(503)
    expect(r.json.error?.code).toBe('not_configured')
    noSpend(s)
  })

  it('counts the added language text in the size bound of the call', async () => {
    const tight = { ...config, maxInputTokens: { ...config.maxInputTokens, 'model-l': 2000, 'model-d': 2000 } }
    // The same request without a language fits the same ceiling: only the added text crosses it.
    const plain = setup({ deps: { config: tight, ...languageDeps('L'.repeat(4000)) } })
    expect((await run(plain, bodies.draft_section)).status).toBe(200)
    const s = setup({ deps: { config: tight, ...languageDeps('L'.repeat(4000)) } })
    const r = await run(s, hindi)
    expect(r.status).toBe(413)
    expect(r.json.error?.code).toBe('payload_too_large')
    noSpend(s)
  })
})

// The plain words a paper's title prints for its two sides travel as an optional object on matter.paperSides, which
// only the app fills. The relay accepts and serializes it, refuses a damaged one before any prompt or claim, and still
// accepts a request without it because older open tabs send none.
describe('handleModel: the paperSides object on the request matter', () => {
  const SIDES = { petitioner: 'Appellant', respondent: 'Respondent' }
  const OLD_SIDES = { petitioner: { one: 'Appellant', many: 'Appellants' },
    respondent: { one: 'Respondent', many: 'Respondents' } }
  const withSides = (sides: unknown = SIDES) => ({ ...bodies.draft_section, matter: { ...matter, paperSides: sides } })

  it('accepts the field, puts it in the model user message and claims once, on a draft and a revision', async () => {
    for (const body of [withSides(), { ...withSides(), task: 'revise_section', current: { sectionId: 'grounds', paragraphs: [] }, instruction: INPUT }]) {
      const s = setup()
      const r = await run(s, body)
      expect(r.status).toBe(200)
      expect(s.ledger.claim).toHaveBeenCalledTimes(1)
      const [call] = vi.mocked(s.deps.callAnthropic).mock.calls[0] ?? []
      const user = JSON.parse(call?.user ?? '{}') as { matter?: { paperSides?: unknown } }
      expect(user.matter?.paperSides).toEqual(SIDES)
      expect(call?.system).not.toContain('Appellant')
    }
  })

  it('still accepts the old { one, many } shape sent by the app version live now', async () => {
    const s = setup()
    expect((await run(s, withSides(OLD_SIDES))).status).toBe(200)
    const [call] = vi.mocked(s.deps.callAnthropic).mock.calls[0] ?? []
    const user = JSON.parse(call?.user ?? '{}') as { matter?: { paperSides?: unknown } }
    expect(user.matter?.paperSides).toEqual(OLD_SIDES)
  })

  it('still accepts a request without it, as an older open tab sends none', async () => {
    const s = setup()
    expect((await run(s)).status).toBe(200)
    const [call] = vi.mocked(s.deps.callAnthropic).mock.calls[0] ?? []
    expect(call?.user).not.toContain('paperSides')
  })

  it('counts the field in the request size bound of the call', async () => {
    const plain = setup()
    await run(plain, bodies.draft_section)
    const withField = setup()
    await run(withField, withSides())
    const boundOf = (s: ReturnType<typeof setup>): number =>
      (vi.mocked(s.deps.estimate).mock.calls[0]?.[0] as { maxInputTokens: number }).maxInputTokens
    expect(boundOf(withField)).toBeGreaterThan(boundOf(plain))
  })

  it('refuses a damaged field as a bad request before reading a prompt or claiming a draft', async () => {
    const bad: unknown[] = [
      null, 'Appellant', [], {},
      { petitioner: { one: 'Appellant', many: 'Appellants' } },
      { petitioner: { one: 'Appellant', many: 'Appellants' }, respondent: { one: 'Respondent', many: 'Respondents' }, extra: 'x' },
      { petitioner: { one: 'Appellant', many: 'Appellants' }, respondent: { one: 'Respondent', many: 'Respondents', extra: 'x' } },
      { petitioner: { one: 'Appellant' }, respondent: { one: 'Respondent', many: 'Respondents' } },
      { petitioner: { one: 'Appellant', many: 'Appellants' }, respondent: { one: 'Respondent', many: 'Respondents', singular: 'Respondent' } },
      { petitioner: { one: '', many: 'Appellants' }, respondent: { one: 'Respondent', many: 'Respondents' } },
      { petitioner: { one: ' Appellant', many: 'Appellants' }, respondent: { one: 'Respondent', many: 'Respondents' } },
      { petitioner: { one: 'Appellant(s)', many: 'Appellants' }, respondent: { one: 'Respondent', many: 'Respondents' } },
      { petitioner: { one: 'Appel\nlant', many: 'Appellants' }, respondent: { one: 'Respondent', many: 'Respondents' } },
      { petitioner: { one: 'A'.repeat(65), many: 'Appellants' }, respondent: { one: 'Respondent', many: 'Respondents' } },
      { petitioner: { one: 7, many: 'Appellants' }, respondent: { one: 'Respondent', many: 'Respondents' } },
      { petitioner: { one: ['Appellant'], many: 'Appellants' }, respondent: { one: 'Respondent', many: 'Respondents' } },
      { petitioner: 'Appellant', respondent: { one: 'Respondent', many: 'Respondents' } },
      { petitioner: '', respondent: 'Respondent' },
      { petitioner: ' Appellant', respondent: 'Respondent' },
      { petitioner: 'Appellant(s)', respondent: 'Respondent' },
      { petitioner: 'Appellant', respondent: 'Respondent', extra: 'x' },
      { petitioner: 'Appellant', respondent: 7 },
    ]
    for (const sides of bad) {
      const s = setup()
      const r = await run(s, withSides(sides))
      expect(r.status, JSON.stringify(sides)).toBe(400)
      expect(r.json.error?.code).toBe('bad_request')
      expect(s.deps.prompts.get).not.toHaveBeenCalled()
      noSpend(s)
    }
  })
})

describe('A2: a schema_enforcement_failed answer on /v1/model', () => {
  it('one call sent, none repeated, settled as failed, the browser gets today\'s upstream_error', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const answer = JSON.stringify({ type: 'message', role: 'assistant', model: 'model-answered-z',
        content: [{ type: 'text', text: JSON.stringify({ paragraphs: [{ text: 'P-ANSWER-LEAK' }] }) }],
        stop_reason: 'schema_enforcement_failed', usage: { input_tokens: 100, output_tokens: 20 } })
      const fetchImpl = vi.fn(async () => new Response(answer, { status: 200 })) as unknown as typeof fetch
      const s = setup({ deps: { callAnthropic: realCallAnthropic, fetchImpl } })
      const r = await run(s)
      expect(fetchImpl).toHaveBeenCalledTimes(1)
      expect(s.ledger.settle).toHaveBeenCalledTimes(1)
      expect(s.ledger.settle).toHaveBeenCalledWith(expect.objectContaining({ id: 'res-1' }), 1234, 'failed', { fn: 'section.grounds', model: 'model-d', answeredModel: 'model-answered-z' })
      expect(s.ledger.release).not.toHaveBeenCalled()
      expect(r.status).toBe(502)
      expect(r.json.error?.code).toBe('upstream_error')
      const shown = JSON.stringify(r.json)
      expect(shown).not.toContain('P-ANSWER-LEAK')
      expect(shown).not.toContain('model-answered-z')
      const logged = spy.mock.calls.map((args) => String(args[0])).join('\n')
      expect(logged).not.toContain('model-answered-z')
    } finally {
      spy.mockRestore()
    }
  })
})
