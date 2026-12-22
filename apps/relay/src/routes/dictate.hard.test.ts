// Hard tests of the dictation relay: configuration, limits, the UTC day edge, concurrency, the claim rules,
// forged lengths, silence, leaks and malformed requests. Made-up sound and words only; no network, no real speech.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DICTATION_MIN_MS } from '@arzi/core/apiDictation'
import type { DictationConfig, DictationLanguage, DictationLimits } from '@arzi/core/apiDictation'
import type { Limits } from '@arzi/core/types'
import type { AiBinding, Env } from '../env'
import type {
  AuthorizeResult, CallSpeech, DictationRouteDeps, RouterDeps, VerifyResult,
} from '../signatures'
import type { DictationLedgerWithSettle } from '../ledgerDictation'
import { LEDGER_OBJECT_NAME, UsageLedgerDO, createDictationLedger, createDoLedger } from '../ledgerDo'
import { buildMp4, buildWebm } from '../dictationTestAudio'
import { callSpeech as realCallSpeech } from '../upstream/speech'
import { handleDictate, utcDayKey } from './dictate'
import { handleRequest } from '../router'

afterEach(() => {
  vi.restoreAllMocks()
})

// ---------------------------------------------------------------------------------------------------------------
// Made-up sound, accounts and words.

const b64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64')
const webmMs = (ms: number, extra: Partial<Parameters<typeof buildWebm>[0]> = {}): string =>
  b64(buildWebm({ durationMs: ms, defaultDurationMs: 20, ...extra }))

const AUDIO_1S = webmMs(1_000)
const AUDIO_2S = webmMs(2_000)
const AUDIO_3S = webmMs(3_000)
const AUDIO_5S = webmMs(5_000)
const AUDIO_TINY = webmMs(1)

const ACCOUNT_A = 'sub-a'
const ACCOUNT_B = 'sub-b'
const DAY = '2026-12-15'
const NOW = new Date('2026-12-15T12:00:00Z')
const MODEL = 'model-test'
const ENV = {} as Env

const USAGE_LIMITS: Limits = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 0,
  ikSpendCapMicroUsdTotal: 0,
}
const DEFAULT_CONFIG: DictationConfig = {
  enabled: true, model: MODEL, maxChunkMs: 35_000, maxAudioBase64Chars: 1_500_000,
  allowedMime: ['audio/webm', 'audio/mp4', 'audio/ogg'], timeoutMs: 5_000,
}
const DEFAULT_LIMITS: DictationLimits = { secondsPerDayPerAccount: 100, secondsPerDayTotal: 500 }
const limitsOf = (perAccount: number, total: number): DictationLimits =>
  ({ secondsPerDayPerAccount: perAccount, secondsPerDayTotal: total })

const bodyOf = (patch: Record<string, unknown> = {}): string =>
  JSON.stringify({ audio: AUDIO_1S, mime: 'audio/webm', language: 'en', durationMs: 1_000, ...patch })
const bodyFor = (audio: string, durationMs: number, mime = 'audio/webm'): string =>
  JSON.stringify({ audio, mime, language: 'en', durationMs })

// ---------------------------------------------------------------------------------------------------------------
// A real dictation ledger over the real UsageLedgerDO, with the fake being only its Durable Object storage.

const tick = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0) })

function realLedger(): { data: Map<string, string>; ledger: DictationLedgerWithSettle; ns: unknown } {
  const data = new Map<string, string>()
  const storage = {
    async get(key: string | string[]) {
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
      return raw === undefined ? undefined : (JSON.parse(raw) as unknown)
    },
    async put(key: string | Record<string, unknown>, value?: unknown) {
      await tick()
      if (typeof key === 'string') {
        data.set(key, JSON.stringify(value))
      } else {
        for (const [k, v] of Object.entries(key)) data.set(k, JSON.stringify(v))
      }
    },
    async delete(key: string | string[]) {
      await tick()
      const keys = Array.isArray(key) ? key : [key]
      let n = 0
      for (const k of keys) if (data.delete(k)) n += 1
      return Array.isArray(key) ? n : n > 0
    },
    async list(options: { prefix?: string }) {
      await tick()
      const prefix = options.prefix ?? ''
      const out = new Map<string, unknown>()
      for (const [k, raw] of data) if (k.startsWith(prefix)) out.set(k, JSON.parse(raw) as unknown)
      return out
    },
  }
  const state = {
    id: { toString: () => 'fake-id', name: LEDGER_OBJECT_NAME },
    storage,
    waitUntil: () => undefined,
    blockConcurrencyWhile: async <T>(fn: () => Promise<T>): Promise<T> => fn(),
  } as unknown as DurableObjectState
  const instance = new UsageLedgerDO(state, {})
  const ns = {
    idFromName: (name: string) => ({ name }),
    get: (id: { name: string }) => ({
      id,
      async fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
        const request = input instanceof Request ? input : new Request(input, init)
        return instance.fetch(request)
      },
    }),
  }
  const ledger = createDictationLedger(ns as unknown as DurableObjectNamespace)
  return { data, ledger, ns }
}

interface CountedLedger {
  ledger: DictationLedgerWithSettle
  claims: { account: string; day: string; seconds: number; limits: DictationLimits; pieceId?: string }[]
  dispatches: { account: string; day: string; claimId: string; pieceId?: string }[]
  releases: { account: string; day: string; claimId: string; pieceId?: string }[]
  settles: { account: string; day: string; claimId: string; pieceId?: string; textLength?: number | null }[]
}

function countLedger(base: DictationLedgerWithSettle, claimRejects?: Error): CountedLedger {
  const claims: CountedLedger['claims'] = []
  const dispatches: CountedLedger['dispatches'] = []
  const releases: CountedLedger['releases'] = []
  const settles: CountedLedger['settles'] = []
  const ledger: DictationLedgerWithSettle = {
    claimDictation: async (account, day, seconds, limits, pieceId) => {
      claims.push({ account, day, seconds, limits, ...(pieceId === undefined ? {} : { pieceId }) })
      if (claimRejects !== undefined) throw claimRejects
      return pieceId === undefined
        ? base.claimDictation(account, day, seconds, limits)
        : base.claimDictation(account, day, seconds, limits, pieceId)
    },
    dispatchDictation: async (account, day, claimId, pieceId) => {
      dispatches.push({ account, day, claimId, ...(pieceId === undefined ? {} : { pieceId }) })
      return pieceId === undefined
        ? base.dispatchDictation(account, day, claimId)
        : base.dispatchDictation(account, day, claimId, pieceId)
    },
    releaseDictation: async (account, day, claimId, pieceId) => {
      releases.push({ account, day, claimId, ...(pieceId === undefined ? {} : { pieceId }) })
      await (pieceId === undefined
        ? base.releaseDictation(account, day, claimId)
        : base.releaseDictation(account, day, claimId, pieceId))
    },
    settleDictation: async (account, day, claimId, pieceId, textLength) => {
      settles.push({ account, day, claimId, ...(pieceId === undefined ? {} : { pieceId }), textLength })
      await base.settleDictation(account, day, claimId, pieceId, textLength)
    },
    dictationLeft: (account, day, limits) => base.dictationLeft(account, day, limits),
    markDictationRefund: async (account, day, claimId, pieceId) => {
      await (pieceId === undefined
        ? base.markDictationRefund(account, day, claimId)
        : base.markDictationRefund(account, day, claimId, pieceId))
    },
  }
  return { ledger, claims, dispatches, releases, settles }
}

/** Makes every outstanding claim look older than the grace time, as time passing would; settled and released claims are already gone. */
function ageLiveClaims(data: Map<string, string>, day: string, ageMs: number): void {
  const prefix = `dictation:${day}:claim:`
  for (const [key, raw] of [...data]) {
    if (!key.startsWith(prefix)) continue
    const record = JSON.parse(raw) as Record<string, unknown> | null
    if (record === null || typeof record !== 'object') continue
    data.set(key, JSON.stringify({ ...record, madeAtMs: Date.now() - ageMs }))
  }
}

// ---------------------------------------------------------------------------------------------------------------
// The route with its deps, over the real ledger and the real speech adapter.

interface SetupOptions {
  limits?: DictationLimits
  config?: Partial<DictationConfig>
  now?: () => Date
  aiRun?: AiBinding['run']
  speechImpl?: CallSpeech
  promptFor?: (language: DictationLanguage) => string
  claimRejects?: Error
  auth?: AuthorizeResult
}

function setup(o: SetupOptions = {}) {
  const store = realLedger()
  const counted = countLedger(store.ledger, o.claimRejects)
  const runImpl: AiBinding['run'] = o.aiRun ?? (async () => ({ text: 'made-up words' }))
  const rawRun = vi.fn(runImpl)
  const ai: AiBinding = { run: rawRun as unknown as AiBinding['run'] }
  const speechSpy = vi.fn(o.speechImpl ?? realCallSpeech)
  const promptFor = vi.fn(o.promptFor ?? ((_language: DictationLanguage): string => 'PROMPT-generated'))
  const authorize = vi.fn(async (req: Request): Promise<AuthorizeResult> => {
    if (o.auth !== undefined) return o.auth
    const header = req.headers.get('authorization') ?? ''
    const account = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : ''
    return {
      ok: true, email: account + '@example.test', account, month: '2026-12',
      record: { month: '2026-12', draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 0 },
      limits: USAGE_LIMITS, countsNew: false, reservation: null,
    }
  })
  const limits = o.limits ?? DEFAULT_LIMITS
  const deps: DictationRouteDeps = {
    verify: vi.fn(), fetchJwks: vi.fn(), allowList: { isAllowed: vi.fn(async () => true) }, ledger: null,
    now: o.now ?? (() => NOW), authorize: authorize as unknown as DictationRouteDeps['authorize'], waitUntil: vi.fn(),
    respond: (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }),
    ai, config: { ...DEFAULT_CONFIG, ...o.config }, limits, dictationLedger: counted.ledger,
    callSpeech: speechSpy as unknown as CallSpeech, promptFor,
  }
  const day = utcDayKey(deps.now())
  const left = (account = ACCOUNT_A, d = day): Promise<number> => counted.ledger.dictationLeft(account, d, limits)
  return {
    deps, ai, rawRun, speechSpy, authorize, promptFor, data: store.data, counted,
    limits, left, claims: counted.claims, dispatches: counted.dispatches, releases: counted.releases,
    settles: counted.settles, day,
  }
}

const makeReq = (body: string | undefined, o: {
  method?: string; headers?: Record<string, string>; token?: string
} = {}): Request =>
  new Request('https://relay.example/v1/dictate', {
    method: o.method ?? 'POST',
    headers: {
      authorization: 'Bearer ' + (o.token ?? ACCOUNT_A),
      'content-type': 'application/json',
      ...o.headers,
    },
    ...(body === undefined ? {} : { body }),
  })

const FIXED_BAD_REQUEST = 'The request is missing a valid field.'
const FIXED_TOO_LARGE = 'The request is too large.'
const FIXED_PAUSED = "Today's dictation time is used up. It starts again tomorrow."
const FIXED_BUSY = 'The speech service is busy. Try again in a little while.'
const FIXED_UPSTREAM_ERROR = 'The dictation service could not answer this request.'
const FIXED_NOT_CONFIGURED = 'This feature is not configured.'
const FIXED_METHOD = 'This route does not take that method.'
const FIXED_UPSTREAM_UNAVAILABLE = 'A service the relay needs could not be reached.'
const FIXED_TOO_LONG = 'This piece is longer than the dictation time left today.'
const FIXED_INTERNAL = 'The relay could not answer this request.'

interface Answer {
  status: number
  text: string
  json: Record<string, unknown> & {
    error?: { code: string; message: string }
    text?: string
    secondsLeftToday?: number
  }
}

async function send(
  s: ReturnType<typeof setup>,
  body: string = bodyOf(),
  o: { token?: string; headers?: Record<string, string> } = {},
): Promise<Answer> {
  const res = await handleDictate(makeReq(body, o), ENV, s.deps)
  const text = await res.text()
  return { status: res.status, text, json: JSON.parse(text) as Answer['json'] }
}

const nothingSpent = (s: ReturnType<typeof setup>): void => {
  expect(s.authorize).not.toHaveBeenCalled()
  expect(s.claims).toHaveLength(0)
  expect(s.dispatches).toHaveLength(0)
  expect(s.releases).toHaveLength(0)
  expect(s.settles).toHaveLength(0)
  expect(s.rawRun).not.toHaveBeenCalled()
}

const signedInOnly = (s: ReturnType<typeof setup>): void => {
  expect(s.authorize).toHaveBeenCalledTimes(1)
  expect(s.claims).toHaveLength(0)
  expect(s.dispatches).toHaveLength(0)
  expect(s.releases).toHaveLength(0)
  expect(s.settles).toHaveLength(0)
  expect(s.rawRun).not.toHaveBeenCalled()
}

// ---------------------------------------------------------------------------------------------------------------
// Mounted router helpers, for configuration parsed from the environment.

const VALID_ENV_CONFIG = {
  enabled: true, model: MODEL, maxChunkMs: 35_000, maxAudioBase64Chars: 1_500_000,
  allowedMime: ['audio/webm', 'audio/mp4', 'audio/ogg'], timeoutMs: 60_000,
}
const ENV_LIMITS = {
  ...USAGE_LIMITS, dictationSecondsPerDayPerAccount: 100, dictationSecondsPerDayTotal: 500,
}

const mountEnv = (over: Record<string, unknown> = {}): Env => {
  const base: Record<string, unknown> = {
    AI: { run: async () => ({ text: 'made-up words' }) },
    DICTATION_CONFIG_JSON: JSON.stringify(VALID_ENV_CONFIG),
    LIMITS_JSON: JSON.stringify(ENV_LIMITS),
    ALLOWED_ORIGINS: 'https://app.example',
  }
  for (const [key, value] of Object.entries(over)) {
    if (value === undefined) delete base[key]
    else base[key] = value
  }
  return base as unknown as Env
}

/** Mounted router deps. Signed in and approved by default, with an ordinary usage ledger for the authorize step. */
function mountDeps(o: { signedIn?: boolean; allowed?: boolean } = {}): {
  deps: RouterDeps; verify: ReturnType<typeof vi.fn>; allowList: { isAllowed: ReturnType<typeof vi.fn> }
} {
  const verify = vi.fn(async (): Promise<VerifyResult> => (o.signedIn === false
    ? { ok: false, reason: 'missing' }
    : { ok: true, identity: { email: 'advocate@example.com', sub: ACCOUNT_A } }))
  const allowList = { isAllowed: vi.fn(async () => o.allowed !== false) }
  const ledger = {
    getUsage: vi.fn(async (_account: string, month: string) => ({
      month, draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 0,
    })),
    claim: vi.fn(), claimIk: vi.fn(), settle: vi.fn(), release: vi.fn(), totalSpend: vi.fn(async () => 0),
  }
  const deps: RouterDeps = {
    verify: verify as unknown as RouterDeps['verify'], fetchJwks: vi.fn(),
    allowList: allowList as unknown as RouterDeps['allowList'],
    ledger: ledger as unknown as RouterDeps['ledger'], now: () => NOW,
  }
  return { deps, verify, allowList }
}

const mountReq = (body: string = bodyOf()): Request =>
  new Request('https://relay.example/v1/dictate', {
    method: 'POST',
    headers: { authorization: 'Bearer test-token', 'content-type': 'application/json' },
    body,
  })

async function expectNotConfigured(patch: Record<string, unknown>): Promise<void> {
  const aiRun = vi.fn(async () => ({ text: 'made-up words' }))
  const env = mountEnv({ ...patch, AI: { run: aiRun } })
  const { deps, verify } = mountDeps()
  const res = await handleRequest(mountReq(), env, deps)
  expect(res.status).toBe(503)
  expect(await res.json()).toEqual({ error: { code: 'not_configured', message: FIXED_NOT_CONFIGURED } })
  // Only a signed-in, approved caller learns that dictation is not configured; never unlimited: no claim or speech call.
  expect(verify).toHaveBeenCalledTimes(1)
  expect(deps.allowList.isAllowed).toHaveBeenCalledTimes(1)
  expect(aiRun).not.toHaveBeenCalled()
}

/** A signed-in, approved caller whose LIMITS_JSON is so broken that authorize itself refuses with 500 internal. */
async function expectInternalLimits(raw: string | undefined): Promise<void> {
  const aiRun = vi.fn(async () => ({ text: 'made-up words' }))
  const env = mountEnv({ LIMITS_JSON: raw, AI: { run: aiRun } })
  const { deps, verify } = mountDeps()
  const res = await handleRequest(mountReq(), env, deps)
  expect(res.status).toBe(500)
  expect(await res.json()).toEqual({ error: { code: 'internal', message: FIXED_INTERNAL } })
  expect(verify).toHaveBeenCalledTimes(1)
  // Never unlimited and never a configuration hint: no claim and no speech call.
  expect(aiRun).not.toHaveBeenCalled()
}

const withoutField = (source: Record<string, unknown>, field: string): Record<string, unknown> => {
  const copy = { ...source }
  delete copy[field]
  return copy
}

// ---------------------------------------------------------------------------------------------------------------

describe('dictation config and limits: missing or broken field is 503 not_configured, never unlimited', () => {
  const configWith = (field: string, value: unknown): string =>
    JSON.stringify({ ...VALID_ENV_CONFIG, [field]: value })
  const configMissing = (field: string): string => JSON.stringify(withoutField(VALID_ENV_CONFIG, field))

  const configCases: [string, string | undefined][] = [
    ['no DICTATION_CONFIG_JSON', undefined],
    ['empty DICTATION_CONFIG_JSON', ''],
    ['blank DICTATION_CONFIG_JSON', '   '],
    ['DICTATION_CONFIG_JSON that is not JSON', '{'],
    ['DICTATION_CONFIG_JSON that is null', 'null'],
    ['DICTATION_CONFIG_JSON that is an array', '[]'],
    ['DICTATION_CONFIG_JSON that is a string', '"x"'],
    ['missing enabled', configMissing('enabled')],
    ['enabled as text', configWith('enabled', 'true')],
    ['enabled as a number', configWith('enabled', 1)],
    ['enabled null', configWith('enabled', null)],
    ['enabled false', configWith('enabled', false)],
    ['missing model', configMissing('model')],
    ['empty model', configWith('model', '')],
    ['blank model', configWith('model', '   ')],
    ['model as a number', configWith('model', 42)],
    ['model null', configWith('model', null)],
    ['missing maxChunkMs', configMissing('maxChunkMs')],
    ['maxChunkMs zero', configWith('maxChunkMs', 0)],
    ['maxChunkMs negative', configWith('maxChunkMs', -1)],
    ['maxChunkMs fractional', configWith('maxChunkMs', 1.5)],
    ['maxChunkMs over the 35 s ceiling', configWith('maxChunkMs', 35_001)],
    ['maxChunkMs as text', configWith('maxChunkMs', '30000')],
    ['maxChunkMs null', configWith('maxChunkMs', null)],
    ['missing maxAudioBase64Chars', configMissing('maxAudioBase64Chars')],
    ['maxAudioBase64Chars zero', configWith('maxAudioBase64Chars', 0)],
    ['maxAudioBase64Chars negative', configWith('maxAudioBase64Chars', -1)],
    ['maxAudioBase64Chars fractional', configWith('maxAudioBase64Chars', 1.5)],
    ['maxAudioBase64Chars as text', configWith('maxAudioBase64Chars', '4000')],
    ['maxAudioBase64Chars null', configWith('maxAudioBase64Chars', null)],
    ['missing allowedMime', configMissing('allowedMime')],
    ['allowedMime empty list', configWith('allowedMime', [])],
    ['allowedMime with an empty entry', configWith('allowedMime', [''])],
    ['allowedMime with a non-string entry', configWith('allowedMime', ['audio/webm', 3])],
    ['allowedMime as text', configWith('allowedMime', 'audio/webm')],
    ['allowedMime null', configWith('allowedMime', null)],
    ['missing timeoutMs', configMissing('timeoutMs')],
    ['timeoutMs zero', configWith('timeoutMs', 0)],
    ['timeoutMs negative', configWith('timeoutMs', -1)],
    ['timeoutMs fractional', configWith('timeoutMs', 1.5)],
    ['timeoutMs as text', configWith('timeoutMs', '1000')],
    ['timeoutMs null', configWith('timeoutMs', null)],
  ]

  it.each(configCases)('%s is 503 not_configured', async (_name, raw) => {
    await expectNotConfigured({ DICTATION_CONFIG_JSON: raw })
  })

  const limitsWith = (field: string, value: unknown): string =>
    JSON.stringify({ ...ENV_LIMITS, [field]: value })
  const limitsMissing = (field: string): string => JSON.stringify(withoutField(ENV_LIMITS, field))

  // A LIMITS_JSON that authorize itself cannot parse is refused at sign-in with 500 internal, before dictation is
  // reached: the same 500 the whole relay answers for a broken owner limits file, not a 503 about dictation.
  const brokenLimitsJsonCases: [string, string | undefined][] = [
    ['no LIMITS_JSON', undefined],
    ['empty LIMITS_JSON', ''],
    ['LIMITS_JSON that is not JSON', '{'],
    ['LIMITS_JSON that is null', 'null'],
  ]

  it.each(brokenLimitsJsonCases)('%s is 500 internal at sign-in, never unlimited', async (_name, raw) => {
    await expectInternalLimits(raw)
  })

  const limitsCases: [string, string | undefined][] = [
    ['missing dictationSecondsPerDayPerAccount', limitsMissing('dictationSecondsPerDayPerAccount')],
    ['dictationSecondsPerDayPerAccount zero', limitsWith('dictationSecondsPerDayPerAccount', 0)],
    ['dictationSecondsPerDayPerAccount negative', limitsWith('dictationSecondsPerDayPerAccount', -5)],
    ['dictationSecondsPerDayPerAccount fractional', limitsWith('dictationSecondsPerDayPerAccount', 1.5)],
    ['dictationSecondsPerDayPerAccount as text', limitsWith('dictationSecondsPerDayPerAccount', '100')],
    ['dictationSecondsPerDayPerAccount null', limitsWith('dictationSecondsPerDayPerAccount', null)],
    ['missing dictationSecondsPerDayTotal', limitsMissing('dictationSecondsPerDayTotal')],
    ['dictationSecondsPerDayTotal zero', limitsWith('dictationSecondsPerDayTotal', 0)],
    ['dictationSecondsPerDayTotal negative', limitsWith('dictationSecondsPerDayTotal', -5)],
    ['dictationSecondsPerDayTotal fractional', limitsWith('dictationSecondsPerDayTotal', 1.5)],
    ['dictationSecondsPerDayTotal as text', limitsWith('dictationSecondsPerDayTotal', '500')],
    ['dictationSecondsPerDayTotal null', limitsWith('dictationSecondsPerDayTotal', null)],
    // Zero for both is "off", never "unlimited".
    ['both dictation limits zero', JSON.stringify({
      ...ENV_LIMITS, dictationSecondsPerDayPerAccount: 0, dictationSecondsPerDayTotal: 0,
    })],
  ]

  it.each(limitsCases)('%s is 503 not_configured', async (_name, raw) => {
    await expectNotConfigured({ LIMITS_JSON: raw })
  })
})

// ---------------------------------------------------------------------------------------------------------------

describe('sign-in and approval come before configuration and before any body byte', () => {
  it('an unsigned request with dictation off is 401 and reads no body', async () => {
    const aiRun = vi.fn(async () => ({ text: 'made-up words' }))
    const env = mountEnv({ DICTATION_CONFIG_JSON: undefined, AI: { run: aiRun } })
    const { deps, verify, allowList } = mountDeps({ signedIn: false })
    const request = new Request('https://relay.example/v1/dictate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: bodyOf(),
    })
    const getReader = vi.spyOn(request.body as ReadableStream<Uint8Array>, 'getReader')
    const res = await handleRequest(request, env, deps)
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: { code: 'unauthenticated', message: 'Sign in again.' } })
    expect(verify).toHaveBeenCalledTimes(1)
    expect(allowList.isAllowed).not.toHaveBeenCalled()
    expect(getReader).not.toHaveBeenCalled()
    expect(aiRun).not.toHaveBeenCalled()
  })

  it('an unapproved account with dictation off is 403 not_allowed and reads no body', async () => {
    const aiRun = vi.fn(async () => ({ text: 'made-up words' }))
    const env = mountEnv({ DICTATION_CONFIG_JSON: undefined, AI: { run: aiRun } })
    const { deps, verify } = mountDeps({ allowed: false })
    const request = new Request('https://relay.example/v1/dictate', {
      method: 'POST',
      headers: { authorization: 'Bearer test-token', 'content-type': 'application/json' },
      body: bodyOf(),
    })
    const getReader = vi.spyOn(request.body as ReadableStream<Uint8Array>, 'getReader')
    const res = await handleRequest(request, env, deps)
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: { code: 'not_allowed', message: 'This account is not approved.' } })
    expect(verify).toHaveBeenCalledTimes(1)
    expect(getReader).not.toHaveBeenCalled()
    expect(aiRun).not.toHaveBeenCalled()
  })

  it('handleDictate answers the authorize refusal even with dictation off and never reads the body', async () => {
    const refusal = new Response('{"error":{"code":"unauthenticated","message":"Sign in again."}}', { status: 401 })
    const s = setup({ auth: { ok: false, response: refusal }, config: { enabled: false } })
    const request = makeReq(bodyOf())
    const getReader = vi.spyOn(request.body as ReadableStream<Uint8Array>, 'getReader')
    const res = await handleDictate(request, ENV, s.deps)
    expect(res).toBe(refusal)
    expect(s.authorize).toHaveBeenCalledTimes(1)
    expect(getReader).not.toHaveBeenCalled()
    expect(s.claims).toHaveLength(0)
    expect(s.rawRun).not.toHaveBeenCalled()
  })
})

// ---------------------------------------------------------------------------------------------------------------

describe('dictation limits: per advocate, total, exact edge, one second over, zero', () => {
  it('allows exactly the advocate limit, refuses one second over it, and leaves another advocate room', async () => {
    const s = setup({ limits: limitsOf(5, 100) })
    const first = await send(s, bodyFor(AUDIO_3S, 3_000))
    expect(first.status).toBe(200)
    expect(first.json.secondsLeftToday).toBe(2)
    const second = await send(s, bodyFor(AUDIO_2S, 2_000))
    expect(second.status).toBe(200)
    expect(second.json.secondsLeftToday).toBe(0)
    expect(await s.left(ACCOUNT_A)).toBe(0)

    const over = await send(s, bodyFor(AUDIO_1S, 1_000))
    expect(over.status).toBe(429)
    expect(over.json).toEqual({ error: { code: 'dictation_paused', message: FIXED_PAUSED, retryable: false }, secondsLeftToday: 0 })
    expect(s.claims.map((c) => c.seconds)).toEqual([3, 2, 1])
    expect(s.rawRun).toHaveBeenCalledTimes(2)
    expect(s.releases).toHaveLength(0)
    expect(s.settles).toHaveLength(2)
    expect(s.data.get(`dictation:${DAY}:account:${ACCOUNT_A}`)).toBe('5')

    const other = await send(s, bodyFor(AUDIO_5S, 5_000), { token: ACCOUNT_B })
    expect(other.status).toBe(200)
    expect(other.json.secondsLeftToday).toBe(0)
    expect(s.data.get(`dictation:${DAY}:account:${ACCOUNT_B}`)).toBe('5')
    expect(s.data.get(`dictation:${DAY}:total`)).toBe('10')
    expect(s.rawRun).toHaveBeenCalledTimes(3)
  })

  it('refuses past the total limit even when the advocate has room of their own', async () => {
    const s = setup({ limits: limitsOf(100, 5) })
    const first = await send(s, bodyFor(AUDIO_3S, 3_000), { token: ACCOUNT_A })
    expect(first.status).toBe(200)
    expect(first.json.secondsLeftToday).toBe(2)
    const second = await send(s, bodyFor(AUDIO_2S, 2_000), { token: ACCOUNT_B })
    expect(second.status).toBe(200)
    expect(second.json.secondsLeftToday).toBe(0)

    const third = await send(s, bodyFor(AUDIO_1S, 1_000), { token: ACCOUNT_B })
    expect(third.status).toBe(429)
    expect(third.json).toEqual({ error: { code: 'dictation_paused', message: FIXED_PAUSED, retryable: false }, secondsLeftToday: 0 })
    const fourth = await send(s, bodyFor(AUDIO_1S, 1_000), { token: ACCOUNT_A })
    expect(fourth.status).toBe(429)
    expect(fourth.json).toEqual({ error: { code: 'dictation_paused', message: FIXED_PAUSED, retryable: false }, secondsLeftToday: 0 })

    expect(s.rawRun).toHaveBeenCalledTimes(2)
    expect(s.releases).toHaveLength(0)
    expect(s.settles).toHaveLength(2)
    expect(s.data.get(`dictation:${DAY}:account:${ACCOUNT_A}`)).toBe('3')
    expect(s.data.get(`dictation:${DAY}:account:${ACCOUNT_B}`)).toBe('2')
    expect(s.data.get(`dictation:${DAY}:total`)).toBe('5')
    expect(await s.left(ACCOUNT_A)).toBe(0)
    expect(await s.left(ACCOUNT_B)).toBe(0)
  })

  it('never charges zero for the shortest sound and refuses once exactly zero is left', async () => {
    const s = setup({ limits: limitsOf(2, 10) })
    // A tiny sound is rounded up to one whole second, never charged as zero.
    const first = await send(s, bodyFor(AUDIO_TINY, DICTATION_MIN_MS))
    expect(first.status).toBe(200)
    expect(first.json.secondsLeftToday).toBe(1)
    expect(s.claims[0]?.seconds).toBe(1)

    const second = await send(s, bodyFor(AUDIO_1S, 1_000))
    expect(second.status).toBe(200)
    expect(second.json.secondsLeftToday).toBe(0)
    expect(await s.left(ACCOUNT_A)).toBe(0)

    const third = await send(s, bodyFor(AUDIO_1S, 1_000))
    expect(third.status).toBe(429)
    expect(third.json).toEqual({ error: { code: 'dictation_paused', message: FIXED_PAUSED, retryable: false }, secondsLeftToday: 0 })
    expect(s.rawRun).toHaveBeenCalledTimes(2)
    expect(s.claims.every((c) => c.seconds >= 1)).toBe(true)
  })
})

// ---------------------------------------------------------------------------------------------------------------

const istClock = (d: Date): string => {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  })
  const parts = Object.fromEntries(formatter.formatToParts(d).map((part) => [part.type, part.value]))
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`
}

describe('dictation day change: 00:00 UTC, which is 05:30 IST, not IST midnight', () => {
  it('keeps one UTC day until 00:00 UTC and starts a fresh allowance exactly then', async () => {
    let now = new Date('2026-12-15T18:30:00.000Z') // 00:00 on 16 Dec in IST
    const s = setup({ limits: limitsOf(5, 10), now: () => now })
    expect(istClock(now)).toBe('2026-12-16 00:00:00')
    const first = await send(s, bodyFor(AUDIO_3S, 3_000))
    expect(first.status).toBe(200)
    expect(first.json.secondsLeftToday).toBe(2)
    expect(s.claims[0]?.day).toBe(DAY)

    now = new Date('2026-12-15T23:59:59.999Z') // 05:29:59.999 on 16 Dec in IST; still the 15th in UTC
    expect(istClock(now)).toBe('2026-12-16 05:29:59')
    const second = await send(s, bodyFor(AUDIO_2S, 2_000))
    expect(second.status).toBe(200)
    expect(second.json.secondsLeftToday).toBe(0)
    const refused = await send(s, bodyFor(AUDIO_1S, 1_000))
    expect(refused.status).toBe(429)
    expect(s.claims.map((c) => c.day)).toEqual([DAY, DAY, DAY])

    now = new Date('2026-12-16T00:00:00.000Z') // 05:30:00 on 16 Dec in IST
    expect(istClock(now)).toBe('2026-12-16 05:30:00')
    const fresh = await send(s, bodyFor(AUDIO_5S, 5_000))
    expect(fresh.status).toBe(200)
    expect(fresh.json.secondsLeftToday).toBe(0)
    expect(s.claims[3]?.day).toBe('2026-12-16')
    expect(await s.left(ACCOUNT_A, DAY)).toBe(0)
    expect(await s.left(ACCOUNT_A, '2026-12-16')).toBe(0)
    // The old day's counters are untouched by the new day, and the new day has its own.
    expect(s.data.get(`dictation:${DAY}:account:${ACCOUNT_A}`)).toBe('5')
    expect(s.data.get(`dictation:${DAY}:total`)).toBe('5')
    expect(s.data.get('dictation:2026-12-16:account:sub-a')).toBe('5')
    expect(s.data.get('dictation:2026-12-16:total')).toBe('5')
    expect(s.rawRun).toHaveBeenCalledTimes(3)
  })
})

// ---------------------------------------------------------------------------------------------------------------

describe('two dictation pieces at the same moment for the same advocate', () => {
  it('cannot both pass a limit that fits only one of them', async () => {
    const s = setup({ limits: limitsOf(5, 100) })
    const [first, second] = await Promise.all([
      send(s, bodyFor(AUDIO_3S, 3_000)),
      send(s, bodyFor(AUDIO_3S, 3_000)),
    ])
    expect([first.status, second.status].sort()).toEqual([200, 429])
    const winner = first.status === 200 ? first : second
    const loser = first.status === 200 ? second : first
    expect(winner.json).toEqual({ text: 'made-up words', secondsLeftToday: 2 })
    expect(loser.status).toBe(429)
    expect(loser.json).toEqual({ error: { code: 'dictation_too_long', message: FIXED_TOO_LONG, retryable: false }, secondsLeftToday: 2 })
    expect(s.claims).toHaveLength(2)
    expect(s.rawRun).toHaveBeenCalledTimes(1)
    expect(s.data.get(`dictation:${DAY}:account:${ACCOUNT_A}`)).toBe('3')
    expect(s.data.get(`dictation:${DAY}:total`)).toBe('3')
    expect(await s.left(ACCOUNT_A)).toBe(2)
  })

  it('lets in only the number of pieces the room holds and refuses the rest', async () => {
    const s = setup({ limits: limitsOf(5, 100) })
    const results = await Promise.all([
      send(s, bodyFor(AUDIO_2S, 2_000)),
      send(s, bodyFor(AUDIO_2S, 2_000)),
      send(s, bodyFor(AUDIO_2S, 2_000)),
    ])
    expect(results.map((r) => r.status).sort()).toEqual([200, 200, 429])
    expect(s.claims).toHaveLength(3)
    expect(s.rawRun).toHaveBeenCalledTimes(2)
    expect(s.data.get(`dictation:${DAY}:account:${ACCOUNT_A}`)).toBe('4')
    expect(s.data.get(`dictation:${DAY}:total`)).toBe('4')
    expect(await s.left(ACCOUNT_A)).toBe(1)
  })

  it('keeps the limit when two mounted requests arrive together through the router wiring', async () => {
    const store = realLedger()
    const aiRun = vi.fn(async () => ({ text: 'made-up words' }))
    const env = mountEnv({
      AI: { run: aiRun },
      LIMITS_JSON: JSON.stringify({
        ...ENV_LIMITS, dictationSecondsPerDayPerAccount: 5, dictationSecondsPerDayTotal: 100,
      }),
      USAGE_LEDGER: store.ns,
    })
    const verify = vi.fn(async (): Promise<VerifyResult> =>
      ({ ok: true, identity: { email: 'advocate@example.com', sub: ACCOUNT_A } }))
    const deps: RouterDeps = {
      verify: verify as unknown as RouterDeps['verify'], fetchJwks: vi.fn(),
      allowList: { isAllowed: vi.fn(async () => true) },
      ledger: createDoLedger(store.ns as unknown as DurableObjectNamespace), now: () => NOW,
    }
    const mounted = (body: string): Request => new Request('https://relay.example/v1/dictate', {
      method: 'POST',
      headers: { authorization: 'Bearer test-token', 'content-type': 'application/json' },
      body,
    })
    const responses = await Promise.all([
      handleRequest(mounted(bodyFor(AUDIO_3S, 3_000)), env, deps),
      handleRequest(mounted(bodyFor(AUDIO_3S, 3_000)), env, deps),
    ])
    expect(responses.map((r) => r.status).sort()).toEqual([200, 429])
    expect(aiRun).toHaveBeenCalledTimes(1)
    expect(store.data.get(`dictation:${DAY}:account:${ACCOUNT_A}`)).toBe('3')
    expect(store.data.get(`dictation:${DAY}:total`)).toBe('3')
  })
})

// ---------------------------------------------------------------------------------------------------------------

describe('the dictation claim: kept once the call started, given back only before', () => {
  it('a finished call settles the claim so the seconds stay used past the unsettled grace time', async () => {
    const s = setup({
      limits: limitsOf(10, 100),
      aiRun: async () => ({ text: 'made-up words', extra: 'not copied' }),
    })
    const r = await send(s, bodyFor(AUDIO_2S, 2_000))
    expect(r.status).toBe(200)
    expect(r.json).toEqual({ text: 'made-up words', secondsLeftToday: 8 })
    expect(s.settles).toHaveLength(1)
    expect(s.releases).toHaveLength(0)
    ageLiveClaims(s.data, DAY, 120_001)
    expect(await s.left(ACCOUNT_A)).toBe(8)
    expect(s.data.get(`dictation:${DAY}:account:${ACCOUNT_A}`)).toBe('2')
  })

  it('a call that failed after it started keeps the claim: settled, not released, still counted after the grace time', async () => {
    const s = setup({
      limits: limitsOf(10, 100),
      aiRun: async () => { throw new Error('provider detail') },
    })
    const r = await send(s, bodyFor(AUDIO_2S, 2_000))
    expect(r.status).toBe(502)
    expect(r.json).toEqual({ error: { code: 'upstream_error', message: FIXED_UPSTREAM_ERROR } })
    expect(s.rawRun).toHaveBeenCalledTimes(1)
    expect(s.settles).toHaveLength(1)
    expect(s.releases).toHaveLength(0)
    ageLiveClaims(s.data, DAY, 120_001)
    expect(await s.left(ACCOUNT_A)).toBe(8)
    expect(s.data.get(`dictation:${DAY}:account:${ACCOUNT_A}`)).toBe('2')
  })

  it('a call that timed out after it started keeps the claim', async () => {
    const s = setup({
      limits: limitsOf(10, 100),
      config: { timeoutMs: 5 },
      aiRun: () => new Promise<unknown>(() => undefined),
    })
    const r = await send(s, bodyFor(AUDIO_2S, 2_000))
    expect(r.status).toBe(502)
    expect(r.json.error?.code).toBe('upstream_error')
    expect(s.rawRun).toHaveBeenCalledTimes(1)
    expect(s.settles).toHaveLength(1)
    expect(s.releases).toHaveLength(0)
    ageLiveClaims(s.data, DAY, 120_001)
    expect(await s.left(ACCOUNT_A)).toBe(8)
  })

  it('a speech adapter that throws is treated as a call that may have started, so the claim is kept', async () => {
    const s = setup({
      limits: limitsOf(10, 100),
      speechImpl: async () => { throw new Error('wrapper detail') },
    })
    const r = await send(s, bodyFor(AUDIO_2S, 2_000))
    expect(r.status).toBe(502)
    expect(s.speechSpy).toHaveBeenCalledTimes(1)
    expect(s.settles).toHaveLength(1)
    expect(s.releases).toHaveLength(0)
    ageLiveClaims(s.data, DAY, 120_001)
    expect(await s.left(ACCOUNT_A)).toBe(8)
  })

  it('a binding that throws before starting gives the claim back and leaves the full allowance', async () => {
    let calls = 0
    const s = setup({
      limits: limitsOf(10, 100),
      aiRun: () => {
        calls += 1
        if (calls === 1) throw new Error('sync refusal')
        return Promise.resolve({ text: 'made-up words' })
      },
    })
    const r = await send(s, bodyFor(AUDIO_2S, 2_000))
    expect(r.status).toBe(502)
    expect(r.json.error?.code).toBe('upstream_error')
    expect(s.releases).toHaveLength(1)
    expect(s.settles).toHaveLength(0)
    expect(await s.left(ACCOUNT_A)).toBe(10)
    expect(s.data.get(`dictation:${DAY}:account:${ACCOUNT_A}`)).toBe('0')
    expect(s.data.get(`dictation:${DAY}:total`)).toBe('0')
    // The five seconds are really usable again: the next piece fits and is charged normally.
    const next = await send(s, bodyFor(AUDIO_5S, 5_000))
    expect(next.status).toBe(200)
    expect(next.json.secondsLeftToday).toBe(5)
    expect(s.data.get(`dictation:${DAY}:account:${ACCOUNT_A}`)).toBe('5')
  })

  it('a time limit of zero never invokes the binding and gives the claim back', async () => {
    const s = setup({ limits: limitsOf(10, 100), config: { timeoutMs: 0 } })
    const r = await send(s, bodyFor(AUDIO_2S, 2_000))
    expect(r.status).toBe(502)
    expect(s.rawRun).not.toHaveBeenCalled()
    expect(s.releases).toHaveLength(1)
    expect(s.settles).toHaveLength(0)
    expect(await s.left(ACCOUNT_A)).toBe(10)
  })

  it('a used-up free allocation is given back once and answers 503 dictation_service_busy, never dictation_paused', async () => {
    let calls = 0
    const s = setup({
      limits: limitsOf(10, 100),
      aiRun: async () => {
        calls += 1
        if (calls === 1) throw Object.assign(new Error('refused'), { code: 4006 })
        return { text: 'made-up words' }
      },
    })
    const r = await send(s, bodyFor(AUDIO_2S, 2_000))
    expect(r.status).toBe(503)
    expect(r.json).toEqual({
      error: { code: 'dictation_service_busy', message: FIXED_BUSY, retryable: true },
      secondsLeftToday: 10,
    })
    expect(r.json.error?.code).not.toBe('dictation_paused')
    expect(s.releases).toHaveLength(1)
    expect(s.settles).toHaveLength(0)
    expect(await s.left(ACCOUNT_A)).toBe(10)
    expect(s.data.get(`dictation:${DAY}:account:${ACCOUNT_A}`)).toBe('0')
    expect(s.data.get(`dictation:${DAY}:total`)).toBe('0')
    // The seconds really are usable again: the next piece fits and is charged normally.
    const next = await send(s, bodyFor(AUDIO_3S, 3_000))
    expect(next.status).toBe(200)
    expect(next.json.secondsLeftToday).toBe(7)
  })

  it('a used-up free allocation reports the true seconds left after the refund, not the failed charge', async () => {
    let calls = 0
    const s = setup({
      limits: limitsOf(10, 100),
      aiRun: async () => {
        calls += 1
        if (calls === 2) throw Object.assign(new Error('refused'), { code: 4006 })
        return { text: 'made-up words' }
      },
    })
    expect((await send(s, bodyFor(AUDIO_3S, 3_000))).status).toBe(200)
    expect(await s.left(ACCOUNT_A)).toBe(7)
    const busy = await send(s, bodyFor(AUDIO_2S, 2_000))
    expect(busy.status).toBe(503)
    expect(busy.json).toEqual({
      error: { code: 'dictation_service_busy', message: FIXED_BUSY, retryable: true },
      secondsLeftToday: 7,
    })
    expect(await s.left(ACCOUNT_A)).toBe(7)
  })
})

// ---------------------------------------------------------------------------------------------------------------

describe('a forged sound length: the header says short, the packets say long, and the long one is charged', () => {
  it('charges the packets when a WebM container duration and every block timecode lie low', async () => {
    const forged = webmMs(12_000, { containerDurationMs: 1_000, forgeTimecodes: true })
    const s = setup({ limits: limitsOf(100, 100) })
    const r = await send(s, bodyFor(forged, DICTATION_MIN_MS, 'audio/webm'))
    expect(r.status).toBe(200)
    expect(s.claims[0]?.seconds).toBe(12)
    expect(r.json.secondsLeftToday).toBe(88)
    expect(s.data.get(`dictation:${DAY}:account:${ACCOUNT_A}`)).toBe('12')
    expect(s.data.get(`dictation:${DAY}:total`)).toBe('12')
  })

  it('charges the samples when a fragmented MP4 header states one second and the samples hold twelve', async () => {
    const forged = b64(buildMp4({
      durationMs: 12_000, fragmented: true, format: 'Opus', forgeHeaderMs: 1_000,
    }))
    const s = setup({ limits: limitsOf(100, 100) })
    const r = await send(s, bodyFor(forged, DICTATION_MIN_MS, 'audio/mp4'))
    expect(r.status).toBe(200)
    expect(s.claims[0]?.seconds).toBe(12)
    expect(r.json.secondsLeftToday).toBe(88)
    expect(s.data.get(`dictation:${DAY}:account:${ACCOUNT_A}`)).toBe('12')
  })

  it('refuses a forged piece whose real length is over the limit, charging nothing, while a short one fits', async () => {
    const forged = webmMs(12_000, { containerDurationMs: 1_000, forgeTimecodes: true })
    const s = setup({ limits: limitsOf(5, 100) })
    const refused = await send(s, bodyFor(forged, DICTATION_MIN_MS, 'audio/webm'))
    expect(refused.status).toBe(429)
    expect(refused.json).toEqual({ error: { code: 'dictation_too_long', message: FIXED_TOO_LONG, retryable: false }, secondsLeftToday: 5 })
    // It was judged at its real length (12 s), not the half-second the caller stated.
    expect(s.claims[0]?.seconds).toBe(12)
    expect(s.rawRun).not.toHaveBeenCalled()
    expect(s.data.has(`dictation:${DAY}:account:${ACCOUNT_A}`)).toBe(false)
    expect(s.data.has(`dictation:${DAY}:total`)).toBe(false)

    const short = await send(s, bodyFor(AUDIO_5S, 5_000))
    expect(short.status).toBe(200)
    expect(short.json.secondsLeftToday).toBe(0)
    expect(s.rawRun).toHaveBeenCalledTimes(1)
  })
})

// ---------------------------------------------------------------------------------------------------------------

describe('silence: an empty answer text is a good answer and is still charged', () => {
  it('answers an empty text, asks the model with the silence filter, settles and keeps the charge past grace', async () => {
    const s = setup({
      limits: limitsOf(10, 100),
      aiRun: async () => ({ text: '', language: 'en' }),
    })
    const r = await send(s, bodyFor(AUDIO_2S, 2_000))
    expect(r.status).toBe(200)
    expect(r.json).toEqual({ text: '', secondsLeftToday: 8 })
    expect(s.rawRun).toHaveBeenCalledTimes(1)
    const call = s.rawRun.mock.calls[0] as unknown as [string, { vad_filter?: boolean }]
    expect(call[1].vad_filter).toBe(true)
    expect(s.settles).toHaveLength(1)
    expect(s.releases).toHaveLength(0)
    ageLiveClaims(s.data, DAY, 120_001)
    expect(await s.left(ACCOUNT_A)).toBe(8)
    expect(s.data.get(`dictation:${DAY}:account:${ACCOUNT_A}`)).toBe('2')
  })

  it('uses up the last second on silence and refuses the next piece', async () => {
    const s = setup({
      limits: limitsOf(2, 100),
      aiRun: async () => ({ text: '' }),
    })
    const r = await send(s, bodyFor(AUDIO_2S, 2_000))
    expect(r.status).toBe(200)
    expect(r.json).toEqual({ text: '', secondsLeftToday: 0 })
    const next = await send(s, bodyFor(AUDIO_1S, 1_000))
    expect(next.status).toBe(429)
    expect(next.json).toEqual({ error: { code: 'dictation_paused', message: FIXED_PAUSED, retryable: false }, secondsLeftToday: 0 })
    expect(s.rawRun).toHaveBeenCalledTimes(1)
  })
})

// ---------------------------------------------------------------------------------------------------------------

describe('no answer text, sound or prompt words in any log call or error body', () => {
  const ANSWER = 'Zorvan-Quillfeather-answer'
  const PROMPT = 'PROMPT-Zorvan-Secret-words'
  const LEAK = 'Zorvan-Quillfeather-provider-detail'
  const AUDIO_MARK = AUDIO_2S.slice(0, 32)

  const watchConsole = () => (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) =>
    vi.spyOn(console, method).mockImplementation(() => undefined))

  const assertNoLeak = (text: string): void => {
    for (const token of [ANSWER, PROMPT, LEAK, AUDIO_MARK, AUDIO_2S]) expect(text).not.toContain(token)
  }

  const assertFixedErrorBody = (answer: Answer): void => {
    expect(Object.keys(answer.json)).toEqual(['error'])
    const error = answer.json.error as unknown as Record<string, unknown>
    expect(Object.keys(error).sort()).toEqual(['code', 'message'])
    expect(typeof error.message).toBe('string')
  }

  it('stays silent in every console method and answers only fixed words on every failure path', async () => {
    const spies = watchConsole()

    // Success: the answer text is returned to the advocate (and nowhere else); nothing else leaves.
    const ok = setup({ limits: limitsOf(10, 100), aiRun: async () => ({ text: ANSWER, extra: PROMPT }), promptFor: () => PROMPT })
    const done = await send(ok, bodyFor(AUDIO_2S, 2_000))
    expect(done.status).toBe(200)
    expect(Object.keys(done.json).sort()).toEqual(['secondsLeftToday', 'text'])
    expect(done.json.text).toBe(ANSWER)
    for (const token of [PROMPT, LEAK, AUDIO_MARK, AUDIO_2S]) expect(done.text).not.toContain(token)

    // A binding rejection carrying the answer, prompt and sound in its message.
    const rejected = setup({
      limits: limitsOf(10, 100), promptFor: () => PROMPT,
      aiRun: async () => { throw new Error(`${ANSWER} ${PROMPT} ${AUDIO_MARK}`) },
    })
    const r1 = await send(rejected, bodyFor(AUDIO_2S, 2_000))
    expect(r1.status).toBe(502)
    assertFixedErrorBody(r1)
    assertNoLeak(r1.text)

    // A synchronous binding throw carrying the same words.
    const syncThrow = setup({
      limits: limitsOf(10, 100), promptFor: () => PROMPT,
      aiRun: () => { throw new Error(`${ANSWER} ${PROMPT} ${AUDIO_MARK}`) },
    })
    const r2 = await send(syncThrow, bodyFor(AUDIO_2S, 2_000))
    expect(r2.status).toBe(502)
    assertFixedErrorBody(r2)
    assertNoLeak(r2.text)

    // A used-up allocation rejection carrying the words: busy, never the advocate's own day.
    const usedUp = setup({
      limits: limitsOf(10, 100), promptFor: () => PROMPT,
      aiRun: async () => { throw Object.assign(new Error(`${ANSWER} ${PROMPT}`), { code: 4006 }) },
    })
    const r3 = await send(usedUp, bodyFor(AUDIO_2S, 2_000))
    expect(r3.status).toBe(503)
    expect(r3.json).toEqual({
      error: { code: 'dictation_service_busy', message: FIXED_BUSY, retryable: true },
      secondsLeftToday: 10,
    })
    assertNoLeak(r3.text)

    // The speech adapter itself throwing with the words.
    const wrapperThrow = setup({
      limits: limitsOf(10, 100), promptFor: () => PROMPT,
      speechImpl: async () => { throw new Error(`${ANSWER} ${PROMPT}`) },
    })
    const r4 = await send(wrapperThrow, bodyFor(AUDIO_2S, 2_000))
    expect(r4.status).toBe(502)
    assertFixedErrorBody(r4)
    assertNoLeak(r4.text)

    // The ledger rejecting the claim with the words.
    const ledgerDown = setup({ limits: limitsOf(10, 100), claimRejects: new Error(`${ANSWER} ${PROMPT}`) })
    const r5 = await send(ledgerDown, bodyFor(AUDIO_2S, 2_000))
    expect(r5.status).toBe(503)
    expect(r5.json).toEqual({ error: { code: 'upstream_unavailable', message: FIXED_UPSTREAM_UNAVAILABLE } })
    assertFixedErrorBody(r5)
    assertNoLeak(r5.text)

    // Geometry failures that echo nothing of what was sent: an extra field carrying the answer, and bad base64.
    const plain = setup({ limits: limitsOf(10, 100) })
    const r6 = await send(plain, bodyOf({ extra: ANSWER }))
    expect(r6.status).toBe(400)
    assertFixedErrorBody(r6)
    assertNoLeak(r6.text)
    const r7 = await send(plain, bodyOf({ audio: '!!!!' }))
    expect(r7.status).toBe(400)
    assertFixedErrorBody(r7)
    assertNoLeak(r7.text)

    // A wrong method.
    const methodRes = await handleDictate(makeReq(undefined, { method: 'PUT' }), ENV, plain.deps)
    const methodText = await methodRes.text()
    expect(methodRes.status).toBe(405)
    assertNoLeak(methodText)

    for (const spy of spies) expect(spy).not.toHaveBeenCalled()
  })
})

// ---------------------------------------------------------------------------------------------------------------

describe('wrong method, wrong type, oversized body and bad base64', () => {
  it.each(['PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const)(
    '%s is 405 method_not_allowed and spends nothing', async (method) => {
      const s = setup()
      const res = await handleDictate(makeReq(undefined, { method }), ENV, s.deps)
      expect(res.status).toBe(405)
      expect(await res.json()).toEqual({ error: { code: 'method_not_allowed', message: FIXED_METHOD } })
      nothingSpent(s)
    },
  )

  const wrongBodies: [string, string][] = [
    ['JSON null', 'null'],
    ['JSON true', 'true'],
    ['JSON number', '42'],
    ['JSON string', '"text"'],
    ['JSON array', '[]'],
    ['JSON array with an object', '[{}]'],
    ['an empty object', '{}'],
    ['a missing audio field', JSON.stringify({ mime: 'audio/webm', language: 'en', durationMs: 1_000 })],
    ['a missing mime field', JSON.stringify({ audio: AUDIO_1S, language: 'en', durationMs: 1_000 })],
    ['a missing durationMs field', JSON.stringify({ audio: AUDIO_1S, mime: 'audio/webm', language: 'en' })],
    ['audio null', bodyOf({ audio: null })],
    ['audio array', bodyOf({ audio: ['AAAA'] })],
    ['audio object', bodyOf({ audio: { b64: 'AAAA' } })],
    ['audio boolean', bodyOf({ audio: true })],
    ['mime null', bodyOf({ mime: null })],
    ['mime number', bodyOf({ mime: 7 })],
    ['mime array', bodyOf({ mime: ['audio/webm'] })],
    ['mime empty', bodyOf({ mime: '' })],
    ['language null', bodyOf({ language: null })],
    ['language array', bodyOf({ language: ['en'] })],
    ['language boolean', bodyOf({ language: true })],
    ['language empty', bodyOf({ language: '' })],
    ['language upper case', bodyOf({ language: 'EN' })],
    ['durationMs null', bodyOf({ durationMs: null })],
    ['durationMs boolean', bodyOf({ durationMs: true })],
    ['durationMs array', bodyOf({ durationMs: [1_000] })],
    ['durationMs object', bodyOf({ durationMs: {} })],
    ['an extra field', bodyOf({ extra: 'x' })],
  ]

  it.each(wrongBodies)('%s is 400 bad_request after sign-in, before any claim or call', async (_name, raw) => {
    const s = setup()
    const r = await send(s, raw)
    expect(r.status).toBe(400)
    expect(r.json).toEqual({ error: { code: 'bad_request', message: FIXED_BAD_REQUEST } })
    signedInOnly(s)
  })

  it('accepts audio exactly at the configured base64 cap and refuses one character over with 413 after sign-in, before any claim', async () => {
    const exact = setup({ config: { maxAudioBase64Chars: AUDIO_1S.length } })
    const ok = await send(exact, bodyFor(AUDIO_1S, 1_000))
    expect(ok.status).toBe(200)
    expect(exact.rawRun).toHaveBeenCalledTimes(1)

    const over = setup({ config: { maxAudioBase64Chars: AUDIO_1S.length - 1 } })
    const refused = await send(over, bodyFor(AUDIO_1S, 1_000))
    expect(refused.status).toBe(413)
    expect(refused.json).toEqual({ error: { code: 'payload_too_large', message: FIXED_TOO_LARGE } })
    signedInOnly(over)
  })

  it('refuses Content-Length one byte over the body limit before reading, and non-numeric values with 400', async () => {
    const maxBody = 2_000 + 1_024
    const over = setup({ config: { maxAudioBase64Chars: 2_000 } })
    const res = await handleDictate(
      makeReq(bodyOf(), { headers: { 'content-length': String(maxBody + 1) } }), ENV, over.deps,
    )
    expect(res.status).toBe(413)
    expect(await res.json()).toEqual({ error: { code: 'payload_too_large', message: FIXED_TOO_LARGE } })
    signedInOnly(over)

    for (const bad of ['-1', '12.5', 'abc', '1e3', '', '_5', '12 34']) {
      const s = setup({ config: { maxAudioBase64Chars: 2_000 } })
      const badRes = await handleDictate(
        makeReq(bodyOf(), { headers: { 'content-length': bad } }), ENV, s.deps,
      )
      expect(badRes.status, JSON.stringify(bad)).toBe(400)
      expect(await badRes.json()).toEqual({ error: { code: 'bad_request', message: FIXED_BAD_REQUEST } })
      signedInOnly(s)
    }
  })

  it('reads the whole body when Content-Length fits: one byte over the limit is 413, exactly at it is parsed', async () => {
    const maxBody = 2_000 + 1_024
    const lying = setup({ config: { maxAudioBase64Chars: 2_000 } })
    const overRes = await handleDictate(
      makeReq(' '.repeat(maxBody + 1), { headers: { 'content-length': String(maxBody) } }), ENV, lying.deps,
    )
    expect(overRes.status).toBe(413)
    expect(await overRes.json()).toEqual({ error: { code: 'payload_too_large', message: FIXED_TOO_LARGE } })
    signedInOnly(lying)

    const exact = setup({ config: { maxAudioBase64Chars: 2_000 } })
    const exactRes = await handleDictate(
      makeReq(' '.repeat(maxBody), { headers: { 'content-length': String(maxBody) } }), ENV, exact.deps,
    )
    expect(exactRes.status).toBe(400)
    expect(await exactRes.json()).toEqual({ error: { code: 'bad_request', message: FIXED_BAD_REQUEST } })
    signedInOnly(exact)

    const noHeader = setup({ config: { maxAudioBase64Chars: 2_000 } })
    const noHeaderRes = await handleDictate(makeReq(' '.repeat(maxBody + 1)), ENV, noHeader.deps)
    expect(noHeaderRes.status).toBe(413)
    expect(await noHeaderRes.json()).toEqual({ error: { code: 'payload_too_large', message: FIXED_TOO_LARGE } })
    signedInOnly(noHeader)
  })

  it.each([
    ['a length that is not a multiple of four', 'AAA'],
    ['five characters', 'AAAAA'],
    ['non-base64 characters', '!!!!'],
    ['a url-safe dash', 'AA-A'],
    ['a url-safe underscore', 'AA_A'],
    ['a space inside', 'ab cd'],
    ['padding in the middle', 'AA==AA'],
    ['triple padding', 'A==='],
    ['only padding', '===='],
    ['padding on a non-final block', 'AA=A'],
    ['non-ASCII characters', 'éééé'],
    ['a newline inside', 'AAAA\nAAAA'],
  ])('%s is refused with 400 after sign-in, with no claim and no call', async (_name, audio) => {
    const s = setup()
    const r = await send(s, bodyOf({ audio }))
    expect(r.status).toBe(400)
    expect(r.json).toEqual({ error: { code: 'bad_request', message: FIXED_BAD_REQUEST } })
    signedInOnly(s)
  })

  it('valid base64 that is not a supported sound container is refused after sign-in', async () => {
    const s = setup()
    const r = await send(s, bodyOf({ audio: 'AAAA' }))
    expect(r.status).toBe(400)
    expect(r.json).toEqual({ error: { code: 'bad_request', message: FIXED_BAD_REQUEST } })
    signedInOnly(s)
  })
})

describe('a repeated piece id over the real ledger and route (Sol 8)', () => {
  it('answers a live reservation as 503 retryable without a speech call or a second charge', async () => {
    const s = setup()
    const reserve = await s.counted.ledger.claimDictation(ACCOUNT_A, s.day, 1, s.limits, 'piece-live-h')
    expect(reserve.ok).toBe(true)
    expect(await s.left()).toBe(99)
    const r = await send(s, bodyOf({ pieceId: 'piece-live-h' }))
    expect(r.status).toBe(503)
    expect(r.json).toEqual({
      error: {
        code: 'dictation_service_busy',
        message: 'This piece is still being processed. Try again in a little while.',
        retryable: true,
      },
      secondsLeftToday: 99,
    })
    expect(s.speechSpy).not.toHaveBeenCalled()
    expect(s.settles).toHaveLength(0)
    expect(s.dispatches).toHaveLength(0)
    // Still one reservation of one second, never a second charge.
    expect(await s.left()).toBe(99)
    expect(JSON.parse(s.data.get(`dictation:${s.day}:account:${ACCOUNT_A}`) ?? 'null')).toBe(1)
  })

  it('a refund recorded yesterday is completed before the next-day retry, which is charged once', async () => {
    const s = setup({ now: () => new Date('2026-12-16T00:00:05Z') })
    const first = await s.counted.ledger.claimDictation(ACCOUNT_A, DAY, 1, s.limits, 'piece-rf-h')
    if (!first.ok) throw new Error('expected claim')
    await s.counted.ledger.dispatchDictation(ACCOUNT_A, DAY, first.claimId, 'piece-rf-h')
    await s.counted.ledger.markDictationRefund(ACCOUNT_A, DAY, first.claimId, 'piece-rf-h')
    expect(s.data.has(`dictation:${DAY}:refund:${ACCOUNT_A}`)).toBe(true)
    const r = await send(s, bodyOf({ pieceId: 'piece-rf-h' }))
    expect(r.status).toBe(200)
    expect(r.json.text).toBe('made-up words')
    expect(s.speechSpy).toHaveBeenCalledTimes(1)
    // Yesterday's refund landed: its counters, marker, claim and piece record are gone.
    expect(JSON.parse(s.data.get(`dictation:${DAY}:account:${ACCOUNT_A}`) ?? 'null')).toBe(0)
    expect(JSON.parse(s.data.get(`dictation:${DAY}:total`) ?? 'null')).toBe(0)
    expect(s.data.has(`dictation:${DAY}:refund:${ACCOUNT_A}`)).toBe(false)
    expect(s.data.has(`dictation:${DAY}:piece:${ACCOUNT_A}:piece-rf-h`)).toBe(false)
    // Today's retry is charged once and settled.
    const today = '2026-12-16'
    expect(JSON.parse(s.data.get(`dictation:${today}:account:${ACCOUNT_A}`) ?? 'null')).toBe(1)
    expect(JSON.parse(s.data.get(`dictation:${today}:total`) ?? 'null')).toBe(1)
    expect(JSON.parse(s.data.get(`dictation:${today}:piece:${ACCOUNT_A}:piece-rf-h`) ?? 'null')).toEqual({
      state: 'settled', textLength: 'made-up words'.length,
    })
  })

  it('a failed speech call settles null and a repeat answers 409 dictation_piece_failed with the seconds unchanged', async () => {
    const s = setup({
      limits: limitsOf(10, 100),
      speechImpl: async () => { throw new Error('provider failed') },
    })
    const body = bodyOf({ audio: AUDIO_2S, durationMs: 2_000, pieceId: 'piece-fail-h' })
    const first = await send(s, body)
    expect(first.status).toBe(502)
    expect(first.json.error?.code).toBe('upstream_error')
    expect(s.speechSpy).toHaveBeenCalledTimes(1)
    expect(s.settles).toHaveLength(1)
    expect(s.settles[0]).toMatchObject({
      account: ACCOUNT_A, day: s.day, pieceId: 'piece-fail-h', textLength: null,
    })
    expect(await s.left()).toBe(8)
    expect(JSON.parse(s.data.get(`dictation:${s.day}:piece:${ACCOUNT_A}:piece-fail-h`) ?? 'null')).toEqual({
      state: 'settled', textLength: null,
    })
    const repeat = await send(s, body)
    expect(repeat.status).toBe(409)
    expect(repeat.json).toEqual({
      error: {
        code: 'dictation_piece_failed',
        message: 'The speech service failed on this piece and no text was made. Try again to send it as a new piece.',
        retryable: true,
      },
      secondsLeftToday: 8,
    })
    expect(s.speechSpy).toHaveBeenCalledTimes(1)
    expect(await s.left()).toBe(8)
  })

  it('a failed speech call whose settle throws leaves the piece dispatched, so a repeat answers dictation_piece_charged', async () => {
    const s = setup({
      limits: limitsOf(10, 100),
      speechImpl: async () => { throw new Error('provider failed') },
    })
    s.deps.dictationLedger = {
      ...s.counted.ledger,
      settleDictation: async () => { throw new Error('settle down') },
    } as unknown as DictationRouteDeps['dictationLedger']
    const body = bodyOf({ audio: AUDIO_2S, durationMs: 2_000, pieceId: 'piece-settle-throws-h' })
    const first = await send(s, body)
    expect(first.status).toBe(502)
    expect(first.json.error?.code).toBe('upstream_error')
    expect(s.speechSpy).toHaveBeenCalledTimes(1)
    expect(await s.left()).toBe(8)
    const repeat = await send(s, body)
    expect(repeat.status).toBe(409)
    expect(repeat.json).toEqual({
      error: {
        code: 'dictation_piece_charged',
        message: 'This piece was already charged. Its text was not kept, so dictate it again as a new piece.',
        retryable: false,
      },
      secondsLeftToday: 8,
    })
    expect(s.speechSpy).toHaveBeenCalledTimes(1)
    expect(await s.left()).toBe(8)
  })
})
