// POST /v1/dictate with the optional personal words field. Made-up bytes only: no network, no real speech.
import { describe, expect, it, vi } from 'vitest'
import type { DictationClaim, DictationConfig, DictationLimits } from '@arzi/core/apiDictation'
import type { Limits, UsageRecord } from '@arzi/core/types'
import type { Env } from '../env'
import type { AuthorizeResult, DictationRouteDeps, SpeechOutcome, SpeechRequest } from '../signatures'
import type { DictationLedgerWithSettle } from '../ledgerDictation'
import { buildWebm } from '../dictationTestAudio'
import { handleDictate } from './dictate'

const WEBM = Buffer.from(buildWebm({ durationMs: 1_000 })).toString('base64')
const CONFIG: DictationConfig = {
  enabled: true, model: 'model-test', maxChunkMs: 30_000, maxAudioBase64Chars: 4_000,
  allowedMime: ['audio/webm'], timeoutMs: 5_000,
}
const LIMITS: DictationLimits = { secondsPerDayPerAccount: 100, secondsPerDayTotal: 500 }
const usageLimits: Limits = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 0,
  ikSpendCapMicroUsdTotal: 0,
}
const env = { ARZI_KV: {}, USAGE_LEDGER: {}, GOOGLE_CLIENT_ID: 'c', ALLOWED_ORIGINS: 'https://app.example',
  LIMITS_JSON: JSON.stringify(usageLimits), RELEASE_VERSION: 'test' } as unknown as Env
const record = (): UsageRecord => ({ month: '2030-01', draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 0 })

function setup() {
  const claimDictation = vi.fn(async (): Promise<DictationClaim> => ({ ok: true, claimId: 'claim-1', secondsLeft: 77 }))
  const dispatchDictation = vi.fn(async (): Promise<boolean> => true)
  const releaseDictation = vi.fn(async () => undefined)
  const settleDictation = vi.fn(async () => undefined)
  const dictationLedger: DictationLedgerWithSettle = {
    claimDictation,
    dispatchDictation,
    releaseDictation,
    settleDictation,
    dictationLeft: vi.fn(async () => 50),
    markDictationRefund: vi.fn(async () => undefined),
  }
  const callSpeech = vi.fn(async (_ai: unknown, _request: SpeechRequest): Promise<SpeechOutcome> => ({ ok: true, text: 'ok' }))
  const authorize = vi.fn(async (): Promise<AuthorizeResult> => ({
    ok: true, email: 'advocate@example.com', account: 'sub-1', month: '2030-01', record: record(),
    limits: usageLimits, countsNew: false, reservation: null,
  }))
  const deps: DictationRouteDeps = {
    verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) }, ledger: null,
    now: () => new Date('2030-01-15T12:00:00Z'), authorize, waitUntil: vi.fn(),
    respond: vi.fn((status: number, body: unknown) => new Response(JSON.stringify(body), { status })),
    ai: { run: vi.fn(async () => ({ text: 'unused' })) }, config: CONFIG, limits: LIMITS, dictationLedger,
    callSpeech, promptFor: vi.fn(() => 'PROMPT-en'),
  }
  return { deps, authorize, claimDictation, dispatchDictation, releaseDictation, settleDictation, callSpeech }
}

const body = (extra: Record<string, unknown> = {}): string =>
  JSON.stringify({ audio: WEBM, mime: 'audio/webm', language: 'en', durationMs: 1_200, ...extra })

async function post(deps: DictationRouteDeps, text: string) {
  const res = await handleDictate(new Request('https://relay.example/v1/dictate', {
    method: 'POST',
    headers: { authorization: 'Bearer t', 'content-type': 'application/json' },
    body: text,
  }), env, deps)
  const raw = await res.text()
  return { status: res.status, raw, json: JSON.parse(raw) as { error?: { code: string; message: string } } }
}

describe('handleDictate: personal words', () => {
  it('passes valid words to the speech call and never echoes them', async () => {
    const s = setup()
    const words = 'District Court Meerut'
    const r = await post(s.deps, body({ words }))
    expect(r.status).toBe(200)
    expect(s.callSpeech).toHaveBeenCalledWith(s.deps.ai, expect.objectContaining({ words }))
    expect(r.raw).not.toContain(words)
  })

  it('works without the optional field', async () => {
    const s = setup()
    const r = await post(s.deps, body())
    expect(r.status).toBe(200)
    const sent = s.callSpeech.mock.calls[0]?.[1] as SpeechRequest
    expect('words' in sent).toBe(false)
  })

  it('accepts Devanagari words, digits, dots and hyphens', async () => {
    for (const words of ['कानपुर न्यायालय', 'Court No. 4', 'Shri-Ram 2026']) {
      const s = setup()
      expect((await post(s.deps, body({ words }))).status, words).toBe(200)
      expect(s.callSpeech).toHaveBeenCalledWith(s.deps.ai, expect.objectContaining({ words }))
    }
  })

  it.each([
    ['41 words', Array.from({ length: 41 }, () => 'w').join(' ')],
    ['401 characters', 'a'.repeat(401)],
    ['a comma', 'Court, Meerut'],
    ['a newline', 'Court\nMeerut'],
    ['an apostrophe', "O'Brien"],
    ['an emoji', 'Court 🙂'],
    ['an empty string', ''],
    ['a number', 12],
    ['null', null],
    ['an array', ['Court']],
  ])('refuses %s with bad_request after sign-in, before claim, dispatch, settle or call', async (_name, words) => {
    const s = setup()
    const r = await post(s.deps, body({ words }))
    expect(r.status).toBe(400)
    expect(r.json.error?.code).toBe('bad_request')
    // Sign-in comes before the body; nothing is charged or called after it.
    expect(s.authorize).toHaveBeenCalledTimes(1)
    expect(s.claimDictation).not.toHaveBeenCalled()
    expect(s.dispatchDictation).not.toHaveBeenCalled()
    expect(s.releaseDictation).not.toHaveBeenCalled()
    expect(s.settleDictation).not.toHaveBeenCalled()
    expect(s.callSpeech).not.toHaveBeenCalled()
  })

  it('still refuses an unknown extra field after sign-in, with no claim and no call', async () => {
    const s = setup()
    const r = await post(s.deps, body({ extra: 'x' }))
    expect(r.status).toBe(400)
    expect(r.json.error?.code).toBe('bad_request')
    expect(s.authorize).toHaveBeenCalledTimes(1)
    expect(s.claimDictation).not.toHaveBeenCalled()
    expect(s.dispatchDictation).not.toHaveBeenCalled()
    expect(s.callSpeech).not.toHaveBeenCalled()
  })
})
