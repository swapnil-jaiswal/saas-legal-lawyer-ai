// Wiring tests for POST /v1/dictate and the dictation block of GET /v1/me. Fakes only; no network.
import { describe, expect, it, vi } from 'vitest'
import type { DictationClaim, DictationLimits } from '@arzi/core/apiDictation'
import { promptFor } from '@arzi/core/dictationWords'
import type { UsageRecord } from '@arzi/core/types'
import type { Env } from './env'
import type { AllowList, RouterDeps, UsageLedger, VerifyGoogleIdToken } from './signatures'
import { buildWebm } from './dictationTestAudio'
import { handleRequest } from './router'

const BASE = 'https://relay.example'
const ORIGIN = 'https://app.example'
const EMAIL = 'advocate@example.com'
const SUB = 'sub-test-1'
const TOKEN = 'test-token'
const AUDIO = Buffer.from(buildWebm({ durationMs: 1_000, defaultDurationMs: 20 })).toString('base64')
const MODEL = 'model-test'

const LIMITS_JSON = JSON.stringify({
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 0,
  ikSpendCapMicroUsdTotal: 0, dictationSecondsPerDayPerAccount: 1_800, dictationSecondsPerDayTotal: 12_000,
})

const DICTATION_CONFIG = {
  enabled: true, model: MODEL, maxChunkMs: 35_000, maxAudioBase64Chars: 1_000_000,
  allowedMime: ['audio/webm', 'audio/mp4', 'audio/ogg'], timeoutMs: 60_000,
}

const record = (month: string): UsageRecord => ({ month, draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 0 })

function setup(o: { env?: Partial<Record<keyof Env, unknown>>; left?: number; leftError?: Error; now?: Date; claim?: DictationClaim } = {}) {
  const claimDictation = vi.fn(async (_account: string, _day: string, _seconds: number, _limits: DictationLimits): Promise<DictationClaim> =>
    o.claim ?? { ok: true, claimId: 'claim-1', secondsLeft: 90 })
  const dispatchDictation = vi.fn(async (_account: string, _day: string, _claimId: string, _pieceId?: string): Promise<boolean> => true)
  const releaseDictation = vi.fn(async (_account: string, _day: string, _claimId: string, _pieceId?: string): Promise<void> => undefined)
  const settleDictation = vi.fn(async (_account: string, _day: string, _claimId: string, _pieceId?: string, _textLength?: number | null): Promise<void> => undefined)
  const dictationLeft = vi.fn(async (_account: string, _day: string, _limits: DictationLimits): Promise<number> => {
    if (o.leftError !== undefined) throw o.leftError
    return o.left ?? 1_234
  })
  const ledger = {
    getUsage: vi.fn(async (_account: string, month: string) => record(month)),
    claim: vi.fn(), claimIk: vi.fn(), settle: vi.fn(), release: vi.fn(), totalSpend: vi.fn(async () => 0),
    claimDictation, dispatchDictation, releaseDictation, settleDictation, dictationLeft,
  }
  const verify: VerifyGoogleIdToken = async (token) =>
    token === TOKEN ? { ok: true, identity: { email: EMAIL, sub: SUB } } : { ok: false, reason: 'missing' }
  const allowList: AllowList = { isAllowed: vi.fn(async () => true) }
  const deps: RouterDeps = {
    verify, fetchJwks: vi.fn(async () => []), allowList, ledger: ledger as unknown as UsageLedger,
    now: () => o.now ?? new Date('2030-01-15T19:30:00Z'),
  }
  const ai = { run: vi.fn(async () => ({ text: 'made-up words', extra: 'ignored' })) }
  const base: Record<string, unknown> = {
    ARZI_KV: {}, USAGE_LEDGER: {},
    GOOGLE_CLIENT_ID: 'client-1.apps.example', ALLOWED_ORIGINS: ORIGIN, LIMITS_JSON, RELEASE_VERSION: '0.1.0-test',
    AI: ai, DICTATION_CONFIG_JSON: JSON.stringify(DICTATION_CONFIG),
  }
  for (const [key, value] of Object.entries(o.env ?? {})) {
    if (value === undefined) delete base[key]
    else base[key] = value
  }
  return { env: base as unknown as Env, deps, ai, ledger, claimDictation, dispatchDictation, releaseDictation, settleDictation, dictationLeft }
}

const request = (method: string, path: string, body?: string): Request =>
  new Request(BASE + path, {
    method,
    headers: { Origin: ORIGIN, Authorization: 'Bearer ' + TOKEN, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(body === undefined ? {} : { body }),
  })

const dictateBody = (patch: Record<string, unknown> = {}): string =>
  JSON.stringify({ audio: AUDIO, mime: 'audio/webm', language: 'en', durationMs: 1_500, ...patch })

const errorCode = async (res: Response): Promise<string> =>
  ((await res.json()) as { error: { code: string } }).error.code

describe('POST /v1/dictate, mounted', () => {
  it('reaches the dictation route, calls the AI binding once and answers only text and seconds left', async () => {
    const s = setup()
    const res = await handleRequest(request('POST', '/v1/dictate', dictateBody()), s.env, s.deps)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ text: 'made-up words', secondsLeftToday: 90 })
    expect(s.ai.run).toHaveBeenCalledTimes(1)
    const [model, input] = s.ai.run.mock.calls[0] as unknown as [string, Record<string, unknown>]
    expect(model).toBe(MODEL)
    expect(input).toMatchObject({ audio: AUDIO, language: 'en' })
    expect(input.initial_prompt).toBe(promptFor('en'))
    expect(input.vad_filter).toBe(true)
    expect(Object.keys(input).sort()).toEqual(['audio', 'initial_prompt', 'language', 'vad_filter'])
    // Admin off: the parsed dictation limits carry the admin switch, so a stored override is ignored (AF-1).
    expect(s.claimDictation).toHaveBeenCalledWith(SUB, '2030-01-15', 2, {
      secondsPerDayPerAccount: 1_800, secondsPerDayTotal: 12_000, overridesOff: true,
    })
    expect(s.dispatchDictation).toHaveBeenCalledWith(SUB, '2030-01-15', 'claim-1', undefined)
    expect(s.settleDictation).toHaveBeenCalledWith(SUB, '2030-01-15', 'claim-1', undefined, 'made-up words'.length)
  })

  it('uses the core words for the mixed language too', async () => {
    const s = setup()
    const res = await handleRequest(request('POST', '/v1/dictate', dictateBody({ language: 'mix' })), s.env, s.deps)
    expect(res.status).toBe(200)
    const [, input] = s.ai.run.mock.calls[0] as unknown as [string, Record<string, unknown>]
    expect(input.initial_prompt).toBe(promptFor('mix'))
  })

  it('accepts a config with an extra harmless key, as the core parser does', async () => {
    const s = setup({ env: { DICTATION_CONFIG_JSON: JSON.stringify({ ...DICTATION_CONFIG, extra: 'harmless' }) } })
    const res = await handleRequest(request('POST', '/v1/dictate', dictateBody()), s.env, s.deps)
    expect(res.status).toBe(200)
  })

  it('turns dictation off when maxChunkMs is above the core limit', async () => {
    const s = setup({ env: { DICTATION_CONFIG_JSON: JSON.stringify({ ...DICTATION_CONFIG, maxChunkMs: 3_600_000 }) } })
    const res = await handleRequest(request('POST', '/v1/dictate', dictateBody()), s.env, s.deps)
    expect(res.status).toBe(503)
    expect(await errorCode(res)).toBe('not_configured')
    const me = await handleRequest(request('GET', '/v1/me'), s.env, s.deps)
    expect(me.status).toBe(200)
    expect(await me.json()).toMatchObject({ dictation: { enabled: false, secondsLeftToday: 0 } })
  })

  it('sends mixed language as hi', async () => {
    const s = setup()
    const res = await handleRequest(request('POST', '/v1/dictate', dictateBody({ language: 'mix' })), s.env, s.deps)
    expect(res.status).toBe(200)
    const [, input] = s.ai.run.mock.calls[0] as unknown as [string, Record<string, unknown>]
    expect(input.language).toBe('hi')
    expect(typeof input.initial_prompt).toBe('string')
  })

  it('lets the route answer a wrong method with its own 405, not a 404', async () => {
    const s = setup()
    const res = await handleRequest(request('GET', '/v1/dictate'), s.env, s.deps)
    expect(res.status).toBe(405)
    expect(await errorCode(res)).toBe('method_not_allowed')
  })

  it('answers the preflight for the dictation path', async () => {
    const res = await handleRequest(request('OPTIONS', '/v1/dictate'), setup().env, setup().deps)
    expect(res.status).toBe(204)
    expect(res.headers.get('Access-Control-Allow-Methods')).toContain('POST')
  })

  it('is an exact path: a near miss is still a 404', async () => {
    const res = await handleRequest(request('POST', '/v1/dictates', dictateBody()), setup().env, setup().deps)
    expect(res.status).toBe(404)
  })

  it('is 503 not_configured when the environment leaves dictation unset', async () => {
    const s = setup({ env: { DICTATION_CONFIG_JSON: undefined } })
    const res = await handleRequest(request('POST', '/v1/dictate', dictateBody()), s.env, s.deps)
    expect(res.status).toBe(503)
    expect(await errorCode(res)).toBe('not_configured')
    expect(s.claimDictation).not.toHaveBeenCalled()
    expect(s.ai.run).not.toHaveBeenCalled()
  })
})

describe('GET /v1/me: the dictation block', () => {
  it('carries enabled true and the account\'s seconds left for the UTC day', async () => {
    const s = setup()
    const res = await handleRequest(request('GET', '/v1/me'), s.env, s.deps)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ dictation: { enabled: true, secondsLeftToday: 1_234 } })
    expect(s.dictationLeft).toHaveBeenCalledWith(SUB, '2030-01-15', {
      secondsPerDayPerAccount: 1_800, secondsPerDayTotal: 12_000, overridesOff: true,
    })
  })

  it.each([
    ['config disabled', { DICTATION_CONFIG_JSON: JSON.stringify({ ...DICTATION_CONFIG, enabled: false }) }],
    ['no AI binding', { AI: undefined }],
    ['no dictation config', { DICTATION_CONFIG_JSON: undefined }],
  ] as [string, Partial<Record<keyof Env, unknown>>][])('reports off when %s', async (_name, envPatch) => {
    const s = setup({ env: envPatch })
    const res = await handleRequest(request('GET', '/v1/me'), s.env, s.deps)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ dictation: { enabled: false, secondsLeftToday: 0 } })
    expect(s.dictationLeft).not.toHaveBeenCalled()
  })

  it.each([
    ['missing', JSON.stringify({ draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40,
      followUpsPerDocument: 10, followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000,
      ikSpendCapMicroUsdPerAccount: 0, ikSpendCapMicroUsdTotal: 0 })],
    ['zero', JSON.stringify({ draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40,
      followUpsPerDocument: 10, followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000,
      ikSpendCapMicroUsdPerAccount: 0, ikSpendCapMicroUsdTotal: 0,
      dictationSecondsPerDayPerAccount: 0, dictationSecondsPerDayTotal: 12_000 })],
  ])('reports off when the dictation limits are %s', async (_name, limitsJson) => {
    const s = setup({ env: { LIMITS_JSON: limitsJson } })
    const res = await handleRequest(request('GET', '/v1/me'), s.env, s.deps)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ dictation: { enabled: false, secondsLeftToday: 0 } })
    expect(s.dictationLeft).not.toHaveBeenCalled()
  })

  it('still answers /v1/me as usual with dictation enabled false when the ledger read rejects', async () => {
    const s = setup({ leftError: new Error('down') })
    const res = await handleRequest(request('GET', '/v1/me'), s.env, s.deps)
    expect(res.status).toBe(200)
    const body = (await res.json()) as Record<string, unknown>
    expect(body).toMatchObject({ dictation: { enabled: false, secondsLeftToday: 0 } })
    expect(body.email).toBe(EMAIL)
    expect(body.usage).toBeDefined()
  })
})
