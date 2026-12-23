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
export interface ParsedDate { day: number | null; month: number; year: number | null }

const isLeap = (year: number): boolean => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0

const daysInMonth = (month: number, year: number | null): number =>
  month === 2 && (year === null || isLeap(year)) ? 29 : (DAYS_IN_MONTH[month - 1] ?? 0)

// A two-digit year is read the way a drafting year reads: 70-99 as the last century, anything else as this one. An
// apostrophe before a short year ("'12") marks it as a year and is not a digit.
const fullYear = (raw: string): number => {
  const digits = raw.replace(/^['’]/, '')
  const value = Number(digits)
  if (digits.length > 2) return value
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
  /(?:\b(?:sub-?clause|clause|para|paragraph|rule|section|sec|order|item|article|schedule|annexure|exhibit|ex|version|nos?|no)\.?\s*)$/i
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
export const plainForReading = (text: string): string => text.normalize('NFD')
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

// A year right after a month is a four-digit year or a two-digit year marked with an apostrophe: '15 March 2012',
// "15 March '12". A bare two-digit year is one where the clause ends there ('15 March,99', '15 March, 12',
// '13 October 31.'), as in Hindi; a two-digit number that goes straight on into a unit, a noun or a list is a count
// ('15 March, 12% of the work', '15 March 12-worker shifts', '15 March, 12.5 lakh', '15 March, 12/15 of the site',
// '15 March, 12, 15 workers') and the date carries no year.
const SHORT_YEAR_END = `(?=\\s*(?:$|[;)\\]\\n]|[.,:!?](?!\\s*\\d)))`
const BARE_SHORT_YEAR = `\\d{2}${SHORT_YEAR_END}`
const SHORT_YEAR = `['’]\\d{2}`
const YEAR_AFTER_MONTH = `(\\d{4}|${SHORT_YEAR}|${BARE_SHORT_YEAR})`

// A day or a month, then the month or the day, then the year: the comma takes a space or none at all, so
// '15 March,2099' and 'March 15,2099' are read whole rather than half-read without their year.
const YEAR_AFTER_COMMA_OR_SPACE = `(?:(?:\\s*,\\s*|\\s+)${YEAR_AFTER_MONTH})?`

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
  { pattern: new RegExp(`\\b(\\d{1,2})(st|nd|rd|th)?\\s+(?:day\\s+of\\s+|of\\s+)?${MONTH}\\.?${YEAR_AFTER_COMMA_OR_SPACE}\\b`, 'giu'),
    read: (m) => {
      const name = m[3] ?? ''
      if (!monthWord(name, m[4] !== undefined, m[2] !== undefined)) return undefined
      return CALENDAR(Number(m[1]), MONTH_NUMBER[name.toLowerCase()] ?? 0,
        m[4] === undefined ? null : fullYear(m[4]))
    } },
  // March 15, 2031 / March 15,2031 / March 15.
  { pattern: new RegExp(`\\b${MONTH}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b${YEAR_AFTER_COMMA_OR_SPACE}`, 'giu'),
    read: (m) => {
      const name = m[1] ?? ''
      if (!monthWord(name, m[3] !== undefined, false)) return undefined
      return CALENDAR(Number(m[2]), MONTH_NUMBER[name.toLowerCase()] ?? 0,
        m[3] === undefined ? null : fullYear(m[3]))
    } },
  // March, 2031 / March of 2031 / March 2031 / Sept. 2099 / March '12. A bare two-digit number is a count, so
  // 'March 15' is read by the reader above and 'a march 31 count' stays prose.
  { pattern: new RegExp(`\\b${MONTH}\\.?(\\s*,\\s*|\\s+of\\s+|\\s+)${YEAR_AFTER_MONTH}\\b`, 'giu'),
    read: (m) => {
      const name = m[1] ?? ''
      return CALENDAR(null, MONTH_NUMBER[name.toLowerCase()] ?? 0, fullYear(m[3] ?? ''))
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
// by an ordinary number with a space between keeps its own reading. The guard is for a date read without its year: a
// complete date followed by a year range ('01.01.2023-2024') keeps its year and the range stays with it.
const HALF_READ_DATE = /^[^0-9A-Za-z\s]{0,3}\d{4}\b/
const YEAR_RANGE_AFTER = /^-(\d{4})(?!\d)(?![./-]\d)/

const isDigit = (char: string | undefined): boolean => char !== undefined && char >= '0' && char <= '9'
const isSeparator = (char: string | undefined): boolean => char === '/' || char === '.' || char === '-'

// Widens a matched date to the whole number it belongs to. A four-part letter number ('1/28/36/2020',
// '123/28/36/2020') is one number and no date; a complete date with a year range keeps the range with it.
const widenDate = (text: string, start: number, end: number, date: ParsedDate | null):
  { start: number; end: number; date: ParsedDate | null } => {
  const matched = text.slice(start, end)
  const year = date?.year ?? null
  let complete = false
  if (year !== null && year >= 1000 && new RegExp(`(?:^|[^0-9])${year}(?![0-9])`).test(matched)) {
    complete = true
    const range = YEAR_RANGE_AFTER.exec(text.slice(end, end + 8))
    if (range !== null && Number(range[1]) >= year) end += range[0].length
  }
  if (/\p{L}/u.test(matched)) return { start, end, date }
  let left = start
  while (left >= 2 && isSeparator(text[left - 1]) && isDigit(text[left - 2])) {
    let run = left - 1
    while (run > 0 && isDigit(text[run - 1])) run--
    // A hyphen before a date may join two dates ('15/03/2031-16/03/2032'); it continues one number only when what
    // stands before it is a bare number ('123-28-36-2020').
    if (text[left - 1] === '-' && run > 0 && isSeparator(text[run - 1])) break
    left = run
  }
  let right = end
  while (right + 1 < text.length && isSeparator(text[right]) && isDigit(text[right + 1])) {
    let run = right + 1
    while (run < text.length && isDigit(text[run])) run++
    // A hyphen after a complete date is its year range when four digits follow; otherwise it continues a number
    // only when the match had no four-digit year of its own yet ('1-28-36-2020').
    if (text[right] === '-' && (complete || run - (right + 1) !== 4)) break
    right = run
  }
  if (left === start && right === end) return { start, end, date }
  return { start: left, end: right, date: null }
}

// A year range that follows a date, in every common spelling: '-2024', '-31', '–2031', ' - 2031', ' 2030-31',
// ' 2030-2031', ' to 2024', ' to 2030-31', ' to 31', " to '31", ', 2030-31', ' (2030-31)'. It names two years, and
// a range is the pair it names. Anything else after the date is not a range and is read as before.
const YEAR_RANGE_AFTER_DATE = new RegExp(
  '^(?:\\s*(?:[,;(\\[]\\s*)?)'
  + '(?:to\\s+(\\d{4}|[\\u0027\\u2019]?\\d{2})(?:\\s*[-–—]\\s*(\\d{4}|\\d{2}))?'
  + '|(\\d{4})\\s*[-–—]\\s*(\\d{4}|\\d{2})'
  + '|[-–—]\\s*(\\d{4}|\\d{2}))'
  + '(?![0-9])(?![./-]\\d)',
)
// The last year a range match names, and whether it was written in two digits.
const shortYearsEnd = (match: RegExpExecArray): boolean => {
  const digits = /(\d+)$/.exec(match[0])?.[1]
  return digits !== undefined && digits.length === 2
}
// Two digits before a month, or written as an ordinal, are a day ('-30 June 2021', '-30th June'); the small word "may"
// is a verb and no month ('2030-31 may be extended').
const MONTH_WORD = `(?:${MONTH_PATTERN}|${HINDI_MONTH_PATTERN})(?![\\p{L}\\p{M}])`
const DAY_AFTER = new RegExp(`^(?:(?:st|nd|rd|th)(?!\\p{L})|\\s+${MONTH_WORD})`, 'iu')
// Two digits after a dated year are its range's end ('2030-31 mentioned above') unless they surely count something:
// only then is no range read. So a word in no list leaves a range, and a wrong year is never let through. They count
// when the word after them is in the explicit list of people and things ('2020-21 workers'), 'of them' or 'of the
// workmen'. After a linking word a second count makes both numbers counts ('2020-21 and 22 workers'). A bare plural
// with its verb ('-21 carpenters were engaged') is no longer a sure count.
const COUNTED = '(?:(?:work|labour|tenant|occup|employ|own|hold|buy|sell|lawy|offic|memb|farm|teach|driv|lend|strang|retain|leaseh)\\p{L}*(?:ers|ees|ants|ors)'
  + '|\\p{L}*(?:men|women|people|children)|workers|labourers|tenants|defendants|plaintiffs|petitioners|respondents|appellants|claimants|creditors|debtors|directors|partners|members|persons|witnesses|heirs|accused|advocates|villagers'
  + '|students|families|houses|shops|flats|plots|rooms|days|weeks|months|hours|hearings|notices|letters|documents|cheques|bags|acres'
  + '|कामगार|कर्मचारी|कर्मचारियों|मजदूर|मज़दूर|मजदूरों|मज़दूरों|श्रमिक|श्रमिकों|व्यक्ति|व्यक्तियों|लोग|लोगों|गवाह|गवाहों|प्रतिवादी|प्रतिवादियों|वादी|वादियों|किरायेदार|किरायेदारों|वारिस|ग्रामीण|छात्र|दिन|दिनों|माह|सप्ताह|घंटे|मकान|दुकानें|नोटिस|पत्र|चेक)(?![\\p{L}\\p{M}])'
const COUNT_AFTER = new RegExp(`^\\s+(?:${COUNTED}|of\\s+(?:them|whom)(?!\\p{L})|of\\s+(?:the|his|her|their|these|those)\\s+${COUNTED})`, 'iu')
const SECOND_COUNT_AFTER = new RegExp(`^\\s*(?:,|and|or|to|और|तथा|या|से)\\s*\\d{1,3}(?=\\s)(.*)$`, 'isu')
const countsSomething = (after: string): boolean => {
  if (COUNT_AFTER.test(after)) return true
  const second = SECOND_COUNT_AFTER.exec(after)
  return second !== null && COUNT_AFTER.test(second[1] ?? '')
}
// The Hindi tail: '01.04.2019 से 2020 तक' and 'से 2020-21 तक'. Four-digit years only, so 'से 25 दिन' is no tail.
const HINDI_RANGE_AFTER_DATE = /^\s*से\s+(\d{4})(?:\s*[-–—]\s*(\d{4}|\d{2}))?\s+तक(?![\p{L}\p{M}])/u
interface YearRange {
  years: number[]
  // The two digits surely count something in the explicit COUNTED list, so only a range the fact states for the same
  // date speaks against them.
  counted: boolean
  // The end is written in two digits.
  short: boolean
  // Both ends are written out ('to 2030-31', ' 2030-31', 'से 2020-21 तक'), so both are compared.
  bothEnds: boolean
  // A two-digit tail written with 'to' or a spaced dash and followed by a word ('to 25 shareholders'): the number it
  // names, held when that number stands bare in the cited facts, or null.
  bareCandidate: number | null
  // The two digits the tail ends with, whenever the end is written in two digits ('-25', 'to 25', '2019-20').
  shortEnd: number | null
  // A single four-digit end ('से 2020 तक', 'to 2020'), held when a cited fact states that year as a year of its own.
  yearEnd: number | null
}
const NO_RANGE: YearRange = {
  years: [], counted: false, short: false, bothEnds: false, bareCandidate: null, shortEnd: null, yearEnd: null,
}
const rangeAfter = (text: string, end: number, year: number): YearRange => {
  if (year < 1000) return NO_RANGE
  const slice = text.slice(end, end + 32)
  const hindi = HINDI_RANGE_AFTER_DATE.exec(slice)
  if (hindi !== null) {
    const first = Number(hindi[1])
    const named = hindi[2] !== undefined
    const last = named ? fullYear(hindi[2] ?? '') : first
    const years = named ? (last >= first ? [first, last] : []) : (last >= year ? [year, last] : [])
    return {
      years, counted: false, short: false, bothEnds: named, bareCandidate: null, shortEnd: null,
      yearEnd: named ? null : first,
    }
  }
  const match = YEAR_RANGE_AFTER_DATE.exec(slice)
  if (match === null) return NO_RANGE
  const afterRaw = text.slice(end + match[0].length, end + match[0].length + 60)
  const after = afterRaw.replace(/(?<!\p{L})may(?!\p{L})/gu, 'can')
  const short = shortYearsEnd(match)
  if (short && DAY_AFTER.test(after)) return NO_RANGE
  const bothEnds = match[1] !== undefined ? match[2] !== undefined : match[3] !== undefined
  let bareCandidate: number | null = null
  if (short && !bothEnds && /^\s+\p{L}/u.test(afterRaw)) {
    const toForm = match[1] !== undefined && match[3] === undefined && /^\d{2}$/.test(match[1] ?? '')
    const dashAt = match[0].search(/[-–—]/)
    const tightDash = dashAt === 0 && isDigit(match[0][1])
    const dashForm = match[5] !== undefined && !tightDash
    if (toForm) bareCandidate = Number(match[1])
    else if (dashForm && /^\d{2}$/.test(match[5] ?? '')) bareCandidate = Number(match[5])
  }
  const shortEnd = short ? Number(match[0].slice(-2)) : null
  const yearEnd = match[1] !== undefined && match[2] === undefined && /^\d{4}$/.test(match[1])
    ? Number(match[1]) : null
  return {
    years: rangeYearsOf(match, year), counted: short && countsSomething(after), short, bothEnds, bareCandidate,
    shortEnd, yearEnd,
  }
}
const rangeYearsOf = (match: RegExpExecArray, year: number): number[] => {
  if (match[1] !== undefined) {
    // 'to 2024' names the end only, so the range starts at the date's own year; 'to 2030-31' names both ends.
    const from = match[2] === undefined ? year : fullYear(match[1])
    const last = fullYear(match[2] ?? match[1])
    return last >= from ? [from, last] : []
  }
  if (match[3] !== undefined) {
    const first = Number(match[3])
    const last = fullYear(match[4] ?? '')
    return last >= first ? [first, last] : []
  }
  const last = fullYear(match[5] ?? '')
  return last >= year ? [year, last] : []
}

// A stated date with the words it is written in, so a check can quote the fact back to the advocate as it reads
// (factDetails.ts).
export interface StatedDate { date: ParsedDate | null; written: string }

// One stated date as grounding reads it: the public entry above plus the years of a year range that follows it.
interface StatedSpan extends StatedDate { range: YearRange; start: number; end: number }

const readStatedDates = (raw: string): StatedSpan[] => {
  const text = plainForReading(raw)
  const spans: { start: number; end: number; read: DateSource['read']; match: RegExpExecArray }[] = []
  for (const source of DATE_SOURCES) {
    for (const match of text.matchAll(source.pattern)) {
      spans.push({ start: match.index, end: match.index + match[0].length, read: source.read, match })
    }
  }
  spans.sort((a, b) => (b.end - b.start) - (a.end - a.start))
  const covered = new Uint8Array(text.length)
  const stated: StatedSpan[] = []
  for (const span of spans) {
    // Prose that only looks like a number is dropped before it takes up space, so it hides no real date.
    const date = span.read(span.match, text)
    if (date === undefined) continue
    if (covered.subarray(span.start, span.end).some((mark) => mark === 1)) continue
    const widened = widenDate(text, span.start, span.end, date)
    covered.fill(1, widened.start, widened.end)
    // A date read without its year that runs into a further four-digit year was read in half, so nothing about its
    // year is known.
    const halfRead = widened.date !== null && widened.date.year === null
      && HALF_READ_DATE.test(text.slice(widened.end, widened.end + 7))
    const range = widened.date !== null && widened.date.year !== null
      ? rangeAfter(text, span.end, widened.date.year) : NO_RANGE
    stated.push({
      date: halfRead ? null : widened.date,
      written: collapse(text.slice(widened.start, widened.end)),
      range,
      start: widened.start,
      end: widened.end,
    })
  }
  for (const match of text.matchAll(UNREADABLE_DATE)) {
    const start = match.index
    const end = start + match[0].length
    if (covered.subarray(start, end).some((mark) => mark === 1)) continue
    covered.fill(1, start, end)
    stated.push({ date: null, written: collapse(match[0]), range: NO_RANGE, start, end })
  }
  return stated
}

// The dates a text states, longest written form first so a date is never read twice or in halves. A null entry is
// a written date no calendar holds. The text is folded once, so one reading serves every keyboard and both scripts.
export const statedDates = (raw: string): StatedDate[] =>
  readStatedDates(raw).map(({ date, written }) => ({ date, written }))

// A fact holds a stated date when every part the paragraph states agrees with it. A year-less date needs the day
// and the month; a day-less one needs the month and the year.
const holdsDate = (facts: readonly ParsedDate[], wanted: ParsedDate): boolean =>
  facts.some((fact) => {
    if (fact.month !== wanted.month) return false
    if (wanted.year !== null && fact.year !== wanted.year) return false
    if (wanted.day !== null && fact.day !== wanted.day) return false
    return true
  })

// A reference number written as a numeric triple: '28/36/2020', '12/34/56'. It is no date when a cited fact holds
// the same number whole. Only a whole number counts, so '28/36/2020' never matches a longer '1/28/36/2020'.
const REFERENCE_TRIPLE = /^\d+(?:[./-]\d+){2,}$/
const isReferenceTriple = (written: string): boolean => REFERENCE_TRIPLE.test(written)
const referenceNumbers = (raw: string): string[] =>
  collapse(plainForReading(raw)).match(/\d+(?:[./-]\d+){2,}/g) ?? []

// ---- amounts -------------------------------------------------------------------------------------------------------
// Only a sum written in DIGITS with a money mark at it can be class A, and only class A drops a paragraph. A sum
// written in words never drops anything: the words are read by value, for the question the advocate is asked and for
// the value a text holds, never for a drop.
//
//   A. SURELY MONEY: a figure in digits with a money mark at it (₹, Rs, INR, रु, रुपये, rupees). The mark is looked
//      for past a '/-' on either side, so '75,000/- rupees', '75,000/- रुपये' and 'Rs. 75,000/-' are class A.
//   B. DOUBTFUL: a figure in digits closed with '/-' and no money mark, or a lakh or crore figure in digits with no
//      money word; and a sum written in words that stands alone ('Rupees Seventy Five Thousand only'), when it can be
//      read surely.
//   C. NO SUM: every other number — a serial, a section, a share, an area, a date, a percentage. A word like 'one' or
//      'five' with no scale word and no money mark at it is ordinary prose and no sum at all.
//
// A sum written in words in brackets, or straight after a sum in digits, is that sum said again when the two agree in
// value: no drop and no question. A sum in words that cannot be read surely (an unknown word inside the number) says
// nothing at all. A compound number word ('Seventy Five', 'Seventy-Five', 'One Lakh Twenty Five Thousand') is read as
// one number or not at all, never in part.
//
// A class A figure that none of the cited facts and none of the advocate's other own texts holds drops the paragraph,
// the way an unsupported date does. A class B figure never drops a paragraph: the paragraph is kept and one question
// beside it names the doubtful figures, in plain words. A class C figure is never judged; it is read only because a
// plain number of a fact holds the same value as a sum. (A class A phrase with a value no reader can weigh, such as
// 'रुपये सवा लाख', still leaves every figure of that text unjudged: guessing would delete a right paragraph. A '/-'
// or a label never does that. A figure whose scale word this reader does not know is not judged either, rather than
// read without its scale.)
//
// Two short lists only spare the advocate a needless question about a class B figure, one question for a paragraph:
//   - a '/-' that closes a number whose label ('No.', 'Nos', 'Khasra', 'Survey', 'Plot', 'House', 'संख्या', 'नं०',
//     'खसरा') stands before it in the same list of numbers;
//   - a lakh or crore figure directly followed by people, persons or members, or a measure of land, weight, volume or
//     distance ('people', 'square feet', 'litres', 'bighas', 'लोग', 'वर्ग फीट').
// These lists never decide a drop: they only keep a question the advocate does not need.
//
// Values are compared, never spellings: 'Rs 1,20,000', 'Rs. 1,20,000/-', '1,20,000/-', '50,000 rupees',
// '₹1,20,000.00', 'INR 120000', '1.2 lakh', '1 lakh 25 thousand', '₹200K', 'Rs. 2.5 cr', 'rupees one lakh twenty
// thousand' and 'रुपये एक लाख बीस हजार' are read by value, the last two as one number and never in part. A minus is a
// sign of direction, not of size: '₹-5,000' is the sum of 5,000, so a refund written that way is judged by the same
// value as a payment written '₹5,000'.
type FigureClass = 'A' | 'B' | 'C'

const NUM = '\\d+(?:,\\d{2,3})*(?:\\.\\d+)?'
// Every way a text marks a sum as money. The letters of a mark are a word of their own: the 'rs' of 'cars' is no mark.
// The longer Hindi spellings stand first, so 'रुपये' is read whole and not as 'रु' beside the letters of its own tail.
const MONEY = '₹|(?<![\\p{L}])(?:rs|inr)\\.?|(?<![\\p{L}\\p{N}])(?:रुपये|रुपए|रुपया|रु)\\.?|/-'
  + '|(?<![\\p{L}\\p{N}])rupees?(?![\\p{L}\\p{N}])'
const AMOUNT_TOKEN = new RegExp(`(?<num>${NUM})|(?<money>${MONEY})|(?<word>[\\p{L}\\p{M}]+)`, 'giu')

interface Token { kind: 'num' | 'money' | 'word'; text: string; start: number; end: number }

const tokensOf = (text: string): Token[] => {
  const tokens: Token[] = []
  for (const match of text.matchAll(AMOUNT_TOKEN)) {
    const groups = match.groups ?? {}
    const kind: Token['kind'] = groups.num !== undefined ? 'num' : groups.money !== undefined ? 'money' : 'word'
    tokens.push({ kind, text: match[0], start: match.index, end: match.index + match[0].length })
  }
  return tokens
}

// Nothing but space, and a hyphen where a compound word may have one, between two places in a text. The characters are
// walked rather than a slice tested, so a long text costs no string per pair.
const blankGap = (text: string, from: number, to: number, hyphen: boolean): boolean => {
  for (let at = from; at < to; at += 1) {
    const code = text.charCodeAt(at)
    if (code === 32 || code === 9 || code === 10 || code === 13) continue
    if (hyphen && code === 45) continue
    return false
  }
  return true
}

// A word of a text that is already plain, folded to lower case and remembered: the same word is met thousands of
// times in a long pleading, and the table is emptied when it grows past any pleading's own vocabulary.
const LOWER_WORD = new Map<string, string>()
const lowerWord = (text: string): string => {
  const known = LOWER_WORD.get(text)
  if (known !== undefined) return known
  const folded = text.toLowerCase()
  if (LOWER_WORD.size >= 4096) LOWER_WORD.clear()
  LOWER_WORD.set(text, folded)
  return folded
}

// Two tokens written one after the other with nothing but space between them are one phrase.
const adjacent = (text: string, a: Token, b: Token): boolean => {
  const [left, right] = a.start < b.start ? [a, b] : [b, a]
  return blankGap(text, left.end, right.start, false)
}

// A quantity in words, one to twenty and the tens of each language. A word this reader does not hold is no quantity.
const WORD_NUMBERS: readonly (readonly [string, number])[] = [
  ['one', 1], ['two', 2], ['three', 3], ['four', 4], ['five', 5], ['six', 6], ['seven', 7], ['eight', 8],
  ['nine', 9], ['ten', 10], ['eleven', 11], ['twelve', 12], ['thirteen', 13], ['fourteen', 14], ['fifteen', 15],
  ['sixteen', 16], ['seventeen', 17], ['eighteen', 18], ['nineteen', 19], ['twenty', 20], ['thirty', 30],
  ['forty', 40], ['fifty', 50], ['sixty', 60], ['seventy', 70], ['eighty', 80], ['ninety', 90],
  ['एक', 1], ['दो', 2], ['तीन', 3], ['चार', 4], ['पांच', 5], ['पाँच', 5], ['छह', 6], ['छे', 6], ['सात', 7],
  ['आठ', 8], ['नौ', 9], ['दस', 10], ['ग्यारह', 11], ['बारह', 12], ['तेरह', 13], ['चौदह', 14], ['पंद्रह', 15],
  ['सोलह', 16], ['सत्रह', 17], ['अठारह', 18], ['उन्नीस', 19], ['बीस', 20], ['तीस', 30], ['चालीस', 40],
  ['पचास', 50], ['साठ', 60], ['सत्तर', 70], ['अस्सी', 80], ['नब्बे', 90],
]

// The scale words a figure may carry, in every spelling a pleading uses: hundred, thousand, lakh, crore, million, and
// the short forms 'k', 'cr' and 'crs'.
const SCALE_WORDS: readonly (readonly [string, number])[] = [
  ['hundred', 100], ['hundreds', 100], ['thousand', 1e3], ['thousands', 1e3], ['million', 1e6],
  ['millions', 1e6], ['lakh', 1e5], ['lakhs', 1e5], ['lac', 1e5], ['lacs', 1e5], ['crore', 1e7],
  ['crores', 1e7], ['cr', 1e7], ['crs', 1e7], ['k', 1e3],
  ['सौ', 100], ['सो', 100], ['सैकड़ों', 100], ['हजार', 1e3], ['हज़ार', 1e3], ['हजारों', 1e3], ['हज़ारों', 1e3],
  ['लाख', 1e5], ['लक्ष', 1e5], ['लाखों', 1e5], ['लक्षों', 1e5],
  ['करोड़', 1e7], ['करोड', 1e7], ['करोड़ों', 1e7], ['करोडों', 1e7],
]

const keyed = (rows: readonly (readonly [string, number])[]): Map<string, number> => {
  const table = new Map<string, number>()
  for (const [word, value] of rows) table.set(plainForReading(word).toLowerCase(), value)
  return table
}

const WORD_NUMBER = keyed(WORD_NUMBERS)
const SCALE_WORD = keyed(SCALE_WORDS)

// The words that join one number word to the next inside a phrase: 'one hundred and twenty five'.
const JOIN_WORDS: ReadonlySet<string> = new Set(['and', 'और'])

interface Group {
  value: number; first: number; last: number
  big: boolean; kilo: boolean; scale: boolean; digits: boolean
}

// One written sum, read from its first token: a quantity, then each further quantity that carries its own scale word.
// '1 lakh 25 thousand' is one sum of 1,25,000, while '1,20,000 and 25,000' is two, because the second carries no scale
// word. A sum in words is read by the same grammar, so 'Seventy Five Thousand' is 75,000 as one number and never 70,
// 'Seventy-Five Thousand', 'One Lakh Twenty Five Thousand' and 'one hundred and twenty five thousand' likewise. A
// scale word with no quantity before it ('lakh', 'K') starts no sum, so a bare 'lakh' or 'K2' stays prose.
const readSum = (text: string, tokens: readonly Token[], at: number): Group | null => {
  const first = tokens[at]
  if (first === undefined || first.kind === 'money') return null
  const firstWord = first.kind === 'word' ? lowerWord(first.text) : ''
  if (first.kind === 'word' && WORD_NUMBER.get(firstWord) === undefined && SCALE_WORD.has(firstWord)) return null
  let total = 0
  let current = 0
  let any = false
  let digits = false
  let big = false
  let kilo = false
  let scale = false
  let thousandSeen = false
  let last = at - 1
  for (let i = at; i < tokens.length; i += 1) {
    const token = tokens[i]
    if (token === undefined) break
    const previous = tokens[i - 1]
    if (i > at && previous !== undefined) {
      const words = previous.kind === 'word' && token.kind === 'word'
      if (!blankGap(text, previous.end, token.start, words)) break
    }
    if (token.kind === 'word') {
      const name = lowerWord(token.text)
      if (JOIN_WORDS.has(name)) {
        const next = tokens[i + 1]
        const joinsNumber = next !== undefined && next.kind === 'word'
          && blankGap(text, token.end, next.start, true)
          && WORD_NUMBER.get(lowerWord(next.text)) !== undefined
        if (thousandSeen || !joinsNumber) break
        last = i
        continue
      }
      const word = WORD_NUMBER.get(name)
      if (word !== undefined) {
        current += word
        any = true
        last = i
        continue
      }
      const weight = SCALE_WORD.get(name)
      if (weight === undefined) break
      if (weight >= 1000) {
        total += (current === 0 ? 1 : current) * weight
        current = 0
        if (weight >= 1e5) big = true
        else {
          thousandSeen = true
          if (name === 'k') kilo = true
        }
      } else {
        current = (current === 0 ? 1 : current) * weight
      }
      scale = true
      any = true
      last = i
      continue
    }
    if (token.kind === 'num') {
      const value = Number(token.text.replace(/,/g, ''))
      if (!Number.isFinite(value) || current !== 0) break
      current = value
      digits = true
      any = true
      last = i
      continue
    }
    break
  }
  if (!any || last < at) return null
  return { value: total + current, first: at, last, big, kilo, scale, digits }
}

// The words that name a number rather than a sum: a label before a figure with a '/-' after it. Folded like every
// other word, so 'नं०' is met as its letters 'नं' and the zero beside them.
const NUMBER_LABELS: readonly string[] = [
  'no', 'nos', 'number', 'numbers', 'khasra', 'khasras', 'survey', 'plot', 'house', 'gata', 'khata', 'khatoni', 'dag',
  'item', 'serial', 'नं', 'नंबर', 'नम्बर', 'संख्या', 'क्रमांक', 'खसरा', 'खसरे', 'गाटा', 'भूखंड', 'प्लॉट', 'मकान',
]
const NUMBER_LABEL = new Set(NUMBER_LABELS.map((word) => plainForReading(word).toLowerCase()))

// The words that join two numbers of one list, or a label to the number it names ('Khasra number is 123/-'):
// 'Khasra Nos. 122/-, 123/- and 124/-' is one list with one label.
const LIST_JOINERS = new Set(['and', 'or', 'to', 'is', 'was', 'are', 'were', 'be', 'है', 'हैं', 'था', 'थी', 'थे',
  'व', 'एवं', 'तथा', 'और', 'या', 'अथवा']
  .map((word) => plainForReading(word).toLowerCase()))

// Things a lakh or crore figure counts instead of naming money: people, members, and a measure of land, weight,
// volume or distance. A lakh directly followed by one of these is no question, though it is still no drop either.
const COUNTED_THINGS = new Set([
  'people', 'person', 'persons', 'members', 'member', 'residents', 'voters', 'workers', 'families', 'households',
  'square', 'sq', 'sqft', 'sqm', 'sqmt', 'acres', 'acre', 'hectare', 'hectares', 'bigha', 'bighas', 'biswa',
  'metres', 'meters', 'kilometres', 'kilometers', 'km', 'miles', 'litres', 'liters', 'tonnes', 'tons', 'quintals',
  'kgs', 'kilos', 'grams', 'bags', 'sacks', 'trucks', 'cubic', 'feet', 'foot',
  'लोग', 'लोगों', 'व्यक्ति', 'व्यक्तियों', 'सदस्य', 'सदस्यों', 'परिवार', 'परिवारों', 'मजदूर', 'निवासी', 'वर्ग',
  'फीट', 'मीटर', 'मीटरों', 'किलोमीटर', 'हेक्टेयर', 'हेक्टेयरों', 'बीघा', 'बीघे', 'एकड़', 'लीटर', 'लीटरों', 'टन',
  'क्विंटल', 'किलो', 'किलोग्राम', 'ग्राम', 'बोरी', 'बोरियां', 'थैले',
].map((word) => plainForReading(word).toLowerCase()))

// True when a label that names a number stands before this figure in the same list of numbers: 'No. 45/-',
// 'Khasra Nos. 122/-, 123/-', 'संख्या १००/-'. Only the words of the list are walked — the '/-' that closes a number,
// earlier numbers and the words that join them — so an unrelated 'No.' in an earlier sentence never answers for it.
const labelledNumber = (text: string, tokens: readonly Token[], from: number): boolean => {
  let cursor = from - 1
  for (let steps = 0; steps < 32 && cursor >= 0; steps += 1) {
    const token = tokens[cursor]
    if (token === undefined) return false
    if (token.kind === 'word') {
      const name = lowerWord(token.text)
      if (NUMBER_LABEL.has(name)) return true
      if (!LIST_JOINERS.has(name)) return false
      cursor -= 1
      continue
    }
    // A figure of the same list, or the '/-' that closes one: nothing but a comma, a slash or a space between them.
    const next = tokens[cursor + 1]
    if (next !== undefined && !/^[\s,/-]*$/.test(text.slice(token.end, next.start))) return false
    cursor -= 1
  }
  return false
}

// True when the word written straight after a lakh or crore figure names what it counts, not what it buys: '1 lakh
// people', '2 lakh square feet'. A comma, a full stop or any other word ends the question.
const countedThing = (text: string, tokens: readonly Token[], from: number): boolean => {
  const figure = tokens[from]
  const after = tokens[from + 1]
  if (figure === undefined || after === undefined || after.kind !== 'word' || !adjacent(text, figure, after)) return false
  return COUNTED_THINGS.has(lowerWord(after.text))
}

interface AmountSpan {
  start: number; end: number; value: number; cls: FigureClass; first: number; last: number
  closedBySlash: boolean; scale: boolean; words: boolean
}

// A scale word this reader does not hold but that reads like one: 'lak', 'cro', 'हजारों'. A figure with one of these
// after it is not judged at all, because the figure read without its scale would put a wrong value to the advocate.
const looksLikeScale = (name: string): boolean => {
  if (name.length < 3) return false
  for (const word of SCALE_WORD.keys()) {
    if (word.length < 3) continue
    if (name.startsWith(word) || word.startsWith(name)) return true
  }
  return false
}

// True when the word written straight after a figure, past the '/-' that may close it, is a scale word no reader holds.
const unreadScale = (text: string, tokens: readonly Token[], last: number): boolean => {
  const figure = tokens[last]
  if (figure === undefined) return false
  let cursor = last + 1
  const slash = tokens[cursor]
  if (slash !== undefined && slash.text === '/-' && adjacent(text, figure, slash)) cursor += 1
  const word = tokens[cursor]
  const before = tokens[cursor - 1]
  if (word === undefined || before === undefined || word.kind !== 'word' || !adjacent(text, before, word)) return false
  const name = lowerWord(word.text)
  return WORD_NUMBER.get(name) === undefined && !SCALE_WORD.has(name) && looksLikeScale(name)
}

// A money mark written straight before the sum, looking past a '/-' that closes the figure ('Rs. /- 75,000').
const markBefore = (text: string, tokens: readonly Token[], first: number): Token | undefined => {
  const direct = tokens[first - 1]
  const figure = tokens[first]
  if (direct === undefined || figure === undefined || direct.kind !== 'money') return undefined
  if (!/^\s*-?\s*$/.test(text.slice(direct.end, figure.start))) return undefined
  if (direct.text !== '/-') return direct
  const far = tokens[first - 2]
  if (far === undefined || far.kind !== 'money' || far.text === '/-' || !adjacent(text, far, direct)) return undefined
  return far
}

// A money mark written straight after the sum, looking past a '/-' that closes it: '75,000/- rupees' is surely money.
const markAfter = (text: string, tokens: readonly Token[], last: number): Token | undefined => {
  const direct = tokens[last + 1]
  const figure = tokens[last]
  if (direct === undefined || figure === undefined || direct.kind !== 'money' || !adjacent(text, figure, direct)) {
    return undefined
  }
  if (direct.text !== '/-') return direct
  const far = tokens[last + 2]
  if (far === undefined || far.kind !== 'money' || far.text === '/-' || !adjacent(text, direct, far)) return undefined
  return far
}

// The spans of the placeholders in one text. Their digits are no sum of the advocate's, and the spans are found in one
// pass rather than searched for back to the start of the text at every figure.
const placeholderSpans = (text: string): { start: number; end: number }[] => {
  const spans: { start: number; end: number }[] = []
  for (const match of text.matchAll(/\[\[[\s\S]*?\]\]|\{\{[\s\S]*?\}\}/g)) {
    spans.push({ start: match.index, end: match.index + match[0].length })
  }
  return spans
}

const insidePlaceholder = (spans: readonly { start: number; end: number }[], start: number, end: number): boolean =>
  spans.some((span) => start >= span.start && end <= span.end)

// Nothing but punctuation and space between two sums: the bracket a pleading puts its sum in words into.
const onlyPunctuation = (gap: string): boolean => /^[^\p{L}\p{N}]*$/u.test(gap)

// Every figure the text states, with the class that decides what may be done about it, in one pass over its tokens. A
// sum in digits with a money mark at it is class A, and the mark is part of the span, so the figure is quoted back as
// it was written. A '/-' with no money mark, or a lakh, crore, 'cr' or 'K' figure with no money word, is class B, and
// so is a sum written in words that stands alone. Every other number is class C. A sum in words that says a sum in
// digits again is neither. Two readings of one written figure are kept once, longest first, so '1,20,000' is never also
// read as '20,000'.
const amountSpans = (text: string, tokens: readonly Token[]): AmountSpan[] => {
  const placeholders = placeholderSpans(text)
  const written: AmountSpan[] = []
  for (let at = 0; at < tokens.length; at += 1) {
    const group = readSum(text, tokens, at)
    if (group === null) continue
    at = group.last
    const first = tokens[group.first]
    const last = tokens[group.last]
    if (first === undefined || last === undefined) continue
    const before = markBefore(text, tokens, group.first)
    const after = markAfter(text, tokens, group.last)
    const marked = before !== undefined || after !== undefined
    // A sum in words is a sum with a scale word or a money word at it; a lone 'one' or 'five' is ordinary prose.
    if (!group.digits && !group.scale && !marked) continue
    // A figure whose scale word no reader holds is not judged at all, rather than read without its scale.
    if ((marked || !group.digits) && unreadScale(text, tokens, group.last)) continue
    const next = tokens[group.last + 1]
    const prior = tokens[group.first - 1]
    const slashAfter = next !== undefined && next.text === '/-' && adjacent(text, last, next)
    const slashBefore = prior !== undefined && prior.text === '/-'
      && /^\s*-?\s*$/.test(text.slice(prior.end, first.start))
    const closedBySlash = slashAfter || slashBefore
    const cls: FigureClass = !group.digits ? 'B' : marked ? 'A'
      : closedBySlash || group.big || group.kilo ? 'B' : 'C'
    written.push({
      start: before !== undefined ? before.start : first.start,
      end: after !== undefined ? after.end : slashAfter ? (next as Token).end : last.end,
      value: group.value,
      cls,
      first: group.first,
      last: group.last,
      closedBySlash,
      scale: group.scale,
      words: !group.digits,
    })
  }
  // A sum written in words in brackets, or straight after a sum in digits, is that sum said again when the two agree in
  // value, which is how a pleading writes an amount: it is no drop and no question.
  const digitSpans = new Map<number, AmountSpan[]>()
  for (const span of written) {
    if (span.words) continue
    const same = digitSpans.get(span.value)
    if (same === undefined) digitSpans.set(span.value, [span])
    else same.push(span)
  }
  const restated = (span: AmountSpan): boolean => span.words && (digitSpans.get(span.value) ?? []).some((other) => (other.end <= span.start
    ? onlyPunctuation(text.slice(other.end, span.start))
    : span.end <= other.start && onlyPunctuation(text.slice(span.end, other.start))))
  const ordered = written.filter((span) => !restated(span)).sort((a, b) => (b.end - b.start) - (a.end - a.start))
  const covered = new Uint8Array(text.length)
  const kept: AmountSpan[] = []
  for (const span of ordered) {
    if (covered.subarray(span.start, span.end).some((mark) => mark === 1)) continue
    if (insidePlaceholder(placeholders, span.start, span.end)) continue
    covered.fill(1, span.start, span.end)
    kept.push(span)
  }
  return kept.sort((a, b) => a.start - b.start)
}

interface AmountReading { text: string; tokens: Token[]; spans: AmountSpan[] }

// One reading of one text: its plain form, its tokens and its figures, parsed in one pass.
const readAmounts = (raw: string): AmountReading => {
  const text = plainForReading(raw)
  const tokens = tokensOf(text)
  return { text, tokens, spans: amountSpans(text, tokens) }
}

// What one text gives the check, worked out once: the values it holds, whether it speaks of money in a sum no reader
// can weigh, and whether it states money at all.
interface TextReading { values: Set<number>; speaksUnread: boolean; money: boolean }

const readText = (raw: string): TextReading => {
  const { text, tokens, spans } = readAmounts(raw)
  const values = new Set<number>()
  for (const span of spans) values.add(Math.round(span.value * 100))
  return { values, speaksUnread: speaksUnread(text, tokens, spans), money: spans.some((span) => span.cls !== 'C') }
}

// ---- the readers a detail check uses (factDetails.ts) ----------------------------------------------------------
// One fact and one drafted paragraph are compared by value, never by spelling, so the same two readings serve both
// sides: a sum as it means, in paise, with the words it is written in; every figure a text holds, whatever class it is.

/** The sums a text states (a figure with a money mark, a '/-', a scale word or a sum in words), each with its words. */
export const statedSums = (raw: string): { value: number; written: string }[] => {
  const { text, spans } = readAmounts(raw)
  return spans.filter((span) => span.cls !== 'C')
    .map((span) => ({ value: Math.round(span.value * 100), written: collapse(text.slice(span.start, span.end)) }))
}

/** Every figure a text holds, in paise, whatever class it is: the side that may hold a fact's sum by its value. */
export const figureValues = (raw: string): Set<number> => readText(raw).values

// The doubtful figures of a paragraph that no text holds, as they are written, less the two that are plainly no
// question: a '/-' closed by a labelled number, and a lakh or crore that counts people or a measure.
const doubtfulFigures = (text: string, tokens: readonly Token[], spans: readonly AmountSpan[],
  held: (paise: number) => boolean): string[] => {
  const doubtful: string[] = []
  for (const span of spans) {
    if (span.cls !== 'B' || held(Math.round(span.value * 100))) continue
    if (span.closedBySlash && labelledNumber(text, tokens, span.first)) continue
    if (span.scale && countedThing(text, tokens, span.last)) continue
    doubtful.push(collapse(text.slice(span.start, span.end)))
  }
  return doubtful
}

// 'This paragraph says 5 lakh. Your facts do not show this figure. Please check it.' One question for a paragraph,
// naming the figures it doubts. The words are in the catalogue too, English and Hindi, under
// sections.doubtful_amount_one and sections.doubtful_amount_many.
const doubtfulQuestion = (figures: readonly string[]): string => {
  const last = figures[figures.length - 1] ?? ''
  const named = figures.length === 1 ? last : `${figures.slice(0, -1).join(', ')} and ${last}`
  return figures.length === 1
    ? `This paragraph says ${named}. Your facts do not show this figure. Please check it.`
    : `This paragraph says ${named}. Your facts do not show these figures. Please check it.`
}

// True when every token from `from` to `to` stands in one phrase: nothing but space between each pair.
const onePhrase = (text: string, tokens: readonly Token[], from: number, to: number): boolean => {
  for (let at = Math.min(from, to) + 1; at <= Math.max(from, to); at += 1) {
    const left = tokens[at - 1]
    const right = tokens[at]
    if (left === undefined || right === undefined || !adjacent(text, left, right)) return false
  }
  return true
}

// A money phrase that names a sum this reader cannot weigh ('रुपये सवा लाख', 'rupees one lakh odd') cannot be judged,
// so no figure is judged against a text that holds one. Only a money word can say this: a '/-' or a label never does,
// so 'Khasra No. 123/-' in a fact no longer switches the whole check off. A phrase that names money and no sum at all
// — 'an amount in rupees' — is no such excuse either: a figure beside it is still judged.
const speaksUnread = (text: string, tokens: readonly Token[], spans: readonly AmountSpan[]): boolean => {
  // Every character a figure covers, marked once: a token beside a money word is the figure's own when its letters
  // stand inside that mark, and the mark of a sum is part of its span.
  const covered = new Uint8Array(text.length)
  for (const span of spans) covered.fill(1, span.start, span.end)
  const isCovered = (token: Token): boolean => covered.subarray(token.start, token.end).some((mark) => mark === 1)
  for (let at = 0; at < tokens.length; at += 1) {
    const token = tokens[at]
    if (token === undefined || token.kind !== 'money' || token.text === '/-') continue
    for (const side of [tokens[at - 1], tokens[at + 1]]) {
      if (side === undefined || side.kind === 'money' || !adjacent(text, token, side)) continue
      const name = lowerWord(side.text)
      const weight = side.kind === 'num' ? 1 : (WORD_NUMBER.get(name) ?? SCALE_WORD.get(name) ?? 0)
      if (weight > 0 && !isCovered(side)) return true
    }
    // A scale word further along the same phrase is the sum's own word, so an unread one is an unread sum too.
    for (let step = 1; step <= 3; step += 1) {
      const near = tokens[at + step]
      if (near === undefined || near.kind !== 'word' || !onePhrase(text, tokens, at, at + step)) break
      const name = lowerWord(near.text)
      if (SCALE_WORD.get(name) !== undefined && !isCovered(near)) return true
    }
  }
  return false
}

// A paragraph that is nothing but a figure ('Rs. 4,00,000') is a fragment the advocate is still writing, so it is left
// alone where there is no money figure for it to answer to. It is judged like any other paragraph as soon as a text it
// may stand on holds one.
const onlyAFigure = (text: string, spans: readonly AmountSpan[]): boolean => {
  const rest = [...text]
  for (const span of spans) {
    for (let at = span.start; at < span.end; at += 1) rest[at] = ' '
  }
  return !/\p{L}/u.test(rest.join(''))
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

// A label naming a number, for the bare-number check only. The date readers keep their own narrower list, so a word
// added here never changes which dates are read.
const BARE_LABEL_BEFORE = new RegExp(
  '(?:\\b(?:sub-?clause|clause|para|paragraph|rule|section|sec|order|item|article|schedule|annexure|exhibit|ex'
  + '|version|nos?|no|ss?|cl|reg|regulation|art|r|p|pp|page|sheet|column)\\.?\\s*|u/s\\.?\\s*)$', 'i')
const REFERENCE_BEFORE_HINDI =
  /(?:धारा|नियम|खंड|परिच्छेद|अनुच्छेद|क्रमांक|संख्या|नंबर|नम्बर|सेक्शन|सैक्शन|कलम|पैरा|पृष्ठ|प्रदर्श)\.?\s*$/u
const overlap = (spans: readonly { start: number; end: number }[], start: number, end: number): boolean =>
  spans.some((span) => start < span.end && end > span.start)

// A figure joined to another figure by a dash (with or without spaces) or a slash is part of a range, not a bare number.
const FIGURE_JOIN_BEFORE = /\d\s*[-–—/]\s*$/
const FIGURE_JOIN_AFTER = /^\s*[-–—/]\s*\d/
const joinedFigure = (text: string, token: Token): boolean => {
  const before = text.slice(Math.max(0, token.start - 32), token.start)
  const after = text.slice(token.end, token.end + 32)
  return FIGURE_JOIN_BEFORE.test(before) || FIGURE_JOIN_AFTER.test(after) || /\d\.$/.test(before)
}

// A quick hint that a text may hold a sum at all: a money mark or a scale word (the single 'k' only right after a
// figure). Without one the bare-number check skips the sum pass.
const SUM_HINT = new RegExp(
  `(?:${MONEY})|(?:${[...SCALE_WORD.keys()].filter((word) => word.length > 1).map(escapeRegExp).join('|')})`
  + '|(?:\\d\\s*k(?![\\p{L}\\p{M}]))', 'iu')

// Marks every character of a figure this check treats as a sum: money, a '/-', or any scale word (with or without a
// money mark). A lighter pass than amountSpans, since the bare-number check only needs what is covered.
const sumCoverage = (text: string, tokens: readonly Token[]): Uint8Array => {
  const covered = new Uint8Array(text.length)
  if (!SUM_HINT.test(text)) return covered
  for (let at = 0; at < tokens.length; at += 1) {
    const group = readSum(text, tokens, at)
    if (group === null) continue
    at = group.last
    const first = tokens[group.first]
    const last = tokens[group.last]
    if (first === undefined || last === undefined) continue
    const before = markBefore(text, tokens, group.first)
    const after = markAfter(text, tokens, group.last)
    const marked = before !== undefined || after !== undefined
    if (!group.digits && !group.scale && !marked) continue
    if ((marked || !group.digits) && unreadScale(text, tokens, group.last)) continue
    const next = tokens[group.last + 1]
    const prior = tokens[group.first - 1]
    const slashAfter = next !== undefined && next.text === '/-' && adjacent(text, last, next)
    const slashBefore = prior !== undefined && prior.text === '/-'
      && /^\s*-?\s*$/.test(text.slice(prior.end, first.start))
    const cls: FigureClass = !group.digits ? 'B' : marked ? 'A'
      : slashAfter || slashBefore || group.big || group.kilo ? 'B' : 'C'
    if (cls === 'C' && !group.scale) continue
    const start = before !== undefined ? before.start : first.start
    const end = after !== undefined ? after.end : slashAfter ? (next as Token).end : last.end
    covered.fill(1, start, end)
  }
  return covered
}

interface BareReading {
  // Bare numbers up to ninety nine: a figure or number word of its own.
  numbers: Set<number>
  // Bare four-digit years: a figure of its own that is no date, range, section or case number.
  years: Set<number>
}

// Every number a text states as a number of its own, read in one pass: a bare figure (Latin or Devanagari, folded)
// or a number word up to ninety nine, and every four-digit year. Not one that is part of a date, a range (a dash or
// slash joins two figures), a section or other label, a money or scale sum, or a longer number.
const bareReading = (raw: string, stated?: readonly StatedSpan[]): BareReading => {
  const text = plainForReading(raw)
  const dates = stated ?? readStatedDates(raw)
  const tokens = tokensOf(text)
  const sums = sumCoverage(text, tokens)
  const numbers = new Set<number>()
  const years = new Set<number>()
  const referenceBefore = (at: number): boolean => {
    const before = text.slice(Math.max(0, at - 40), at)
    return BARE_LABEL_BEFORE.test(before) || REFERENCE_BEFORE_HINDI.test(before)
  }
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i]
    if (token === undefined) continue
    if (token.kind === 'num') {
      if (!/^\d+$/.test(token.text)) continue
      if (overlap(dates, token.start, token.end) || sums[token.start] === 1) continue
      if (referenceBefore(token.start)) continue
      if (joinedFigure(text, token)) continue
      const value = Number(token.text)
      if (token.text.length === 4 && value >= 1000) years.add(value)
      if (Number.isInteger(value) && value >= 1 && value <= 99) numbers.add(value)
      continue
    }
    if (token.kind !== 'word') continue
    if (WORD_NUMBER.get(lowerWord(token.text)) === undefined) continue
    const group = readSum(text, tokens, i)
    if (group === null) continue
    i = group.last
    if (group.digits || group.scale || group.value < 1 || group.value > 99 || !Number.isInteger(group.value)) continue
    const first = tokens[group.first]
    const last = tokens[group.last]
    if (first === undefined || last === undefined) continue
    if (sums[first.start] === 1) continue
    if (markBefore(text, tokens, group.first) !== undefined || markAfter(text, tokens, group.last) !== undefined) continue
    if (referenceBefore(first.start)) continue
    numbers.add(group.value)
  }
  return { numbers, years }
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
  // Each fact and each of the advocate's texts is read once for the whole section, however many paragraphs stand on it,
  // and only a paragraph that states a figure asks for it at all.
  const readings = new Map<string, TextReading>()
  const readingOf = (text: string): TextReading => {
    const known = readings.get(text)
    if (known !== undefined) return known
    const reading = readText(text)
    readings.set(text, reading)
    return reading
  }
  // Each text's stated dates and reference numbers are read once for the whole section, and each fact's bare numbers
  // and bare years once too, not once per paragraph that cites it.
  const statedCache = new Map<string, StatedSpan[]>()
  const statedOf = (text: string): StatedSpan[] => {
    const known = statedCache.get(text)
    if (known !== undefined) return known
    const stated = readStatedDates(text)
    statedCache.set(text, stated)
    return stated
  }
  const refsCache = new Map<string, string[]>()
  const refsOf = (text: string): string[] => {
    const known = refsCache.get(text)
    if (known !== undefined) return known
    const refs = referenceNumbers(text)
    refsCache.set(text, refs)
    return refs
  }
  const bareReadings = new Map<string, BareReading>()
  const bareOf = (text: string): BareReading => {
    const known = bareReadings.get(text)
    if (known !== undefined) return known
    const reading = bareReading(text, statedOf(text))
    bareReadings.set(text, reading)
    return reading
  }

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
    const badToken = reason === null && hasBadToken(para.text, ctx.knownTokens)
    if (reason === null && !badToken) {
      // Every date the paragraph states must be held by a fact it cites, whether or not the section needs facts.
      // A date no fact holds is unsupported, and so is a written date no calendar holds. A reference number that
      // only looks like a triple ('Letter No. 28/36/2020', 'Khasra Nos. 12/34/56') is no date when a cited fact
      // holds the same characters: the paragraph is grounded as written and stays.
      const factStated = factTexts.flatMap(statedOf)
      const held = factStated.flatMap(({ date }) => date).filter((date): date is ParsedDate => date !== null)
      const factRefs = new Set(factTexts.flatMap(refsOf))
      // A range a paragraph states is compared with the range carried by the same cited fact that carries that date;
      // a year mentioned by another date in a cited fact does not carry the range.
      // A fact whose two digits surely count something states no range, but it still holds the same two digits ('2019-20
      // returns were filed' and '2019-20 are on record'). A paragraph's own count needs no range.
      const rangeHeld = (date: ParsedDate, range: YearRange): boolean => {
        if (range.years.length === 0) return true
        const ranges = factStated.flatMap((fact) =>
          fact.date !== null && fact.range.years.length > 0 && holdsDate([fact.date], date) ? [fact.range] : [])
        // Rule a: a fact tail after the same date that names the same end holds the paragraph, whatever word follows.
        // One exception: when the fact's two digits are counted by the explicit list ('2020-21 workers'), that fact
        // holds only a two-digit tail with the same digits, never a four-digit range.
        const sameEnd = (held: YearRange): boolean => {
          if (held.counted) return !range.bothEnds && range.short && range.shortEnd === held.shortEnd
          return range.bothEnds || held.bothEnds
            ? held.years.length === range.years.length && held.years.every((year, index) => year === range.years[index])
            : held.years[held.years.length - 1] === range.years[range.years.length - 1]
        }
        if (ranges.some(sameEnd)) return true
        // Rule b: a two-digit tail after 'to' or a spaced dash with a word after it is held by the bare number in a fact.
        if (range.bareCandidate !== null
          && factTexts.some((text) => bareOf(text).numbers.has(range.bareCandidate ?? -1))) return true
        // Rule c: a fact tail for the same date naming another end drops the paragraph, whatever words follow.
        if (ranges.length > 0) return false
        // Rule f: no fact tail for that date, but the fact states the single four-digit end as a year of its own
        // ('01.04.2019 से 2020 तक', '01.04.2019 to 2020' against 'ended in 2020').
        if (range.yearEnd !== null && factTexts.some((text) => bareOf(text).years.has(range.yearEnd ?? -1))) return true
        // Rule d: no fact tail for that date: a bare number in a fact holds the two digits in every spelling, the tight
        // hyphen included; otherwise only a word in the explicit COUNTED list keeps the paragraph.
        if (range.short && !range.bothEnds && range.shortEnd !== null
          && factTexts.some((text) => bareOf(text).numbers.has(range.shortEnd ?? -1))) return true
        return range.counted
      }
      const unheld = statedOf(para.text).some(({ date, written, range }) => date === null
        ? !(isReferenceTriple(written) && factRefs.has(written))
        : !holdsDate(held, date) || !rangeHeld(date, range))
      if (unheld) reason = 'unsupported_date'
    }
    // Every figure the paragraph states is read into one of three classes, in one pass over the paragraph's tokens.
    // A class A figure that no text holds drops the paragraph, the way an unsupported date does. A class B figure never
    // drops it: the doubt is put to the advocate as one question beside the kept paragraph. A class C figure is no sum
    // and is judged by nothing. A text that speaks of money in a sum this reader cannot weigh leaves every figure of it
    // unjudged; a '/-' or a label beside a figure says nothing of the kind.
    let doubtful: readonly string[] = []
    if (reason === null && !badToken) {
      const paragraph = readAmounts(para.text)
      // The facts are not read at all for a paragraph that states no sum: only a class A or a class B figure needs a
      // text to answer to, and that is what keeps a long section fast.
      if (paragraph.spans.some((span) => span.cls !== 'C')) {
        const standOn = [...factTexts, ...advocateTexts]
        if (!standOn.some((text) => readingOf(text).speaksUnread)) {
          const held = (paise: number): boolean => standOn.some((text) => readingOf(text).values.has(paise))
          const missing = paragraph.spans.some((span) => span.cls === 'A' && !held(Math.round(span.value * 100)))
          // A fragment that is nothing but a figure is left alone only where nothing it may stand on states money;
          // beside a money figure it is judged like any other paragraph.
          const answersNothing = missing && onlyAFigure(paragraph.text, paragraph.spans)
            && !standOn.some((text) => readingOf(text).money)
          if (missing && !answersNothing) reason = 'unsupported_amount'
          else doubtful = doubtfulFigures(paragraph.text, paragraph.tokens, paragraph.spans, held)
        }
      }
    }
    if (reason === null && badToken) reason = 'unknown_token'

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
        leftOutReason: reason,
      });
      continue
    }

    // A paragraph kept whole with a figure that may or may not be money: the advocate is asked to check it, and the
    // question stands beside the paragraph rather than in place of it. The question carries the origin 'grounding',
    // which every version of the parser knows, and its words say that the paragraph is kept and only the figure is in
    // doubt. A later draft that asks the same question for the same section does not add it again (answerDelta.ts).
    if (doubtful.length > 0) {
      questions.push({
        id: ctx.newId(),
        origin: 'grounding',
        sectionId: ctx.sectionId,
        text: doubtfulQuestion(doubtful),
        factKey: null,
        status: 'open',
        answer: null,
        createdAt: ctx.now,
        answeredAt: null,
      })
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
