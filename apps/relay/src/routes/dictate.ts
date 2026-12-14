// POST /v1/dictate. Order: method, configuration, Content-Length and body size, exact shape, sign-in and
// approval, claim, model call, settle, answer { text, secondsLeftToday }. A failed call gives the claim back; a
// used-up free allocation is dictation_paused and gives it back too. No sound, text or provider answer is logged
// or echoed.
import { ERROR_STATUS } from '@arzi/core/api'
import type { ErrorCode } from '@arzi/core/api'
import { DICTATION_LANGUAGES, DICTATION_MAX_MS, DICTATION_MIN_MS } from '@arzi/core/apiDictation'
import type { DictationAnswer, DictationClaim, DictationLanguage, DictationLedger, DictationRequest } from '@arzi/core/apiDictation'
import type { DictationRouteDeps, HandleDictate, SpeechOutcome, SpeechRequest } from '../signatures'

/** Fixed texts only: no audio, text or provider answer ever reaches an answer. */
const MESSAGES = {
  badRequest: 'The request is missing a valid field.',
  methodNotAllowed: 'This route does not take that method.',
  payloadTooLarge: 'The request is too large.',
  notConfigured: 'This feature is not configured.',
  paused: "Today's dictation time is used up. It starts again tomorrow.",
  upstreamUnavailable: 'A service the relay needs could not be reached.',
  upstreamError: 'The dictation service could not answer this request.',
} as const satisfies Record<string, string>

const BODY_OVERHEAD_BYTES = 1024
const FIELDS = ['audio', 'durationMs', 'language', 'mime'] as const
/** Sound is billed at the bitrate the recorder asks for: 32 kbit per second = 4,000 bytes a second. */
const BYTES_PER_SECOND = 4_000
/** A body whose sound would last more than 60 seconds at that rate is refused as too large. */
const MAX_SOUND_SECONDS = 60
const MAX_AUDIO_BYTES = MAX_SOUND_SECONDS * BYTES_PER_SECOND
const MAX_AUDIO_BASE64_CHARS = Math.ceil(MAX_AUDIO_BYTES / 3) * 4

const fail = (deps: DictationRouteDeps, code: ErrorCode, message: string): Response =>
  deps.respond(ERROR_STATUS[code], { error: { code, message } })

const baseMime = (value: string): string => (value.split(';')[0] ?? '').trim().toLowerCase()

/** Bytes described by a base64 string; padding is not sound. */
const base64Bytes = (value: string): number => {
  let padding = 0
  if (value.length >= 1 && value.charCodeAt(value.length - 1) === 61) padding += 1
  if (value.length >= 2 && value.charCodeAt(value.length - 2) === 61) padding += 1
  return Math.max(0, Math.floor((value.length * 3) / 4) - padding)
}

type BodyRead = { ok: true; text: string } | { ok: false; tooLarge: boolean }

/** Reads the body chunk by chunk and stops as soon as it passes the limit. */
const readBody = async (req: Request, maxBytes: number): Promise<BodyRead> => {
  const body = req.body
  if (body === null) return { ok: true, text: '' }
  const reader = body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (value !== undefined) {
        total += value.byteLength
        if (total > maxBytes) {
          try {
            await reader.cancel()
          } catch {
            // The too-large answer goes out either way.
          }
          return { ok: false, tooLarge: true }
        }
        chunks.push(value)
      }
    }
  } catch {
    return { ok: false, tooLarge: false }
  }
  const all = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    all.set(chunk, offset)
    offset += chunk.byteLength
  }
  return { ok: true, text: new TextDecoder().decode(all) }
}

const pad2 = (value: number): string => String(value).padStart(2, '0')

/** The UTC day 'YYYY-MM-DD', the day the daily allowance is kept for. */
export const utcDayKey = (now: Date): string =>
  `${String(now.getUTCFullYear())}-${pad2(now.getUTCMonth() + 1)}-${pad2(now.getUTCDate())}`

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isLanguage = (value: unknown): value is DictationLanguage =>
  typeof value === 'string' && (DICTATION_LANGUAGES as readonly string[]).includes(value)

type Shape = { ok: true; value: DictationRequest } | { ok: false; tooLarge: boolean }

/** Exactly four fields, all valid. Audio over the configured base64 cap is a payload that is too large. */
const parseRequest = (value: unknown, allowedMime: readonly string[], maxAudioBase64Chars: number): Shape => {
  if (!isObject(value)) return { ok: false, tooLarge: false }
  const keys = Object.keys(value)
  if (keys.length !== FIELDS.length || !FIELDS.every((field) => keys.includes(field))) {
    return { ok: false, tooLarge: false }
  }
  const { audio, mime, language, durationMs } = value
  if (typeof audio !== 'string' || audio.length === 0) return { ok: false, tooLarge: false }
  if (audio.length > maxAudioBase64Chars) return { ok: false, tooLarge: true }
  if (base64Bytes(audio) > MAX_AUDIO_BYTES) return { ok: false, tooLarge: true }
  if (typeof mime !== 'string' || !allowedMime.some((allowed) => baseMime(allowed) === baseMime(mime))) {
    return { ok: false, tooLarge: false }
  }
  if (!isLanguage(language)) return { ok: false, tooLarge: false }
  if (typeof durationMs !== 'number' || !Number.isInteger(durationMs)
    || durationMs < DICTATION_MIN_MS || durationMs > DICTATION_MAX_MS) {
    return { ok: false, tooLarge: false }
  }
  return { ok: true, value: { audio, mime, language, durationMs } }
}

/**
 * One dictation piece: the configuration is checked first, then body bytes before parsing, then the exact
 * shape, then sign-in. The claim is taken once before the model call, and a failed or paused call gives it back.
 */
export const handleDictate: HandleDictate = async (req, env, deps) => {
  if (req.method !== 'POST') return fail(deps, 'method_not_allowed', MESSAGES.methodNotAllowed)

  const { ai, config, limits } = deps
  if (ai === null || config === null || !config.enabled || limits === null) {
    return fail(deps, 'not_configured', MESSAGES.notConfigured)
  }

  const maxBodyBytes = Math.min(config.maxAudioBase64Chars, MAX_AUDIO_BASE64_CHARS) + BODY_OVERHEAD_BYTES
  const declared = req.headers.get('content-length')
  if (declared !== null) {
    const trimmed = declared.trim()
    if (!/^[0-9]+$/.test(trimmed)) return fail(deps, 'bad_request', MESSAGES.badRequest)
    if (Number(trimmed) > maxBodyBytes) return fail(deps, 'payload_too_large', MESSAGES.payloadTooLarge)
  }

  let text: string
  try {
    const read = await readBody(req, maxBodyBytes)
    if (!read.ok) {
      return read.tooLarge
        ? fail(deps, 'payload_too_large', MESSAGES.payloadTooLarge)
        : fail(deps, 'bad_request', MESSAGES.badRequest)
    }
    text = read.text
  } catch {
    return fail(deps, 'bad_request', MESSAGES.badRequest)
  }

  let raw: unknown
  try {
    raw = JSON.parse(text) as unknown
  } catch {
    return fail(deps, 'bad_request', MESSAGES.badRequest)
  }
  const parsed = parseRequest(raw, config.allowedMime, config.maxAudioBase64Chars)
  if (!parsed.ok) {
    return parsed.tooLarge
      ? fail(deps, 'payload_too_large', MESSAGES.payloadTooLarge)
      : fail(deps, 'bad_request', MESSAGES.badRequest)
  }
  const request = parsed.value

  const auth = await deps.authorize(req, env, deps)
  if (!auth.ok) return auth.response

  const ledger = deps.dictationLedger
  if (ledger === null) return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)

  const day = utcDayKey(deps.now())
  const statedSeconds = Math.ceil(Math.min(request.durationMs, config.maxChunkMs) / 1000)
  const soundSeconds = Math.ceil(base64Bytes(request.audio) / BYTES_PER_SECOND)
  const seconds = Math.max(statedSeconds, soundSeconds)
  let claim: DictationClaim
  try {
    claim = await ledger.claimDictation(auth.account, day, seconds, limits)
  } catch {
    return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
  }
  if (!claim.ok) return fail(deps, 'dictation_paused', MESSAGES.paused)

  const speechRequest: SpeechRequest = {
    model: config.model,
    audio: request.audio,
    language: request.language === 'mix' ? 'hi' : request.language,
    initialPrompt: deps.promptFor(request.language),
    timeoutMs: config.timeoutMs,
  }
  let outcome: SpeechOutcome
  try {
    outcome = await deps.callSpeech(ai, speechRequest)
  } catch {
    outcome = { ok: false, reason: 'failed' }
  }
  if (!outcome.ok) {
    const released = (async () => {
      try {
        await ledger.releaseDictation(auth.account, day, claim.claimId)
      } catch {
        /* The refusal goes out either way; the claim stays counted rather than hiding the failure. */
      }
    })()
    deps.waitUntil(released)
    await released
    return outcome.reason === 'allocation_used_up'
      ? fail(deps, 'dictation_paused', MESSAGES.paused)
      : fail(deps, 'upstream_error', MESSAGES.upstreamError)
  }

  // A good answer settles the claim: it stays used even after the grace time of an unsettled claim.
  const settling = ledger as DictationLedger & { settleDictation?: (account: string, day: string, claimId: string) => Promise<void> }
  if (typeof settling.settleDictation === 'function') {
    try {
      await settling.settleDictation(auth.account, day, claim.claimId)
    } catch {
      // The answer is still good; an unsettled claim is counted back after its grace time.
    }
  }
  const answer: DictationAnswer = { text: outcome.text, secondsLeftToday: claim.secondsLeft }
  return deps.respond(200, answer)
}
