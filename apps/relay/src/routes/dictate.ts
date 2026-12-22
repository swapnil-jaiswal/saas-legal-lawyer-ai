// POST /v1/dictate. Order: method, configuration, Content-Length and body size, exact shape and stated size,
// sign-in and approval, sound bytes measured, claim, model call, settle, answer { text, secondsLeftToday }. Once the speech call has
// started, a failure or a timeout keeps the claim; it is given back only when the call was never made or the speech
// service refused before working (a used-up free allocation is given back too and answered dictation_service_busy,
// 503 retryable with the real seconds left today, never the advocate's own dictation_paused). When a give-back
// fails twice a refund_pending marker is recorded so the next operation for the account and day completes it. No
// sound, text or provider answer is logged or echoed.
import { ERROR_STATUS } from '@arzi/core/api'
import type { ErrorCode } from '@arzi/core/api'
import { DICTATION_LANGUAGES, DICTATION_MAX_MS, DICTATION_MIN_MS, isDictationWords } from '@arzi/core/apiDictation'
import type { DictationAnswer, DictationLanguage, DictationRequest } from '@arzi/core/apiDictation'
import type { DictationRouteDeps, HandleDictate, SpeechOutcome, SpeechRequest } from '../signatures'
import type { DictationClaimResult, DictationLedgerWithSettle } from '../ledgerDictation'
import { decodeBase64Audio, measureSoundMs } from '../dictationSound'

/** Fixed texts only: no audio, text or provider answer ever reaches an answer. */
const MESSAGES = {
  badRequest: 'The request is missing a valid field.',
  methodNotAllowed: 'This route does not take that method.',
  payloadTooLarge: 'The request is too large.',
  notConfigured: 'This feature is not configured.',
  paused: "Today's dictation time is used up. It starts again tomorrow.",
  servicePaused: 'This service is paused for now by the person who runs the app. Try again later.',
  serviceBusy: 'The speech service is busy. Try again in a little while.',
  tooLong: 'This piece is longer than the dictation time left today.',
  pieceCharged: 'This piece was already charged. Its text was not kept, so dictate it again as a new piece.',
  pieceFailed: 'The speech service failed on this piece and no text was made. Try again to send it as a new piece.',
  piecePending: 'This piece is still being processed. Try again in a little while.',
  upstreamUnavailable: 'A service the relay needs could not be reached.',
  upstreamError: 'The dictation service could not answer this request.',
} as const satisfies Record<string, string>

const BODY_OVERHEAD_BYTES = 1024
const FIELDS = ['audio', 'durationMs', 'language', 'mime'] as const
/** Optional personal words, checked strictly below. */
const WORDS_FIELD = 'words'
/** Optional client-made, random, per-piece id: a repeat of the same account and piece is never charged twice. */
const PIECE_ID = /^[A-Za-z0-9_-]{1,64}$/
/** A body larger than the longest piece at 128 kbit/s (16 bytes per ms) plus 2 KB of container overhead is
 * refused as too large. This covers Safari's audio/mp4 as well as the 64 kbit/s webm and ogg pieces. */
const MAX_AUDIO_BYTES = 16 * DICTATION_MAX_MS + 2048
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

type ParsedDictation = DictationRequest & { pieceId?: string }
type Shape =
  | { ok: true; value: ParsedDictation }
  | { ok: false; tooLarge: boolean }

/**
 * The four required fields, all valid, plus the optional piece id, and the stated size inside its limits. Audio
 * over the configured base64 cap is a payload that is too large. Nothing here decodes or measures the sound:
 * sign-in and approval come first.
 */
const parseRequest = (
  value: unknown,
  allowedMime: readonly string[],
  maxAudioBase64Chars: number,
): Shape => {
  if (!isObject(value)) return { ok: false, tooLarge: false }
  const keys = Object.keys(value)
  if (!FIELDS.every((field) => keys.includes(field))) return { ok: false, tooLarge: false }
  const allowedKeys: readonly string[] = [...FIELDS, 'pieceId', WORDS_FIELD]
  if (!keys.every((field) => allowedKeys.includes(field))) return { ok: false, tooLarge: false }
  const { audio, mime, language, durationMs, pieceId, words } = value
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
  if (pieceId !== undefined && (typeof pieceId !== 'string' || !PIECE_ID.test(pieceId))) {
    return { ok: false, tooLarge: false }
  }
  if (words !== undefined && !isDictationWords(words)) return { ok: false, tooLarge: false }
  return {
    ok: true,
    value: {
      audio, mime, language, durationMs,
      ...(pieceId === undefined ? {} : { pieceId }),
      ...(words === undefined ? {} : { words }),
    },
  }
}

/** A dictation ledger that can dispatch, settle and release: settlement is mandatory, never optional. */
const fullDictationLedger = (candidate: unknown): DictationLedgerWithSettle | null => {
  if (candidate === null || typeof candidate !== 'object') return null
  const ledger = candidate as Partial<DictationLedgerWithSettle>
  if (typeof ledger.claimDictation !== 'function' || typeof ledger.dispatchDictation !== 'function'
    || typeof ledger.releaseDictation !== 'function' || typeof ledger.settleDictation !== 'function'
    || typeof ledger.dictationLeft !== 'function') return null
  return ledger as DictationLedgerWithSettle
}

/**
 * One dictation piece: the configuration is checked first, then body bytes before parsing, then the exact
 * shape and sound length, then sign-in. The claim is taken once before the model call. A failure or timeout
 * after the call started keeps the claim; it is given back only when no call was made or the service refused
 * before working.
 */
export const handleDictate: HandleDictate = async (req, env, deps) => {
  if (req.method !== 'POST') return fail(deps, 'method_not_allowed', MESSAGES.methodNotAllowed)

  // Sign-in and approval come before the body, config or anything else: nothing about the service is revealed to
  // a caller who is not signed in and approved, and no bytes are read for one.
  const auth = await deps.authorize(req, env, deps)
  if (!auth.ok) return auth.response

  const { ai, config, limits } = deps
  if (ai === null || config === null || !config.enabled || limits === null) {
    return fail(deps, 'not_configured', MESSAGES.notConfigured)
  }

  const ledger = fullDictationLedger(deps.dictationLedger)
  if (ledger === null) return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)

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
  const pieceId = request.pieceId

  // Only signed-in, approved sound is decoded and measured; the bytes themselves state the length too.
  const bytes = decodeBase64Audio(request.audio)
  const measuredMs = bytes === null ? null : measureSoundMs(baseMime(request.mime), bytes, config.maxChunkMs)
  if (measuredMs === null || measuredMs > config.maxChunkMs) return fail(deps, 'bad_request', MESSAGES.badRequest)

  const day = utcDayKey(deps.now())
  const statedSeconds = Math.ceil(Math.min(request.durationMs, config.maxChunkMs) / 1000)
  const measuredSeconds = Math.ceil(measuredMs / 1000)
  const seconds = Math.max(statedSeconds, measuredSeconds)
  let claim: DictationClaimResult
  try {
    claim = pieceId === undefined
      ? await ledger.claimDictation(auth.account, day, seconds, limits)
      : await ledger.claimDictation(auth.account, day, seconds, limits, pieceId)
  } catch {
    return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
  }
  if (!claim.ok) {
    // The owner paused dictation on the admin page: 503 service_paused, checked before the day's balance. Nothing was
    // written and no speech call is made.
    if (claim.reason === 'service_paused') {
      return deps.respond(ERROR_STATUS.service_paused, {
        error: { code: 'service_paused', message: MESSAGES.servicePaused, retryable: false },
        secondsLeftToday: claim.secondsLeft,
      })
    }
    // Every refusal carries the seconds left today, so a refused piece never reads as a used-up day.
    if (claim.refused === 'piece_pending') {
      // A live reservation has not charged the advocate yet: answer as in progress, retryable, with no new charge.
      return deps.respond(ERROR_STATUS.dictation_service_busy, {
        error: { code: 'dictation_service_busy', message: MESSAGES.piecePending, retryable: true },
        secondsLeftToday: claim.secondsLeft,
      })
    }
    if (claim.refused === 'piece_charged') {
      return deps.respond(409, {
        error: { code: 'dictation_piece_charged', message: MESSAGES.pieceCharged, retryable: false },
        secondsLeftToday: claim.secondsLeft,
      })
    }
    if (claim.refused === 'piece_failed') {
      // The speech call failed and the ledger settled the piece with no text: Retry may send it as a new piece.
      return deps.respond(ERROR_STATUS.dictation_piece_failed, {
        error: { code: 'dictation_piece_failed', message: MESSAGES.pieceFailed, retryable: true },
        secondsLeftToday: claim.secondsLeft,
      })
    }
    if (claim.secondsLeft > 0) {
      return deps.respond(429, {
        error: { code: 'dictation_too_long', message: MESSAGES.tooLong, retryable: false },
        secondsLeftToday: claim.secondsLeft,
      })
    }
    return deps.respond(429, {
      error: { code: 'dictation_paused', message: MESSAGES.paused, retryable: false },
      secondsLeftToday: 0,
    })
  }

  const speechRequest: SpeechRequest = {
    model: config.model,
    audio: request.audio,
    language: request.language === 'mix' ? 'hi' : request.language,
    initialPrompt: deps.promptFor(request.language),
    timeoutMs: config.timeoutMs,
    ...(request.words === undefined ? {} : { words: request.words }),
  }
  const claimId = claim.claimId

  // The dispatch mark, the speech call and its mandatory settle or release are one promise: it is passed to
  // waitUntil so a client disconnect cannot cancel the settlement, and awaited before the answer goes out.
  const work = (async (): Promise<
    { kind: 'done'; outcome: SpeechOutcome; secondsLeftNow: number } | { kind: 'dispatch_failed' }
  > => {
    let dispatched: boolean
    try {
      dispatched = await ledger.dispatchDictation(auth.account, day, claimId, pieceId)
    } catch {
      // Nothing was called: the claim is still marked never dispatched, so the sweep may return it.
      try {
        await ledger.releaseDictation(auth.account, day, claimId, pieceId)
      } catch {
        /* The sweep gives an undispatched claim back after its grace time. */
      }
      return { kind: 'dispatch_failed' }
    }
    // A claim that was swept or cleaned is not dispatched: never call the speech service with no live charge.
    if (!dispatched) return { kind: 'dispatch_failed' }
    let outcome: SpeechOutcome
    try {
      outcome = await deps.callSpeech(ai, speechRequest)
    } catch {
      // A throwing wrapper may have reached the service, so the claim is kept like any other failed call.
      outcome = { ok: false, reason: 'failed' }
    }
    const giveBack = !outcome.ok && (outcome.reason === 'allocation_used_up' || outcome.reason === 'not_started')
    let secondsLeftNow = claim.secondsLeft
    if (giveBack) {
      // The seconds are only truly back once the release (or a recorded refund_pending marker) has landed.
      let givenBack = false
      try {
        await ledger.releaseDictation(auth.account, day, claimId, pieceId)
        givenBack = true
      } catch {
        try {
          await ledger.releaseDictation(auth.account, day, claimId, pieceId)
          givenBack = true
        } catch {
          // The claim is already marked dispatched, so the sweep will not return it. Record a refund_pending
          // marker so the next operation for this account and day completes the refund.
          const mark = (ledger as Partial<DictationLedgerWithSettle>).markDictationRefund
          if (typeof mark === 'function') {
            try {
              await mark.call(ledger, auth.account, day, claimId, pieceId)
              givenBack = true
            } catch {
              // Nothing more can be done now: the claim stays charged and the answer reports the balance as is.
            }
          }
        }
      }
      if (givenBack) secondsLeftNow = claim.secondsLeft + seconds
    } else {
      try {
        await ledger.settleDictation(auth.account, day, claimId, pieceId, outcome.ok ? outcome.text.length : null)
      } catch {
        // The claim was marked dispatched before the call, so the sweep never refunds it even if this fails.
      }
    }
    return { kind: 'done', outcome, secondsLeftNow }
  })()
  deps.waitUntil(work)
  const done = await work
  if (done.kind === 'dispatch_failed') {
    return deps.respond(ERROR_STATUS.upstream_unavailable, {
      error: { code: 'upstream_unavailable', message: MESSAGES.upstreamUnavailable, retryable: true },
    })
  }
  const outcome = done.outcome

  if (!outcome.ok) {
    // The speech provider's own allocation is used up, not the advocate's day: a distinct, retryable answer with
    // the balance that is really left today (the failed piece's seconds are given back).
    if (outcome.reason === 'allocation_used_up') {
      return deps.respond(ERROR_STATUS.dictation_service_busy, {
        error: { code: 'dictation_service_busy', message: MESSAGES.serviceBusy, retryable: true },
        secondsLeftToday: done.secondsLeftNow,
      })
    }
    return fail(deps, 'upstream_error', MESSAGES.upstreamError)
  }

  const answer: DictationAnswer = { text: outcome.text, secondsLeftToday: claim.secondsLeft }
  return deps.respond(200, answer)
}
