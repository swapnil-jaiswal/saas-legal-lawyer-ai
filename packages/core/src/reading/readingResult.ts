// S1-5 RESULT. Contract: ./contract.ts.
//
// A model answer is untrusted input. Every field is read once, checked against the fixed shapes of the task and
// rebuilt as a fresh object, so an extra field, a getter that throws, a proto key or a huge array can neither reach
// the screen nor break a draft. A point that fails a check never joins `points`: it is dropped (strict parse) or shown
// apart in `notFound` (quote or token check), and a place is only ever the one the point named.
import { findUnknownTokens, unmask } from '../masking'
import type { MaskMap } from '../masking'
import { translate } from '../i18n'
import type { UiLang } from '../signaturesNext'
import { describeRefs, leftOutRefs, unreadRefs } from './pageText'
import { passageIsOnPage, quoteIsOnPage, quoteLengthFits } from './quoteCheck'
import { MAX_QUOTE_CHARS, READING_NOTE_MARK } from './contract'
import { parseReadingStopped } from '../limits'
import type {
  CheckPointsFn, ParseReadingOutputFn, PlaceRef, PointHeading, ReadDocument, ReadingPoint,
  ReadingResult, ReadingTask, SanitizeReadingsFn, ReadingRecord,
} from './contract'

/**
 * The one text of a result, for the clipboard and for the Word note. `language` is the interface language, used for
 * the headings only. It is assignable to the contract's ReadingNoteTextFn (two arguments).
 */
export type ReadingNoteTextIn = (name: string, result: ReadingResult, language?: UiLang) => string

/** A point's text is a sentence or two of the model's words, never a page: anything longer is cut, not stored. */
const MAX_TEXT_CHARS = 2000
/** One result carries at most this many points each way; the rest of an oversized answer is not kept. */
const MAX_POINTS = 200
/** Results kept per document: the summary or review plus its follow-ups, with room to spare. */
const MAX_RESULTS = 200
/** Places named for one result. A long Word file has thousands of paragraphs, and every one looked at or not read is
 *  named: this cap only stops a damaged list. */
const MAX_REFS = 20_000

const SUMMARY_HEADINGS: readonly PointHeading[] = ['ratio', 'facts', 'issues', 'findings', 'order']
const REVIEW_HEADINGS: readonly PointHeading[] = ['admitted', 'denied', 'unanswered', 'contradiction',
  'missing_document', 'citation_to_check']
const HEADINGS: Readonly<Record<ReadingTask, readonly PointHeading[]>> = {
  summary: SUMMARY_HEADINGS,
  review: REVIEW_HEADINGS,
  followup: ['answer'],
}

// The heading of a point in the note is a catalogue word, so the note the advocate copies and the Word note it keeps
// print their headings in the interface language. The line around it stays plain English: it is document text.
const headingWord = (language: UiLang, heading: PointHeading): string =>
  translate(language, `reading_result.heading.${heading}`)

const TASKS: readonly string[] = ['summary', 'review', 'followup']

// ---- reading an untrusted value once ----

const isRecord = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== 'object' || value === null) return false
  try {
    return !Array.isArray(value)
  } catch {
    return false
  }
}

/** Reads one field once. A getter that throws reads as absent, so it can only drop an entry, never break the parse. */
const field = (value: unknown, key: string): unknown => {
  try {
    return (value as Record<string, unknown>)[key]
  } catch {
    return undefined
  }
}

/** Cuts a string to a limit without splitting a surrogate pair. */
const cut = (text: string, limit: number): string => {
  if (text.length <= limit) return text
  let end = limit
  const last = text.charCodeAt(end - 1)
  if (last >= 0xd800 && last <= 0xdbff) end -= 1
  return text.slice(0, end)
}

/** A point's text within its limit. One that is over ends at a whole word with a mark, so it never reads as all of it. */
const pointText = (text: string): string => {
  if (text.length <= MAX_TEXT_CHARS) return text
  const head = cut(text, MAX_TEXT_CHARS - 1)
  const words = head.replace(/\s+\S*$/, '')
  return words === head ? `${head}\u2026` : `${words} \u2026`
}

const isWholeNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

const placeFrom = (kind: 'page' | 'para', value: unknown): PlaceRef | null => {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) return null
  return { kind, n: value }
}

/** The single place a point names: exactly one of page or para, a whole number from 1. */
const readPlace = (raw: unknown): PlaceRef | null => {
  const page = field(raw, 'page')
  const para = field(raw, 'para')
  if (page !== undefined && para !== undefined) return null
  if (page !== undefined) return placeFrom('page', page)
  if (para !== undefined) return placeFrom('para', para)
  return null
}

/** A quote on the wire (masked) is bounded only by a generous raw cap of its own, not by the MIN..MAX rule: a token
 *  (11 characters) may stand for a name of any length and white space may pad a quote, so the length rule is measured
 *  once, on the normalised unmasked original, at the live check and again on save. Cutting a raw quote at MAX would
 *  drop valid evidence or split a token. */
const MAX_WIRE_QUOTE_CHARS = MAX_QUOTE_CHARS * 5
/** The raw cap on an unmasked stored quote that meets the rule; one checked live is never altered by the save. */
const MAX_STORED_QUOTE_CHARS = MAX_WIRE_QUOTE_CHARS

/** Soft hyphens out and each run of white space as one space, or as one line break when the run is a single one: the
 *  page check joins a word broken there, so the shorter text still reads to it as the whole one does. */
const collapse = (value: string): string => value.normalize('NFC').replace(/\u00ad/g, '').trim()
  .replace(/\s+/g, (run) => (/^[ \t]*\r?\n[ \t]*$/.test(run) ? '\n' : ' '))

/** The first words of a long quote, ending at a whole word: never inside a letter and its mark, nor after the hyphen of
 *  a word broken at a line end. Text with no space to end at is cut at the limit itself. */
const firstWords = (value: string): string => {
  const text = collapse(value)
  if (text === '') return cut(value.trim(), MAX_QUOTE_CHARS)
  if (text.length <= MAX_QUOTE_CHARS) return text
  const head = text.slice(0, MAX_QUOTE_CHARS + 1).replace(/\s\S*$/, '').replace(/\s\S*[-\u2010]$/, '')
  return head.length >= MAX_QUOTE_CHARS / 2 && head.length <= MAX_QUOTE_CHARS ? head : cut(text, MAX_QUOTE_CHARS)
}

/** A quote on one line of the note. The hyphen of a word broken at a line end stays, as it does on the page
 *  ('cross-examination'); a spaced dash, or one after a digit, is no broken word and keeps its space, as in the check. */
const quoteLine = (quote: string): string =>
  oneLine(quote.replace(/([\p{Ll}\p{Lo}\p{M}][-\u2010])[ \t]*\r?\n[ \t]*(?=[\p{Ll}\p{Lo}\p{M}])/gu, '$1'))

/** A quote over the raw cap, with its runs of spaces collapsed, so nothing is cut off before the check or after it
 *  (EB M2, M3). A quote inside the cap is left exactly as it is. */
const tidyLong = (value: string): string =>
  value.length <= MAX_WIRE_QUOTE_CHARS ? value : collapse(value)

/** A quote in the second paper on the wire (masked): not blank and inside the raw cap once tidied. The length rule comes
 *  later, on the unmasked original. */
const readWireRefQuote = (value: unknown): string | null => {
  if (typeof value !== 'string' || value.trim() === '') return null
  const tidy = tidyLong(value)
  return tidy.length <= MAX_WIRE_QUOTE_CHARS ? tidy : null
}

/** The main quote on the wire (masked), inside the raw cap. All of it is checked after the unmask (wholeQuotes). */
const readWireQuote = (value: string): string => cut(tidyLong(value), MAX_WIRE_QUOTE_CHARS)

/** A quote as it is stored (unmasked original): the one agreed rule, the normalised length the live check measured,
 *  so a quote that passed live still passes on reopen. */
const readStoredRefQuote = (value: unknown): string | null => {
  if (typeof value !== 'string' || value.trim() === '') return null
  const tidy = tidyLong(value)
  return quoteLengthFits(tidy) && tidy.length <= MAX_STORED_QUOTE_CHARS ? tidy : null
}

/** A stored main quote: kept whole when it meets the same rule as the live check, otherwise its first words. The live
 *  check reads the whole quote before this shortens it (EC M1). */
const storedQuote = (value: string): string => {
  const tidy = tidyLong(value)
  if (quoteLengthFits(tidy) && tidy.length <= MAX_STORED_QUOTE_CHARS) return tidy
  return value.length <= MAX_QUOTE_CHARS ? value : firstWords(value)
}

/** The whole main quote as the model wrote it, for a point whose own copy was shortened by the parse. */
const wholeQuotes = new WeakMap<ReadingPoint, string>()

/** Points whose reference field was present but not a valid reference; they fail the check and go to notFound.
 *  Kept in a WeakSet so the point keeps its four keys: a damaged point is never mistaken for a plain one. */
const damagedRefs = new WeakSet<ReadingPoint>()

/** Decision 10, review only: refPage | refPara (one whole place from 1) and refQuote together, or no reference.
 *  A point that names any reference field without a valid reference is 'damaged', never 'none'. */
type ReferenceRead = { state: 'none' } | { state: 'damaged' } | { state: 'good'; refAt: PlaceRef; refQuote: string }

const readReference = (raw: unknown): ReferenceRead => {
  const page = field(raw, 'refPage')
  const para = field(raw, 'refPara')
  const rawQuote = field(raw, 'refQuote')
  if (page === undefined && para === undefined && rawQuote === undefined) return { state: 'none' }
  if (page !== undefined && para !== undefined) return { state: 'damaged' }
  const refAt = page !== undefined ? placeFrom('page', page) : para !== undefined ? placeFrom('para', para) : null
  if (refAt === null) return { state: 'damaged' }
  const refQuote = readWireRefQuote(rawQuote)
  if (refQuote === null) return { state: 'damaged' }
  return { state: 'good', refAt, refQuote }
}

const readPoint = (task: ReadingTask, raw: unknown): ReadingPoint | null => {
  if (!isRecord(raw)) return null
  const heading = field(raw, 'heading')
  if (typeof heading !== 'string' || !HEADINGS[task].includes(heading as PointHeading)) return null
  const text = field(raw, 'text')
  if (typeof text !== 'string' || text.trim() === '') return null
  const quote = field(raw, 'quote')
  if (typeof quote !== 'string' || quote.trim() === '') return null
  const ref = readPlace(raw)
  if (ref === null) return null
  const base: ReadingPoint = { heading: heading as PointHeading, text: pointText(text), ref,
    quote: readWireQuote(quote) }
  if (base.quote !== quote) wholeQuotes.set(base, quote)
  if (task !== 'review') return base
  const reference = readReference(raw)
  if (reference.state === 'good') {
    const withRef: ReadingPoint = { ...base, refAt: reference.refAt, refQuote: reference.refQuote }
    if (base.quote !== quote) wholeQuotes.set(withRef, quote)
    return withRef
  }
  if (reference.state === 'damaged') damagedRefs.add(base)
  return base
}

/** The list and how many entries of it to read. A damaged array, or a length that throws, reads as no entries. */
const readList = (value: unknown, cap: number): { list: unknown[]; count: number; length: number } | null => {
  try {
    if (!Array.isArray(value)) return null
    const length = value.length
    const known = Number.isSafeInteger(length) ? length : 0
    return { list: value, count: Math.min(known, cap), length: known }
  } catch {
    return null
  }
}

// ---- parseReadingOutput ----

/**
 * Strict parse of the model output for a task. Only `heading`, `text`, one place and `quote` survive, and each point
 * is checked on its own: a wrong heading for this task, a missing field, a place that is not a whole number from 1,
 * both places or any extra field drops that point and leaves the others.
 */
export const parseReadingOutput: ParseReadingOutputFn = (task, raw) => {
  if (!TASKS.includes(task) || !isRecord(raw)) return null
  const list = readList(field(raw, 'points'), MAX_POINTS)
  if (list === null) return null
  const points: ReadingPoint[] = []
  for (let i = 0; i < list.count; i += 1) {
    let entry: unknown
    try {
      entry = list.list[i]
    } catch {
      continue
    }
    const point = readPoint(task, entry)
    if (point !== null) points.push(point)
  }
  return points
}

/** How a decoded answer stands before its quotes are checked: no answer shape ('malformed'), a genuinely empty
 *  points list ('empty'), a nonempty list whose every point was dropped ('unusable'), or at least one point kept. */
export type ReadingOutputState = 'usable' | 'empty' | 'unusable' | 'malformed'

export const readingOutputState = (task: ReadingTask, raw: unknown): ReadingOutputState => {
  const points = parseReadingOutput(task, raw)
  if (points === null) return 'malformed'
  if (points.length > 0) return 'usable'
  const list = readList(field(raw, 'points'), MAX_POINTS)
  if (list === null) return 'malformed'
  return list.length === 0 ? 'empty' : 'unusable'
}

// ---- checkPoints ----

/** True when the text still carries a token the map does not know: the unmask could not put a name back. */
const hasUnknownToken = (text: string, map: MaskMap): boolean => {
  try {
    return findUnknownTokens(text, map).length > 0
  } catch {
    return true
  }
}

const unmaskOrNull = (text: string, map: MaskMap): string | null => {
  try {
    return unmask(text, map)
  } catch {
    return null
  }
}

/**
 * Unmasks every point in the browser and checks its quote against the ORIGINAL document. A point whose quote is not
 * on the place it named, that names a page which was not read, or that still holds an unknown token goes to
 * `notFound`; it is never moved into `points` and its place is never changed to make the quote fit.
 */
/** The pages whose damaged Hindi part was left out; a damaged document names none rather than stopping the result. */
const safeLeftOut = (doc: ReadDocument): PlaceRef[] => {
  try {
    return leftOutRefs(doc)
  } catch {
    return []
  }
}

export const checkPoints: CheckPointsFn = ({ task, question, points, doc, map, lookedAt, refDoc }) => {
  const good: ReadingPoint[] = []
  const failed: ReadingPoint[] = []
  const unread = safeUnread(doc)
  const leftOut = safeLeftOut(doc)
  let asked: string | null = null
  if (task === 'followup' && typeof question === 'string' && question.trim() !== '') {
    asked = unmaskOrNull(question, map) ?? question
  }
  for (const point of points) {
    const parsed = unmaskPoint(task, point, map)
    if (parsed === null) continue
    const clean = parsed.point
    const refText = clean.refQuote
    if (parsed.refFailed || hasUnknownToken(clean.text, map) || hasUnknownToken(parsed.whole, map)
      || (refText !== undefined && hasUnknownToken(refText, map))) {
      failed.push(clean)
      continue
    }
    if (isOnPage(doc, clean, parsed.whole) && isOnSecondPaper(refDoc, clean)) good.push(clean)
    else failed.push(clean)
  }
  return { task, question: asked, points: good, notFound: failed, unread,
    ...(leftOut.length > 0 ? { leftOut } : {}), lookedAt: readRefs(lookedAt) }
}

/** The pages that were not read; a damaged document names none rather than stopping the result. */
const safeUnread = (doc: ReadDocument): PlaceRef[] => {
  try {
    return unreadRefs(doc)
  } catch {
    return []
  }
}

/** One point with its words put back, or null when a field of it is damaged or its heading is not this task's. */
const unmaskPoint = (task: ReadingTask, point: ReadingPoint, map: MaskMap):
  { point: ReadingPoint; whole: string; refFailed: boolean } | null => {
  try {
    const text = unmaskOrNull(point.text, map)
    // All of the quote is checked on the page; only a checked quote is shortened for the result.
    const quote = unmaskOrNull(wholeQuotes.get(point) ?? point.quote, map)
    const heading = point.heading
    // Headings come from the strict parse; a caller that hands over a heading of another task gets it dropped.
    if (text === null || quote === null || !HEADINGS[task].includes(heading)) return null
    const ref = readRef(point.ref)
    if (ref === null) return null
    const base: ReadingPoint = { heading, text: pointText(text), ref, quote: storedQuote(quote) }
    const whole = quote
    if (task !== 'review') return { point: base, whole, refFailed: false }
    if (damagedRefs.has(point)) return { point: base, whole, refFailed: true }
    const rawAt = point.refAt
    const rawQuote = point.refQuote
    if (rawAt === undefined && rawQuote === undefined) return { point: base, whole, refFailed: false }
    const refAt = readRef(rawAt)
    const refWords = typeof rawQuote === 'string' ? unmaskOrNull(rawQuote, map) : null
    // The very text that is stored is the one checked. One the store would not keep fails here, without its reference,
    // so a failed point reads the same live and after a reopen.
    const refQuote = refWords === null ? null : readStoredRefQuote(refWords)
    if (refAt === null || refQuote === null) return { point: base, whole, refFailed: true }
    return { point: { ...base, refAt, refQuote }, whole, refFailed: false }
  } catch {
    return null
  }
}

/** The quote check on the original document; a check that cannot run never passes a point. */
const isOnPage = (doc: ReadDocument, point: ReadingPoint, whole: string): boolean => {
  try {
    // Both the whole quote and the words kept from it have to be there.
    return passageIsOnPage(doc, point.ref, whole) && quoteIsOnPage(doc, point.ref, point.quote)
  } catch {
    return false
  }
}

/** Decision 10: a point that names the second paper passes only when its reference quote is on that place there. */
const isOnSecondPaper = (refDoc: ReadDocument | undefined, point: ReadingPoint): boolean => {
  if (point.refAt === undefined) return true
  if (refDoc === undefined || point.refQuote === undefined) return false
  try {
    return quoteIsOnPage(refDoc, point.refAt, point.refQuote)
  } catch {
    return false
  }
}

/** Keeps only the refs that name a place: a stored or sent value never becomes a place it was not. */
const readRefs = (value: unknown): PlaceRef[] | null => {
  if (value === null || value === undefined) return null
  const list = readList(value, MAX_REFS)
  if (list === null) return null
  const refs: PlaceRef[] = []
  for (let i = 0; i < list.count; i += 1) {
    const ref = readRef(list.list[i])
    if (ref !== null) refs.push(ref)
  }
  return refs
}

/** One place as it is kept: { kind, n }, both read once and checked. */
const readRef = (value: unknown): PlaceRef | null => {
  const kind = field(value, 'kind')
  if (kind !== 'page' && kind !== 'para') return null
  return placeFrom(kind, field(value, 'n'))
}

// ---- sanitizeReadings ----

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const isTask = (value: unknown): value is ReadingTask => typeof value === 'string' && TASKS.includes(value)

const readPoints = (task: ReadingTask, value: unknown): ReadingPoint[] | null => {
  const list = readList(value, MAX_POINTS)
  if (list === null) return null
  const points: ReadingPoint[] = []
  for (let i = 0; i < list.count; i += 1) {
    const point = readStoredPoint(task, list.list[i])
    if (point !== null) points.push(point)
  }
  return points
}

/** One point as it is kept: the same four fields, with the place as { kind, n } instead of page or para. */
const readStoredPoint = (task: ReadingTask, raw: unknown): ReadingPoint | null => {
  if (!isRecord(raw)) return null
  const heading = field(raw, 'heading')
  if (typeof heading !== 'string' || !HEADINGS[task].includes(heading as PointHeading)) return null
  const text = field(raw, 'text')
  if (typeof text !== 'string' || text.trim() === '') return null
  const quote = field(raw, 'quote')
  if (typeof quote !== 'string' || quote.trim() === '') return null
  const ref = readRef(field(raw, 'ref'))
  if (ref === null) return null
  const base: ReadingPoint = { heading: heading as PointHeading, text: pointText(text), ref,
    quote: storedQuote(quote) }
  if (task !== 'review') return base
  const refAt = readRef(field(raw, 'refAt'))
  const refQuote = refAt === null ? null : readStoredRefQuote(field(raw, 'refQuote'))
  return refAt === null || refQuote === null ? base : { ...base, refAt, refQuote }
}

const sanitizeResult = (raw: unknown): ReadingResult | null => {
  if (!isRecord(raw)) return null
  const task = field(raw, 'task')
  if (!isTask(task)) return null
  const rawQuestion = field(raw, 'question')
  const question = task === 'followup' && typeof rawQuestion === 'string' ? cut(rawQuestion, MAX_TEXT_CHARS) : null
  const points = readPoints(task, field(raw, 'points'))
  if (points === null) return null
  const notFound = readPoints(task, field(raw, 'notFound'))
  if (notFound === null) return null
  const unread = readRefs(field(raw, 'unread'))
  const lookedAt = readRefs(field(raw, 'lookedAt'))
  const result: ReadingResult = { task, question, points, notFound, unread: unread ?? [], lookedAt }
  // An answer cut at the output limit keeps its plain line: the flag is saved beside the fixed fields of a result.
  if (field(raw, 'incomplete') === true) (result as ReadingResult & { incomplete?: boolean }).incomplete = true
  // A join held back by the hidden-name guard keeps its own flag: its line is not the cut-off warning.
  if (field(raw, 'joinHeld') === true) (result as ReadingResult & { joinHeld?: boolean }).joinHeld = true
  // The pages whose damaged Hindi part was left out are kept with the result, never guessed.
  const leftOut = readRefs(field(raw, 'leftOut'))
  if (leftOut !== null && leftOut.length > 0) Object.assign(result, { leftOut })
  // PLAN3 3b/3c: a reading stopped at a limit keeps where it stopped and the time it gave, so the kept parts and
  // Go on survive the draft being saved and read back; a damaged stop is dropped, never guessed.
  const stopped = parseReadingStopped(field(raw, 'stopped'))
  if (stopped !== null) Object.assign(result, { stopped })
  return result
}

const readStrings = (value: unknown): string[] => {
  const list = readList(value, MAX_POINTS)
  if (list === null) return []
  const words: string[] = []
  for (let i = 0; i < list.count; i += 1) {
    const word = list.list[i]
    if (typeof word === 'string' && word.trim() !== '') words.push(cut(word, MAX_TEXT_CHARS))
  }
  return words
}

const sanitizeRecord = (raw: unknown): ReadingRecord | null => {
  if (!isRecord(raw)) return null
  const id = field(raw, 'id')
  if (typeof id !== 'string' || !UUID.test(id)) return null
  const name = field(raw, 'name')
  if (typeof name !== 'string') return null
  const createdAt = field(raw, 'createdAt')
  if (typeof createdAt !== 'string' || createdAt === '') return null
  const rawResults = readList(field(raw, 'results'), MAX_RESULTS)
  if (rawResults === null) return null
  const followUps = field(raw, 'followUps')
  if (!isRecord(followUps)) return null
  const used = field(followUps, 'used')
  const limit = field(followUps, 'limit')
  if (!isWholeNumber(used) || !isWholeNumber(limit)) return null
  const results: ReadingResult[] = []
  for (let i = 0; i < rawResults.count; i += 1) {
    const result = sanitizeResult(rawResults.list[i])
    if (result !== null) results.push(result)
  }
  return { id, name: cut(name, MAX_TEXT_CHARS), createdAt, docHidden: readStrings(field(raw, 'docHidden')),
    results, followUps: { used, limit } }
}

/**
 * The readings a draft body carries, back from storage. An entry that is not a ReadingRecord, a result with a task
 * this build does not know, or a point without its fields is dropped; the rest opens, never an exception. A record
 * whose follow-up counter is damaged is dropped too: a wrong limit would spend more of the plan than it allows.
 */
export const sanitizeReadings: SanitizeReadingsFn = (raw) => {
  const list = readList(raw, MAX_POINTS)
  if (list === null) return []
  const records: ReadingRecord[] = []
  for (let i = 0; i < list.count; i += 1) {
    const record = safeRecord(list.list[i])
    if (record !== null) records.push(record)
  }
  return records
}

/** One stored reading, or null when any part of it is damaged: a body that opens is worth more than a bad record. */
const safeRecord = (value: unknown): ReadingRecord | null => {
  try {
    return sanitizeRecord(value)
  } catch {
    return null
  }
}

// ---- readingNoteText ----

const noteRefs = (refs: readonly PlaceRef[]): string => describeRefs(refs)

const notePlace = (ref: PlaceRef): string => describeRefs([ref])

/** One line of the note: white space, a line break or a tab inside a sentence can never start a new line. */
const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim()

const noteLine = (language: UiLang, point: ReadingPoint): string[] => {
  const lines = [`  ${oneLine(point.text)}`, `  ${notePlace(point.ref)}, quote: ${quoteLine(point.quote)}`]
  if (point.refAt !== undefined && point.refQuote !== undefined) {
    const place = translate(language, 'reading_result.reference_place', { places: notePlace(point.refAt) })
    lines.push(`  ${place}, quote: ${quoteLine(point.refQuote)}`)
  }
  return lines
}

/** A result cut off at the output limit (GX2): its answer did not reach the end. */
const isIncomplete = (result: ReadingResult): boolean =>
  (result as ReadingResult & { incomplete?: boolean }).incomplete === true

/** A join held back by the hidden-name guard: parts kept, never joined, because a hidden name was still readable. */
const isJoinHeld = (result: ReadingResult): boolean =>
  (result as ReadingResult & { joinHeld?: boolean }).joinHeld === true

/**
 * Review headings a cut-off answer may never have reached: every one without a checked point, in the fixed order of the
 * task. The model need not write its points in that order, so a point under a late heading proves nothing about the
 * ones before it. A complete review has none.
 */
export const notAssessedHeadings = (result: ReadingResult): PointHeading[] => {
  if (result.task !== 'review' || (!isIncomplete(result) && result.stopped === undefined)) return []
  const named = new Set(result.points.map((point) => point.heading))
  return HEADINGS[result.task].filter((heading) => !named.has(heading))
}

/** The points of a result, heading by heading, in the fixed order of the task. */
const noteSections = (language: UiLang, result: ReadingResult): string[] => {
  const lines: string[] = []
  const notAssessed = new Set(notAssessedHeadings(result))
  for (const heading of HEADINGS[result.task]) {
    const ofHeading = result.points.filter((point) => point.heading === heading)
    if (ofHeading.length === 0) {
      // A review names every heading, as the screen does, so a heading that was checked and found empty can never look
      // like one that was left out (RV M1). A heading a cut-off answer never reached says it was not assessed, so it
      // can never read as checked and empty either. Summaries and follow-ups keep only the headings that hold a point.
      if (result.task === 'review') {
        // A point that failed the quote check is still a point under this heading, never a heading found empty.
        const key = notAssessed.has(heading) ? 'reading_result.heading_not_assessed'
          : result.notFound.some((point) => point.heading === heading) ? 'reading_result.heading_failed'
            : 'reading_result.heading_empty'
        lines.push('', headingWord(language, heading), `  ${translate(language, key)}`)
      }
      continue
    }
    lines.push('', headingWord(language, heading))
    for (const point of ofHeading) lines.push(...noteLine(language, point))
  }
  return lines
}

/**
 * The plain text of one result: the caution first, the pages that were not read, then every point with the place it
 * names and the words it quotes, and finally the points that could not be found apart, under their own heading. The
 * same text is copied to the clipboard and pasted into the Word note, so the two can never disagree. The headings are
 * the catalogue's words in `language`, the interface language; the rest of the note is plain document text.
 */
export const readingNoteText: ReadingNoteTextIn = (name, result, language = 'en') => {
  const lines: string[] = [READING_NOTE_MARK, `Document: ${oneLine(name)}`]
  if (result.task === 'followup' && result.question !== null) lines.push(`Question: ${oneLine(result.question)}`)
  if (result.unread.length > 0) lines.push(`Not read: ${noteRefs(result.unread)}`)
  if (result.leftOut !== undefined && result.leftOut.length > 0)
    lines.push(translate(language, 'reading_result.hindi_left_out', { places: noteRefs(result.leftOut) }))
  if (result.lookedAt !== null && result.lookedAt.length > 0) lines.push(`Looked at: ${noteRefs(result.lookedAt)}`)
  // A cut-off result carries its warning into the note in the note's language. A review stopped by a limit
  // carries one line naming the parts read and saying the headings without a point were not assessed; a summary
  // or a follow-up stopped by a limit carries one line saying it stopped at a limit and how many parts were read; a
  // result cut off without a stop carries the cut-off warning. A stopped result takes precedence over the cut-off
  // flag, as on the screen.
  const stopped = result.stopped
  // A count of one part reads in the singular, in English and in Hindi.
  const partsKey = stopped?.of === 1
  if (result.task === 'review' && stopped !== undefined) {
    lines.push(translate(language, partsKey ? 'reading_result.stopped_review_one' : 'reading_result.stopped_review',
      { done: stopped.partsDone, of: stopped.of }))
  } else if (stopped !== undefined) {
    // A summary or a follow-up stopped by a limit says in one line that it stopped at a limit and how many parts
    // were read, so the note never reads as complete.
    lines.push(translate(language, partsKey ? 'reading_result.stopped_parts_one' : 'reading_result.stopped_parts',
      { done: stopped.partsDone, of: stopped.of }))
  } else if (isJoinHeld(result)) {
    // The hidden-name guard stopped the join: the parts read are shown, and its own line says why they are not joined.
    lines.push(translate(language, 'reading_result.join_held'))
  } else if (isIncomplete(result)) {
    lines.push(translate(language, 'reading_result.incomplete'))
  }
  const sections = noteSections(language, result)
  if (sections.length === 0) {
    // Points that all failed the quote check were found by the answer: their own list below says so.
    if (!isIncomplete(result) && stopped === undefined && result.notFound.length === 0) {
      // "In the document" only when the whole of it was read and looked at.
      const part = result.unread.length > 0 || (result.lookedAt !== null && result.lookedAt.length > 0)
      lines.push('', translate(language, part ? 'reading_result.no_points' : 'reading_result.nothing_found'))
    }
  } else {
    lines.push(...sections)
  }
  if (result.notFound.length > 0) {
    lines.push('', translate(language, 'reading_result.not_found'))
    for (const point of result.notFound) lines.push(...noteLine(language, point))
  }
  return lines.join('\n')
}
