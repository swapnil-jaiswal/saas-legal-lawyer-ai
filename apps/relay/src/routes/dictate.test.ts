// Tests for POST /v1/dictate. Made-up bytes only: nothing here calls Cloudflare or any network.
import { describe, expect, it, vi } from 'vitest'
import { DICTATION_MAX_MS, DICTATION_MIN_MS } from '@arzi/core/apiDictation'
import type { DictationClaim, DictationConfig, DictationLanguage, DictationLimits } from '@arzi/core/apiDictation'
import type { Limits, UsageRecord } from '@arzi/core/types'
import type { Env } from '../env'
import type { AuthorizeResult, DictationRouteDeps, SpeechOutcome, SpeechRequest } from '../signatures'
import type { DictationLedgerWithSettle } from '../ledgerDictation'
import { buildMp4, buildOgg, buildWebm } from '../dictationTestAudio'
import { handleDictate as impl } from './dictate'

const handleDictate = impl

const b64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64')
const WEBM = b64(buildWebm({ durationMs: 1_000, defaultDurationMs: 20 }))
const OGG = b64(buildOgg({ durationMs: 1_000 }))
const MP4 = b64(buildMp4({ durationMs: 1_000 }))
const AUDIO = WEBM
const LEAK = 'UPSTREAM-' + 'LEAK-Zorvan'
const MODEL = 'model-test'
const ACCOUNT = 'sub-test-1'
const DAY = '2030-01-15'
const NOW = new Date('2030-01-15T12:00:00Z')

const CONFIG: DictationConfig = {
  enabled: true,
  model: MODEL,
  maxChunkMs: 30_000,
  maxAudioBase64Chars: 4_000,
  allowedMime: ['audio/webm', 'audio/mp4', 'audio/ogg'],
  timeoutMs: 5_000,
}
const LIMITS: DictationLimits = { secondsPerDayPerAccount: 100, secondsPerDayTotal: 500 }
const usageLimits: Limits = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 0,
  ikSpendCapMicroUsdTotal: 0,
}
const env = {
  ARZI_KV: {}, USAGE_LEDGER: {}, GOOGLE_CLIENT_ID: 'client-1', ALLOWED_ORIGINS: 'https://app.example',
  LIMITS_JSON: JSON.stringify(usageLimits), RELEASE_VERSION: 'test',
} as unknown as Env

const record = (): UsageRecord => ({ month: '2030-01', draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 0 })

function setup(o: {
  claim?: DictationClaim | Error
  speech?: SpeechOutcome | Error
  auth?: AuthorizeResult
  dispatch?: boolean
  deps?: Partial<DictationRouteDeps>
} = {}) {
  const claimDictation = vi.fn(async (
    _account: string, _day: string, _seconds: number, _limits: DictationLimits,
  ): Promise<DictationClaim> => {
    if (o.claim instanceof Error) throw o.claim
    return o.claim ?? { ok: true, claimId: 'claim-1', secondsLeft: 77 }
  })
  const dispatchDictation = vi.fn(async (
    _account: string, _day: string, _claimId: string, _pieceId?: string,
  ): Promise<boolean> => o.dispatch ?? true)
  const releaseDictation = vi.fn(async (
    _account: string, _day: string, _claimId: string, _pieceId?: string,
  ): Promise<void> => undefined)
  const settleDictation = vi.fn(async (
    _account: string, _day: string, _claimId: string, _pieceId?: string, _textLength?: number | null,
  ): Promise<void> => undefined)
  const dictationLeft = vi.fn(async (
    _account: string, _day: string, _limits: DictationLimits,
  ): Promise<number> => 50)
  const markDictationRefund = vi.fn(async (
    _account: string, _day: string, _claimId: string, _pieceId?: string,
  ): Promise<void> => undefined)
  const dictationLedger: DictationLedgerWithSettle = {
    claimDictation, dispatchDictation, releaseDictation, settleDictation, dictationLeft, markDictationRefund,
  }
  const callSpeech = vi.fn(async (
    _ai: unknown, _request: SpeechRequest,
  ): Promise<SpeechOutcome> => {
    if (o.speech instanceof Error) throw o.speech
    return o.speech ?? { ok: true, text: 'made-up words' }
  })
  const promptFor = vi.fn((language: DictationLanguage): string => 'PROMPT-' + language)
  const authorize = vi.fn(async (..._args: Parameters<DictationRouteDeps['authorize']>): Promise<AuthorizeResult> => o.auth ?? {
    ok: true, email: 'advocate@example.com', account: ACCOUNT, month: '2030-01', record: record(),
    limits: usageLimits, countsNew: false, reservation: null,
  })
  const ai = { run: vi.fn(async () => ({ text: 'unused' })) }
  const deps: DictationRouteDeps = {
    verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) }, ledger: null,
    now: () => NOW, authorize, waitUntil: vi.fn(),
    respond: vi.fn((status: number, body: unknown) => new Response(JSON.stringify(body), { status })),
    ai, config: CONFIG, limits: LIMITS, dictationLedger, callSpeech, promptFor,
    ...o.deps,
  }
  return { deps, ai, authorize, claimDictation, dispatchDictation, releaseDictation, settleDictation, markDictationRefund, callSpeech, promptFor }
}

const bodyOf = (patch: Record<string, unknown> = {}): string =>
  JSON.stringify({ audio: AUDIO, mime: 'audio/webm', language: 'en', durationMs: 1_200, ...patch })

const req = (body: string | undefined = bodyOf(), o: { method?: string; headers?: Record<string, string> } = {}): Request =>
  new Request('https://relay.example/v1/dictate', {
    method: o.method ?? 'POST',
    headers: { authorization: 'Bearer test-token', 'content-type': 'application/json', ...o.headers },
    ...(body === undefined ? {} : { body }),
  })

async function run(s: ReturnType<typeof setup>, body?: string | undefined, o?: { method?: string; headers?: Record<string, string> }) {
  const res = await handleDictate(req(body, o), env, s.deps)
  const text = await res.text()
  expect(text).not.toContain(LEAK)
  expect(text).not.toContain(AUDIO)
  return { status: res.status, text, json: JSON.parse(text) as Record<string, unknown> & { error?: { code: string; message: string } } }
}

const nothingSpent = (s: ReturnType<typeof setup>) => {
  expect(s.claimDictation).not.toHaveBeenCalled()
  expect(s.callSpeech).not.toHaveBeenCalled()
}

describe('handleDictate: refusals before any claim or call', () => {
  it('GET is 405', async () => {
    const s = setup()
    const res = await handleDictate(new Request('https://relay.example/v1/dictate', {
      method: 'GET', headers: { authorization: 'Bearer test-token' },
    }), env, s.deps)
    expect(res.status).toBe(405)
    nothingSpent(s)
  })

  it.each([
    ['binding', { ai: null }], ['config', { config: null }], ['limits', { limits: null }],
    ['disabled config', { config: { ...CONFIG, enabled: false } }],
  ] as [string, Partial<DictationRouteDeps>][])('missing %s is 503 not_configured before the body', async (_name, deps) => {
    const s = setup({ deps })
    const r = await run(s, 'not even json')
    expect(r.status).toBe(503)
    expect(r.json.error?.code).toBe('not_configured')
    nothingSpent(s)
  })

  it('refuses an oversized Content-Length before reading or parsing the body', async () => {
    const s = setup()
    const r = await run(s, bodyOf(), { headers: { 'content-length': String(CONFIG.maxAudioBase64Chars + 5_000) } })
    expect(r.status).toBe(413)
    expect(r.json.error?.code).toBe('payload_too_large')
    nothingSpent(s)
  })

  it('refuses an oversized body without a Content-Length before parsing', async () => {
    const s = setup()
    const r = await run(s, ' '.repeat(CONFIG.maxAudioBase64Chars + 2_000))
    expect(r.status).toBe(413)
    expect(r.json.error?.code).toBe('payload_too_large')
    nothingSpent(s)
  })

  it.each([
    ['not JSON', '{'],
    ['an array', '[]'],
    ['a missing field', JSON.stringify({ audio: AUDIO, mime: 'audio/webm', language: 'en' })],
    ['an extra field', bodyOf({ extra: true })],
    ['empty audio', bodyOf({ audio: '' })],
    ['non-string audio', bodyOf({ audio: 42 })],
    ['a foreign mime', bodyOf({ mime: 'text/plain' })],
    ['a foreign language', bodyOf({ language: 'fr' })],
    ['a numeric language', bodyOf({ language: 1 })],
    ['duration below the minimum', bodyOf({ durationMs: DICTATION_MIN_MS - 1 })],
    ['duration above the maximum', bodyOf({ durationMs: DICTATION_MAX_MS + 1 })],
    ['a fractional duration', bodyOf({ durationMs: 1_000.5 })],
    ['a string duration', bodyOf({ durationMs: '1000' })],
  ])('%s is 400 bad_request before sign-in', async (_name, text) => {
    const s = setup()
    const r = await run(s, text)
    expect(r.status).toBe(400)
    expect(r.json.error?.code).toBe('bad_request')
    nothingSpent(s)
  })

  it('audio longer than the configured cap is 413 payload_too_large before sign-in', async () => {
    const s = setup()
    const r = await run(s, bodyOf({ audio: 'A'.repeat(CONFIG.maxAudioBase64Chars + 1) }))
    expect(r.status).toBe(413)
    expect(r.json.error?.code).toBe('payload_too_large')
    nothingSpent(s)
  })

  it('refuses sound over the 562,048-byte cap (35 s at 128 kbit/s plus 2 KB overhead) with 413', async () => {
    // 16 bytes per ms of the 35 s maximum plus 2,048 bytes overhead = 562,048 bytes; 749,404 base64 chars
    // describe 562,053 bytes, more than that.
    const s = setup({ deps: { config: { ...CONFIG, maxAudioBase64Chars: 2_000_000 } } })
    const r = await run(s, bodyOf({ audio: 'A'.repeat(749_404), durationMs: 500 }))
    expect(r.status).toBe(413)
    expect(r.json.error?.code).toBe('payload_too_large')
    nothingSpent(s)
  })

  it('refuses 750,000 bytes stated as 500 ms with 413, before sign-in', async () => {
    const s = setup({ deps: { config: { ...CONFIG, maxAudioBase64Chars: 1_500_000, maxChunkMs: 35_000 } } })
    const r = await run(s, bodyOf({ audio: 'A'.repeat(1_000_000), durationMs: 500 }))
    expect(r.status).toBe(413)
    expect(r.json.error?.code).toBe('payload_too_large')
    nothingSpent(s)
  })

  it('gives up on a chunked body with no Content-Length as soon as it is too large', async () => {
    const s = setup({ deps: { config: { ...CONFIG, maxAudioBase64Chars: 1_024 } } })
    let pulled = 0
    const chunk = new Uint8Array(1_000).fill(0x41)
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (pulled >= 300_000) {
          controller.close()
          return
        }
        pulled += chunk.byteLength
        controller.enqueue(chunk)
      },
    })
    const request = new Request('https://relay.example/v1/dictate', {
      method: 'POST',
      headers: { authorization: 'Bearer test-token', 'content-type': 'application/json' },
      body: stream,
      // Node needs this for a stream body; it asks the server to close after the answer.
      duplex: 'half',
    } as RequestInit)
    const res = await handleDictate(request, env, s.deps)
    expect(res.status).toBe(413)
    expect(pulled).toBeGreaterThan(0)
    expect(pulled).toBeLessThan(300_000)
    nothingSpent(s)
  })

  it('answers a too-large chunked body without waiting for a cancel that never ends', async () => {
    const s = setup({ deps: { config: { ...CONFIG, maxAudioBase64Chars: 1_024 } } })
    let pulled = 0
    const chunk = new Uint8Array(1_000).fill(0x41)
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += chunk.byteLength
        controller.enqueue(chunk)
      },
      cancel() {
        return new Promise<void>(() => undefined)
      },
    })
    const request = new Request('https://relay.example/v1/dictate', {
      method: 'POST',
      headers: { authorization: 'Bearer test-token', 'content-type': 'application/json' },
      body: stream,
      duplex: 'half',
    } as RequestInit)
    const answer = await Promise.race([
      handleDictate(request, env, s.deps),
      new Promise<'held'>((resolve) => {
        setTimeout(() => resolve('held'), 100)
      }),
    ])
    expect(answer).not.toBe('held')
    expect(answer instanceof Response && answer.status).toBe(413)
    expect(pulled).toBeLessThan(30_000)
    nothingSpent(s)
  })

  it('accepts a full maximum-length audio/mp4 piece at 128 kbit/s within the body byte cap', async () => {
    const durationMs = 34_990
    const base = buildMp4({ durationMs })
    const targetBytes = 16 * durationMs + 2048
    const bytes = buildMp4({ durationMs, paddingBytes: targetBytes - base.length - 8 })
    expect(bytes.length).toBe(targetBytes)
    const s = setup({ deps: { config: { ...CONFIG, maxAudioBase64Chars: 1_500_000, maxChunkMs: 35_000 } } })
    const r = await run(s, bodyOf({
      audio: Buffer.from(bytes).toString('base64'), mime: 'audio/mp4', durationMs,
    }))
    expect(r.status).toBe(200)
    expect(s.callSpeech).toHaveBeenCalledTimes(1)
  })

  it('accepts a browser mime with a codec parameter by comparing the base type in small letters', async () => {
    const s = setup({
      deps: { config: { ...CONFIG, allowedMime: ['audio/webm', 'audio/mp4', 'audio/wav', 'audio/ogg'] } },
    })
    const r = await run(s, bodyOf({ mime: 'audio/webm;codecs=opus' }))
    expect(r.status).toBe(200)
    expect(s.callSpeech).toHaveBeenCalledTimes(1)

    const s2 = setup({
      deps: { config: { ...CONFIG, allowedMime: ['audio/webm', 'audio/mp4', 'audio/wav', 'audio/ogg'] } },
    })
    const r2 = await run(s2, bodyOf({ audio: OGG, mime: ' AUDIO/OGG ; codecs=opus ' }))
    expect(r2.status).toBe(200)
  })

  it('signs in and checks approval before any byte is decoded or measured', async () => {
    const refusal = new Response('{"error":{"code":"not_allowed","message":"no"}}', { status: 403 })
    const s = setup({ auth: { ok: false, response: refusal } })
    const unmeasurable = bodyOf({ audio: Buffer.from('made-up-bytes').toString('base64') })
    expect(await handleDictate(req(unmeasurable), env, s.deps)).toBe(refusal)
    expect(s.authorize).toHaveBeenCalledTimes(1)
    expect(s.claimDictation).not.toHaveBeenCalled()
    expect(s.callSpeech).not.toHaveBeenCalled()
  })

  const signedInOnly = (s: ReturnType<typeof setup>) => {
    expect(s.authorize).toHaveBeenCalledTimes(1)
    expect(s.claimDictation).not.toHaveBeenCalled()
    expect(s.callSpeech).not.toHaveBeenCalled()
  }

  it('refuses bytes that cannot be measured with the fixed bad request answer after sign-in', async () => {
    const s = setup()
    const r = await run(s, bodyOf({ audio: Buffer.from('made-up-bytes').toString('base64') }))
    expect(r.status).toBe(400)
    expect(r.json.error?.code).toBe('bad_request')
    expect(r.json.error?.message).toBe('The request is missing a valid field.')
    signedInOnly(s)
  })

  it('refuses a container that does not match the stated mime after sign-in', async () => {
    const s = setup()
    const r = await run(s, bodyOf({ mime: 'audio/ogg' })) // WEBM bytes under an Ogg label
    expect(r.status).toBe(400)
    expect(r.json.error?.code).toBe('bad_request')
    signedInOnly(s)
  })

  it('refuses a format our recorder never sends, even when the config lists it', async () => {
    const s = setup({ deps: { config: { ...CONFIG, allowedMime: ['audio/webm', 'audio/wav'] } } })
    const r = await run(s, bodyOf({ mime: 'audio/wav' }))
    expect(r.status).toBe(400)
    expect(r.json.error?.code).toBe('bad_request')
    signedInOnly(s)
  })

  it('refuses a 235-second Ogg Opus file below the byte cap after sign-in', async () => {
    const s = setup({
      deps: { config: { ...CONFIG, maxAudioBase64Chars: 1_500_000, maxChunkMs: 35_000 } },
    })
    const longOgg = b64(buildOgg({ durationMs: 235_000 }))
    const r = await run(s, bodyOf({ audio: longOgg, mime: 'audio/ogg', durationMs: 35_000 }))
    expect(r.status).toBe(400)
    expect(r.json.error?.code).toBe('bad_request')
    signedInOnly(s)
  })

  it('refuses forged Ogg granules that understate the packets', async () => {
    const s = setup({ deps: { config: { ...CONFIG, maxAudioBase64Chars: 1_500_000, maxChunkMs: 35_000 } } })
    const forged = b64(buildOgg({ durationMs: 235_000, forgeGranuleMs: 1_000 }))
    const r = await run(s, bodyOf({ audio: forged, mime: 'audio/ogg', durationMs: 500 }))
    expect(r.status).toBe(400)
    expect(r.json.error?.code).toBe('bad_request')
    signedInOnly(s)
  })

  it('charges the packets when a header understates them', async () => {
    const s = setup({ deps: { config: { ...CONFIG, maxAudioBase64Chars: 1_500_000, maxChunkMs: 35_000 } } })
    const forged = b64(buildOgg({ durationMs: 20_000, forgeGranuleMs: 1_000 }))
    const r = await run(s, bodyOf({ audio: forged, mime: 'audio/ogg', durationMs: 500 }))
    expect(r.status).toBe(200)
    expect(s.claimDictation).toHaveBeenCalledWith(ACCOUNT, DAY, 20, LIMITS)
  })

  it('refuses sound longer than maxChunkMs even when the caller states half a second', async () => {
    const s = setup({ deps: { config: { ...CONFIG, maxAudioBase64Chars: 1_500_000 } } })
    const longWebm = b64(buildWebm({ durationMs: 31_000, defaultDurationMs: 20 }))
    const r = await run(s, bodyOf({ audio: longWebm, durationMs: 500 }))
    expect(r.status).toBe(400)
    expect(r.json.error?.code).toBe('bad_request')
    signedInOnly(s)
  })

  it('signs in without a need and returns its refusal unchanged', async () => {
    const refusal = new Response('{"error":{"code":"not_allowed","message":"no"}}', { status: 403 })
    const s = setup({ auth: { ok: false, response: refusal } })
    expect(await handleDictate(req(), env, s.deps)).toBe(refusal)
    expect(s.authorize.mock.calls[0]?.[3]).toBeUndefined()
    expect(s.claimDictation).not.toHaveBeenCalled()
    expect(s.callSpeech).not.toHaveBeenCalled()
  })

  it('a refusing claim is 429 dictation_paused with fixed words and no model call', async () => {
    const s = setup({ claim: { ok: false, secondsLeft: 0 } })
    const r = await run(s)
    expect(r.status).toBe(429)
    expect(r.json.error?.code).toBe('dictation_paused')
    expect(r.json.error?.message).toBe("Today's dictation time is used up. It starts again tomorrow.")
    expect(s.callSpeech).not.toHaveBeenCalled()
    expect(s.releaseDictation).not.toHaveBeenCalled()
  })

  it('a rejected claim is 503 upstream_unavailable with no model call', async () => {
    const s = setup({ claim: new Error('down') })
    const r = await run(s)
    expect(r.status).toBe(503)
    expect(r.json.error?.code).toBe('upstream_unavailable')
    expect(s.callSpeech).not.toHaveBeenCalled()
  })

  it('a missing dictation ledger is 503 upstream_unavailable with no model call', async () => {
    const s = setup({ deps: { dictationLedger: null } })
    const r = await run(s)
    expect(r.status).toBe(503)
    expect(r.json.error?.code).toBe('upstream_unavailable')
    expect(s.callSpeech).not.toHaveBeenCalled()
  })
})

describe('handleDictate: claim, call and answer', () => {
  it('claims ceil(durationMs/1000) seconds for the account and UTC day, calls speech once and answers only text and seconds left', async () => {
    const s = setup()
    const r = await run(s)
    expect(r.status).toBe(200)
    expect(s.claimDictation).toHaveBeenCalledTimes(1)
    expect(s.claimDictation).toHaveBeenCalledWith(ACCOUNT, DAY, 2, LIMITS)
    expect(s.callSpeech).toHaveBeenCalledTimes(1)
    expect(s.callSpeech).toHaveBeenCalledWith(s.ai, {
      model: MODEL, audio: AUDIO, language: 'en', initialPrompt: 'PROMPT-en', timeoutMs: CONFIG.timeoutMs,
    })
    expect(r.json).toEqual({ text: 'made-up words', secondsLeftToday: 77 })
    expect(s.settleDictation).toHaveBeenCalledTimes(1)
    expect(s.settleDictation).toHaveBeenCalledWith(ACCOUNT, DAY, 'claim-1', undefined, 'made-up words'.length)
    expect(s.releaseDictation).not.toHaveBeenCalled()
  })

  it('claims the larger of the stated time and the real length measured from the bytes', async () => {
    // Measured 2.5 s (Ogg granule) against 500 ms stated: 3 seconds claimed.
    const s = setup({ deps: { config: { ...CONFIG, maxAudioBase64Chars: 1_500_000, maxChunkMs: 35_000 } } })
    const measuredLonger = await run(s, bodyOf({ audio: b64(buildOgg({ durationMs: 2_500 })), mime: 'audio/ogg', durationMs: 500 }))
    expect(measuredLonger.status).toBe(200)
    expect(s.claimDictation).toHaveBeenCalledWith(ACCOUNT, DAY, 3, LIMITS)

    // Stated 5 s against a 1 s MP4: the stated time is the larger, 5 seconds claimed.
    const top = setup({ deps: { config: { ...CONFIG, maxAudioBase64Chars: 1_500_000, maxChunkMs: 35_000 } } })
    const statedLonger = await run(top, bodyOf({ audio: MP4, mime: 'audio/mp4', durationMs: 5_000 }))
    expect(statedLonger.status).toBe(200)
    expect(top.claimDictation).toHaveBeenCalledWith(ACCOUNT, DAY, 5, LIMITS)
  })

  it('keeps the claim by settling it after a failure, never releasing it', async () => {
    const s = setup({ speech: { ok: false, reason: 'failed' } })
    await run(s)
    expect(s.settleDictation).toHaveBeenCalledTimes(1)
    expect(s.settleDictation).toHaveBeenCalledWith(ACCOUNT, DAY, 'claim-1', undefined, null)
    expect(s.releaseDictation).not.toHaveBeenCalled()
  })

  it.each([
    ['en', 'en'], ['hi', 'hi'], ['mix', 'hi'],
  ] as const)('language %s calls the model as %s with its own prompt', async (language, modelLanguage) => {
    const s = setup()
    await run(s, bodyOf({ language }))
    expect(s.promptFor).toHaveBeenCalledWith(language)
    expect(s.callSpeech).toHaveBeenCalledWith(s.ai, expect.objectContaining({
      language: modelLanguage, initialPrompt: 'PROMPT-' + language,
    }))
  })

  it('accepts the two duration edges and rounds the claim up', async () => {
    const low = setup()
    expect((await run(low, bodyOf({ durationMs: DICTATION_MIN_MS }))).status).toBe(200)
    expect(low.claimDictation).toHaveBeenCalledWith(ACCOUNT, DAY, 1, LIMITS)
    const high = setup()
    expect((await run(high, bodyOf({ durationMs: DICTATION_MAX_MS }))).status).toBe(200)
    expect(high.claimDictation).toHaveBeenCalledWith(ACCOUNT, DAY, 30, LIMITS)
  })

  it('clamps the claimed seconds to maxChunkMs', async () => {
    const s = setup({ deps: { config: { ...CONFIG, maxChunkMs: 25_000 } } })
    await run(s, bodyOf({ durationMs: 34_000 }))
    expect(s.claimDictation).toHaveBeenCalledWith(ACCOUNT, DAY, 25, LIMITS)
  })

  it('uses the UTC day, even when local time is already the next day', async () => {
    const s = setup({ deps: { now: () => new Date('2030-01-15T19:30:00Z') } })
    await run(s)
    expect(s.claimDictation).toHaveBeenCalledWith(ACCOUNT, '2030-01-15', 2, LIMITS)
  })

  it('a failed model call keeps the claim, answers 502 upstream_error with fixed words and no upstream detail', async () => {
    const s = setup({ speech: { ok: false, reason: 'failed' } })
    const r = await run(s)
    expect(r.status).toBe(502)
    expect(r.json.error?.code).toBe('upstream_error')
    expect(r.json.error?.message).toBe('The dictation service could not answer this request.')
    expect(s.releaseDictation).not.toHaveBeenCalled()
    expect(s.settleDictation).toHaveBeenCalledTimes(1)
    expect(s.settleDictation).toHaveBeenCalledWith(ACCOUNT, DAY, 'claim-1', undefined, null)
  })

  it('a used-up free allocation gives the claim back and answers 503 dictation_service_busy, retryable, with the true seconds left', async () => {
    const s = setup({ speech: { ok: false, reason: 'allocation_used_up' } })
    const r = await run(s)
    expect(r.status).toBe(503)
    expect(r.json).toEqual({
      error: {
        code: 'dictation_service_busy',
        message: 'The speech service is busy. Try again in a little while.',
        retryable: true,
      },
      secondsLeftToday: 79,
    })
    expect(r.json.error?.code).not.toBe('dictation_paused')
    expect(r.json.error?.message).not.toContain("Today's dictation time")
    expect(s.releaseDictation).toHaveBeenCalledWith(ACCOUNT, DAY, 'claim-1', undefined)
    expect(s.settleDictation).not.toHaveBeenCalled()
    expect(s.markDictationRefund).not.toHaveBeenCalled()
  })

  it('a used-up free allocation with a piece id gives it back and still reports the seconds as they are after the refund', async () => {
    const s = setup({ speech: { ok: false, reason: 'allocation_used_up' } })
    const r = await run(s, bodyOf({ pieceId: 'piece_Busy-1' }))
    expect(r.status).toBe(503)
    expect(r.json.error?.code).toBe('dictation_service_busy')
    expect(r.json.secondsLeftToday).toBe(79)
    expect(s.releaseDictation).toHaveBeenCalledWith(ACCOUNT, DAY, 'claim-1', 'piece_Busy-1')
  })

  it('records a refund_pending marker when both give-back tries fail and reports the seconds as given back', async () => {
    const s = setup({ speech: { ok: false, reason: 'allocation_used_up' } })
    s.releaseDictation.mockRejectedValue(new Error('down'))
    const r = await run(s, bodyOf({ pieceId: 'piece_Busy-2' }))
    expect(r.status).toBe(503)
    expect(r.json.error).toEqual({
      code: 'dictation_service_busy',
      message: 'The speech service is busy. Try again in a little while.',
      retryable: true,
    })
    expect(r.json.secondsLeftToday).toBe(79)
    expect(s.releaseDictation).toHaveBeenCalledTimes(2)
    expect(s.markDictationRefund).toHaveBeenCalledTimes(1)
    expect(s.markDictationRefund).toHaveBeenCalledWith(ACCOUNT, DAY, 'claim-1', 'piece_Busy-2')
    expect(s.settleDictation).not.toHaveBeenCalled()
  })

  it('reports only the seconds still charged and keeps the busy answer when the marker cannot be recorded either', async () => {
    const s = setup({ speech: { ok: false, reason: 'allocation_used_up' } })
    s.releaseDictation.mockRejectedValue(new Error('down'))
    s.markDictationRefund.mockRejectedValueOnce(new Error('still down'))
    const r = await run(s)
    expect(r.status).toBe(503)
    expect(r.json.error?.code).toBe('dictation_service_busy')
    expect((r.json.error as unknown as Record<string, unknown>).retryable).toBe(true)
    expect(r.json.secondsLeftToday).toBe(77)
  })

  it('a call that was never made gives the claim back and answers 502', async () => {
    const s = setup({ speech: { ok: false, reason: 'not_started' } })
    const r = await run(s)
    expect(r.status).toBe(502)
    expect(r.json.error?.code).toBe('upstream_error')
    expect(s.releaseDictation).toHaveBeenCalledWith(ACCOUNT, DAY, 'claim-1', undefined)
    expect(s.deps.waitUntil).toHaveBeenCalledTimes(1)
    expect(s.settleDictation).not.toHaveBeenCalled()
  })

  it('a thrown model call may have reached the service, so it keeps the claim and answers 502', async () => {
    const s = setup({ speech: new Error(LEAK) })
    const r = await run(s)
    expect(r.status).toBe(502)
    expect(r.json.error?.code).toBe('upstream_error')
    expect(r.text).not.toContain(LEAK)
    expect(s.releaseDictation).not.toHaveBeenCalled()
    expect(s.settleDictation).toHaveBeenCalledWith(ACCOUNT, DAY, 'claim-1', undefined, null)
  })

  it('an empty speech text is a good answer, not a failure', async () => {
    const s = setup({ speech: { ok: true, text: '' } })
    const r = await run(s)
    expect(r.status).toBe(200)
    expect(r.json).toEqual({ text: '', secondsLeftToday: 77 })
    expect(s.settleDictation).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['not_started', { ok: false, reason: 'not_started' } as SpeechOutcome, 502, 'upstream_error'],
    ['allocation_used_up', { ok: false, reason: 'allocation_used_up' } as SpeechOutcome, 503, 'dictation_service_busy'],
  ])('retries a failed release once after %s in the same waitUntil work', async (_reason, speech, status, code) => {
    const s = setup({ speech })
    s.releaseDictation.mockRejectedValueOnce(new Error('down'))
    const r = await run(s)
    expect(r.status).toBe(status)
    expect(r.json.error?.code).toBe(code)
    expect(s.releaseDictation).toHaveBeenCalledTimes(2)
    expect(s.releaseDictation).toHaveBeenNthCalledWith(1, ACCOUNT, DAY, 'claim-1', undefined)
    expect(s.releaseDictation).toHaveBeenNthCalledWith(2, ACCOUNT, DAY, 'claim-1', undefined)
    expect(s.settleDictation).not.toHaveBeenCalled()
    expect(s.markDictationRefund).not.toHaveBeenCalled()
  })

  it('retries the release only once, records a refund_pending marker and still answers the failure when both releases reject', async () => {
    const s = setup({ speech: { ok: false, reason: 'not_started' } })
    s.releaseDictation.mockRejectedValue(new Error('down'))
    const r = await run(s)
    expect(r.status).toBe(502)
    expect(r.json.error?.code).toBe('upstream_error')
    expect(s.releaseDictation).toHaveBeenCalledTimes(2)
    expect(s.markDictationRefund).toHaveBeenCalledTimes(1)
    expect(s.markDictationRefund).toHaveBeenCalledWith(ACCOUNT, DAY, 'claim-1', undefined)
    expect(s.settleDictation).not.toHaveBeenCalled()
  })

  it('a rejected release does not hide the failure answer', async () => {
    const s = setup({ speech: { ok: false, reason: 'not_started' } })
    s.releaseDictation.mockRejectedValueOnce(new Error('down'))
    const r = await run(s)
    expect(r.status).toBe(502)
    expect(r.json.error?.code).toBe('upstream_error')
  })
})

describe('handleDictate: sign-in order, dispatch, settlement and piece ids', () => {
  it('signs in and checks approval before reading a single body byte', async () => {
    const refusal = new Response('{"error":{"code":"not_allowed","message":"no"}}', { status: 403 })
    const s = setup({ auth: { ok: false, response: refusal } })
    const request = new Request('https://relay.example/v1/dictate', {
      method: 'POST',
      headers: { authorization: 'Bearer test-token', 'content-type': 'application/json' },
      body: '{"audio":"x"}',
    })
    const getReader = vi.spyOn(request.body as ReadableStream<Uint8Array>, 'getReader')
    const res = await handleDictate(request, env, s.deps)
    expect(res).toBe(refusal)
    expect(s.authorize).toHaveBeenCalledTimes(1)
    expect(getReader).not.toHaveBeenCalled()
  })

  it('does not reveal whether dictation is configured to a caller who is not signed in', async () => {
    const refusal = new Response('{"error":{"code":"unauthenticated","message":"no"}}', { status: 401 })
    const s = setup({ auth: { ok: false, response: refusal }, deps: { config: null } })
    expect(await handleDictate(req(), env, s.deps)).toBe(refusal)
    expect(s.claimDictation).not.toHaveBeenCalled()
  })

  it('marks the claim dispatched before the speech call and calls nothing when dispatch fails', async () => {
    const s = setup()
    s.dispatchDictation.mockRejectedValueOnce(new Error('down'))
    const r = await run(s)
    expect(r.status).toBe(503)
    expect(r.json.error?.code).toBe('upstream_unavailable')
    expect(s.callSpeech).not.toHaveBeenCalled()
    expect(s.releaseDictation).toHaveBeenCalledWith(ACCOUNT, DAY, 'claim-1', undefined)
  })

  it('calls no speech service and answers retryable upstream_unavailable when dispatch did not find the claim', async () => {
    const s = setup({ dispatch: false })
    const r = await run(s)
    expect(r.status).toBe(503)
    expect(r.json).toEqual({
      error: {
        code: 'upstream_unavailable',
        message: 'A service the relay needs could not be reached.',
        retryable: true,
      },
    })
    expect(s.dispatchDictation).toHaveBeenCalledTimes(1)
    expect(s.callSpeech).not.toHaveBeenCalled()
    expect(s.settleDictation).not.toHaveBeenCalled()
    expect(s.releaseDictation).not.toHaveBeenCalled()
  })

  it('runs dispatch, speech and settle as one promise passed to waitUntil and awaited', async () => {
    const s = setup()
    let releaseSettle!: () => void
    const settleGate = new Promise<void>((resolve) => { releaseSettle = resolve })
    s.settleDictation.mockImplementationOnce(async () => { await settleGate })
    let resolved = false
    const pending = handleDictate(req(), env, s.deps).then((res) => {
      resolved = true
      return res
    })
    for (let i = 0; i < 100 && s.settleDictation.mock.calls.length === 0; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 2))
    }
    expect(s.settleDictation).toHaveBeenCalledTimes(1)
    expect(s.deps.waitUntil).toHaveBeenCalledTimes(1)
    const passed = (s.deps.waitUntil as unknown as { mock: { calls: unknown[][] } }).mock.calls[0]?.[0]
    expect(passed).toBeInstanceOf(Promise)
    expect(resolved).toBe(false)
    releaseSettle()
    const res = await pending
    expect(res.status).toBe(200)
  })

  it('still answers the text when settlement rejects: the claim was dispatched and stays counted', async () => {
    const s = setup()
    s.settleDictation.mockRejectedValueOnce(new Error('down'))
    const r = await run(s)
    expect(r.status).toBe(200)
    expect(r.json.text).toBe('made-up words')
    expect(s.dispatchDictation).toHaveBeenCalledTimes(1)
  })

  it('accepts a piece id, passes it through and refuses a repeat as already charged without a call', async () => {
    const ok = setup()
    const okRes = await run(ok, bodyOf({ pieceId: 'piece_Abc-123' }))
    expect(okRes.status).toBe(200)
    expect(ok.claimDictation).toHaveBeenCalledWith(ACCOUNT, DAY, 2, LIMITS, 'piece_Abc-123')
    expect(ok.dispatchDictation).toHaveBeenCalledWith(ACCOUNT, DAY, 'claim-1', 'piece_Abc-123')
    expect(ok.settleDictation).toHaveBeenCalledWith(ACCOUNT, DAY, 'claim-1', 'piece_Abc-123', 'made-up words'.length)

    const repeat = setup({
      claim: { ok: false, secondsLeft: 40, refused: 'piece_charged', pieceState: 'settled' } as unknown as DictationClaim,
    })
    const r = await run(repeat, bodyOf({ pieceId: 'piece_Abc-123' }))
    expect(r.status).toBe(409)
    expect(r.json.error?.code).toBe('dictation_piece_charged')
    expect(r.json.error?.message).toContain('charged')
    expect(r.json.secondsLeftToday).toBe(40)
    expect(repeat.callSpeech).not.toHaveBeenCalled()
    expect(repeat.settleDictation).not.toHaveBeenCalled()
  })

  it('answers a repeat of a failed piece as 409 dictation_piece_failed, retryable, with the seconds unchanged', async () => {
    // Decision (dictation retry): a settled piece with no text means the speech call failed and made nothing;
    // the repeat is refused as retryable so the client sends it again as a new piece, and no seconds move.
    const failed = setup({
      claim: { ok: false, secondsLeft: 40, refused: 'piece_failed', pieceState: 'settled' } as unknown as DictationClaim,
    })
    const r = await run(failed, bodyOf({ pieceId: 'piece_Abc-123' }))
    expect(r.status).toBe(409)
    expect(r.json).toEqual({
      error: {
        code: 'dictation_piece_failed',
        message: 'The speech service failed on this piece and no text was made. Try again to send it as a new piece.',
        retryable: true,
      },
      secondsLeftToday: 40,
    })
    expect(failed.callSpeech).not.toHaveBeenCalled()
    expect(failed.dispatchDictation).not.toHaveBeenCalled()
    expect(failed.settleDictation).not.toHaveBeenCalled()
  })

  it('answers a live piece reservation as in progress, retryable, without a call or a second charge', async () => {
    const pending = setup({
      claim: { ok: false, secondsLeft: 40, refused: 'piece_pending', pieceState: 'reserved' } as unknown as DictationClaim,
    })
    const r = await run(pending, bodyOf({ pieceId: 'piece_Abc-123' }))
    expect(r.status).toBe(503)
    expect(r.json).toEqual({
      error: {
        code: 'dictation_service_busy',
        message: 'This piece is still being processed. Try again in a little while.',
        retryable: true,
      },
      secondsLeftToday: 40,
    })
    expect(pending.callSpeech).not.toHaveBeenCalled()
    expect(pending.dispatchDictation).not.toHaveBeenCalled()
    expect(pending.settleDictation).not.toHaveBeenCalled()
  })

  it.each(['', 'has space', 'a:b', 'x'.repeat(65), 7])('refuses a malformed piece id (%s)', async (pieceId) => {
    const s = setup()
    const r = await run(s, bodyOf({ pieceId }))
    expect(r.status).toBe(400)
    expect(r.json.error?.code).toBe('bad_request')
    expect(s.claimDictation).not.toHaveBeenCalled()
  })

  it('a piece longer than what is left gets a distinct refusal with the seconds left', async () => {
    const s = setup({ claim: { ok: false, secondsLeft: 4 } })
    const r = await run(s)
    expect(r.status).toBe(429)
    expect(r.json.error?.code).toBe('dictation_too_long')
    expect(r.json.error?.message).toBe('This piece is longer than the dictation time left today.')
    expect(r.json.secondsLeftToday).toBe(4)
    expect(s.callSpeech).not.toHaveBeenCalled()
  })

  it('a used-up day refusal reports zero seconds left and the paused code', async () => {
    const s = setup({ claim: { ok: false, secondsLeft: 0 } })
    const r = await run(s)
    expect(r.status).toBe(429)
    expect(r.json.error?.code).toBe('dictation_paused')
    expect(r.json.secondsLeftToday).toBe(0)
  })

  it('refuses to proceed when the ledger cannot dispatch or settle', async () => {
    const s = setup()
    const partial = { ...s.deps.dictationLedger } as Record<string, unknown>
    delete partial.dispatchDictation
    const s2 = setup({ deps: { dictationLedger: partial as unknown as DictationLedgerWithSettle } })
    const r = await run(s2)
    expect(r.status).toBe(503)
    expect(r.json.error?.code).toBe('upstream_unavailable')
    expect(s2.claimDictation).not.toHaveBeenCalled()
    expect(s2.callSpeech).not.toHaveBeenCalled()
  })
})
