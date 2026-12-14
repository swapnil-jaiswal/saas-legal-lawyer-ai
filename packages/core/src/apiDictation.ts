// Dictation: the shapes the site and the relay share. Speech goes through the relay to a speech model and comes back as
// text; neither the sound nor the text is ever stored or logged.

export const DICTATE_PATH = '/v1/dictate'

/** 'mix': Hindi and English in one breath. */
export type DictationLanguage = 'en' | 'hi' | 'mix'
export const DICTATION_LANGUAGES: readonly DictationLanguage[] = ['en', 'hi', 'mix']

export const DICTATION_MIN_MS = 500
export const DICTATION_MAX_MS = 35_000

/** POST /v1/dictate, signed in. audio: base64 of ONE complete sound file. */
export interface DictationRequest { audio: string; mime: string; language: DictationLanguage; durationMs: number }
export interface DictationAnswer { text: string; secondsLeftToday: number }
/** The block /v1/me carries. enabled false: the site shows no button. */
export interface DictationStatus { enabled: boolean; secondsLeftToday: number }

/** Settings of the relay (DICTATION_CONFIG_JSON). Every field is required; anything missing or odd means dictation is OFF. */
export interface DictationConfig {
  enabled: boolean; model: string; maxChunkMs: number; maxAudioBase64Chars: number; allowedMime: readonly string[]
  timeoutMs: number
}
export type ParseDictationConfig = (raw: string | undefined) => DictationConfig | null
/** Two fields of LIMITS_JSON. null when one is missing, not a whole number or not above 0: dictation is OFF. */
export interface DictationLimits { secondsPerDayPerAccount: number; secondsPerDayTotal: number }
export type ParseDictationLimits = (limitsJson: string | undefined) => DictationLimits | null

/** The ledger's part. day: UTC day 'YYYY-MM-DD'. A claim is taken in one step for the account and for all together. */
export type DictationClaim = { ok: true; claimId: string; secondsLeft: number } | { ok: false; secondsLeft: number }
export interface DictationLedger {
  claimDictation(account: string, day: string, seconds: number, limits: DictationLimits): Promise<DictationClaim>
  /** Gives exactly this claim back, once; an unknown or used claim changes nothing. */
  releaseDictation(account: string, day: string, claimId: string): Promise<void>
  dictationLeft(account: string, day: string, limits: DictationLimits): Promise<number>
}
