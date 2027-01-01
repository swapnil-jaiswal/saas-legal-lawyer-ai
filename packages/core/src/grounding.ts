// Parsers for the three model tasks, plus grounding: nothing ungrounded reaches a draft.
// Pure: no I/O, no clock, no platform imports. `now` and `newId` always arrive as parameters.
import { HINDI_ERA, HINDI_ERA_WORD } from './hindiEra'
import { MONTH_NAMES, MONTH_NAMES_HI } from './monthNames'
import { indiaDayOf } from './indiaTime'
import { shortYearOf } from './shortYear'
import { splitSentences } from './sentences'
import { foldPastedPunctuation } from './pastedText'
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

// The pasted text split into sentences at a sentence end followed by space, or at a line break. A date and a fact
// quoted from the same sentence belong together, as the sample case links them by hand.
const sentencesOf = (input: string): string[] =>
  input.split(/(?<=[.।!?])[ \t]+|\r?\n+/).map(collapse).filter((sentence) => sentence !== '')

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

// The English months of the one shared list (monthNames.ts).
const MONTH_NUMBER: Readonly<Record<string, number>> = Object.fromEntries(
  MONTH_NAMES.flatMap((names, at) => names.map((name) => [name.toLowerCase(), at + 1] as const)))
// Longest name first, so 'sept' is tried before 'sep' and 'january' before 'jan'.
const MONTH_PATTERN = Object.keys(MONTH_NUMBER).sort((a, b) => b.length - a.length).join('|')
const DAYS_IN_MONTH: readonly number[] = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

// A date as it means, with a part left out when the text leaves it out: a year-less or day-less date says less.
export interface ParsedDate { day: number | null; month: number; year: number | null }

const isLeap = (year: number): boolean => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0

const daysInMonth = (month: number, year: number | null): number =>
  month === 2 && (year === null || isLeap(year)) ? 29 : (DAYS_IN_MONTH[month - 1] ?? 0)

// A two-digit year is read by the one rule shared with the rest of the app (shortYear.ts): 50-99 is the last century.
const fullYear = (raw: string): number => {
  const value = Number(raw)
  return raw.length > 2 ? value : shortYearOf(value)
}

// Every shape a drafted paragraph or a fact may write a date in. A reader answers one of three things:
// - a ParsedDate it could read, a part left out when the text leaves that part out;
// - null for a date the text states that no calendar holds, which is unsupported;
// - undefined for wording that is no date at all ('Rule 5 may apply'), which is left alone.
interface DateSource { pattern: RegExp; read: (m: RegExpExecArray, text: string) => ParsedDate | null | undefined | { half: ParsedDate } }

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

// A dotted triple or a slash list after a clause, paragraph, rule, section or the like is a number, not a date:
// 'clause 3.2.11', 'Sections 65/66/67'. The plural forms and the Hindi words stand before such lists too.
const REFERENCE_BEFORE =
  /(?:\b(?:sub-?clauses?|clauses?|paras?|paragraphs?|rules?|sections?|secs?|orders?|items?|articles?|schedules?|annexures?|versions?|nos?|no|u\/s)\.?\s*|(?:धाराओं|धाराएँ|धाराएं|धारा|अनुच्छेद|नियम)\.?\s*)$/i
const isReferenceNumber = (text: string, at: number): boolean =>
  REFERENCE_BEFORE.test(text.slice(Math.max(0, at - 40), at))
// A run of numbers joined by slashes longer than a date's three ('65/66/67/72/79') is a list, not a date.
const isSlashList = (text: string, from: number, to: number): boolean => {
  let start = from
  let end = to
  while (start > 0 && /[\d/]/.test(text[start - 1] ?? '')) start -= 1
  while (end < text.length && /[\d/]/.test(text[end] ?? '')) end += 1
  return text.slice(start, end).replace(/^\/+|\/+$/g, '').split('/').length > 3
}

const MONTH = `(${MONTH_PATTERN})`

// ---- Hindi -------------------------------------------------------------------------------------------------------
// A Hindi date is read at the same strictness as an English one. Two keyboard facts shape the reading. A Devanagari
// letter is not a word character, so `\b` finds no edge beside one and the edges are stated with the Unicode letter
// and number classes instead. And फ़ may arrive as one code point or as फ with a nukta, so the nukta, the zero-width
// joiners and the Devanagari digits are all made plain before anything is matched.

// The text as one spelling: letters decomposed, nukta, joiners and every other format character dropped (a soft
// hyphen or zero-width space pasted from Word or a PDF prints nothing, and a number or a date broken by one is one
// number and one date), Devanagari digits as Arabic digits. Only the reading uses this copy; the text that came in
// is never rewritten, and no place in it is ever quoted back.
export const plainForReading = (text: string): string => foldPastedPunctuation(text).normalize('NFD')
  .replace(/[\p{Cf}\p{Default_Ignorable_Code_Point}\u2800]/gu, '').replace(/\u093C/g, '')
  .replace(/[\u0966-\u096F]/g, (digit) => String(digit.charCodeAt(0) - 0x0966))

// The same reading as plainForReading, with a map back to the text it came from, so a date quoted back to the
// advocate can keep the digits and spelling they typed.
// Only the reading copy plainForReading is never shown; the typed date words cut from original may be quoted back.
const isPlainAscii = (text: string): boolean => {
  for (let index = 0; index < text.length; index += 1) if (text.charCodeAt(index) > 0x7F) return false
  return true
}

const plainForReadingWithMap = (raw: string): { text: string; originalOf: (start: number, end: number) => string } => {
  const text = plainForReading(raw)
  // Plain ASCII has the same text and the same indices; no map is built for it.
  if (isPlainAscii(raw)) return { text, originalOf: (start, end) => raw.slice(start, end) }
  let starts: number[] | null = null
  let ends: number[] = []
  const build = (): void => {
    if (starts !== null) return
    starts = []
    ends = []
    const drop = /[\p{Cf}\p{Default_Ignorable_Code_Point}\u2800]/u
    let at = 0
    for (const char of raw) {
      const width = char.length
      for (const piece of char.normalize('NFD')) {
        if (drop.test(piece) || piece === '\u093C') continue
        // One entry for each index of the text: a sign outside the basic plane takes two.
        for (let unit = 0; unit < piece.length; unit += 1) {
          starts.push(at)
          ends.push(at + width)
        }
      }
      at += width
    }
  }
  const originalOf = (start: number, end: number): string => {
    build()
    const from = starts![start]
    if (from === undefined) return ''
    const last = Math.min(end, ends.length) - 1
    return raw.slice(from, ends[last] ?? raw.length)
  }
  return { text, originalOf }
}

// The Hindi months of the one shared list (monthNames.ts), each folded the same way, with the number it stands for.
const HINDI_MONTH_NUMBER: Readonly<Record<string, number>> = (() => {
  const table: Record<string, number> = {}
  MONTH_NAMES_HI.forEach((names, at) => { for (const name of names) table[plainForReading(name)] = at + 1 })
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
const HINDI_DATE_SEP = '(?:\\s*-\\s*|\\s+|-)'
const HINDI_DATE_GAP = '(?:\\s*,)?\\s*(?:-\\s*)?'
const hindiMonth = (name: string | undefined): number => HINDI_MONTH_NUMBER[name ?? ''] ?? 0

// A day or a month, then the month or the day, then the year: the comma takes a space or none at all, so
// '15 March,2099' and 'March 15,2099' are read whole rather than half-read without their year. A two-digit year
// that opens a longer grouped figure ('12 March 25,000') is not a year.
const YEAR_AFTER_COMMA_OR_SPACE = `(?:(?:\\s*,\\s*|\\s+)(\\d{4}(?!\\d)|\\d{2}(?!\\d|,\\d)))?`
const ENGLISH_GAP = `(\\s*,\\s*|\\s+of\\s+|\\s+)`

// True when the digits written after a date are a year cut short (three digits) or run on into more digits, not a
// plain number, sum, case number or count. `separator` is what stood between the date and the digits, `after` what
// follows the digits.
const CUT_SHORT_YEAR = /^(?:1[89]\d|20\d|21\d)$/
// A word right after a three-digit number that shows the number is a count, a section or a provision, not a year.
const NOT_A_YEAR_NEXT = new Set(['persons', 'people', 'rupees', 'ipc', 'crpc', 'bnss', 'act', 'code', 'of', 'under',
  'section', 'sections', 'no', 'nos', 'number'])

const malformedYearDigits = (digits: string, separator: string, after: string): boolean => {
  if (digits.length === 3) {
    if (after.startsWith('/')) return false
    // Only a part of a longer figure or of a word: "202,000 bags", "202.5 kg", "a 202-page reply".
    if (/^(?:[.,]\d|-[\p{L}\p{N}])/u.test(after)) return false
    // Only digits that can begin a year are a year cut short; '150 persons' or '302 IPC' are a count or a section.
    if (!CUT_SHORT_YEAR.test(digits)) return false
    const word = /^\s*([\p{L}\p{M}]+)/u.exec(after)?.[1]?.toLowerCase() ?? ''
    return !NOT_A_YEAR_NEXT.has(word)
  }
  if (digits.length >= 5) {
    if (after.startsWith('/')) return false
    if (separator.includes(',')) return false
    if (/^\s*[\p{L}\p{M}]/u.test(after)) return false
    return /^(?:1[89]\d{2}|20\d{2}|21\d{2})\d+$/.test(digits)
  }
  return false
}

const DAY_BEFORE_MONTH = /(?<!\d)\d{1,2}(st|nd|rd|th)?\s+(?:day\s+of\s+|of\s+)?$/i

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
  // 15/01/2023 read day first, and month first when day first cannot be read: 01/15/2023. Before a
  // four-digit year a dot may carry spaces after it ('15. 03. 2031'). A triple with a four-digit year is a calendar date whatever word stands before it
  // ('order 15.03.2031'); the exception for a clause number stays only for a triple without one ('clause 3.2.11').
  { pattern: /\b(\d{1,2})(?:[./-]|\.[ \u00a0]+(?=\d{1,2}\.[ \u00a0]*\d{4}(?!\d)))(\d{1,2})(?:[./-]|\.[ \u00a0]+(?=\d{4}(?!\d)))(\d{4}|\d{3}|\d{2})(?!\d)/g,
    read: (m, text) => {
      const rawYear = m[3] ?? ''
      if (isSlashList(text, m.index, m.index + m[0].length)) return undefined
      // A valid day/month/four-digit year is always a date, whatever word stands before it ('vide Order 15/03/2031').
      // A short triple is still a reference number after a word that names provisions ('Sections 65/66/67').
      if (rawYear.length !== 4 && isReferenceNumber(text, m.index)) return undefined
      if (rawYear.length === 3) {
        if (!malformedYearDigits(rawYear, '', text.slice(m.index + m[0].length))) return undefined
        const half = CALENDAR(Number(m[1]), Number(m[2]), null) ?? CALENDAR(Number(m[2]), Number(m[1]), null)
        return half === null ? undefined : { half }
      }
      const year = fullYear(rawYear)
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
  { pattern: new RegExp(`\\b${MONTH}\\.?${ENGLISH_GAP}(\\d{4}(?!\\d)|\\d{2}(?!\\d|,\\d))`, 'gi'),
    read: (m) => {
      const name = m[1] ?? ''
      const separator = m[2] ?? ''
      const year = m[3] ?? ''
      const joined = separator.includes(',') || /of/i.test(separator)
      if (year.length === 2 && !joined) return undefined
      return CALENDAR(null, MONTH_NUMBER[name.toLowerCase()] ?? 0, fullYear(year))
    } },
  // March 202: a year cut short to three digits is no date at all. A case number or a count is not a year.
  // With a day in front, the day and the month are read by their own reader, which looks at the digits behind them.
  { pattern: new RegExp(`\\b${MONTH}\\.?${ENGLISH_GAP}(\\d{3})(?!\\d)`, 'gi'),
    read: (m, text) => {
      const name = m[1] ?? ''
      const separator = m[2] ?? ''
      const digits = m[3] ?? ''
      if (!monthWord(name, true, false)) return undefined
      const day = DAY_BEFORE_MONTH.exec(text.slice(Math.max(0, m.index - 24), m.index))
      if (day !== null && monthWord(name, false, day[1] !== undefined)) return undefined
      const half = CALENDAR(null, MONTH_NUMBER[name.toLowerCase()] ?? 0, null)
      return half !== null && malformedYearDigits(digits, separator, text.slice(m.index + m[0].length)) ? { half } : undefined
    } },
  // 13 अक्टूबर 2026 / १३ अक्टूबर, २०२६ / 13 अक्टूबर सन् 2026 / १३ अक्टूबर ३१. Two digits are a
  // year where HINDI_SHORT_YEAR says so, by the same rule as in English (fullYear).
  { pattern: new RegExp(`${HINDI_EDGE_BEFORE}(\\d{1,2})${HINDI_DATE_SEP}${HINDI_MONTH}(?:${HINDI_DATE_GAP}${HINDI_ERA}(\\d{4})${HINDI_EDGE_AFTER}|${HINDI_DATE_GAP}${HINDI_ERA_WORD}(\\d{2})${HINDI_EDGE_AFTER}|${HINDI_SHORT_YEAR})`, 'gu'),
    read: (m) => CALENDAR(Number(m[1]), hindiMonth(m[2]), fullYear(m[3] ?? m[4] ?? m[5] ?? '')) },
  // 13 अक्टूबर / १३ अक्टूबर, with no year.
  { pattern: new RegExp(`${HINDI_EDGE_BEFORE}(\\d{1,2})${HINDI_DATE_SEP}${HINDI_MONTH}${HINDI_EDGE_AFTER}`, 'gu'),
    read: (m) => CALENDAR(Number(m[1]), hindiMonth(m[2]), null) },
  // अक्टूबर 2026 / अक्टूबर, 2026, with no day.
  { pattern: new RegExp(`${HINDI_EDGE_BEFORE}${HINDI_MONTH}${HINDI_GAP}${HINDI_ERA}(\\d{4})${HINDI_EDGE_AFTER}`, 'gu'),
    read: (m) => CALENDAR(null, hindiMonth(m[1]), Number(m[2])) },
  // मार्च २०२: a Hindi month followed by a year cut short to three digits is no date at all.
  { pattern: new RegExp(`(?<!\\d\\s+)${HINDI_EDGE_BEFORE}${HINDI_MONTH}${HINDI_GAP}(\\d{3})${HINDI_EDGE_AFTER}`, 'gu'),
    read: (m, text) => {
      const half = CALENDAR(null, hindiMonth(m[1]), null)
      return half !== null && malformedYearDigits(m[2] ?? '', '', text.slice(m.index + m[0].length)) ? { half } : undefined
    } },
]

// A month name with a year that no reader could read is unsupported, never invisible. The gap between the two may
// hold punctuation only, so 'March-2031' is a date the reader could not read, while 'it may, in 2031, be argued'
// stays prose.
const UNREADABLE_DATE = new RegExp(`\\b${MONTH}\\.?(?:\\s+(?:of|the))?[^0-9A-Za-z]{0,3}(\\d{4})\\b`, 'gi')

// A date whose text carries straight on into a four-digit year across punctuation and no space was not read whole:
// '15 March,2099' must never pass as a year-less 15 March. Only punctuation is allowed in the gap, so a date followed
// by an ordinary number with a space between keeps its own reading.
const HALF_READ_DATE = /^[^0-9A-Za-z\s]{0,3}\d{4}\b/

// A stated date with the words it is written in, so a check can quote the fact back to the advocate as it reads
// (factDetails.ts). `datesIn` is this reading with the writing dropped, kept for grounding and consistency.ts.
// `half` is what stands before a figure that may be a year cut short or run on, or a count ("15 March 200 bags").
// `sure` marks a half that is a date whatever the figure is: a day with its month.
export interface StatedDate { date: ParsedDate | null; written: string; original: string; half?: ParsedDate; sure?: boolean }

// The dates a text states, longest written form first so a date is never read twice or in halves. A null entry is
// a written date no calendar holds. The text is folded once, so one reading serves every keyboard and both scripts.
export const statedDates = (raw: string): StatedDate[] => {
  const { text, originalOf } = plainForReadingWithMap(raw)
  const spans: { start: number; end: number; read: DateSource['read']; match: RegExpExecArray }[] = []
  for (const source of DATE_SOURCES) {
    for (const match of text.matchAll(source.pattern)) {
      spans.push({ start: match.index, end: match.index + match[0].length, read: source.read, match })
    }
  }
  spans.sort((a, b) => (b.end - b.start) - (a.end - a.start))
  const covered = new Uint8Array(text.length)
  const stated: StatedDate[] = []
  const originalAt = (start: number, end: number): string => collapse(originalOf(start, end))
  for (const span of spans) {
    // Prose that only looks like a number is dropped before it takes up space, so it hides no real date.
    const date = span.read(span.match, text)
    if (date === undefined) continue
    if (covered.subarray(span.start, span.end).some((mark) => mark === 1)) continue
    covered.fill(1, span.start, span.end)
    if (date !== null && 'half' in date) {
      stated.push({ date: null, written: collapse(text.slice(span.start, span.end)),
        original: originalAt(span.start, span.end), half: date.half, sure: false })
      continue
    }
    // A date that runs into a further four-digit year was read in half, so nothing about its year is known.
    // A year written with three digits or more than four was cut off by the reader, so it is no date without a year.
    const written = collapse(text.slice(span.start, span.end))
    const tail = text.slice(span.end)
    const digitsAfter = /^([\s,]*)(\d+)/.exec(tail)
    const malformedYear = date !== null && date.year === null && digitsAfter !== null
      && malformedYearDigits(digitsAfter[2]!, digitsAfter[1]!, tail.slice(digitsAfter[0].length))
    if (malformedYear) {
      const end = span.end + digitsAfter[0].length
      stated.push({ date: null, written: collapse(text.slice(span.start, end)), original: originalAt(span.start, end),
        half: date, sure: true })
      continue
    }
    // The year it ran into belongs to the writing: "15 March-2023" is not "15 March-2024".
    const halfRead = date === null ? null : HALF_READ_DATE.exec(text.slice(span.end, span.end + 7))
    if (halfRead === null) {
      stated.push({ date, written, original: originalAt(span.start, span.end) })
    } else {
      const end = span.end + halfRead[0].length
      stated.push({ date: null, written: collapse(text.slice(span.start, end)), original: originalAt(span.start, end) })
    }
  }
  for (const match of text.matchAll(UNREADABLE_DATE)) {
    const start = match.index
    const end = start + match[0].length
    if (covered.subarray(start, end).some((mark) => mark === 1)) continue
    covered.fill(1, start, end)
    stated.push({ date: null, written: collapse(match[0]), original: originalAt(start, end) })
  }
  return stated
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

// Sentences end at . ? ! । ॥ (splitSentences), so a year written with one date is not lent to a date named in
// another sentence.

// The days a sentence names with one month, as a range or a list writes them: '3rd to 7th March 2031',
// '3rd and 7th March 2031', '3, 5 and 7 March 2031'. Each named day is held, and no day between them.
const QUOTED_DAY_LIST = new RegExp(
  `\\b(\\d{1,2})(?:st|nd|rd|th)?((?:\\s*(?:,|and|to|&|-|\\u2013|\\u2014)\\s*\\d{1,2}(?:st|nd|rd|th)?)*)`
  + `\\s+(?:day\\s+of\\s+|of\\s+)?(${MONTH_PATTERN})\\.?(?:\\s*,?\\s*(\\d{4}))?(?![a-z])`, 'gi')
// The same list or range with the month first: 'March 3 and 5, 2031', 'March 3 to 7, 2031'.
const QUOTED_MONTH_DAY_LIST = new RegExp(
  `(?<![\\p{L}\\p{N}])(${MONTH_PATTERN})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?!\\d)`
  + `((?:\\s*(?:,|and|to|&|-|\\u2013|\\u2014)\\s*\\d{1,2}(?:st|nd|rd|th)?(?!\\d))*)`
  + `(?:\\s*,?\\s*(\\d{4})(?!\\d))?(?![\\p{L}\\p{N}])`, 'giu')

// Every day one sentence names with its month, with the year written at it or, when the sentence gives one year, the
// year that sentence gives ('filed on 5 March and allowed on 7 April 2031' holds 5 March 2031). A year written with a
// date is never lent to a date in another sentence.
const quoteDaysIn = (sentence: string): ParsedDate[] => {
  const found: ParsedDate[] = []
  const add = (date: ParsedDate | null): void => { if (date !== null) found.push(date) }
  const stated = statedDates(sentence)
  const years = new Set<number>()
  for (const entry of stated) {
    if (entry.date !== null && entry.date.year !== null) years.add(entry.date.year)
    if (entry.half !== undefined && entry.half.year !== null) years.add(entry.half.year)
    if (entry.date !== null && entry.date.day !== null && entry.date.month !== null) found.push(entry.date)
  }
  for (const match of sentence.matchAll(QUOTED_DAY_LIST)) {
    if (isReferenceNumber(sentence, match.index)) continue
    const name = match[3] ?? ''
    const yearText = match[4]
    if (!monthWord(name, yearText !== undefined, /(?:st|nd|rd|th)/i.test(match[0]))) continue
    const month = MONTH_NUMBER[name.toLowerCase()] ?? 0
    if (month === 0) continue
    for (const dayText of `${match[1] ?? ''} ${match[2] ?? ''}`.match(/\d{1,2}/g) ?? []) {
      if (yearText !== undefined) add(CALENDAR(Number(dayText), month, Number(yearText)))
      else for (const year of years) add(CALENDAR(Number(dayText), month, year))
    }
  }
  for (const match of sentence.matchAll(QUOTED_MONTH_DAY_LIST)) {
    const name = match[1] ?? ''
    const yearText = match[4]
    if (!monthWord(name, yearText !== undefined, /(?:st|nd|rd|th)/i.test(match[0]))) continue
    const month = MONTH_NUMBER[name.toLowerCase()] ?? 0
    if (month === 0) continue
    for (const dayText of `${match[2] ?? ''} ${match[3] ?? ''}`.match(/\d{1,2}/g) ?? []) {
      if (yearText !== undefined) add(CALENDAR(Number(dayText), month, Number(yearText)))
      else for (const year of years) add(CALENDAR(Number(dayText), month, year))
    }
  }
  return found
}

// A quote holds every full date it states (read from the whole quote, so a full stop inside a date never tears it),
// every day it names in a range or list, and a day named without its year where the same sentence gives a year
// ('filed on 5 March and allowed on 7 April 2031' holds 5 March 2031).
const datesInQuote = (quote: string): ParsedDate[] => {
  const whole: ParsedDate[] = []
  for (const entry of statedDates(quote)) {
    if (entry.date !== null && entry.date.day !== null && entry.date.month !== null && entry.date.year !== null) {
      whole.push(entry.date)
    }
  }
  return [...whole, ...splitSentences(quote).flatMap(quoteDaysIn)]
    .filter((date) => date.day !== null && date.year !== null)
}

// An extracted date row whose quote holds a full English date, while its dateText reads as none of those dates.
// A quote without a date or with only a part date says too little to contradict the row, and a Hindi date keeps the
// reading it had.
const DEVANAGARI = /\p{Script=Devanagari}/u
const dateOpposesQuote = (dateText: string, quote: string): boolean => {
  if (DEVANAGARI.test(dateText) || DEVANAGARI.test(quote)) return false
  const quoted = datesInQuote(quote).filter((date) => date.day !== null && date.year !== null)
  if (quoted.length === 0) return false
  const written = statedDates(dateText).flatMap((stated) => (stated.date === null ? [] : [stated.date]))
  if (written.length === 0) return false
  return !written.some((date) => holdsDate(quoted, date))
}

// ---- the date an extracted row gives in words, with its year from the same quote ---------------------------------
const fullDateOf = (date: ParsedDate): string | null => {
  const { day, month, year } = date
  if (day === null || year === null || month < 1 || month > 12 || day < 1) return null
  if (day > daysInMonth(month, year)) return null
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

const DEVA_DIGITS = /[\u0966-\u096F]/u
const toDevaDigits = (text: string): string => text.replace(/[0-9]/g, (digit) => String.fromCharCode(0x0966 + Number(digit)))

// A day, its month's name and its year as a person writes it, in the script the row was written in.
const writtenFullDate = (day: number, month: number, year: number, like: string): string => {
  const hindi = /[\u0900-\u097F]/u.test(like)
  const deva = DEVA_DIGITS.test(like)
  const word = (hindi ? MONTH_NAMES_HI[month - 1]?.[0] : MONTH_NAMES[month - 1]?.[0]) ?? ''
  const name = hindi ? word : word.charAt(0).toUpperCase() + word.slice(1)
  const digits = (value: number): string => (deva ? toDevaDigits(String(value)) : String(value))
  return `${digits(day)} ${name} ${digits(year)}`
}

const YEARS_STANDING_ALONE = /(?<![\d./-])(\d{4})(?![\d./-])/gu
// A year is plausible between these, as cheque/rules.ts holds.
const FIRST_PLAUSIBLE_YEAR = 1900
const LAST_PLAUSIBLE_YEAR = 2200
// A year belongs to a date only as it is written with it: right after the same day and month ('3 March 2031',
// '3 March, 2031', '3 मार्च 2031'), or right after 'the year', 'वर्ष' or 'सन्'. A number that merely follows an
// ordinary word ('to 2031 applicants', 'of 2031 rupees', 'by 2031 officers', 'and 2031 posts') is a count, not a
// year of the date, and is never lent to it.
const YEAR_MARKER_BEFORE = /(?:^|[^\p{L}\p{M}])(?:the\s+year|वर्ष|सन्)\s*$/iu
const dayMonthBefore = (before: string, day: number, month: number): boolean => {
  const names = [
    ...Object.keys(MONTH_NUMBER).filter((name) => MONTH_NUMBER[name] === month),
    ...Object.keys(HINDI_MONTH_NUMBER).filter((name) => HINDI_MONTH_NUMBER[name] === month),
  ].sort((a, b) => b.length - a.length).join('|')
  if (names === '') return false
  return new RegExp(`(?<![\\p{L}\\p{N}])${day}(?:st|nd|rd|th)?\\s+(?:day\\s+of\\s+|of\\s+)?(?:${names})\\.?\\s*,?\\s*$`, 'iu')
    .test(before)
}
const yearsStatedIn = (text: string, day: number | null = null, month: number | null = null): number[] => {
  const years = new Set<number>()
  const plain = plainForReading(text)
  for (const match of plain.matchAll(YEARS_STANDING_ALONE)) {
    const year = Number(match[1])
    if (year < FIRST_PLAUSIBLE_YEAR || year > LAST_PLAUSIBLE_YEAR) continue
    const before = plain.slice(0, match.index)
    const afterDayMonth = day !== null && month !== null && dayMonthBefore(before, day, month)
    if (!afterDayMonth && !YEAR_MARKER_BEFORE.test(before)) continue
    years.add(year)
  }
  return [...years]
}

// The calendar date and the written date of an extracted row. A day and month written without a year take the one
// year the quote gives, when it can mean only one; a quote that may mean two years fills nothing, and a row whose
// date already reads whole keeps its words and only gains the calendar date the Date box needs.
export const extractedDate = (dateText: string, quote: string): { dateText: string; date: string | null } => {
  const iso = isoDay(dateText)
  if (iso !== null) return { dateText, date: iso }
  const stated = statedDates(dateText)
  const dated = stated.filter((entry) => entry.date !== null && entry.date.day !== null && entry.date.month !== null)
  if (dated.length !== 1) return { dateText, date: null }
  const found = dated[0]?.date
  if (found === undefined || found === null || found.day === null) return { dateText, date: null }
  if (found.year !== null) {
    const full = fullDateOf(found)
    return full === null ? { dateText, date: null } : { dateText, date: full }
  }
  const lent = new Set<number>()
  for (const sentence of splitSentences(quote)) {
    const days = quoteDaysIn(sentence)
    const sameDayMonth = days.filter((date) => date.day === found.day && date.month === found.month)
    if (sameDayMonth.length === 0) continue
    for (const date of sameDayMonth) if (date.year !== null) lent.add(date.year)
    for (const date of days) if (date.year !== null) lent.add(date.year)
    for (const year of yearsStatedIn(sentence, found.day, found.month)) lent.add(year)
  }
  if (lent.size !== 1) return { dateText, date: null }
  const year = [...lent][0] as number
  if (yearsStatedIn(dateText, found.day, found.month).some((one) => one !== year)) return { dateText, date: null }
  const full = fullDateOf({ day: found.day, month: found.month, year })
  if (full === null) return { dateText, date: null }
  return { dateText: writtenFullDate(found.day, found.month, year, dateText), date: full }
}

const factDates = (texts: readonly string[]): ParsedDate[] =>
  texts.flatMap((text) => statedDates(text)).map((stated) => stated.date ?? stated.half ?? null)
    .filter((date): date is ParsedDate => date !== null)

const holdsFigure = (texts: readonly string[], figure: string): boolean => figure !== ''
  && texts.some((text) => new RegExp(`(?<![\\d,./-])${figure}(?![\\d/-]|[.,]\\d)`).test(plainForReading(text)))

// The figures a text writes like a date that no calendar holds, as they stand there: "15 March 200" before "bags" and
// "12/3/200" of a plot number. A paragraph that repeats its fact's own writing says nothing the fact does not say.
const unreadableIn = (texts: readonly string[]): Set<string> =>
  new Set(texts.flatMap((text) => statedDates(text)).filter((stated) => stated.date === null)
    .map((stated) => stated.written.toLowerCase()))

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
  ['zero', 0], ['शून्य', 0],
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
  ['crores', 1e7], ['cr', 1e7], ['crs', 1e7], ['k', 1e3], ['billion', 1e9], ['billions', 1e9],
  ['arab', 1e9], ['arabs', 1e9], ['kharab', 1e11], ['kharabs', 1e11],
  ['सौ', 100], ['सो', 100], ['हजार', 1e3], ['हज़ार', 1e3], ['लाख', 1e5], ['लक्ष', 1e5],
  ['करोड़', 1e7], ['करोड', 1e7], ['अरब', 1e9], ['खरब', 1e11],
]

const keyed = (rows: readonly (readonly [string, number])[]): Map<string, number> => {
  const table = new Map<string, number>()
  for (const [word, value] of rows) table.set(plainForReading(word).toLowerCase(), value)
  return table
}

const WORD_NUMBER = keyed(WORD_NUMBERS)
const SCALE_WORD = keyed(SCALE_WORDS)
// 'Arab' and 'Kharab' in Latin letters are ordinary words too, so they scale a figure only beside money.
const LATIN_ARAB_SCALE = new Set(['arab', 'arabs', 'kharab', 'kharabs'])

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
  let currentSet = false
  let any = false
  let digits = false
  let big = false
  let kilo = false
  let scale = false
  let scaleSeen = false
  let lastScale = 0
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
        currentSet = true
        any = true
        last = i
        continue
      }
      const weight = SCALE_WORD.get(name)
      if (weight === undefined) break
      if (weight >= 1000) {
        const base = currentSet ? current : 1
        // A larger scale after a smaller one is the smaller multiplied by it: 'one thousand crore' is 1000 crore.
        if (scaleSeen && weight > lastScale) total = (total + current) * weight
        else total += base * weight
        current = 0
        currentSet = false
        scaleSeen = true
        lastScale = Math.max(lastScale, weight)
        if (weight >= 1e5) big = true
        else {
          thousandSeen = true
          if (name === 'k') kilo = true
        }
      } else {
        current = (currentSet ? current : 1) * weight
        currentSet = true
      }
      scale = true
      any = true
      last = i
      continue
    }
    if (token.kind === 'num') {
      const value = Number(token.text.replace(/,/g, ''))
      if (!Number.isFinite(value) || currentSet) break
      current = value
      currentSet = true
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
    const currencyMark = (token: Token | undefined): boolean =>
      token !== undefined && token.kind === 'money' && token.text !== '/-'
    const latinArab = tokens.slice(group.first, group.last + 1)
      .some((token) => token.kind === 'word' && LATIN_ARAB_SCALE.has(lowerWord(token.text)))
    if (latinArab && !currencyMark(before) && !currencyMark(after)) continue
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

const DROP_MESSAGES: Record<GroundingResult['dropped'][number]['reason'], string> = {
  no_fact: 'It gave no fact to stand on.',
  unknown_fact: 'It relied on a fact that is not confirmed in this matter.',
  unsupported_date: 'It gave a date that its facts do not carry.',
  unsupported_amount: 'It gave an amount that its facts do not carry.',
  unknown_token: 'It used a placeholder that this matter does not define.',
}

const questionText = (paragraphText: string, reason: GroundingResult['dropped'][number]['reason']): string =>
  `A drafted paragraph was left out: "${collapse(paragraphText)}". ${DROP_MESSAGES[reason]} Please amend the facts or write this paragraph yourself.`

const isoOfParsed = (date: { day: number | null; month: number; year: number | null }): string | null =>
  date.day === null || date.year === null ? null
    : `${String(date.year).padStart(4, '0')}-${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`

// Words that, with the rest of a sentence, leave nothing but the question whether one date is still ahead.
const FUTURE_DATE_FRAME = /^(?:is|was|does|do|whether)?\s*(?:the\s+)?(?:date\s+)?(?:a\s+)?(?:future\s+date|date\s+in\s+the\s+future|in\s+the\s+future|still\s+in\s+the\s+future|in\s+future|future)\s*\?*$/i

// True only when the whole question asks nothing but whether one date before today lies in the future ("Is 1
// November 2026 a future date?"). Any other doubt the question carries keeps it, and a date that may be ahead keeps it.
const asksFutureDateOnly = (text: string, today: string | null): boolean => {
  if (today === null) return false
  const dates = statedDates(text).filter((stated) => stated.date !== null)
  if (dates.length !== 1) return false
  const stated = dates[0]!
  const iso = stated.date === null ? null : isoOfParsed(stated.date)
  if (iso === null || iso >= today) return false
  const written = new RegExp(escapeRegExp(stated.original).replace(/ /g, '\\s+'), 'u')
  const residue = text.replace(written, ' ').replace(/\s+/g, ' ').trim()
  return FUTURE_DATE_FRAME.test(residue)
}

// The day in India that a check runs on, read from the request's own clock. No real time means no drop.
const todayOf = (now: string): string | null => indiaDayOf(Date.parse(now))

// A blank after "dated" (or "दिनांक") is never filled: the blank stays, and the advocate is asked about the thing
// whose name stands directly before "dated" (the cheque for "cheque dated", the return memo for "return memo dated").
const DATED_BLANK = /(\bdated\s*|दिनांक\s*)(_{2,})/gi
const THING_BEFORE: readonly { name: RegExp; key: string; said: string; word: string }[] = [
  { name: /(?:return\s+memo|वापसी\s+मेमो)\s*$/i, key: 'return_memo_date', said: 'return memo', word: 'return\\s+memos?|वापसी\\s+मेमो' },
  { name: /(?:cheque|चेक)\s*$/i, key: 'cheque_date', said: 'cheque', word: 'cheques?|चेक' },
]
const thingBefore = (before: string): { key: string; said: string; word: string } | null =>
  THING_BEFORE.find((one) => one.name.test(before)) ?? null
// Words that may stand beside a dated blank because the blank belongs to another cheque or memo than the one typed.
const AMBIGUOUS_BESIDE = /(?<![\p{L}])(?:earlier|previous|another|other|second|security|post-dated|पूर्व|पहले|अन्य|दूसरा|प्रतिभूति)(?![\p{L}])/iu
const thingWord = (word: string): RegExp => new RegExp(`(?<![\\p{L}])(?:${word})(?![\\p{L}])`, 'giu')
/** How many times a text mentions the cheque (or the return memo). */
export const mentionsOfThing = (text: string, key: string): number => {
  const thing = THING_BEFORE.find((one) => one.key === key)
  return thing === undefined ? 0 : [...text.matchAll(thingWord(thing.word))].length
}
/** True when a text holds a word that may put a date beside another cheque or memo (earlier, security, other ...). */
export const hasAmbiguousWord = (text: string): boolean => AMBIGUOUS_BESIDE.test(text)
// The one full date the app's own fact row for that field carries, with the words it is written in; null when the
// matter holds no such row (the advocate entered no date for that field) or the row holds two different dates.
const dateOfFieldFact = (facts: ReadonlyMap<string, string>, key: string): string | null => {
  const text = facts.get(`date:${key}`)
  if (text === undefined) return null
  const found = new Map<string, string>()
  for (const stated of statedDates(text)) {
    if (stated.date === null) continue
    const iso = isoOfParsed(stated.date)
    if (iso !== null && !found.has(iso)) found.set(iso, stated.original)
  }
  return found.size === 1 ? [...found.values()][0]! : null
}
// A question for every dated blank whose thing stands directly before "dated": it names the thing, and shows the
// date the advocate entered for that thing's field when there is one. The blank itself is always left as it is.
const datedBlankQuestions = (text: string, facts: ReadonlyMap<string, string>): string[] => {
  const said: string[] = []
  for (const match of text.matchAll(DATED_BLANK)) {
    const at = match.index ?? 0
    const thing = thingBefore(text.slice(0, at))
    if (thing === null) continue
    const blank = match[2] ?? '____'
    const known = dateOfFieldFact(facts, thing.key)
    said.push(known === null
      ? `A drafted paragraph said "dated ${blank}" for the ${thing.said}, but no date is entered for it. Please fill it in yourself.`
      : `You entered ${known} as the date on the ${thing.said}. If this blank means that ${thing.said}, write it in.`)
  }
  return said
}

export const enforceGrounding: EnforceGroundingFn = (out, ctx) => {
  const paragraphs: Paragraph[] = []
  const today = todayOf(ctx.now)
  const questions: Question[] = out.questions
    .filter((entry) => !asksFutureDateOnly(entry.text, today))
    .map((entry) => ({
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
      // A written date no calendar holds, or one no fact holds, is unsupported.
      // The writing of a fact that only looks like a broken date is held when the paragraph repeats it.
      const held = factDates(factTexts)
      const unreadable = unreadableIn(factTexts)
      const unreadableHeld = ({ written, half, sure }: StatedDate): boolean => {
        if (unreadable.has(written.toLowerCase())) return true
        if (half === undefined || (sure === true && !holdsDate(held, half))) return false
        const figure = /\d+$/.exec(written)?.[0] ?? ''
        if (holdsFigure(factTexts, figure)) return true
        // Three digits are a year cut short only where a fact's own year for that date begins with them: "12 March 202"
        // of a fact of 12 March 2021. Anything else is a count ("On 15 March, 200 bags").
        return figure.length === 3 && !held.some((fact) => fact.month === half.month && fact.year !== null
          && (half.day === null || fact.day === half.day) && String(fact.year).startsWith(figure))
      }
      if (statedDates(para.text).some((stated) =>
        (stated.date === null ? !unreadableHeld(stated) : !holdsDate(held, stated.date)))) reason = 'unsupported_date'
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

    // A blank after "dated" for the return memo or the cheque is never filled: it stays, and the advocate is asked,
    // with the date entered for that thing's field when there is one.
    for (const text of datedBlankQuestions(para.text, ctx.facts)) {
      questions.push({
        id: ctx.newId(),
        origin: 'grounding',
        sectionId: ctx.sectionId,
        text,
        factKey: null,
        status: 'open',
        answer: null,
        createdAt: ctx.now,
        answeredAt: null,
      })
    }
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
  const sentences = sentencesOf(maskedInput)
  const sentenceHolding = (quote: string): string | undefined => {
    const wanted = collapse(quote)
    return sentences.find((sentence) => sentence.includes(wanted))
  }
  const questions: Question[] = out.questions
    .filter((entry) => !asksFutureDateOnly(entry.text, todayOf(now)))
    .map((entry) => ({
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
      // A quote that states a full date in English contradicts a dateText that reads as none of its dates: the row is
      // asked about, never taken as it stands, and the date is never silently rewritten. A quote without a date, one
      // with only a part date and a Hindi date stay as they were.
      if (dateOpposesQuote(entry.dateText, entry.quote)) {
        questions.push({
          id: newId(),
          origin: 'extraction',
          sectionId: null,
          text: `The extracted entry "${collapse(entry.event)}" gives the date ${collapse(entry.dateText)}, which its quote does not state. Please confirm it or leave it out.`,
          factKey: null,
          status: 'open',
          answer: null,
          createdAt: now,
          answeredAt: null,
        })
        continue
      }
      const resolved = extractedDate(entry.dateText, entry.quote)
      const sentence = sentenceHolding(entry.quote)
      const factIds = sentence === undefined ? []
        : facts.filter((fact) => fact.quote !== null && sentence.includes(collapse(fact.quote))).map((fact) => fact.id)
      chronology.push({
        id: newId(),
        date: resolved.date,
        dateText: resolved.dateText,
        event: entry.event,
        factIds,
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
