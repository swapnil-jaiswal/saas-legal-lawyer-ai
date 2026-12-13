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
// amount none of its texts carries is left out and asked about, the way an unsupported date is. Values are compared,
// never spellings: 'Rs 1,20,000', 'Rs. 1,20,000/-', '1,20,000/-', '50,000 rupees', '₹1,20,000.00', 'INR 120000',
// '1.2 lakh', '1 lakh 25 thousand', '₹200K', 'Rs. 2.5 cr', 'rupees one lakh twenty thousand' and
// 'रुपये एक लाख बीस हजार' are sums, each read by value.
//
// A figure is read as an amount only where the text marks it as money: after Rs, Rs., INR, ₹, रु or रुपये, before a
// trailing 'rupees', 'रुपये' or '/-', or with an Indian scale word of a lakh or more beside it (lakh, crore, cr and
// their Hindi spellings). A number with no money mark and no such scale word is never an amount, which leaves
// paragraph numbers, section numbers, survey and case numbers, years, dates, percentages, phone-like numbers, areas,
// distances, pages and annexure numbers alone. 'thousand' and 'K' are money only beside a money mark, so
// '5 thousand people' and 'Model K2' stay prose.
//
// A trailing '/-' is the mark of a sum only where the figure beside it is a sum: 'a fee of 1,20,000/-', 'paid 500/-',
// 'Rs. 45/-' and 'शुल्क ५००/-' are money. After a word that names a number — 'No.', 'number', 'नं.', 'संख्या' — the
// '/-' closes the number instead ('Khasra No. 123/-', 'O.S. No. 100/- of 2031', 'House No. 45/-A',
// 'वाद संख्या १००/-'), and the figure is no sum at all. Where the text leaves it uncertain, no sum is read: a
// paragraph kept whole is a smaller fault than one dropped for a number that was never money.
//
// A lakh or crore figure with no money word of its own is a sum only where nothing after it names another thing:
// the 'lakh' of 'over 1 lakh people', '2 lakh square feet', '1.5 lakh litres' and 'एक लाख लोग' counts people, area
// or volume, while 'compensation of 5 lakh', 'a loan of 2 crore' and '५ लाख का मुआवज़ा' are money. A word that joins
// or points on ('was', 'in', 'का') names no thing, so the money reading stands; a word that names something does.
//
// A minus is a sign of direction, not of size: '₹-5,000' is read as the sum of 5,000, so a refund written that way is
// judged by the same value as a payment written '₹5,000', and only a different figure is ever asked about.
interface ParsedAmount { paise: number; text: string }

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

// Two tokens written one after the other with nothing but space between them are one phrase.
const adjacent = (text: string, a: Token, b: Token): boolean => {
  const [left, right] = a.start < b.start ? [a, b] : [b, a]
  return /^\s*$/.test(text.slice(left.end, right.start))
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

// The scale words, longest use first: hundred, thousand, lakh, crore, and the short forms 'k' and 'cr'.
const SCALE_WORDS: readonly (readonly [string, number])[] = [
  ['hundred', 100], ['thousand', 1e3], ['million', 1e6], ['lakh', 1e5], ['lakhs', 1e5], ['crore', 1e7],
  ['crores', 1e7], ['k', 1e3], ['cr', 1e7],
  ['सौ', 100], ['सो', 100], ['हजार', 1e3], ['हज़ार', 1e3], ['लाख', 1e5], ['करोड़', 1e7], ['करोड', 1e7],
]

const keyed = (rows: readonly (readonly [string, number])[]): Map<string, number> => {
  const table = new Map<string, number>()
  for (const [word, value] of rows) table.set(plainForReading(word).toLowerCase(), value)
  return table
}

const WORD_NUMBER = keyed(WORD_NUMBERS)
const SCALE_WORD = keyed(SCALE_WORDS)
// A lakh or a crore says the figure is money by itself; a thousand, a hundred, a million or a 'k' does not.
const BIG_SCALE: ReadonlySet<string> = new Set(['lakh', 'lakhs', 'crore', 'crores', 'cr', 'लाख', 'करोड़', 'करोड'])

const quantityOf = (token: Token | undefined): number | null => {
  if (token === undefined) return null
  if (token.kind === 'num') return Number(token.text.replace(/,/g, ''))
  if (token.kind === 'word') return WORD_NUMBER.get(token.text.toLowerCase()) ?? null
  return null
}

interface Part { value: number; next: number; scaled: boolean; big: boolean }

// One quantity, with the scale word that may sit straight after it: '25 thousand' is 25000. A scale word alone is no
// quantity, so a bare 'lakh' or 'crore' names no sum by itself.
const readPart = (text: string, tokens: readonly Token[], at: number): Part | null => {
  const token = tokens[at]
  const quantity = quantityOf(token)
  if (token === undefined || quantity === null) return null
  const after = tokens[at + 1]
  if (after !== undefined && after.kind === 'word' && adjacent(text, token, after)) {
    const name = after.text.toLowerCase()
    const scale = SCALE_WORD.get(name)
    if (scale !== undefined) return { value: quantity * scale, next: at + 2, scaled: true, big: BIG_SCALE.has(name) }
  }
  return { value: quantity, next: at + 1, scaled: false, big: false }
}

interface Group { value: number; first: number; last: number; big: boolean }

// A sum as it is written: one quantity, then each further quantity that carries its own scale word. '1 lakh 25
// thousand' is one sum of 1,25,000, while '1,20,000 and 25,000' is two, because the second carries no scale word.
const readGroup = (text: string, tokens: readonly Token[], at: number): Group | null => {
  const first = readPart(text, tokens, at)
  if (first === null) return null
  let value = first.value
  let big = first.big
  let last = first.next - 1
  let cursor = first.next
  for (;;) {
    const token = tokens[cursor]
    const previous = tokens[cursor - 1]
    if (token === undefined || previous === undefined || !adjacent(text, previous, token)) break
    const part = readPart(text, tokens, cursor)
    if (part === null || !part.scaled) break
    value += part.value
    big = big || part.big
    last = part.next - 1
    cursor = part.next
  }
  return { value, first: at, last, big }
}

// The words that name a number rather than a sum. A figure written after one of them is a serial or a survey number,
// and the '/-' an advocate writes after it closes the number the way 'No.' opened it. Folded like every other word.
const NUMBER_NAME_WORDS: readonly string[] = [
  'no', 'nos', 'number', 'numbers', 'नं', 'नंबर', 'नम्बर', 'संख्या', 'क्रमांक',
]
const NUMBER_NAME = new Set(NUMBER_NAME_WORDS.map((word) => plainForReading(word).toLowerCase()))

// Words that join, point on or weigh a figure and name nothing by themselves. A lakh figure followed by one of these
// is still money ('compensation of 5 lakh was paid', '1 lakh 25 thousand in all'); a lakh figure followed by any
// other word counts that thing ('1 lakh people', '2 lakh square feet', '1.5 lakh litres') and is no sum.
const NAMING_NONE: readonly string[] = [
  // Articles, determiners, pronouns.
  'a', 'an', 'the', 'this', 'that', 'these', 'those', 'each', 'every', 'some', 'any', 'no', 'all', 'both', 'either',
  'neither', 'such', 'another', 'same', 'own', 'it', 'they', 'he', 'she', 'we', 'you', 'i', 'them', 'him', 'her', 'us',
  'its', 'their', 'his', 'our', 'your', 'my', 'mine', 'theirs', 'ours', 'yours', 'who', 'whom', 'whose', 'which',
  'what', 'someone', 'something', 'anyone', 'anything', 'everyone', 'everything', 'nothing', 'nobody', 'none',
  // Prepositions.
  'of', 'in', 'on', 'at', 'to', 'for', 'from', 'by', 'with', 'without', 'within', 'into', 'onto', 'upon', 'under',
  'over', 'above', 'below', 'beneath', 'beside', 'besides', 'between', 'among', 'amongst', 'during', 'before', 'after',
  'against', 'about', 'around', 'through', 'throughout', 'across', 'along', 'behind', 'beyond', 'despite', 'except',
  'inside', 'outside', 'past', 'per', 'since', 'till', 'until', 'via', 'towards', 'toward', 'amid', 'amidst',
  'regarding', 'concerning', 'respecting', 'versus', 'vs', 'than', 'like', 'off', 'out', 'up', 'down', 'near',
  // Conjunctions and linkers.
  'and', 'or', 'nor', 'but', 'so', 'yet', 'because', 'as', 'if', 'though', 'although', 'while', 'whereas', 'when',
  'whenever', 'unless', 'whether', 'then', 'else', 'plus', 'namely',
  // Auxiliaries, modals and the verbs pleadings use beside a sum.
  'is', 'was', 'were', 'are', 'am', 'be', 'been', 'being', 'has', 'have', 'had', 'having', 'do', 'does', 'did', 'done',
  'will', 'would', 'shall', 'should', 'may', 'might', 'must', 'can', 'could', 'ought', 'remain', 'remains', 'remained',
  'remaining', 'stand', 'stands', 'stood', 'come', 'comes', 'came', 'give', 'gives', 'gave', 'given', 'go', 'goes',
  'went', 'gone', 'lie', 'lies', 'lay', 'follow', 'follows', 'followed', 'include', 'includes', 'included', 'mean',
  'means', 'meant', 'exceed', 'exceeds', 'exceeded', 'reach', 'reaches', 'reached', 'total', 'totals', 'totalled',
  'add', 'adds', 'added', 'pay', 'pays', 'paid', 'receive', 'receives', 'received', 'spend', 'spent', 'worth',
  // Adverbs and other words that weigh or point without naming a thing.
  'not', 'only', 'also', 'too', 'just', 'even', 'still', 'already', 'again', 'once', 'twice', 'thrice',
  'approximately', 'roughly', 'nearly', 'almost', 'more', 'less', 'most', 'least', 'much', 'many', 'few', 'little',
  'enough', 'entirely', 'fully', 'partly', 'wholly', 'here', 'there', 'now', 'where', 'why', 'how', 'very', 'quite',
  'rather', 'indeed', 'perhaps', 'probably', 'certainly', 'respectively', 'together', 'alone', 'instead', 'therefore',
  'however', 'moreover', 'furthermore', 'accordingly', 'hence', 'thus', 'thereof', 'therein', 'thereon', 'thereafter',
  'aforesaid', 'said', 'same', 'such', 'etc',
  // Hindi: the postpositions, copulas, participles and quantifiers that stand beside a figure.
  'का', 'की', 'के', 'में', 'से', 'को', 'पर', 'तक', 'और', 'या', 'अथवा', 'व', 'एवं', 'भी', 'ही', 'तो', 'नहीं',
  'है', 'हैं', 'था', 'थी', 'थे', 'हो', 'होगा', 'होगी', 'होगे', 'हुआ', 'हुई', 'हुए', 'गया', 'गई', 'गए', 'दिया', 'दिए',
  'दी', 'लिया', 'लिए', 'ली', 'किया', 'किए', 'कर', 'करने', 'करके', 'जो', 'कि', 'क्योंकि', 'अगर', 'यदि', 'जब', 'तब',
  'बाद', 'पहले', 'साथ', 'बीच', 'लगभग', 'करीब', 'तकरीबन', 'अनुमानित', 'प्रति', 'बराबर', 'मात्र', 'सिर्फ', 'केवल', 'भर',
  'अपने', 'अपना', 'अपनी', 'इस', 'उस', 'यह', 'वह', 'ये', 'वे', 'इन', 'उन', 'कोई', 'कुछ', 'सभी', 'सब', 'हर', 'प्रत्येक',
  'दोनों', 'बहुत', 'कम', 'ज्यादा', 'अधिक', 'कुल', 'समेत', 'सहित', 'तथा',
]
const NAMES_NOTHING = new Set(NAMING_NONE.map((word) => plainForReading(word).toLowerCase()))

interface Span { start: number; end: number; value: number }

// True when the figure closes a number that a word named a step or two before it: 'No. 45/-', 'number is 12/-',
// 'नं. ४५/-', 'संख्या १००/-'. Only a joining word may stand between the two ('is', 'was'); any word that names
// something ends the search, so the 'fee' of 'the number of shares is 500/-' is never a name for the figure.
const namedNumber = (text: string, tokens: readonly Token[], at: number): boolean => {
  let cursor = at - 1
  for (let step = 0; step < 3; step += 1) {
    const token = tokens[cursor]
    const next = tokens[cursor + 1]
    if (token === undefined || next === undefined || token.kind !== 'word') return false
    if (/[\p{L}\p{N}]/u.test(text.slice(token.end, next.start))) return false
    const name = plainForReading(token.text).toLowerCase()
    if (NUMBER_NAME.has(name)) return true
    if (!NAMES_NOTHING.has(name)) return false
    cursor -= 1
  }
  return false
}

// True when the word written straight after the group names a thing of its own ('people', 'square', 'litres',
// 'लोग'). Only a lakh or crore figure with no money mark of its own is weighed this way, and only by the word
// written directly after it: a comma, a full stop or any other token between them ends the question.
const namesAnotherThing = (text: string, tokens: readonly Token[], at: number): boolean => {
  const figure = tokens[at]
  const after = tokens[at + 1]
  if (figure === undefined || after === undefined || after.kind !== 'word') return false
  if (!adjacent(text, figure, after)) return false
  return !NAMES_NOTHING.has(plainForReading(after.text).toLowerCase())
}

// Every sum the text states. A money mark beside a figure, or a lakh or a crore scale word, is what makes a figure an
// amount; the mark before a sum is part of it, so a row is quoted back the way it was written. A trailing '/-' that
// closes a named number is no mark, and a lakh figure that counts a thing is no sum.
const amountSpans = (text: string): Span[] => {
  const tokens = tokensOf(text)
  const spans: Span[] = []
  for (let at = 0; at < tokens.length; at += 1) {
    const group = readGroup(text, tokens, at)
    if (group === null) continue
    at = group.last
    const first = tokens[group.first]
    const last = tokens[group.last]
    if (first === undefined || last === undefined) continue
    const before = tokens[group.first - 1]
    const after = tokens[group.last + 1]
    const markBefore = before !== undefined && before.kind === 'money'
      && /^\s*-?\s*$/.test(text.slice(before.end, first.start)) ? before : undefined
    const markAfter = after !== undefined && after.kind === 'money' && adjacent(text, last, after) ? after : undefined
    // The '/-' of 'Khasra No. 123/-' closes the number, and a lakh that counts people is no sum.
    const closingSlash = markAfter !== undefined && markAfter.text === '/-'
      && namedNumber(text, tokens, group.first)
    const counted = group.big && namesAnotherThing(text, tokens, group.last)
    if (markBefore === undefined && (markAfter === undefined || closingSlash) && !(group.big && !counted)) continue
    spans.push({
      start: markBefore?.start ?? first.start,
      end: markAfter !== undefined && !closingSlash ? markAfter.end : last.end,
      value: group.value,
    })
  }
  return spans
}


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
  const spans = amountSpans(text).sort((a, b) => (b.end - b.start) - (a.end - a.start))
  const covered = new Uint8Array(text.length)
  const amounts: ParsedAmount[] = []
  for (const span of spans) {
    if (covered.subarray(span.start, span.end).some((mark) => mark === 1)) continue
    if (insideToken(text, span.start, span.end)) continue
    covered.fill(1, span.start, span.end)
    amounts.push({ paise: Math.round(span.value * 100), text: collapse(text.slice(span.start, span.end)) })
  }
  return amounts
}

const coveredBy = (spans: readonly Span[], start: number, end: number): boolean =>
  spans.some((span) => start < span.end && end > span.start)

// True when every token from `from` to `to` stands in one phrase: nothing but space between each pair.
const onePhrase = (text: string, tokens: readonly Token[], from: number, to: number): boolean => {
  for (let at = Math.min(from, to) + 1; at <= Math.max(from, to); at += 1) {
    const left = tokens[at - 1]
    const right = tokens[at]
    if (left === undefined || right === undefined || !adjacent(text, left, right)) return false
  }
  return true
}

// A money phrase that names a sum this reader cannot weigh ('rupees सवा लाख', 'rupees one lakh odd') cannot be judged,
// so no amount is judged against a text that holds one. A phrase that names money and no sum at all — 'an amount in
// rupees' — is no such excuse: a figure beside it is still judged, and asked about when nothing else carries it.
const speaksOfMoneyUnread = (raw: string): boolean => {
  const text = plainForReading(raw)
  const tokens = tokensOf(text)
  const spans = amountSpans(text)
  for (let at = 0; at < tokens.length; at += 1) {
    const token = tokens[at]
    if (token === undefined || token.kind !== 'money') continue
    for (const side of [tokens[at - 1], tokens[at + 1]]) {
      if (side === undefined || side.kind === 'money' || !adjacent(text, token, side)) continue
      const name = side.text.toLowerCase()
      const weight = side.kind === 'num' ? 1 : (WORD_NUMBER.get(name) ?? SCALE_WORD.get(name) ?? 0)
      if (weight > 0 && !coveredBy(spans, side.start, side.end)) return true
    }
    // A scale word further along the same phrase is the sum's own word, so an unread one is an unread sum too.
    for (let step = 1; step <= 3; step += 1) {
      const near = tokens[at + step]
      if (near === undefined || near.kind !== 'word' || !onePhrase(text, tokens, at, at + step)) break
      const name = near.text.toLowerCase()
      if (SCALE_WORD.get(name) !== undefined && !coveredBy(spans, near.start, near.end)) return true
    }
  }
  return false
}

// A paragraph that is nothing but a figure ('Rs. 4,00,000') is a fragment the advocate is still writing, so it is left
// alone where there is no sum for it to answer to. It is judged like any other paragraph as soon as a text it may
// stand on holds a sum: then a figure the facts do not carry is asked about like any other.
const onlyAFigure = (raw: string): boolean => {
  const text = plainForReading(raw)
  const rest = [...text]
  for (const span of amountSpans(text)) {
    for (let at = span.start; at < span.end; at += 1) rest[at] = ' '
  }
  return !/\p{L}/u.test(rest.join(''))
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
    // rule. A text that speaks of money in a sum this reader cannot weigh is unreadable, so no amount is judged while
    // one of those is cited; a text that names money and no sum at all is no such excuse.
    if (reason === null && !hasBadToken(para.text, ctx.knownTokens)) {
      const stated = amountsIn(para.text)
      const standOn = [...factTexts, ...advocateTexts]
      if (stated.length > 0 && !standOn.some(speaksOfMoneyUnread) && !holdsAmounts(standOn, stated)) {
        // A fragment that is nothing but a figure is left alone only where nothing it may stand on holds a sum;
        // beside a stated sum it is judged like any other paragraph.
        const answersNothing = onlyAFigure(para.text) && !standOn.some((text) => amountsIn(text).length > 0)
        if (!answersNothing) reason = 'unsupported_amount'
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
