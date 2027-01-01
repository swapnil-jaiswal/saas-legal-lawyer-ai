// The search and the filters of the drafts list (piece N6). Pure: the store, the clock and the screen stay outside.
//
// One folded text per draft is built once (draftSearchText), and a query is folded the same way (searchTerms): the
// words are compared as substrings of that text. Case, the digits of both scripts and the nukta of a Devanagari letter
// are read as the same, so a Hindi draft is found by a number typed in either script, and a Latin title by any case.
//
// Nothing here stores anything and nothing leaves the browser: the query is a value passed in and a list of ids comes
// back. The text of a draft's body is read once per draft (bodySearchFields) and never kept.
import type { DraftStatus, IsoDate } from './types'
import { isIsoDate } from './drafts'
import { openEntries, readDiary } from './caseDiary'
import { soundKeysOf } from './caseSoundKeys'

/** The most words one query is read as, and the most characters of one word that are looked for. */
export const MAX_TERMS = 12
export const MAX_TERM_LENGTH = 64

const DEVANAGARI_DIGITS = '०१२३४५६७८९'
const NUKTA = '\u093C'
// A zero width space, a zero width non-joiner, a zero width joiner and a byte order mark: none of them is a word.
const INVISIBLE = new Set(['\u200B', '\u200C', '\u200D', '\uFEFF'])

// A phone and a word processor write ’ where a keyboard writes ': "D’Souza" and "D'Souza" are one name.
const APOSTROPHES = new Set(['\u2018', '\u2019', '\u02BC'])

/**
 * A text as the search compares it: no capitals, the digits of Devanagari read as the digits of Latin, a nukta letter
 * read as its plain letter, a curly apostrophe read as the straight one, no zero width mark, one space between words.
 *
 * The text is decomposed first (NFD), so क़ stored either as one letter or as क and a nukta reads the same; the nukta
 * is then dropped, and both spellings and the plain क answer to one search word.
 */
export const foldSearchText = (text: string): string => {
  if (typeof text !== 'string' || text === '') return ''
  let out = ''
  for (const char of text.normalize('NFD')) {
    if (char === NUKTA || INVISIBLE.has(char)) continue
    const digit = DEVANAGARI_DIGITS.indexOf(char)
    if (digit >= 0) {
      out += String(digit)
      continue
    }
    out += APOSTROPHES.has(char) ? "'" : char
  }
  return out.toLowerCase().replace(/\s+/g, ' ').trim()
}

// A nasal joined to a consonant of its own group (न् before त to ध, म् before प to भ, and so on) and the chandrabindu
// are both written as the anusvara by many: संबंध is सम्बन्ध, पांच is पाँच.
const JOINED_NASAL = /(?:\u0919\u094D(?=[\u0915-\u0918])|\u091E\u094D(?=[\u091A-\u091D])|\u0923\u094D(?=[\u091F-\u0922])|\u0928\u094D(?=[\u0924-\u0927])|\u092E\u094D(?=[\u092A-\u092D])|\u0901)/g
const withAnusvara = (folded: string): string => folded.replace(JOINED_NASAL, '\u0902')

// "1234 of 2024" and "1234/2024" are one case number.
const CASE_OF_YEAR = /(?<![\d/])(\d+) of (\d{4})(?!\d)/g
const CASE_SLASH_YEAR = /^(\d+)\/(\d{4})$/

/** The words a query is read as: folded, without a repeat, at most MAX_TERMS words of at most MAX_TERM_LENGTH letters. */
export const searchTerms = (query: string): string[] => {
  const terms: string[] = []
  for (const word of foldSearchText(query).split(' ')) {
    if (word === '') continue
    // A word is cut by letters, never by code units, so half a surrogate pair is never looked for.
    const term = [...word].slice(0, MAX_TERM_LENGTH).join('')
    if (term === '') continue
    if (!terms.includes(term)) terms.push(term)
    if (terms.length >= MAX_TERMS) break
  }
  return terms
}

/** Everything of one draft the search reads. Every field is optional: a draft that holds nothing is found by nothing. */
export interface DraftSearchFields {
  title?: string
  /** The party names, and the other spellings the register keeps for them. */
  parties?: readonly string[]
  caseNumber?: string
  court?: string
  /** The words of the document type, as the screen names it, and its id. */
  docType?: string
  /** The notes of the case diary: the order, the court and what is to be done. */
  diaryNotes?: readonly string[]
  /** The short note of the list row (DraftMeta.orderNote). */
  orderNote?: string
}

const asText = (value: unknown): string => (typeof value === 'string' ? value : '')

/** One folded text holding every field of a draft, built once and searched many times. */
export const draftSearchText = (fields: DraftSearchFields): string => {
  const parts: string[] = [
    asText(fields.title),
    ...(Array.isArray(fields.parties) ? fields.parties.map(asText) : []),
    asText(fields.caseNumber),
    asText(fields.court),
    asText(fields.docType),
    ...(Array.isArray(fields.diaryNotes) ? fields.diaryNotes.map(asText) : []),
    asText(fields.orderNote),
  ]
  const folded = foldSearchText(parts.filter((part) => part !== '').join(' '))
  // Both spellings are kept, so a word half typed is still found as it was written.
  const nasal = withAnusvara(folded)
  return nasal === folded ? folded : `${folded} ${nasal}`
}

/** What the search reads out of a stored draft body, damaged values read as nothing. */
export interface BodySearchFields {
  parties: string[]
  caseNumber: string
  /** The court of the case details; an old draft keeps it here when its meta has none. */
  court: string
  diaryNotes: string[]
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

/**
 * The party names and their other spellings, the case number and the notes of the case diary of one stored body.
 *
 * Tolerant by design: a damaged body, a field that holds the wrong shape and an entry that is gone read as nothing to
 * search, so a hand-edited backup never blocks the drafts list. A name the advocate hid is not a party and is left
 * out. Nothing here is written anywhere.
 */
export const bodySearchFields = (body: unknown): BodySearchFields => {
  const found: BodySearchFields = { parties: [], caseNumber: '', court: '', diaryNotes: [] }
  if (!isRecord(body)) return found

  if (Array.isArray(body['parties'])) {
    for (const item of body['parties']) {
      if (!isRecord(item) || item['hidden'] === true) continue
      for (const value of [item['name'], ...(Array.isArray(item['aliases']) ? item['aliases'] : [])]) {
        const text = asText(value).trim()
        if (text !== '') found.parties.push(text)
      }
    }
  }

  const details = body['caseDetails']
  if (isRecord(details)) {
    found.caseNumber = asText(details['caseNumber'])
    found.court = asText(details['court']).trim()
  }
  // A paper filed in a suit asks its number as a question of its own (causeTitleQuestions), not as the case number.
  const answers = body['docAnswers']
  const suit = isRecord(answers) ? asText(answers['suit_number']).trim() : ''
  if (suit !== '' && suit !== found.caseNumber.trim()) found.caseNumber = `${found.caseNumber} ${suit}`.trim()

  try {
    for (const entry of openEntries(readDiary(body['diary']))) {
      for (const value of [entry.orderNote, entry.courtOrJudge, entry.toDo]) {
        if (value.trim() !== '') found.diaryNotes.push(value)
      }
    }
  } catch {
    // A diary that cannot be read is nothing to search; the draft itself still opens.
    found.diaryNotes = []
  }
  return found
}

/** When a draft's next date falls, as the list filters it. */
export type NextDateBucket = 'past' | 'week' | 'month' | 'later' | 'none'
export type NextDateFilter = 'week' | 'month' | 'past' | 'none'
/** Finished means filed or archived; every other live draft is open. */
export type DraftStateFilter = 'open' | 'finished'

export interface SearchFilters {
  /** The type of document, exactly as DraftMeta stores it. */
  docType?: string
  nextDate?: NextDateFilter
  state?: DraftStateFilter
}

/** One draft as the search reads it: its meta, its one folded text and the sound keys of its title and party names. */
export interface SearchEntry {
  id: string
  docType?: string
  status?: DraftStatus
  nextDate?: IsoDate | null
  searchText: string
  /** Sound keys of the title's and party names' words, so a Hindi name is found by its Latin spelling and back. */
  nameKeys?: readonly string[]
}

// The letters of a word: a title or a name typed in either script is read word by word.
const LETTER_WORD = /[\p{L}\p{M}]+/gu

/**
 * The sound keys of every word of the title and party names, in either script, built once for a draft and searched
 * many times. A Hindi name typed in Latin letters meets its Devanagari spelling, and a Latin name typed in
 * Devanagari meets its Latin spelling, since soundKeysOf keys a Latin word as well as a Devanagari one.
 */
export const nameSearchKeys = (texts: readonly string[]): string[] => {
  const keys = new Set<string>()
  for (const text of texts) {
    if (typeof text !== 'string' || text === '') continue
    for (const word of foldSearchText(text).match(LETTER_WORD) ?? []) {
      for (const key of soundKeysOf(word)) keys.add(key)
    }
  }
  return [...keys]
}

const pad = (n: number, width: number): string => String(n).padStart(width, '0')

const addDays = (date: IsoDate, days: number): IsoDate => {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number)
  const utc = new Date(Date.UTC(2000, month - 1, day))
  utc.setUTCFullYear(year)
  // The days are added after the year is set: adding them into Date.UTC would step into another month before the
  // year is read, so the year would be set on the wrong day (as the leap-year rule of isIsoDate warns).
  utc.setUTCDate(utc.getUTCDate() + days)
  return `${pad(utc.getUTCFullYear(), 4)}-${pad(utc.getUTCMonth() + 1, 2)}-${pad(utc.getUTCDate(), 2)}`
}

const weekdayOf = (date: IsoDate): number => {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number)
  const utc = new Date(Date.UTC(2000, month - 1, day))
  utc.setUTCFullYear(year)
  return utc.getUTCDay() // 0 is Sunday
}

/** The Sunday that closes the week holding the date; the week opens on Monday, as the tracker's week does. */
const sundayOf = (date: IsoDate): IsoDate => addDays(date, (7 - weekdayOf(date)) % 7)

/** The last day of the month holding the date. */
const lastDayOfMonth = (date: IsoDate): IsoDate => {
  const [year = 0, month = 1] = date.split('-').map(Number)
  if (month === 12) return `${pad(year, 4)}-12-31`
  return addDays(`${pad(year, 4)}-${pad(month + 1, 2)}-01`, -1)
}

/**
 * When a next date falls: in the rest of this month, in the rest of this week (Monday to Sunday), in the past, later,
 * or none at all.
 *
 * A day that is not a date reads as no date. A today that is not a date leaves no week and no month to work out, so
 * the day is put aside ('later') rather than claimed for a filter nobody asked about.
 */
export const nextDateBucket = (nextDate: unknown, today: IsoDate): NextDateBucket => {
  if (!isIsoDate(nextDate)) return 'none'
  if (!isIsoDate(today)) return 'later'
  if (nextDate < today) return 'past'
  if (nextDate <= sundayOf(today)) return 'week'
  if (nextDate <= lastDayOfMonth(today)) return 'month'
  return 'later'
}

const matchesNextDate = (nextDate: unknown, today: IsoDate, filter: NextDateFilter): boolean => {
  const bucket = nextDateBucket(nextDate, today)
  // A week near the end of a month can run into the next month, so the month filter checks the month itself
  // rather than reading one bucket that has already claimed the day for the week.
  if (filter === 'month') {
    return (bucket === 'week' || bucket === 'month')
      && isIsoDate(nextDate) && isIsoDate(today) && nextDate <= lastDayOfMonth(today)
  }
  return bucket === filter
}

const isFinished = (status: DraftStatus | undefined): boolean => status === 'filed' || status === 'archived'

// The comma, quotation mark, bracket or full stop (the danda too) that comes with a word copied out of a paper.
const OUTER_MARKS = /^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu

// The word between two parties, written many ways: a title with "v." is the one asked for as "vs" or "बनाम".
const VERSUS = /^(?:v|v\.|v\/s|vs|vs\.|versus|बनाम)$/

// Whether one typed word is in the folded text of a draft: as typed, else without the marks around it. A mark that
// stands alone is no word and narrows nothing.
const holds = (text: string, term: string): boolean => {
  const bare = term.replace(OUTER_MARKS, '')
  if ([term, bare].some((word) => text.includes(word) || text.includes(withAnusvara(word)))) return true
  // A case number: the same number and year, whether the paper joins them by a stroke or by "of", and with the
  // bench or side in brackets between them: "1234 (MB) of 2024".
  const [, number, year] = CASE_SLASH_YEAR.exec(bare) ?? []
  return number !== undefined && new RegExp(`(?<![\\d/])${number} ?(?:\\([^()]{1,12}\\) ?)?(?:/|of) ?${year}(?!\\d)`).test(text)
}

/**
 * The ids of the drafts that answer the query and every filter, in the order they were given.
 *
 * Every word of the query must be found in the draft's own text, so two words narrow the list and their order does not
 * matter. An empty query and no filter give every id back. The work is one substring test per word per draft over a
 * text built once, which is what keeps five hundred drafts quick.
 */
export const searchDraftIds = (
  entries: readonly SearchEntry[],
  query: string,
  filters: SearchFilters,
  today: IsoDate,
): string[] => {
  const typed = searchTerms(query)
  // Between other words it asks for nothing of its own; typed alone it is looked for like any word.
  const names = typed.filter((term) => !VERSUS.test(term))
  const terms = names.length === 0 ? typed : names
  // The sound keys of each typed word that holds letters, so a name in the other script is found too.
  const termKeys = terms.map((term) => (/\p{L}/u.test(term) ? soundKeysOf(term) : []))
  // "1234 of 2024" also finds the paper that writes 1234/2024, where no word "of" stands.
  const strokes = [...foldSearchText(query).matchAll(CASE_OF_YEAR)].map((match) => `${match[1]!}/${match[2]!}`)
  const wantedType = typeof filters.docType === 'string' && filters.docType !== '' ? filters.docType : null
  const ids: string[] = []
  for (const entry of entries) {
    if (wantedType !== null && entry.docType !== wantedType) continue
    if (filters.state !== undefined && (filters.state === 'finished') !== isFinished(entry.status)) continue
    if (filters.nextDate !== undefined && !matchesNextDate(entry.nextDate ?? null, today, filters.nextDate)) {
      continue
    }
    const text = typeof entry.searchText === 'string' ? entry.searchText : ''
    const nameKeys = Array.isArray(entry.nameKeys) && entry.nameKeys.length > 0 ? new Set(entry.nameKeys) : null
    const stroked = strokes.length > 0 && strokes.every((number) => holds(text, number))
    const found = (term: string, index: number): boolean => {
      if (holds(text, term)) return true
      const keys = termKeys[index] ?? []
      return nameKeys !== null && keys.some((key) => nameKeys.has(key))
    }
    if (!terms.every((term, index) => found(term, index) || (stroked && term === 'of'))) continue
    ids.push(entry.id)
  }
  return ids
}
