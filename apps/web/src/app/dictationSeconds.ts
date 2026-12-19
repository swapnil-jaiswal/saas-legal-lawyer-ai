// One /v1/dictate answer carries the seconds left today. The app reads that number off the answer so the minutes beside
// the Dictate button move after every dictated piece, without asking /v1/me again or making a request of its own each second.
export const DICTATE_END = '/v1/dictate'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Whole seconds left today from a /v1/dictate answer body, or null when the body does not carry a finite number. */
export const secondsLeftFromDictationAnswer = (body: unknown): number | null => {
  if (!isRecord(body)) return null
  const seconds = body['secondsLeftToday']
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return null
  return Math.max(0, Math.floor(seconds))
}

/** True for the URL of a dictated piece: the relay's dictation path, with or without a trailing slash. */
export const isDictationUrl = (url: string): boolean => {
  const bare = url.replace(/\/+$/, '')
  return bare.endsWith(DICTATE_END)
}
