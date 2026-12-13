// Parsers for the three model tasks, plus grounding: nothing ungrounded reaches a draft.
// Pure: no I/O, no clock, no platform imports. `now` and `newId` always arrive as parameters.
import { HINDI_ERA, HINDI_ERA_WORD } from './hindiEra'
import type {
  ChronologyEntry, ExtractOutput, Fact, GroundingResult, Paragraph, Question, SectionOutput, SupportOutput,
} from './matter'
import type {
  EnforceGroundingFn, GroundExtractionFn, ParseExtractOutputFn, ParseSectionOutputFn, ParseSupportOutputFn,
} from './signatures'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isFilled = (value: string): boolean => value.trim() !== ''

const isStringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item): item is string => typeof item === 'string')

const collapse = (text: string): string => text.replace(/\s+/g, ' ').trim()

// Whitespace only: a quote must be verbatim, so case and punctuation are left alone.
const holdsQuote = (input: string, quote: string): boolean => {
  const wanted = collapse(quote)
  if (wanted === '') return false
  return collapse(input).includes(wanted)
}

// A raw value may arrive as the model's text or as JSON already read once.
const asObject = (raw: unknown): Record<string, unknown> | null => {
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed)
    const body = fenced ? (fenced[1] ?? '') : trimmed
    try {
      const parsed: unknown = JSON.parse(body)
      return isRecord(parsed) ? parsed : null
    } catch {
      return null
    }
  }
  return isRecord(raw) ? raw : null
}

interface RawQuestion { text: string; factKey: string | null }

// The list must be there and whole: a missing or damaged entry rejects the whole output.
const readQuestions = (raw: unknown): RawQuestion[] | null => {
  if (!Array.isArray(raw)) return null
  const questions: RawQuestion[] = []
  for (const item of raw) {
    if (!isRecord(item)) return null
    const text = item.text
    if (typeof text !== 'string' || !isFilled(text)) return null
    const key = item.factKey
    if (key !== undefined && key !== null && typeof key !== 'string') return null
    questions.push({ text, factKey: typeof key === 'string' && isFilled(key) ? key : null })
  }
  return questions
}

export const parseSectionOutput: ParseSectionOutputFn = (raw) => {
  const value = asObject(raw)
  if (value === null) return null
  const rawParagraphs = value.paragraphs
  if (!Array.isArray(rawParagraphs)) return null
  const paragraphs: SectionOutput['paragraphs'] = []
  for (const item of rawParagraphs) {
    if (!isRecord(item)) return null
    if (typeof item.id !== 'string' || !isFilled(item.id)) return null
    if (typeof item.text !== 'string' || !isFilled(item.text)) return null
    if (!isStringList(item.factIds)) return null
    paragraphs.push({ id: item.id.trim(), text: item.text, factIds: [...item.factIds] })
  }
  const questions = readQuestions(value.questions)
  if (questions === null) return null
  return { paragraphs, questions }
}

const readRawQuestions = (raw: unknown): { text: string }[] | null => {
  if (!Array.isArray(raw)) return null
  const questions: { text: string }[] = []
  for (const item of raw) {
    if (!isRecord(item)) return null
    if (typeof item.text !== 'string' || !isFilled(item.text)) return null
    questions.push({ text: item.text })
  }
  return questions
}

export const parseExtractOutput: ParseExtractOutputFn = (raw) => {
  const value = asObject(raw)
  if (value === null) return null

  const rawFacts = value.facts
  if (!Array.isArray(rawFacts)) return null
  const facts: ExtractOutput['facts'] = []
  for (const item of rawFacts) {
    if (!isRecord(item)) return null
    if (typeof item.text !== 'string' || !isFilled(item.text)) return null
    if (typeof item.quote !== 'string' || !isFilled(item.quote)) return null
    facts.push({ text: item.text, quote: item.quote })
  }

  const rawChronology = value.chronology
  if (!Array.isArray(rawChronology)) return null
  const chronology: ExtractOutput['chronology'] = []
  for (const item of rawChronology) {
    if (!isRecord(item)) return null
    if (typeof item.dateText !== 'string' || !isFilled(item.dateText)) return null
    if (typeof item.event !== 'string' || !isFilled(item.event)) return null
    if (typeof item.quote !== 'string' || !isFilled(item.quote)) return null
    chronology.push({ dateText: item.dateText, event: item.event, quote: item.quote })
  }

  const questions = readRawQuestions(value.questions)
  if (questions === null) return null
  return { facts, chronology, questions }
}

const VERDICTS: readonly SupportOutput['verdict'][] = ['supports', 'does_not_support', 'unclear']

export const parseSupportOutput: ParseSupportOutputFn = (raw) => {
  const value = asObject(raw)
  if (value === null) return null
  const verdict = value.verdict
  if (typeof verdict !== 'string') return null
  const known = VERDICTS.find((item) => item === verdict)
  if (known === undefined) return null
  if (typeof value.reason !== 'string') return null
  return { verdict: known, reason: value.reason.trim() }
}

// ---- grounding -------------------------------------------------------------------------------------

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/

const isoDay = (text: string): string | null => {
  const match = ISO_DAY.exec(text.trim())
  if (match === null) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const utc = new Date(Date.UTC(year, month - 1, day))
  if (utc.getUTCFullYear() !== year || utc.getUTCMonth() !== month - 1 || utc.getUTCDate() !== day) return null
  return match[0]
}

const MONTH_NUMBER: Readonly<Record<string, number>> = {
  january: 1, jan: 1, february: 2, feb: 2, march: 3, mar: 3, april: 4, apr: 4, may: 5, june: 6, jun: 6,
  july: 7, jul: 7, august: 8, aug: 8, september: 9, sept: 9, sep: 9, october: 10, oct: 10,
  november: 11, nov: 11, december: 12, dec: 12,
}
// Longest name first, so 'sept' is tried before 'sep' and 'january' before 'jan'.
const MONTH_PATTERN = Object.keys(MONTH_NUMBER).sort((a, b) => b.length - a.length).join('|')
const DAYS_IN_MONTH: readonly number[] = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

// A date as it means, with a part left out when the text leaves it out: a year-less or day-less date says less.
interface ParsedDate { day: number | null; month: number; year: number | null }

const isLeap = (year: number): boolean => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0

const daysInMonth = (month: number, year: number | null): number =>
  month === 2 && (year === null || isLeap(year)) ? 29 : (DAYS_IN_MONTH[month - 1] ?? 0)

// A two-digit year is read the way a drafting year reads: 70-99 as the last century, anything else as this one.
const fullYear = (raw: string): number => {
  const value = Number(raw)
  if (raw.length > 2) return value
  return value >= 70 ? 1900 + value : 2000 + value
}

// Every shape a drafted paragraph or a fact may write a date in. A reader answers one of three things:
// - a ParsedDate it could read, a part left out when the text leaves that part out;
// - null for a date the text states that no calendar holds, which is unsupported;
// - undefined for wording that is no date at all ('Rule 5 may apply'), which is left alone.
interface DateSource { pattern: RegExp; read: (m: RegExpExecArray, text: string) => ParsedDate | null | undefined }

const CALENDAR: (day: number | null, month: number, year: number | null) => ParsedDate | null = (day, month, year) => {
  if (!Number.isInteger(month) || month < 1 || month > 12) return null
  if (year !== null && (year < 1 || year > 9999)) return null
  if (day !== null && (day < 1 || day > daysInMonth(month, year))) return null
  return { day, month, year }
}

// 'may' and 'march' are ordinary words as well as months. A month word is the month only with a year after it, with
// an ordinal or 'day of' before it, or written with a capital letter; otherwise it stays prose.
const monthWord = (name: string, hasYear: boolean, provenByDay: boolean): boolean => {
  const lower = name.toLowerCase()
  if (lower !== 'may' && lower !== 'mar' && lower !== 'march') return true
  return hasYear || provenByDay || /^[A-Z]/.test(name)
}

// A dotted triple after a clause, paragraph, rule or the like is a number, not a date: 'clause 3.2.11'.
const REFERENCE_BEFORE =
  /(?:\b(?:sub-?clause|clause|para|paragraph|rule|section|sec|order|item|article|schedule|annexure|version|nos?|no)\.?\s*)$/i
const isReferenceNumber = (text: string, at: number): boolean =>
  REFERENCE_BEFORE.test(text.slice(Math.max(0, at - 40), at))

const MONTH = `(${MONTH_PATTERN})`

// ---- Hindi -------------------------------------------------------------------------------------------------------
// A Hindi date is read at the same strictness as an English one. Two keyboard facts shape the reading. A Devanagari
// letter is not a word character, so `\b` finds no edge beside one and the edges are stated with the Unicode letter
// and number classes instead. And फ़ may arrive as one code point or as फ with a nukta, so the nukta, the zero-width
// joiners and the Devanagari digits are all made plain before anything is matched.

// The text as one spelling: letters decomposed, nukta and joiners dropped, Devanagari digits as Arabic digits. Only
// the reading uses this copy; the text that came in is never rewritten, and no place in it is ever quoted back.
const plainForReading = (text: string): string => text.normalize('NFD')
  .replace(/\u200C/g, '').replace(/\u200D/g, '').replace(/\u093C/g, '')
  .replace(/[\u0966-\u096F]/g, (digit) => String(digit.charCodeAt(0) - 0x0966))

// The Hindi months in their usual spellings, each folded the same way, with the number it stands for. सितंबर and
// सितम्बर are different letters, so both are listed.
const HINDI_MONTH_NUMBER: Readonly<Record<string, number>> = (() => {
  const table: Record<string, number> = {}
  const rows: readonly (readonly [string, number])[] = [
    ['जनवरी', 1], ['फ़रवरी', 2], ['मार्च', 3], ['अप्रैल', 4], ['मई', 5], ['जून', 6], ['जुलाई', 7],
    ['अगस्त', 8], ['सितंबर', 9], ['सितम्बर', 9], ['अक्टूबर', 10], ['अक्तूबर', 10],
    ['नवंबर', 11], ['नवम्बर', 11], ['दिसंबर', 12], ['दिसम्बर', 12],
  ]
  for (const [name, number] of rows) table[plainForReading(name)] = number
  return table
})()

// Longest spelling first, so no month is read as the start of another.
const HINDI_MONTH_PATTERN = Object.keys(HINDI_MONTH_NUMBER).sort((a, b) => b.length - a.length).join('|')
const HINDI_MONTH = `(${HINDI_MONTH_PATTERN})`
// Edges that hold beside Devanagari: a letter or a digit on either side means the match is the middle of a word.
const HINDI_EDGE_BEFORE = '(?<![\\p{L}\\p{N}])'
const HINDI_EDGE_AFTER = '(?![\\p{L}\\p{N}])'
// The gap before a year. The comma brings its own spaces, so a long run of spaces is walked once and not once for
// every place it could be cut at.
const HINDI_GAP = '(?:\\s*,)?\\s*'
// Two digits after a Hindi date are a year only where the sentence says so: after an era word, or where the clause ends
// there or goes on with को, का or की. Anything else may be an hour, another day or a count ("१३ अक्टूबर १० बजे",
// "१३ अक्टूबर, १४ अक्टूबर", "१३ अक्टूबर २० में से १५"), and the date is read with no year.
const HINDI_SHORT_YEAR = `(?:\\s+(\\d{2})(?=\\s*(?:$|[।;)\\n]|[.,:](?!\\s*\\d)|(?:को|का|की)(?![\\p{L}\\p{M}\\p{N}]))))`
const hindiMonth = (name: string | undefined): number => HINDI_MONTH_NUMBER[name ?? ''] ?? 0

// A day or a month, then the month or the day, then the year: the comma takes a space or none at all, so
// '15 March,2099' and 'March 15,2099' are read whole rather than half-read without their year.
const YEAR_AFTER_COMMA_OR_SPACE = `(?:(?:\\s*,\\s*|\\s+)(\\d{4}|\\d{2}))?`

const DATE_SOURCES: readonly DateSource[] = [
  // 2031-07-01, with or without a time and zone after it, and 2031-7-1: a month or a day written with one digit is the
  // same date, read by the same reader as consistency.ts so both checks see one date in one text.
  { pattern: /\b(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/g,
    read: (m) => CALENDAR(Number(m[3]), Number(m[2]), Number(m[1])) },
  // 15-March-2031, 15.Mar.31, 15/March/2031.
  { pattern: new RegExp(`\\b(\\d{1,2})[./-]${MONTH}\\.?[./-](\\d{4}|\\d{2})(?!\\d)`, 'gi'),
    read: (m) => {
      const name = m[2] ?? ''
      if (!monthWord(name, true, true)) return undefined
      return CALENDAR(Number(m[1]), MONTH_NUMBER[name.toLowerCase()] ?? 0, fullYear(m[3] ?? ''))
    } },
  // 15/01/2023 read day first, and month first when day first cannot be read: 01/15/2023. A triple with a
  // four-digit year is a calendar date whatever word stands before it ('order 15.03.2031'); the exception for a
  // clause number stays only for a triple without one ('clause 3.2.11').
  { pattern: /\b(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})(?!\d)/g,
    read: (m, text) => {
      if ((m[3] ?? '').length !== 4 && isReferenceNumber(text, m.index)) return undefined
      const year = fullYear(m[3] ?? '')
      return CALENDAR(Number(m[1]), Number(m[2]), year) ?? CALENDAR(Number(m[2]), Number(m[1]), year)
    } },
  // 15th day of March, 2031 / 15th of March,2031 / 15 March 2031 / 15 Mar. 2031 / 15 March.
  { pattern: new RegExp(`\\b(\\d{1,2})(st|nd|rd|th)?\\s+(?:day\\s+of\\s+|of\\s+)?${MONTH}\\.?${YEAR_AFTER_COMMA_OR_SPACE}\\b`, 'gi'),
    read: (m) => {
      const name = m[3] ?? ''
      if (!monthWord(name, m[4] !== undefined, m[2] !== undefined)) return undefined
      return CALENDAR(Number(m[1]), MONTH_NUMBER[name.toLowerCase()] ?? 0,
        m[4] === undefined ? null : fullYear(m[4]))
    } },
  // March 15, 2031 / March 15,2031 / March 15.
  { pattern: new RegExp(`\\b${MONTH}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b${YEAR_AFTER_COMMA_OR_SPACE}`, 'gi'),
    read: (m) => {
      const name = m[1] ?? ''
      if (!monthWord(name, m[3] !== undefined, false)) return undefined
      return CALENDAR(Number(m[2]), MONTH_NUMBER[name.toLowerCase()] ?? 0,
        m[3] === undefined ? null : fullYear(m[3]))
    } },
  // March, 2031 / March of 2031 / March 2031 / Sept. 2099. A bare two-digit number with no comma or 'of' is left
  // alone, so 'March 15' is read by the reader above and 'a march 31 count' stays prose.
  { pattern: new RegExp(`\\b${MONTH}\\.?(\\s*,\\s*|\\s+of\\s+|\\s+)(\\d{4}|\\d{2})\\b`, 'gi'),
    read: (m) => {
      const name = m[1] ?? ''
      const separator = m[2] ?? ''
      const year = m[3] ?? ''
      const joined = separator.includes(',') || /of/i.test(separator)
      if (year.length === 2 && !joined) return undefined
      return CALENDAR(null, MONTH_NUMBER[name.toLowerCase()] ?? 0, fullYear(year))
    } },
  // 13 अक्टूबर 2026 / १३ अक्टूबर, २०२६ / 13 अक्टूबर सन् 2026 / १३ अक्टूबर ३१. Two digits are a
  // year where HINDI_SHORT_YEAR says so, by the same rule as in English (fullYear).
  { pattern: new RegExp(`${HINDI_EDGE_BEFORE}(\\d{1,2})\\s+${HINDI_MONTH}(?:${HINDI_GAP}${HINDI_ERA}(\\d{4})${HINDI_EDGE_AFTER}|${HINDI_GAP}${HINDI_ERA_WORD}(\\d{2})${HINDI_EDGE_AFTER}|${HINDI_SHORT_YEAR})`, 'gu'),
    read: (m) => CALENDAR(Number(m[1]), hindiMonth(m[2]), fullYear(m[3] ?? m[4] ?? m[5] ?? '')) },
  // 13 अक्टूबर / १३ अक्टूबर, with no year.
  { pattern: new RegExp(`${HINDI_EDGE_BEFORE}(\\d{1,2})\\s+${HINDI_MONTH}${HINDI_EDGE_AFTER}`, 'gu'),
    read: (m) => CALENDAR(Number(m[1]), hindiMonth(m[2]), null) },
  // अक्टूबर 2026 / अक्टूबर, 2026, with no day.
  { pattern: new RegExp(`${HINDI_EDGE_BEFORE}${HINDI_MONTH}${HINDI_GAP}${HINDI_ERA}(\\d{4})${HINDI_EDGE_AFTER}`, 'gu'),
    read: (m) => CALENDAR(null, hindiMonth(m[1]), Number(m[2])) },
]

// A month name with a year that no reader could read is unsupported, never invisible. The gap between the two may
// hold punctuation only, so 'March-2031' is a date the reader could not read, while 'it may, in 2031, be argued'
// stays prose.
const UNREADABLE_DATE = new RegExp(`\\b${MONTH}\\.?(?:\\s+(?:of|the))?[^0-9A-Za-z]{0,3}(\\d{4})\\b`, 'gi')

// A date whose text carries straight on into a four-digit year across punctuation and no space was not read whole:
// '15 March,2099' must never pass as a year-less 15 March. Only punctuation is allowed in the gap, so a date followed
// by an ordinary number with a space between keeps its own reading.
const HALF_READ_DATE = /^[^0-9A-Za-z\s]{0,3}\d{4}\b/

// The dates a text states, longest written form first so a date is never read twice or in halves. A null entry is
// a written date no calendar holds. The text is folded once, so one reading serves every keyboard and both scripts.
const datesIn = (raw: string): (ParsedDate | null)[] => {
  const text = plainForReading(raw)
  const spans: { start: number; end: number; read: DateSource['read']; match: RegExpExecArray }[] = []
  for (const source of DATE_SOURCES) {
    for (const match of text.matchAll(source.pattern)) {
      spans.push({ start: match.index, end: match.index + match[0].length, read: source.read, match })
    }
  }
  spans.sort((a, b) => (b.end - b.start) - (a.end - a.start))
  const covered = new Uint8Array(text.length)
  const dates: (ParsedDate | null)[] = []
  for (const span of spans) {
    // Prose that only looks like a number is dropped before it takes up space, so it hides no real date.
    const date = span.read(span.match, text)
    if (date === undefined) continue
    if (covered.subarray(span.start, span.end).some((mark) => mark === 1)) continue
    covered.fill(1, span.start, span.end)
    // A date that runs into a further four-digit year was read in half, so nothing about its year is known.
    dates.push(date !== null && HALF_READ_DATE.test(text.slice(span.end, span.end + 7)) ? null : date)
  }
  for (const match of text.matchAll(UNREADABLE_DATE)) {
    const start = match.index
    const end = start + match[0].length
    if (covered.subarray(start, end).some((mark) => mark === 1)) continue
    covered.fill(1, start, end)
    dates.push(null)
  }
  return dates
}

// A fact holds a stated date when every part the paragraph states agrees with it. A year-less date needs the day
// and the month; a day-less one needs the month and the year.
const holdsDate = (facts: readonly ParsedDate[], wanted: ParsedDate): boolean =>
  facts.some((fact) => {
    if (fact.month !== wanted.month) return false
    if (wanted.year !== null && fact.year !== wanted.year) return false
    if (wanted.day !== null && fact.day !== wanted.day) return false
    return true
  })

const factDates = (texts: readonly string[]): ParsedDate[] =>
  texts.flatMap((text) => datesIn(text)).filter((date): date is ParsedDate => date !== null)

// ---- amounts -------------------------------------------------------------------------------------------------------
// A figure the advocate never gave is as much an invention as a date no fact holds, so a paragraph that states a rupee
// amount none of its cited facts carries is left out and asked about, the way an unsupported date is. Values are
// compared, never spellings: 'Rs 1,20,000', 'Rs. 1,20,000/-', '₹1,20,000.00', 'INR 120000' and '1.2 lakh' are one sum.
//
// A figure is read as an amount only where the text marks it as money: after Rs, Rs., INR, ₹, रु or रुपये, or with an
// Indian scale word after it (lakh, crore and their Hindi spellings). Two things are therefore never amounts: a number
// with no money mark at all, which leaves paragraph numbers, section numbers, years, dates, percentages, phone-like
// numbers and annexure numbers alone; and a sum written in words ('rupees one lakh twenty thousand'), which this
// reader cannot weigh surely, so it is passed over instead of guessed at. A fact that speaks of money in words and
// carries no figure is unreadable in the same way, and then no paragraph is dropped on this ground at all.
interface ParsedAmount { paise: number; text: string }

const NUMBER_WITH_GROUPING = '(?:\\d{1,3}(?:,\\d{2,3})+|\\d+)(?:\\.\\d+)?'
const MONEY_MARK = '(?:(?<![A-Za-z])(?:rs|inr)\\.?|₹|(?<![\\p{L}\\p{N}])(?:रु|रुपये|रुपए|रुपया)\\.?)'
const SCALE_WORD = '(lakh|lakhs|crore|crores|thousand|million|लाख|करोड़|करोड|हज़ार|हजार)'
const BARE_SCALE_WORD = '(lakh|lakhs|crore|crores|लाख|करोड़|करोड)'
const NO_LETTER_AFTER = '(?![\\p{L}\\p{N}])'

const AMOUNT_SOURCES: readonly RegExp[] = [
  // Rs 1,20,000 / Rs. 1,20,000/- / ₹1,20,000.00 / INR 120000 / रु 1,20,000 / Rs 1.2 lakh.
  new RegExp(`${MONEY_MARK}\\s*(${NUMBER_WITH_GROUPING})\\s*(?:/-)?\\s*(?:${SCALE_WORD}${NO_LETTER_AFTER})?`, 'giu'),
  // 1.2 lakh / 12 crore, where the scale word itself says the figure is an amount. A figure is never read from the
  // middle of a decimal: the 425 of 1.425 is no sum of its own.
  new RegExp(`(?<![\\p{L}\\p{N}.])(${NUMBER_WITH_GROUPING})\\s*${BARE_SCALE_WORD}${NO_LETTER_AFTER}`, 'giu'),
]

const SCALE: Readonly<Record<string, number>> = {
  lakh: 1e5, lakhs: 1e5, लाख: 1e5,
  crore: 1e7, crores: 1e7, करोड़: 1e7, करोड: 1e7,
  thousand: 1e3, हज़ार: 1e3, हजार: 1e3,
  million: 1e6,
}

// A sum in paise, so two spellings of one amount compare equal without a rounding guess.
const amountPaise = (figures: string, scale: string | undefined): number =>
  Math.round(Number(figures.replace(/,/g, '')) * (SCALE[(scale ?? '').toLowerCase()] ?? 1) * 100)

// True when the span sits inside a placeholder: the digits of [[PARTY_1]] or {{cite:a1#p2}} are no sum of the advocate's.
const insideToken = (text: string, start: number, end: number): boolean => {
  const openSquare = text.lastIndexOf('[[', start)
  if (openSquare !== -1 && text.lastIndexOf(']]', start) < openSquare && text.indexOf(']]', end - 1) !== -1) return true
  const openCurly = text.lastIndexOf('{{', start)
  return openCurly !== -1 && text.lastIndexOf('}}', start) < openCurly && text.indexOf('}}', end - 1) !== -1
}

// The amounts a text states, longest written form first so one sum is never read twice or in halves.
const amountsIn = (raw: string): ParsedAmount[] => {
  const text = plainForReading(raw)
  const spans: { start: number; end: number; paise: number }[] = []
  for (const pattern of AMOUNT_SOURCES) {
    for (const match of text.matchAll(pattern)) {
      const figures = match[1] ?? ''
      if (figures === '') continue
      const start = match.index
      const end = start + match[0].length
      if (insideToken(text, start, end)) continue
      spans.push({ start, end, paise: amountPaise(figures, match[2]) })
    }
  }
  spans.sort((a, b) => (b.end - b.start) - (a.end - a.start))
  const covered = new Uint8Array(text.length)
  const amounts: ParsedAmount[] = []
  for (const span of spans) {
    if (covered.subarray(span.start, span.end).some((mark) => mark === 1)) continue
    covered.fill(1, span.start, span.end)
    amounts.push({ paise: span.paise, text: collapse(text.slice(span.start, span.end)) })
  }
  return amounts
}

// A text that speaks of money, in figures or in words.
const MONEY_SPOKEN = new RegExp(
  `(?:${MONEY_MARK}|(?<![\\p{L}\\p{N}])(?:rupees?|lakh|lakhs|crore|crores|लाख|करोड़|करोड)(?![\\p{L}\\p{N}]))`, 'iu')

// A cited fact whose sum is written in words cannot be weighed, so no amount is judged against it.
const speaksOfMoneyUnread = (text: string): boolean =>
  MONEY_SPOKEN.test(plainForReading(text)) && amountsIn(text).length === 0

// A paragraph that is nothing but the figure ('Rs. 4,00,000') is a fragment the advocate is still writing, not a sum
// stated in a sentence, so no amount is judged in it. The app already keeps a paragraph of numbers rather than treating
// it as empty (an existing test holds that), and a fragment carries no words to be asked about.
const nothingButTheFigure = (raw: string): boolean => {
  let text = plainForReading(raw)
  for (const pattern of AMOUNT_SOURCES) text = text.replace(pattern, ' ')
  return !/\p{L}/u.test(text)
}

// A paragraph holds an amount when one text it may stand on states the same sum. A sum the model worked out by adding
// two of them is in none of them, so it is not held and is asked about. The texts are the facts the paragraph cites and,
// when the caller gives them, the advocate's other own texts (the chronology, the annexure descriptions, the interview
// answers, the impugned order, this section's instruction): those are the advocate's statements too, so a figure found
// in them was not invented by the model. A figure that differs from the one in a cited fact is still dropped when
// neither the cited facts nor those texts carry it.
const holdsAmounts = (texts: readonly string[], stated: readonly ParsedAmount[]): boolean => {
  const held = new Set(texts.flatMap((text) => amountsIn(text).map((amount) => amount.paise)))
  return stated.every((amount) => held.has(amount.paise))
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const hasBadToken = (text: string, known: ReadonlySet<string>): boolean => {
  // Every '[[…' must be a whole token the map holds; anything else is unknown or damaged.
  const outside: string[] = []
  let cursor = 0
  let open = text.indexOf('[[', cursor)
  while (open !== -1) {
    const close = text.indexOf(']]', open + 2)
    if (close === -1) return true
    const token = text.slice(open, close + 2)
    if (!known.has(token)) return true
    outside.push(text.slice(cursor, open))
    cursor = close + 2
    open = text.indexOf('[[', cursor)
  }
  outside.push(text.slice(cursor))
  const rest = outside.join(' ')
  // A bare form of a known token ('PARTY_2' outside [[ ]]) is a damaged token too.
  for (const token of known) {
    const inner = token.replace(/^\[\[/, '').replace(/\]\]$/, '')
    const stem = inner.replace(/\d+$/, '')
    if (stem === '' || stem === inner) continue
    if (new RegExp(`${escapeRegExp(stem)}\\d+`).test(rest)) return true
  }
  return false
}

const DROP_MESSAGES: Record<GroundingResult['dropped'][number]['reason'], string> = {
  no_fact: 'It gave no fact to stand on.',
  unknown_fact: 'It relied on a fact that is not confirmed in this matter.',
  unsupported_date: 'It gave a date that its facts do not carry.',
  unsupported_amount: 'It gave an amount that its facts do not carry.',
  unknown_token: 'It used a placeholder that this matter does not define.',
}

const questionText = (paragraphText: string, reason: GroundingResult['dropped'][number]['reason']): string =>
  `A drafted paragraph was left out: "${collapse(paragraphText)}". ${DROP_MESSAGES[reason]} Please amend the facts or write this paragraph yourself.`

export const enforceGrounding: EnforceGroundingFn = (out, ctx) => {
  const paragraphs: Paragraph[] = []
  const questions: Question[] = out.questions.map((entry) => ({
    id: ctx.newId(),
    origin: 'model',
    sectionId: ctx.sectionId,
    text: entry.text,
    factKey: entry.factKey,
    status: 'open',
    answer: null,
    createdAt: ctx.now,
    answeredAt: null,
  }))
  const dropped: GroundingResult['dropped'] = []
  const usedIds = new Set<string>()
  // The advocate's other own texts, when the caller gives them. Read here only: nothing of this goes into a request.
  const advocateTexts = ctx.advocateTexts ?? []

  for (const para of out.paragraphs) {
    let reason: GroundingResult['dropped'][number]['reason'] | null = null
    const factTexts: string[] = []
    if (ctx.requiresFacts && para.factIds.length === 0) reason = 'no_fact'
    if (reason === null) {
      for (const factId of para.factIds) {
        const text = ctx.facts.get(factId)
        if (text === undefined) {
          reason = 'unknown_fact'
          break
        }
        factTexts.push(text)
      }
    }
    if (reason === null && !hasBadToken(para.text, ctx.knownTokens)) {
      // Every date the paragraph states must be held by a fact it cites, whether or not the section needs facts.
      // A written date no calendar holds, or one no fact holds, is unsupported.
      const held = factDates(factTexts)
      if (datesIn(para.text).some((date) => date === null || !holdsDate(held, date))) reason = 'unsupported_date'
    }
    // Every amount it states must be held by a fact it cites or by one of the advocate's other own texts, on the same
    // rule. A cited fact that speaks of money in words is unreadable, so no amount is judged while one of them is cited.
    if (reason === null && !hasBadToken(para.text, ctx.knownTokens)) {
      const stated = amountsIn(para.text)
      if (stated.length > 0 && !nothingButTheFigure(para.text) && !factTexts.some(speaksOfMoneyUnread)
        && !holdsAmounts([...factTexts, ...advocateTexts], stated)) {
        reason = 'unsupported_amount'
      }
    }
    if (reason === null && hasBadToken(para.text, ctx.knownTokens)) reason = 'unknown_token'

    if (reason !== null) {
      dropped.push({ paragraphId: para.id, reason })
      questions.push({
        id: ctx.newId(),
        origin: 'grounding',
        sectionId: ctx.sectionId,
        text: questionText(para.text, reason),
        factKey: null,
        status: 'open',
        answer: null,
        createdAt: ctx.now,
        answeredAt: null,
      })
      continue
    }

    // A paragraph keeps its id only when the section already holds it; 'new-*' and unknown ids are replaced.
    const keepId = !para.id.startsWith('new-') && ctx.existingIds.has(para.id) && !usedIds.has(para.id)
    const id = keepId ? para.id : ctx.newId()
    usedIds.add(id)
    // A model paragraph never carries a basis of its own: matter.ts gives the basis to the advocate. In a section
    // that is sworn (verification, affidavit, stay affidavit) a paragraph with no confirmed fact behind it is sworn
    // to nothing, so it is stored with basis null whatever the model claimed, and the sworn-basis check in
    // sections.ts refuses to build on it until the advocate states the basis.
    paragraphs.push({ id, text: para.text, factIds: [...para.factIds], basis: null })
  }

  return { paragraphs, questions, dropped }
}

export const groundExtraction: GroundExtractionFn = (out, maskedInput, now, newId) => {
  const facts: Fact[] = []
  const chronology: ChronologyEntry[] = []
  const questions: Question[] = out.questions.map((entry) => ({
    id: newId(),
    origin: 'extraction',
    sectionId: null,
    text: entry.text,
    factKey: null,
    status: 'open',
    answer: null,
    createdAt: now,
    answeredAt: null,
  }))

  for (const fact of out.facts) {
    if (holdsQuote(maskedInput, fact.quote)) {
      facts.push({ id: newId(), text: fact.text, source: 'bare_facts', status: 'proposed', quote: fact.quote, createdAt: now })
      continue
    }
    questions.push({
      id: newId(),
      origin: 'extraction',
      sectionId: null,
      text: `The extracted fact "${collapse(fact.text)}" is not in the pasted text. Please confirm it or leave it out.`,
      factKey: null,
      status: 'open',
      answer: null,
      createdAt: now,
      answeredAt: null,
    })
  }

  for (const entry of out.chronology) {
    if (holdsQuote(maskedInput, entry.quote)) {
      chronology.push({
        id: newId(),
        date: isoDay(entry.dateText),
        dateText: entry.dateText,
        event: entry.event,
        factIds: [],
        annexureId: null,
        quote: entry.quote,
        status: 'proposed',
      })
      continue
    }
    questions.push({
      id: newId(),
      origin: 'extraction',
      sectionId: null,
      text: `The extracted entry "${collapse(entry.event)}" is not in the pasted text. Please confirm it or leave it out.`,
      factKey: null,
      status: 'open',
      answer: null,
      createdAt: now,
      answeredAt: null,
    })
  }

  return { facts, chronology, questions }
}
