// Stream S2 contract: "I checked this citation myself".
//
// Decisions taken by the S2 planner (the owner may change any of them later):
// 1. A self-check is the advocate's own record that he or she checked ONE citation occurrence in ONE paragraph: where
//    (a book, a website or a certified copy), the page or paragraph, the date, and a tick that says what is being
//    confirmed. It is its own status, 'self_checked', "checked by you, not by the app". It is never counted with, shown
//    as or stored as a citation confirmed against Indian Kanoon (CitationConfirmation stays as it is).
// 2. One record per occurrence, recorded one at a time. There is no function that records many at once, on purpose.
// 3. What a self-check covers: a citation the ADVOCATE has in the text. Plain citations in a paragraph (listed or not)
//    and citation markers both have occurrences. A citation the model wrote that is not on the advocate's list is
//    still taken out by stripUnlisted before it ever reaches the text, so it can never be self-checked. Recording a
//    self-check never adds the citation to the authorities list and never changes what the model is sent.
// 4. Lapsing is the same rule as a confirmation: the record holds SHA-256 hashes of the paragraph (unnumbered source
//    form, contextText), of the proposition (the sentence holding the citation, citation and markers removed) and of
//    the citation text (normalizeCitation). Any change lapses it. Age alone never does. A plain occurrence is keyed
//    `${paragraphId}:plain:${n}`, n zero-based among the plain citations of that paragraph in text order; a marker
//    occurrence uses its CiteOccurrence key. A key that moves to another citation lapses because citationHash differs.
// 5. A lookup that found a definite problem stays a stop: identity not_found or details_differ, a quotation that
//    differs, a confirmed passage that can no longer be found or has changed. A self-check never opens those. A
//    service error (lookup_failed), no lookup yet or Indian Kanoon not connected can be covered by a self-check.
//    A current Indian Kanoon confirmation keeps its own status and the self-check is not used for it.
// 6. Rule table (ikSide x self-check state, path on) -> status, blocks, may record:
//      none               x missing        -> unchecked, blocks missing, may record
//      any side that may record x lapsed  -> lapsed, blocks lapsed, may record
//      none               x current        -> self_checked, allowed
//      lookup_failed      x missing        -> lookup_failed, blocks lookup_failed, may record
//      lookup_failed      x current        -> self_checked, allowed
//      found_unconfirmed  x missing        -> unchecked, blocks missing, may record
//      found_unconfirmed  x current        -> self_checked, allowed
//      confirmed_current  x any            -> confirmed (Indian Kanoon), allowed, may not record
//      confirmed_lapsed   x missing        -> lapsed, blocks lapsed, may record
//      confirmed_lapsed   x current        -> self_checked, allowed
//      not_found | details_differ | quote_differs | passage_not_found | passage_changed x any
//                                          -> problem, blocks not_found (passage_changed: lapsed), may not record
//    With the path off (owner setting) every self-check is ignored: the outcome is the row for 'missing', and
//    mayRecord is false everywhere.
// 7. Owner setting: VITE_SELF_CHECK_CITATIONS at build time, read like apps/web/src/app/config.ts. Default on; only
//    the exact value 'off' turns it off (apps/web/src/app/selfCheckSetting.ts).
// 8. Stored in the draft as MatterBodyV1.selfChecks?: SelfCheckRecord[] (wiring piece). An old draft has none. A
//    damaged record is dropped by sanitizeSelfChecks and never blocks opening or download. The record is part of the
//    draft body, so it goes with the draft to the advocate's own Google Drive and nowhere else: nothing of it is sent
//    to the relay or to a model, and the printed file carries no note.
// 9. The free text "page or paragraph" is at most 80 characters after trimming, one line; the date is an ISO date not
//    after today. Nothing is computed from the date.
import type { IsoDate, IsoDateTime } from './types'
import { legacyNormalizeCitation, normalizeCitation, stripUnlisted } from './citations'
import type { CitationCheck, ConfirmationState, DownloadGate } from './citations'
import { contextText, sha256Hex } from './checks'

export const SELF_CHECK_SOURCES = ['book', 'website', 'certified_copy'] as const
export type SelfCheckSource = (typeof SELF_CHECK_SOURCES)[number]
export const MAX_SELF_CHECK_REFERENCE = 80 as const

/** What the advocate records, as the form hands it over. */
export interface SelfCheckEntry { where: SelfCheckSource; reference: string; checkedOn: IsoDate; affirmed: true }

/** What decides whether a record is still current. Same rule as ConfirmationFingerprint. */
export interface SelfCheckFingerprint { key: string; paragraphId: string; citationHash: string; paragraphHash: string;
  propositionHash: string;
  // The hash of the citation under the older spelling rule, given only when it differs. A record saved before the
  // rule changed holds that hash, and it still reads as current. Never stored: a new record keeps citationHash.
  legacyCitationHash?: string }

/** One stored record. */
export interface SelfCheckRecord extends SelfCheckFingerprint, SelfCheckEntry { recordedAt: IsoDateTime }

/** A plain citation standing in a paragraph, outside any marker. */
export interface PlainCiteOccurrence { key: string; paragraphId: string; text: string; start: number; end: number }

/** What Indian Kanoon said about one occurrence, as far as the self-check rules care. */
export type IkSide = 'none' | 'lookup_failed' | 'found_unconfirmed' | 'confirmed_current' | 'confirmed_lapsed'
  | 'not_found' | 'details_differ' | 'quote_differs' | 'passage_not_found' | 'passage_changed'

/** The status shown in the citation list, the download checks and the checklist. */
export type CiteDisplayStatus = 'confirmed' | 'self_checked' | 'unchecked' | 'lapsed' | 'lookup_failed' | 'problem'

export interface CitationOutcome { status: CiteDisplayStatus; blocks: DownloadGate['blocking'][number]['reason'] | null;
  mayRecord: boolean }

export type EntryProblem = 'where' | 'reference' | 'date' | 'future_date' | 'not_affirmed'

/** The gate after self-checks: selfChecked lists the occurrence keys that pass ONLY because of a self-check. */
export interface SelfCheckedGate extends DownloadGate { selfChecked: string[] }

export interface SelfCheckGateInput {
  base: DownloadGate                               // the existing downloadGate result
  sides: ReadonlyMap<string, IkSide>               // by occurrence key; a key not in it is 'none'
  plain: readonly PlainCiteOccurrence[]            // plain citations in paragraphs; each is counted in base.unlisted
  selfStates: ReadonlyMap<string, ConfirmationState>
  enabled: boolean                                 // the owner setting
}

// ---- private helpers ---------------------------------------------------------

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const LINE_BREAKS = /[\n\r\u2028\u2029]/

// An id, a key or any other stored name: a non-empty string of a sane length.
const MAX_ID = 1024
const isText = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= max && !LINE_BREAKS.test(value)

const HASH = /^[0-9a-f]{64}$/
const isHash = (value: unknown): value is string => typeof value === 'string' && HASH.test(value)

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
const isLeapYear = (year: number): boolean => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0

// A calendar date written the one way the contract stores it. A date such as 2031-02-30 is not a date.
const isIsoDate = (value: unknown): value is IsoDate => {
  if (typeof value !== 'string') return false
  const hit = ISO_DATE.exec(value)
  if (hit === null) return false
  const year = Number(hit[1] ?? 'x')
  const month = Number(hit[2] ?? 'x')
  const day = Number(hit[3] ?? 'x')
  if (!(year >= 1000) || !(month >= 1 && month <= 12) || !(day >= 1)) return false
  const limit = month === 2 && isLeapYear(year) ? 29 : (DAYS_IN_MONTH[month - 1] ?? 0)
  return day <= limit
}

const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/
const ISO_DATE_TIME_PARTS = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})/

// Milliseconds for a stored ISO date time, or null when it is not one. The parts are read as a calendar date and a
// wall clock first, so a rolled-over value such as 2031-02-30T10:00:00Z is not read as March.
const isoDateTimeMillis = (value: unknown): number | null => {
  if (typeof value !== 'string' || !ISO_DATE_TIME.test(value)) return null
  const parts = ISO_DATE_TIME_PARTS.exec(value)
  if (parts === null || !isIsoDate(parts[1] ?? '')) return null
  const hour = Number(parts[2] ?? 'x')
  const minute = Number(parts[3] ?? 'x')
  const second = Number(parts[4] ?? 'x')
  if (!(hour <= 23) || !(minute <= 59) || !(second <= 59)) return null
  const millis = Date.parse(value)
  return Number.isFinite(millis) ? millis : null
}

const isIsoDateTime = (value: unknown): value is IsoDateTime => isoDateTimeMillis(value) !== null

type EntryCheck = { ok: true; entry: SelfCheckEntry } | { ok: false; problem: EntryProblem }

// The one field rule, shared by the form and the stored record. today === null skips the future date test, which only
// the form can make: reading an old draft has no clock.
const checkEntryFields = (raw: unknown, today: IsoDate | null): EntryCheck => {
  if (!isObject(raw)) return { ok: false, problem: 'where' }
  const where = raw.where
  if (typeof where !== 'string' || !(SELF_CHECK_SOURCES as readonly string[]).includes(where)) {
    return { ok: false, problem: 'where' }
  }
  const reference = raw.reference
  if (typeof reference !== 'string') return { ok: false, problem: 'reference' }
  const trimmed = reference.trim()
  if (trimmed === '' || trimmed.length > MAX_SELF_CHECK_REFERENCE || LINE_BREAKS.test(trimmed)) {
    return { ok: false, problem: 'reference' }
  }
  const checkedOn = raw.checkedOn
  if (!isIsoDate(checkedOn)) return { ok: false, problem: 'date' }
  if (today !== null && isIsoDate(today) && checkedOn > today) return { ok: false, problem: 'future_date' }
  if (raw.affirmed !== true) return { ok: false, problem: 'not_affirmed' }
  return { ok: true, entry: { where: where as SelfCheckSource, reference: trimmed, checkedOn, affirmed: true } }
}

/** Checks what the form hands over. Trims the reference. today is the advocate's local date. */
export const validateSelfCheckEntry = (raw: unknown, today: IsoDate): EntryCheck => checkEntryFields(raw, today)

// The one record shape, rebuilt field by field, so a stored record can never carry a judgment text or any other field
// the contract does not hold.
const cleanRecord = (raw: unknown): SelfCheckRecord | null => {
  if (!isObject(raw)) return null
  if (!isText(raw.key, MAX_ID) || !isText(raw.paragraphId, MAX_ID)) return null
  if (!isHash(raw.citationHash) || !isHash(raw.paragraphHash) || !isHash(raw.propositionHash)) return null
  const fields = checkEntryFields(raw, null)
  if (!fields.ok) return null
  const recordedAt = raw.recordedAt
  if (!isIsoDateTime(recordedAt)) return null
  return {
    key: raw.key, paragraphId: raw.paragraphId,
    citationHash: raw.citationHash, paragraphHash: raw.paragraphHash, propositionHash: raw.propositionHash,
    where: fields.entry.where, reference: fields.entry.reference, checkedOn: fields.entry.checkedOn,
    affirmed: true, recordedAt,
  }
}

/** Reads stored records: keeps only well-formed ones, one per key (the latest recordedAt wins). Never throws. */
export const sanitizeSelfChecks = (raw: unknown): SelfCheckRecord[] => {
  if (!Array.isArray(raw)) return []
  const kept = new Map<string, { record: SelfCheckRecord; at: number }>()
  for (const item of raw) {
    const record = cleanRecord(item)
    if (record === null) continue
    const at = isoDateTimeMillis(record.recordedAt) ?? 0
    const earlier = kept.get(record.key)
    if (earlier !== undefined && earlier.at > at) continue
    // Setting an existing key keeps its place, so the list stays in the order the records were first seen.
    kept.set(record.key, { record, at })
  }
  return [...kept.values()].map((entry) => entry.record)
}

/**
 * Every plain citation in the paragraphs, in paragraph then text order, outside markers and allow entries. The rule
 * for what stands plain, and for which spellings of an allowed reference are exempt, is stripUnlisted's, so a plain
 * occurrence and the gate can never disagree: with no authority list every citation that is not exempt is removed,
 * and the removed spans are exactly the plain occurrences.
 */
export const plainCitationOccurrences = (paragraphs: readonly { id: string; text: string }[],
  allow: readonly string[]): PlainCiteOccurrence[] => {
  const out: PlainCiteOccurrence[] = []
  const exempt = (Array.isArray(allow) ? allow : []).filter((entry): entry is string => typeof entry === 'string')
  for (const paragraph of Array.isArray(paragraphs) ? paragraphs : []) {
    if (!isObject(paragraph) || typeof paragraph.id !== 'string' || typeof paragraph.text !== 'string') continue
    if (paragraph.text === '' || paragraph.id === '') continue
    let n = 0
    for (const removed of stripUnlisted(paragraph.text, [], exempt).removed) {
      out.push({ key: `${paragraph.id}:plain:${n}`, paragraphId: paragraph.id, text: removed.text,
        start: removed.start, end: removed.end })
      n += 1
    }
  }
  return out
}

// The sentence of a proposition ends at a full stop, a question or exclamation mark, or a Devanagari danda, which is
// what Hindi prose uses: a Hindi sentence ends at '।'. quotation.ts cuts a sentence from a marker and stops at Latin
// stops only, so it cannot be reused here.
const SENTENCE_STOPS: ReadonlySet<string> = new Set(['.', '!', '?', '\u0964', '\u0965'])

// A full stop that belongs to one of these does not end a sentence: the short forms of case names, titles and filing
// text. A missing entry only makes the proposition longer; a wrong one cuts a sentence in two.
const SHORT_FORMS: ReadonlySet<string> = new Set(['v', 'vs', 'no', 'nos', 'dr', 'mr', 'mrs', 'ms', 'smt', 'sri', 'shri',
  'hon', "hon'ble", 'hon\u2019ble', 'adv', 'advs', 'st', 'sh', 'art', 'arts', 'sec', 'secs', 'cl', 'cls', 'para', 'paras',
  'pg', 'pp', 'vol', 'ed', 'ors', 'anr', 'ltd', 'pvt', 'co', 'corp', 'corpn', 'inc', 'govt', 'dept', 'rs', 'ref', 'annex',
  'ex', 'viz', 'cf', 'crl', 'cr', 'civ', 'misc', 'appl', 'supp', 's', 'r/w', 'u/s', 'm/s', 'jan', 'feb', 'mar', 'apr',
  'jun', 'jul', 'aug', 'sep',
  'sept', 'oct', 'nov', 'dec', 'ld', 'sr', 'jr', 'mt', 'addl', 'asstt', 'spl', 'dist', 'distt', 'ss', 'ch', 'resp',
  'petr', 'w.p', 'slp'])

const WORD_BEFORE_DOT = /[\p{L}\p{M}./'\u2019]/u
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u
// The initials of a report or a court: 'S', 'S.C', 'S.C.C'.
const DOTTED_INITIALS = /^(?:\p{Lu}\.)*\p{Lu}$/u

const LEADING_MARKS = /^['\u2019"\u201c([]+/

/** True when the word, read as written, is initials or a short form. */
const matchesShortFormOrInitial = (candidate: string): boolean => candidate !== ''
  && (DOTTED_INITIALS.test(candidate) || SHORT_FORMS.has(candidate.toLowerCase()))

/** The initials test and the short-form test read the word, the word without leading quote or bracket marks, and
 *  the part after its last apostrophe (likewise stripped). A mark in front of a word is an opening quotation mark,
 *  and an apostrophe inside a name (O'B.) starts no new word. A bare lower-case 's' after an apostrophe is a
 *  possessive (plaintiff's, landlords'), not the short form "s." for a section. */
const isShortFormOrInitial = (word: string): boolean => {
  if (matchesShortFormOrInitial(word)) return true
  const stripped = LEADING_MARKS.test(word) ? word.replace(LEADING_MARKS, '') : word
  if (stripped !== word && matchesShortFormOrInitial(stripped)) return true
  const at = Math.max(stripped.lastIndexOf("'"), stripped.lastIndexOf('\u2019'))
  if (at < 0) return false
  const after = stripped.slice(at + 1)
  return after !== 's' && matchesShortFormOrInitial(after)
}

const endsSentenceAt = (text: string, at: number): boolean => {
  const char = text.charAt(at)
  if (!SENTENCE_STOPS.has(char)) return false
  if (char !== '.') return true
  // A full stop inside a number or a dotted word is not a stop.
  if (LETTER_OR_DIGIT.test(text.charAt(at + 1))) return false
  let from = at
  while (from > 0 && at - from < 12 && WORD_BEFORE_DOT.test(text.charAt(from - 1))) from -= 1
  const word = text.slice(from, at)
  if (word === '') return true
  return !isShortFormOrInitial(word)
}

// The first character of the sentence holding `at`, or 0.
const sentenceStartAt = (text: string, at: number): number => {
  for (let i = at - 1; i >= 0; i -= 1) {
    if (endsSentenceAt(text, i)) return i + 1
  }
  return 0
}

// The character just after the first stop at or after `from`, or the end of the text.
const sentenceEndAt = (text: string, from: number): number => {
  for (let i = from; i < text.length; i += 1) {
    if (endsSentenceAt(text, i)) return i + 1
  }
  return text.length
}

// A marker is not a word of the sentence, well formed or not.
const ANY_MARKER = /\{\{\s*cite\s*:[^{}]*\}\}/gi

// What is left after a citation and its comma are taken out reads as one line: no doubled space, no space before a
// stop, and no comma or other separator left dangling in front of a stop ("Varnal, ." reads "Varnal.").
const tidyProposition = (text: string): string => {
  const tidied = text.replace(/\s+/g, ' ')
    .replace(/\s+([.,;:!?\u0964\u0965])/g, '$1')
    .replace(/([,;:])\s*(?=[.,;:!?\u0964\u0965])/g, '')
    .replace(/([.,;:])\s*\1+/g, '$1')
    .trim()
  return LETTER_OR_DIGIT.test(tidied) ? tidied : ''
}

/** The sentence holding [start, end) with the citation and every marker removed, whitespace made one space. */
export const selfCheckProposition = (paragraphText: string, start: number, end: number): string => {
  if (typeof paragraphText !== 'string' || paragraphText === '') return ''
  const text = paragraphText
  const at = Math.max(0, Math.min(Number.isInteger(start) ? start : 0, text.length))
  const stop = Math.max(at, Math.min(Number.isInteger(end) ? end : at, text.length))
  // A position past the last character still belongs to the last sentence, so an offset beyond the text is read as
  // the sentence that ends there rather than as nothing.
  const probe = Math.min(at, text.length - 1)
  const sentence = text.slice(sentenceStartAt(text, probe), at)
    + text.slice(stop, sentenceEndAt(text, Math.max(probe, stop)))
  return tidyProposition(sentence.replace(ANY_MARKER, ''))
}

/** The current fingerprint of one occurrence (WebCrypto hashes, see decision 4). */
export const selfCheckFingerprint = async (o: { key: string; paragraphId: string; citation: string; start: number;
  end: number }, paragraphText: string): Promise<SelfCheckFingerprint> => {
  const text = typeof paragraphText === 'string' ? paragraphText : ''
  const citation = typeof o.citation === 'string' ? o.citation : ''
  const start = Number.isInteger(o.start) ? o.start : 0
  const end = Number.isInteger(o.end) ? o.end : start
  const citationHash = await sha256Hex(normalizeCitation(citation))
  const legacyCitationHash = await sha256Hex(legacyNormalizeCitation(citation))
  return {
    key: o.key,
    paragraphId: o.paragraphId,
    citationHash,
    paragraphHash: await sha256Hex(contextText(text)),
    propositionHash: await sha256Hex(selfCheckProposition(text, start, end)),
    ...(legacyCitationHash === citationHash ? {} : { legacyCitationHash }),
  }
}

const STATE_FIELDS = ['key', 'paragraphId', 'paragraphHash', 'propositionHash'] as const

/** missing / lapsed / current, the same rule as confirmationState. */
export const selfCheckState = (record: SelfCheckRecord | undefined, current: SelfCheckFingerprint): ConfirmationState => {
  if (record === undefined) return 'missing'
  for (const field of STATE_FIELDS) {
    if (record[field] !== current[field]) return 'lapsed'
  }
  // The citation matches under the present spelling rule or the older one a saved record may hold.
  const sameCitation = record.citationHash === current.citationHash
    || (current.legacyCitationHash !== undefined && record.citationHash === current.legacyCitationHash)
  if (!sameCitation) return 'lapsed'
  return 'current'
}

/** What Indian Kanoon said, from the existing check row and confirmation state. undefined check: 'none'. */
export const ikSideOf = (check: CitationCheck | undefined, state: ConfirmationState | undefined): IkSide => {
  if (check === undefined) return 'none'
  // A finding comes first, always. A definite problem is read before any service error of the same row: runChecks
  // reports a failed support check as 'lookup_failed' whenever the passage could not be found (a judgment Indian
  // Kanoon did not find) or the model refused after the quotation was already found to differ. Reading that error
  // first would turn a finding into a row the advocate's own check may cover, and the download would open over a
  // judgment that does not exist, or over a quotation that is not the judgment's. What this session read of the
  // passage decides here too: a passage that is gone or has changed is a finding even when the judgment was found.
  if (check.identity === 'not_found') return 'not_found'
  if (check.passageStatus === 'not_found') return 'passage_not_found'
  if (check.passageStatus === 'changed') return 'passage_changed'
  if (check.identity === 'details_differ') return 'details_differ'
  if (check.quotation === 'differs') return 'quote_differs'
  // A service error is never a finding, and a self-check may cover it.
  if (check.identity === 'lookup_failed' || check.passageStatus === 'lookup_failed'
    || check.supportOutcome === 'lookup_failed') return 'lookup_failed'
  if (check.identity === 'not_checked') return 'none'
  if (state === 'current') return 'confirmed_current'
  if (state === 'lapsed') return 'confirmed_lapsed'
  return 'found_unconfirmed'
}

const PROBLEM_OUTCOMES: Readonly<Partial<Record<IkSide, CitationOutcome>>> = {
  not_found: { status: 'problem', blocks: 'not_found', mayRecord: false },
  details_differ: { status: 'problem', blocks: 'not_found', mayRecord: false },
  quote_differs: { status: 'problem', blocks: 'not_found', mayRecord: false },
  passage_not_found: { status: 'problem', blocks: 'not_found', mayRecord: false },
  // A confirmed passage that changed lapses, as it does for a confirmation.
  passage_changed: { status: 'problem', blocks: 'lapsed', mayRecord: false },
}

// The row for 'missing' self-check state: what the table gives with no self-check at all.
const missingRow = (ik: IkSide, mayRecord: boolean): CitationOutcome => {
  switch (ik) {
    case 'confirmed_current': return { status: 'confirmed', blocks: null, mayRecord: false }
    case 'lookup_failed': return { status: 'lookup_failed', blocks: 'lookup_failed', mayRecord }
    case 'confirmed_lapsed': return { status: 'lapsed', blocks: 'lapsed', mayRecord }
    default: return { status: 'unchecked', blocks: 'missing', mayRecord }
  }
}

/** The rule table of decision 6. */
export const citationOutcome = (ik: IkSide, self: ConfirmationState, enabled: boolean): CitationOutcome => {
  const problem = PROBLEM_OUTCOMES[ik]
  if (problem !== undefined) return { ...problem }
  // An Indian Kanoon confirmation keeps its own status, with or without a self-check and whether the path is on.
  if (ik === 'confirmed_current') return { status: 'confirmed', blocks: null, mayRecord: false }
  if (!enabled) return missingRow(ik, false)
  if (self === 'current') {
    switch (ik) {
      case 'none':
      case 'lookup_failed':
      case 'found_unconfirmed':
      case 'confirmed_lapsed':
        return { status: 'self_checked', blocks: null, mayRecord: true }
      default:
        return missingRow(ik, false)
    }
  }
  if (self === 'lapsed') return { status: 'lapsed', blocks: 'lapsed', mayRecord: true }
  return missingRow(ik, true)
}

/** The download gate with self-checks applied. Never opens a definite problem; never lowers unlisted below 0. */
export const gateWithSelfChecks = (input: SelfCheckGateInput): SelfCheckedGate => {
  const base = input.base
  const blockingInput = Array.isArray(base.blocking) ? base.blocking : []
  const plain = Array.isArray(input.plain) ? input.plain : []
  const sides = input.sides instanceof Map ? input.sides : new Map<string, IkSide>()
  const selfStates = input.selfStates instanceof Map ? input.selfStates : new Map<string, ConfirmationState>()
  if (input.enabled !== true) return { allowed: base.allowed, blocking: base.blocking, unlisted: base.unlisted,
    selfChecked: [] }
  const selfChecked: string[] = []
  const blocking: DownloadGate['blocking'] = []
  for (const entry of blockingInput) {
    const outcome = citationOutcome(sides.get(entry.key) ?? 'none', selfStates.get(entry.key) ?? 'missing', true)
    // Only a self-check lifts a block. A definite problem is kept exactly as the existing gate reported it.
    if (outcome.status === 'self_checked') {
      selfChecked.push(entry.key)
      continue
    }
    blocking.push(entry)
  }
  const counted = Number.isFinite(base.unlisted) ? Math.max(0, Math.floor(base.unlisted)) : 0
  let unlisted = counted
  const seen = new Set<string>()
  for (const occurrence of plain) {
    if (!isObject(occurrence) || typeof occurrence.key !== 'string') continue
    if (seen.has(occurrence.key)) continue
    seen.add(occurrence.key)
    const outcome = citationOutcome(sides.get(occurrence.key) ?? 'none', selfStates.get(occurrence.key) ?? 'missing', true)
    if (outcome.status !== 'self_checked') continue
    if (unlisted === 0) continue
    unlisted -= 1
    selfChecked.push(occurrence.key)
  }
  return { allowed: blocking.length === 0 && unlisted === 0, blocking, unlisted, selfChecked }
}

/** A new record from a validated entry and the current fingerprint. */
export const recordSelfCheck = (entry: SelfCheckEntry, fingerprint: SelfCheckFingerprint, now: IsoDateTime): SelfCheckRecord => ({
  key: fingerprint.key,
  paragraphId: fingerprint.paragraphId,
  citationHash: fingerprint.citationHash,
  paragraphHash: fingerprint.paragraphHash,
  propositionHash: fingerprint.propositionHash,
  where: entry.where,
  reference: entry.reference,
  checkedOn: entry.checkedOn,
  affirmed: true,
  recordedAt: now,
})

// ---- the place a self-check frees in the export gate ----------------------------------------------
// A record is current against ONE paragraph text, so the export gate is handed PLACES, never citation texts: the
// section the paragraph prints in, the paragraph id, the number of the plain citation in that paragraph's own text
// (the n of `paragraphId:plain:n`, zero-based, in text order), and which COPY of that id the record hashed. A
// paragraph id may stand twice in one section with two different texts, and the two are two places: `copy` is the
// position of the copy among the paragraphs of that section that print with this id, 0 for the first, so a text no
// record hashed keeps its block. The fields are joined by a character no id may hold, so the gate reads them back
// exactly, and a citation written in two paragraphs is freed only where the record was taken. Written here and read
// there, so the two sides of the rule can never drift.
export const PLACE_SEPARATOR = '\u001f'

/** The one place a current self-check frees: one copy of one paragraph of one section, and one plain citation of it. */
export const selfCheckPlace = (sectionId: string, paragraphId: string, index: number, copy = 0): string =>
  [sectionId, paragraphId, String(index), String(copy)].join(PLACE_SEPARATOR)
