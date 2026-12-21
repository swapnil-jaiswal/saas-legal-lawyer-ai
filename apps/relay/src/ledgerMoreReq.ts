// Admin page: an advocate's request for a larger drafting allowance (`moreReq:<account>`). The key, the stored
// record, the readers and the writers. One open request for each account: a second request while one is open keeps
// askedMs and replaces note and limit, the same request again within ten seconds writes nothing, and a request
// after a closed one opens a new one. The note is cleaned by noteOf and never goes into an error text. Pure: the
// time is an argument, no clock, no storage, no I/O.

export const MORE_REQ_PREFIX = 'moreReq:'
/** Longest note kept, counted by code point so that no emoji is cut. */
export const MORE_REQ_NOTE_MAX_CHARS = 200
/** A repeat of the same request within this many ms after askedMs writes nothing; at exactly this many ms the
 *  window has ended and the record is written. */
export const MORE_REQ_SAME_MS = 10_000

export const moreReqKey = (account: string): string => `${MORE_REQ_PREFIX}${account}`

export type MoreReqState = 'open' | 'done'

/** `moreReq:<account>`, stored exactly as written here: a value of any other shape is damaged. */
export interface MoreReqRecord {
  v: 1
  askedMs: number
  limit: string | null
  note: string
  state: MoreReqState
}

/** What an ask carries: the limit the advocate ran into (null when the form sent none) and the note (may be ''). */
export interface MoreReqAsk {
  limit: string | null
  note: string
}

/** One open request as the admin screen reads it. */
export interface MoreReqOpen {
  account: string
  askedMs: number
  limit: string | null
  note: string
}

export type MoreReqRefused = { ok: false; reason: 'bad_request' }
/** ok: the record as it stands after the call (null from closeRequest when there was none) and the writes, empty
 *  when nothing changed. */
export type MoreReqResult<T> = { ok: true; value: T; writes: Map<string, unknown> } | MoreReqRefused

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** An account id: a non-empty string without a colon (the same rule as the admin note's email), so the key and
 *  an entries list split back exactly. An account is never the email. */
const isAccount = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && !value.includes(':')

/** A stored time: a whole number of ms >= 0. A fraction, a negative, NaN and either infinity are damaged. */
const isTime = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

/** A stored value that does not read back as this file wrote it (same wording as ledger.ts unreadable). The key
 *  carries the account only: the note is never part of an error text. */
const unreadable = (key: string): Error => new Error(`usage ledger storage is unreadable: ${key}`)

const RECORD_FIELDS: ReadonlySet<string> = new Set(['v', 'askedMs', 'limit', 'note', 'state'])

/** A line break: \r\n counts as one, a lone \r, \n or a Unicode line or paragraph separator as one each. */
const LINE_BREAK = /\r\n|[\r\n\u2028\u2029]/g
/** Control characters (\p{Cc}) and format characters (\p{Cf}): the direction marks U+202A-U+202E, U+2066-U+2069,
 *  U+200E, U+200F and U+061C, zero-width space, byte order mark, soft hyphen and the rest of the invisible marks. */
const CONTROL_OR_FORMAT = /[\p{Cc}\p{Cf}]/gu
/** The two joiners Hindi needs, U+200C ZERO WIDTH NON-JOINER and U+200D ZERO WIDTH JOINER, kept as typed. */
const KEPT_JOINERS: ReadonlySet<string> = new Set(['\u200C', '\u200D'])

/**
 * The note as it may be stored and shown: one plain line of at most MORE_REQ_NOTE_MAX_CHARS code points (counted by
 * code point, so an emoji is never cut). Each line break becomes one space, then every control character and
 * format character is removed except the two Hindi joiners (U+200C, U+200D), then the text is trimmed. '' stays ''.
 * null when the value is not a string or the cleaned text is longer than the limit.
 */
export function noteOf(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const oneLine = raw.replace(LINE_BREAK, ' ')
  const cleaned = oneLine.replace(CONTROL_OR_FORMAT, (mark) => (KEPT_JOINERS.has(mark) ? mark : ''))
  const text = cleaned.trim()
  let count = 0
  for (const _ch of text) {
    count += 1
    if (count > MORE_REQ_NOTE_MAX_CHARS) return null
  }
  return text
}

/**
 * One stored value read strictly, or null when it is damaged: not a plain object, a missing or extra field, v other
 * than 1, an askedMs that is not a whole ms >= 0, a limit that is neither a string nor null, a note that is not a
 * string or not already as noteOf returns it, or a state other than 'open' and 'done'. Exported for the admin
 * page's more-requests read, which names such a record's email as unreadable (the key close-request deletes).
 */
export function parseMoreReqRecord(raw: unknown): MoreReqRecord | null {
  if (!isRecord(raw)) return null
  const keys = Object.keys(raw)
  if (keys.length !== RECORD_FIELDS.size || !keys.every((field) => RECORD_FIELDS.has(field))) return null
  const { v, askedMs, limit, note, state } = raw
  if (v !== 1 || !isTime(askedMs)) return null
  if (typeof limit !== 'string' && limit !== null) return null
  if (typeof note !== 'string' || noteOf(note) !== note) return null
  if (state !== 'open' && state !== 'done') return null
  return { v: 1, askedMs, limit, note, state }
}

/** The stored request of this account, or null for none and for a damaged value. Never throws: a damaged value
 *  reads as none, so the pages that show it still open. Returns a fresh copy. */
export function readMoreReq(values: ReadonlyMap<string, unknown>, account: string): MoreReqRecord | null {
  if (!isAccount(account)) return null
  return parseMoreReqRecord(values.get(moreReqKey(account)))
}

/** Every readable open request among stored entries, oldest first (askedMs, then account), damaged ones and entries
 *  of other keys skipped. One entry is one stored pair [key, value] as the storage lists it. */
export function openRequests(entries: [string, unknown][]): MoreReqOpen[] {
  const open: MoreReqOpen[] = []
  for (const [key, raw] of entries) {
    if (typeof key !== 'string' || !key.startsWith(MORE_REQ_PREFIX)) continue
    const account = key.slice(MORE_REQ_PREFIX.length)
    if (!isAccount(account)) continue
    const record = parseMoreReqRecord(raw)
    if (record === null || record.state !== 'open') continue
    open.push({ account, askedMs: record.askedMs, limit: record.limit, note: record.note })
  }
  return open.sort((a, b) => a.askedMs - b.askedMs || (a.account < b.account ? -1 : a.account > b.account ? 1 : 0))
}

function refused(): MoreReqRefused {
  return { ok: false, reason: 'bad_request' }
}

/**
 * askForMore: `moreReq:<account>`.
 * - account: a non-empty string without a colon; req.limit: a string or null; req.note: a string that passes
 *   noteOf; nowMs: a whole ms >= 0. Anything else is bad_request and nothing is written.
 * - No request, or the last one is done: a new open request is written with askedMs = nowMs.
 * - One is open: askedMs is kept and note and limit are replaced. The same cleaned note and limit again within
 *   MORE_REQ_SAME_MS after askedMs writes nothing; at exactly MORE_REQ_SAME_MS and after it the record is written.
 * - A damaged stored value throws unreadable (key only, never the note) and writes nothing.
 * The returned value is the record as it stands after the call.
 */
export function askForMore(values: ReadonlyMap<string, unknown>, account: string, req: MoreReqAsk,
  nowMs: number): MoreReqResult<MoreReqRecord> {
  if (!isAccount(account) || !isRecord(req) || !isTime(nowMs)) return refused()
  const limit: unknown = req.limit
  const rawNote: unknown = req.note
  if (typeof limit !== 'string' && limit !== null) return refused()
  if (typeof rawNote !== 'string') return refused()
  const note = noteOf(rawNote)
  if (note === null) return refused()
  const key = moreReqKey(account)
  const raw = values.get(key)
  let stored: MoreReqRecord | null = null
  if (raw !== undefined) {
    stored = parseMoreReqRecord(raw)
    if (stored === null) throw unreadable(key)
  }
  const writes = new Map<string, unknown>()
  if (stored === null || stored.state === 'done') {
    const next: MoreReqRecord = { v: 1, askedMs: nowMs, limit, note, state: 'open' }
    writes.set(key, next)
    return { ok: true, value: next, writes }
  }
  if (stored.note === note && stored.limit === limit && nowMs - stored.askedMs < MORE_REQ_SAME_MS) {
    return { ok: true, value: stored, writes }
  }
  const next: MoreReqRecord = { v: 1, askedMs: stored.askedMs, limit, note, state: 'open' }
  writes.set(key, next)
  return { ok: true, value: next, writes }
}

/**
 * closeRequest: open to done. askedMs, limit and note are kept and the state becomes 'done'.
 * - A repeat (already done) or no stored request at all writes nothing; the value is the record, or null when
 *   there was none.
 * - A bad account is bad_request and nothing is written.
 * - A damaged stored value throws unreadable (key only, never the note) and writes nothing.
 */
export function closeRequest(values: ReadonlyMap<string, unknown>,
  account: string): MoreReqResult<MoreReqRecord | null> {
  if (!isAccount(account)) return refused()
  const key = moreReqKey(account)
  const raw = values.get(key)
  const writes = new Map<string, unknown>()
  if (raw === undefined) return { ok: true, value: null, writes }
  const stored = parseMoreReqRecord(raw)
  if (stored === null) throw unreadable(key)
  if (stored.state === 'done') return { ok: true, value: stored, writes }
  const next: MoreReqRecord = { v: 1, askedMs: stored.askedMs, limit: stored.limit, note: stored.note, state: 'done' }
  writes.set(key, next)
  return { ok: true, value: next, writes }
}
