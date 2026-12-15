// POST /v1/dictate. Order: method, configuration, Content-Length and body size, exact shape and sound length,
// sign-in and approval, claim, model call, settle, answer { text, secondsLeftToday }. Once the speech call has
// started, a failure or a timeout keeps the claim; it is given back only when the call was never made or the speech
// service refused before working (a used-up free allocation is dictation_paused and is given back too). No sound,
// text or provider answer is logged or echoed.
import { ERROR_STATUS } from '@arzi/core/api'
import type { ErrorCode } from '@arzi/core/api'
import { DICTATION_LANGUAGES, DICTATION_MAX_MS, DICTATION_MIN_MS } from '@arzi/core/apiDictation'
import type { DictationAnswer, DictationClaim, DictationLanguage, DictationLedger, DictationRequest } from '@arzi/core/apiDictation'
import type { DictationRouteDeps, HandleDictate, SpeechOutcome, SpeechRequest } from '../signatures'
import { decodeBase64Audio, measureSoundMs } from '../dictationSound'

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
/** A body larger than 60 seconds at the recorder's 32 kbit per second (4,000 bytes a second) is refused as too large. */
const MAX_SOUND_SECONDS = 60
const MAX_AUDIO_BYTES = MAX_SOUND_SECONDS * 4_000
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

type Shape =
  | { ok: true; value: DictationRequest; measuredMs: number }
  | { ok: false; tooLarge: boolean }

/**
 * Exactly four fields, all valid. Audio over the configured base64 cap is a payload that is too large. The sound
 * itself must be one of the recorder's containers, match the stated base type, be measurable from its bytes and
 * not last longer than maxChunkMs; anything else is refused before sign-in with the fixed bad request answer.
 */
const parseRequest = (
  value: unknown,
  allowedMime: readonly string[],
  maxAudioBase64Chars: number,
  maxChunkMs: number,
): Shape => {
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
  const bytes = decodeBase64Audio(audio)
  if (bytes === null) return { ok: false, tooLarge: false }
  const base = baseMime(mime)
  const measuredMs = measureSoundMs(base, bytes)
  if (measuredMs === null || measuredMs > maxChunkMs) return { ok: false, tooLarge: false }
  return { ok: true, value: { audio, mime, language, durationMs }, measuredMs }
}

/**
 * One dictation piece: the configuration is checked first, then body bytes before parsing, then the exact
 * shape and sound length, then sign-in. The claim is taken once before the model call. A failure or timeout
 * after the call started keeps the claim; it is given back only when no call was made or the service refused
 * before working.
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
  const parsed = parseRequest(raw, config.allowedMime, config.maxAudioBase64Chars, config.maxChunkMs)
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
  const measuredSeconds = Math.ceil(parsed.measuredMs / 1000)
  const seconds = Math.max(statedSeconds, measuredSeconds)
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
    // A throwing wrapper may have reached the service, so the claim is kept like any other failed call.
    outcome = { ok: false, reason: 'failed' }
  }

  const settling = ledger as DictationLedger & { settleDictation?: (account: string, day: string, claimId: string) => Promise<void> }
  const settleClaim = async (): Promise<void> => {
    if (typeof settling.settleDictation !== 'function') return
    try {
      await settling.settleDictation(auth.account, day, claim.claimId)
    } catch {
      // The answer goes out either way; an unsettled claim is counted back after its grace time.
    }
  }

  if (!outcome.ok) {
    // Only a call never made or refused before working gives the claim back.
    if (outcome.reason === 'allocation_used_up' || outcome.reason === 'not_started') {
      const released = (async () => {
        try {
          await ledger.releaseDictation(auth.account, day, claim.claimId)
        } catch {
          /* The refusal goes out either way; the claim stays counted rather than hiding the failure. */
        }
      })()
      deps.waitUntil(released)
      await released
    } else {
      // The sound may have reached the speech service: keep the seconds counted by settling the claim.
      await settleClaim()
    }
    return outcome.reason === 'allocation_used_up'
      ? fail(deps, 'dictation_paused', MESSAGES.paused)
      : fail(deps, 'upstream_error', MESSAGES.upstreamError)
  }

  // A good answer settles the claim: it stays used even after the grace time of an unsettled claim.
  await settleClaim()
  const answer: DictationAnswer = { text: outcome.text, secondsLeftToday: claim.secondsLeft }
  return deps.respond(200, answer)
}
