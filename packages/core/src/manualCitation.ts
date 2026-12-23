// Q5 manual citation: "I confirmed this judgment by hand" for a judgment Indian Kanoon cannot fetch.
//
// The advocate pastes the supporting passage (at most 4000 characters), its paragraph number and an https source
// link, and ticks the affirmation. The stored record keeps a SHA-256 digest of the passage, never the passage text:
// the pasted text stays in the browser and is never sent to the relay or to a model.
import type { IsoDateTime } from './types'
import type { ManualConfirmationRecord } from './citations'
import { contextText, sha256Hex } from './checks'

export const MAX_MANUAL_PASSAGE = 4000 as const
export const MAX_MANUAL_PARAGRAPH = 80 as const
export const MAX_SOURCE_URL = 2048 as const

export interface ManualConfirmationEntry {
  passage: string
  paragraphNumber: string
  sourceUrl: string
  affirmed: true
}

export type ManualConfirmationProblem = 'passage' | 'passage_too_long' | 'paragraph' | 'source_url' | 'not_affirmed'
export type ManualConfirmationVerdict = { ok: true; entry: ManualConfirmationEntry } | { ok: false; problem: ManualConfirmationProblem }

// Counts whole code points, so an emoji is one character and a combining mark is one character of its own.
const codePointLength = (text: string): number => {
  let count = 0
  for (let at = 0; at < text.length;) {
    const cp = text.codePointAt(at) as number
    at += cp > 0xffff ? 2 : 1
    count += 1
  }
  return count
}

// A paragraph number is a positive whole number in ASCII digits: never zero, negative, fractional or Devanagari.
const isParagraphNumber = (value: string): boolean =>
  value !== '' && value.length <= MAX_MANUAL_PARAGRAPH && !LINE_BREAKS.test(value)
  && /^[0-9]+$/.test(value) && /[1-9]/.test(value)

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const LINE_BREAKS = /[\n\r\u2028\u2029]/
const HASH = /^[0-9a-f]{64}$/
const ISO_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:Z|[+-](\d{2}):(\d{2}))$/
// A date and time that names a real instant: the fields are in range and the day exists in that month.
const isRealIsoDateTime = (value: string): boolean => {
  const match = ISO_DATE_TIME.exec(value)
  if (match === null) return false
  const year = Number(match[1]); const month = Number(match[2]); const day = Number(match[3])
  const hour = Number(match[4]); const minute = Number(match[5]); const second = Number(match[6])
  const offHour = match[7] === undefined ? 0 : Number(match[7])
  const offMinute = match[8] === undefined ? 0 : Number(match[8])
  if (month < 1 || month > 12 || hour > 23 || minute > 59 || second > 59) return false
  if (offHour > 23 || offMinute > 59) return false
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  return day >= 1 && day <= (days[month - 1] ?? 0)
}
// A link carries no control character, no spacing character (edge or embedded) and no invisible format mark.
// eslint-disable-next-line no-control-regex -- refusing control characters is the point of this check
const UNSAFE_URL_CHAR = /[\u0000-\u001f\u007f-\u009f\s\u200b-\u200f\u202a-\u202e\u2060\ufeff]/
// The form trims ordinary spaces around a field; tabs and other controls are left for the checks below to refuse.
const trimSpaces = (value: string): string => value.replace(/^ +| +$/g, '')

/** The one source link rule: an absolute https address with a host and no embedded credentials. */
export const isHttpsSourceUrl = (raw: string): boolean => {
  if (typeof raw !== 'string' || raw === '' || raw.length > MAX_SOURCE_URL) return false
  if (UNSAFE_URL_CHAR.test(raw)) return false
  // Require the literal https:// prefix and reject an empty authority, protocol-relative forms and userinfo.
  if (!/^https:\/\//i.test(raw)) return false
  const authority = raw.slice('https://'.length).split(/[/?#\\]/, 1)[0] ?? ''
  if (authority === '' || authority.includes('@')) return false
  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    return false
  }
  return parsed.protocol === 'https:' && parsed.hostname !== '' && parsed.username === '' && parsed.password === ''
}

/** Checks what the form hands over. Trims the passage, paragraph number and link. */
export const validateManualConfirmation = (raw: unknown): ManualConfirmationVerdict => {
  if (!isObject(raw)) return { ok: false, problem: 'passage' }
  const passage = typeof raw.passage === 'string' ? raw.passage.trim() : ''
  if (passage === '') return { ok: false, problem: 'passage' }
  if (codePointLength(passage) > MAX_MANUAL_PASSAGE) return { ok: false, problem: 'passage_too_long' }
  const paragraphNumber = typeof raw.paragraphNumber === 'string' ? trimSpaces(raw.paragraphNumber) : ''
  if (!isParagraphNumber(paragraphNumber)) return { ok: false, problem: 'paragraph' }
  const sourceUrl = typeof raw.sourceUrl === 'string' ? trimSpaces(raw.sourceUrl) : ''
  if (!isHttpsSourceUrl(sourceUrl)) return { ok: false, problem: 'source_url' }
  if (raw.affirmed !== true) return { ok: false, problem: 'not_affirmed' }
  return { ok: true, entry: { passage, paragraphNumber, sourceUrl, affirmed: true } }
}

/** Builds the record kept in the draft: a digest of the passage, never the passage itself. */
export const manualConfirmationRecord = async (authorityId: string, entry: ManualConfirmationEntry,
  confirmedAt: IsoDateTime): Promise<ManualConfirmationRecord> => ({
  authorityId,
  paragraphNumber: entry.paragraphNumber,
  sourceUrl: entry.sourceUrl,
  passageHash: await sha256Hex(contextText(entry.passage)),
  affirmed: true,
  confirmedAt,
})

// The stored fields one record may hold, rebuilt field by field. A damaged record is dropped, never kept.
const cleanRecord = (raw: unknown): ManualConfirmationRecord | null => {
  if (!isObject(raw)) return null
  if (typeof raw.authorityId !== 'string' || raw.authorityId.trim() === '' || raw.authorityId.length > 1024) return null
  const paragraphNumber = typeof raw.paragraphNumber === 'string' ? trimSpaces(raw.paragraphNumber) : ''
  if (!isParagraphNumber(paragraphNumber)) return null
  const sourceUrl = typeof raw.sourceUrl === 'string' ? trimSpaces(raw.sourceUrl) : ''
  if (!isHttpsSourceUrl(sourceUrl)) return null
  if (typeof raw.passageHash !== 'string' || !HASH.test(raw.passageHash)) return null
  if (raw.affirmed !== true) return null
  if (typeof raw.confirmedAt !== 'string' || !isRealIsoDateTime(raw.confirmedAt)) return null
  return { authorityId: raw.authorityId, paragraphNumber, sourceUrl, passageHash: raw.passageHash,
    affirmed: true, confirmedAt: raw.confirmedAt }
}

/** Reads stored manual confirmations: keeps only well-formed ones, one per authority (latest wins). Never throws. */
export const sanitizeManualConfirmations = (raw: unknown): ManualConfirmationRecord[] => {
  if (!Array.isArray(raw)) return []
  const kept = new Map<string, ManualConfirmationRecord>()
  for (const item of raw) {
    const record = cleanRecord(item)
    if (record === null) continue
    const earlier = kept.get(record.authorityId)
    if (earlier !== undefined && Date.parse(earlier.confirmedAt) > Date.parse(record.confirmedAt)) continue
    kept.set(record.authorityId, record)
  }
  return [...kept.values()]
}
