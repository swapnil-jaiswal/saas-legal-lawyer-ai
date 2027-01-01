// Code-only contradictions across the drafted sections of one matter: a date the chronology does not hold, a party
// described in a role the register does not give it, an annexure label this court template never produces, and a
// cross-reference to a paragraph that does not exist. Deterministic by construction: no model, no clock, no I/O, and
// ids come from the caller's newId. The matter is only read, never written.
import type { CourtTemplate } from './template'
import type { NumberStyle } from './numbering'
import type { Contradiction, MatterBodyV1, Paragraph, Party, PartyRole, SectionDraft, SectionId } from './matter'
import type { FindContradictionsFn } from './signatures'
import { revisionInForce } from './sections'
import { realParties } from './hiddenWords'
import { annexureLabelNumbers, numberOfLabel } from './annexureRuleFormat'
import { printedChronology } from './printedTexts'
import { HINDI_ERA } from './hindiEra'
import { MONTH_NAMES as MONTH_NAMES_LIST, MONTH_NAMES_HI } from './monthNames'
import { shortYearOf } from './shortYear'
import { definitionFor } from './buildDocument'
import { isGeneralApplicationDocType } from './causeLabels'
import { paperSidesFor } from './paperSideWords'
import { printLanguageOf } from './hindiPrint'
import { sentenceBoundaries } from './sentences'

// Sections are read in the register order of matter.ts, so the same matter always yields the same list.
export const SECTION_ORDER: readonly SectionId[] = [
  'cause_title', 'synopsis', 'list_of_dates', 'facts', 'grounds', 'prayer',
  'affidavit', 'verification', 'stay_application', 'stay_affidavit',
]

// How far a role word may sit from the name it describes before it is no longer read as describing it.
const ROLE_WINDOW = 80

const escapeRegex = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const collapse = (text: string): string => text.replace(/\s+/g, ' ').trim()

// ---------------------------------------------------------------------------------------------------------------
// Dates. Every form is turned into YYYY-MM-DD before anything is compared, so 12 March 2021 and 12.03.2021 agree.
// ---------------------------------------------------------------------------------------------------------------

interface FoundDate { iso: string; text: string }

const MONTH_NAMES: Readonly<Record<string, number>> = Object.fromEntries(
  MONTH_NAMES_LIST.flatMap((names, at) => names.map((name) => [name, at + 1] as const)))

const monthNumber = (word: string): number | null => MONTH_NAMES[word.toLowerCase()] ?? null

// Rejects impossible days and months instead of letting them roll over into the next month.
const normaliseDate = (year: number, month: number, day: number): string | null => {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  // setUTCFullYear, because Date.UTC reads the years 0 to 99 as 1900 to 1999: 0050 is year 50.
  const utc = new Date(0)
  utc.setUTCFullYear(year, month - 1, day)
  if (utc.getUTCFullYear() !== year || utc.getUTCMonth() !== month - 1 || utc.getUTCDate() !== day) return null
  const pad = (value: number, width: number): string => String(value).padStart(width, '0')
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`
}

const numberAt = (match: RegExpExecArray, index: number): number => Number(match[index] ?? '')

// Devanagari digits as Arabic digits, the nukta and the zero-width joiners dropped, letters decomposed: one spelling
// for every keyboard, so १२ मार्च २०२१ and 12 मार्च 2021 read the same.
const plain = (text: string): string => text.normalize('NFD')
  .replace(/\u200C/g, '').replace(/\u200D/g, '').replace(/\u093C/g, '')
  .replace(/[\u0966-\u096F]/g, (digit) => String(digit.charCodeAt(0) - 0x0966))

// The Hindi months in their usual spellings, folded the same way (one shared list, monthNames.ts).
const HINDI_MONTHS: readonly (readonly [string, number])[] = MONTH_NAMES_HI.flatMap((names, at) =>
  names.map((name): readonly [string, number] => [name, at + 1]))
const HINDI_MONTH_OF: Readonly<Record<string, number>> = Object.fromEntries(
  HINDI_MONTHS.map(([name, number]) => [plain(name), number]))
const HINDI_MONTH_PATTERN = Object.keys(HINDI_MONTH_OF).sort((a, b) => b.length - a.length).join('|')
// A Devanagari letter is not a word character, so `\b` finds no edge beside one: the edges are the letter and number
// classes instead.
const HINDI_DAY_MONTH_YEAR = new RegExp(
  `(?<![\\p{L}\\p{N}])(\\d{1,2})(?:\\s*-\\s*|\\s+)(${HINDI_MONTH_PATTERN})(?:\\s*,)?\\s*(?:-\\s*)?${HINDI_ERA}(\\d{4})(?![\\p{L}\\p{N}])`, 'gu')

// A case number is not a month-first date: 'letter no. 12/25/2021' and 'file 12/25/2021/3' read no date at all.
// 'ref', 'memo' and 'crime' name a number only with 'no.' or 'number' after them: bare, they lead a real date.
const NUMBER_WORD_BEFORE =
  /(?:\bnos?\b|\bnumbers?\b|\bletter\b|(?:\bref\b|\bmemo\b|\bcrime\b)[\s.:-]*(?:nos?\.?|numbers?)(?![A-Za-z])|क्रमांक|पत्रांक|संख्या|सं[.०0])[\s.:-]*(?:[A-Z]-\s*)?$/iu

const monthFirstAllowed = (match: RegExpExecArray, text: string): boolean => {
  const before = text.slice(0, match.index)
  const after = text.slice(match.index + match[0].length)
  return !NUMBER_WORD_BEFORE.test(before) && !before.endsWith('/') && !after.startsWith('/')
}

// "File No. 13-Mar-2021", "Invoice 2-Aug-2021/77" and "WP-12-May-2021" are numbers written like a date.
const FILE_WORD_BEFORE = /\b(?:receipt|invoice|bill|file)\b[\s.:-]*$/i
const hyphenDateAllowed = (match: RegExpExecArray, text: string): boolean => {
  const before = text.slice(0, match.index)
  return monthFirstAllowed(match, text) && !before.endsWith('-') && !FILE_WORD_BEFORE.test(before)
}

// The words before the day of signing: "on this the", or the signing verb with only a place (never a named person
// who swore, nor another verb) between it and "on the": "Solemnly affirmed on the 12th day of June, 2026".
const SIGNING_PLACE_WORD = String.raw`(?!by\b)[\p{L}\p{M}][\p{L}\p{M}.'-]*`
const DAY_OF_SIGNING = new RegExp(
  String.raw`\bthis(?:\s+the)?\s*$|\b(?:verified|affirmed|sworn)\b\s+(?:at\s+${SIGNING_PLACE_WORD}(?:\s+${SIGNING_PLACE_WORD}){0,4}\s+)?on\s+(?:this\s+|the\s+)*$`,
  'iu')

interface DateReader { re: RegExp; read(match: RegExpExecArray, text: string): [number, number, number] | null }

// Each shape needs a different neighbourhood, so they do not shadow one another.
const DATE_READERS: readonly DateReader[] = [
  { re: /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g, // 2021-03-12
    read: (match) => [numberAt(match, 1), numberAt(match, 2), numberAt(match, 3)] },
  { re: /\b(\d{1,2})(?:(?:st|nd|rd|th)(?:\s+(?:day\s+)?of)?|\s+day(?:\s+of)?)?(?:\s+|-(?=[A-Za-z]{3,9}-\d{4}))([A-Za-z]+)(?:\.?,?\s+|-)(\d{4})\b/gi, // 12 March 2021, 12-Mar-2021, 12th Day of March 2021; "of" only after an ordinal or "day"
    read: (match, text) => {
      // "Verified on this 12th day of June, 2026" is the day of signing, not a date of the facts.
      if (/\bday\b/i.test(match[0]) && DAY_OF_SIGNING.test(text.slice(0, match.index))) return null
      if (match[0].includes('-') && !hyphenDateAllowed(match, text)) return null
      const month = monthNumber(match[2] ?? '')
      return month === null ? null : [numberAt(match, 3), month, numberAt(match, 1)]
    } },
  { re: /\b([A-Za-z]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/g, // March 12, 2021
    read: (match) => {
      const month = monthNumber(match[1] ?? '')
      return month === null ? null : [numberAt(match, 3), month, numberAt(match, 2)]
    } },
  { re: /\b(\d{1,2})[./-](\d{1,2})[./-](\d{4})\b/g, // 12.03.2021, 12/03/2021, 12-03-2021, day first; month first if no day-first date
    read: (match, text) => {
      const year = numberAt(match, 3)
      const first = numberAt(match, 1)
      const second = numberAt(match, 2)
      if (normaliseDate(year, second, first) !== null) return [year, second, first]
      return monthFirstAllowed(match, text) ? [year, first, second] : null
    } },
  { re: HINDI_DAY_MONTH_YEAR, // 12 मार्च 2021 / १२ मार्च २०२१ / 12 मार्च सन् 2021
    read: (match) => [numberAt(match, 3), HINDI_MONTH_OF[match[2] ?? ''] ?? 0, numberAt(match, 1)] },
]

const datesIn = (source: string): FoundDate[] => {
  const text = plain(source)
  const found: FoundDate[] = []
  for (const { re, read } of DATE_READERS) {
    re.lastIndex = 0
    for (let match = re.exec(text); match !== null; match = re.exec(text)) {
      const parts = read(match, text)
      if (parts === null) continue
      const iso = normaliseDate(parts[0], parts[1], parts[2])
      if (iso !== null) found.push({ iso, text: collapse(match[0]) })
    }
  }
  return found
}

// "1.2.24" or "01/02/24" as the whole of a row of the list: the day it names, 50 to 99 being the last century. Read
// from the list alone, so it can only take a warning away; a two-figure year in the text of a section is left unread.
const SHORT_YEAR = /^\s*(?:(?:on|dated|dt\.?|दिनांक)\s+)?(\d{1,2})([./])(\d{1,2})\2(\d{2})\s*[.,:;-]?\s*$/i
const shortYearDate = (dateText: string): string | null => {
  const match = SHORT_YEAR.exec(plain(dateText))
  if (match === null) return null
  const year = numberAt(match, 4)
  return normaliseDate(shortYearOf(year), numberAt(match, 3), numberAt(match, 1))
}

// A row that names only days and a month, with no year anywhere in its words, matches those days in any year.
// The key is MM-DD. A list or range beside one month ("3 and 5 June", "June 3 and 5", "3 to 5 June") is every day
// it names. A two-digit year beside the month is a year, never a row without one.
const YEAR_WORD = '(?:st|nd|rd|th)?'
const DAY_ITEM = `\\d{1,2}${YEAR_WORD}`
const DAY_LIST = `(?:${DAY_ITEM}(?:\\s*(?:,|and|&|to|और|से|तक|-)\\s*${DAY_ITEM})*)`
const MONTH_AFTER_DAYS = new RegExp(`\\b(${DAY_LIST})\\s+(?:day\\s+of\\s+|of\\s+)?([A-Za-z]+)\\.?\\b`, 'gi')
const DAYS_AFTER_MONTH = new RegExp(`\\b([A-Za-z]+)\\.?\\s+(${DAY_LIST})\\b`, 'gi')
const TWO_DIGIT_YEAR = new RegExp(`(?:\\b${DAY_LIST}\\s+(?:day\\s+of\\s+|of\\s+)?[A-Za-z]+\\.?,?|\\b[A-Za-z]+\\.?\\s+${DAY_LIST},?)\\s+\\d{2}\\b`, 'i')
// The days a day list names: "5 and 6", "5 to 7", "June 5, 6" (a range names every day in it).
const dayNumbersIn = (daysText: string): number[] => {
  const out: number[] = []
  for (const part of daysText.split(/\s*(?:,|&|\band\b|और)\s*/iu)) {
    const range = /^\s*(\d{1,2})(?:st|nd|rd|th)?\s*(?:to|-|से|तक)\s*(\d{1,2})(?:st|nd|rd|th)?\s*$/iu.exec(part)
    if (range !== null) {
      const from = Number(range[1])
      const to = Number(range[2])
      for (let day = Math.min(from, to); day <= Math.max(from, to); day += 1) if (!out.includes(day)) out.push(day)
      continue
    }
    for (const found of part.matchAll(/\d{1,2}/g)) {
      const day = Number(found[0])
      if (!out.includes(day)) out.push(day)
    }
  }
  return out
}
const yearlessMonthDays = (source: string): string[] => {
  const text = plain(source)
  if (/\d{4}/.test(text) || TWO_DIGIT_YEAR.test(text)) return []
  const out: string[] = []
  const add = (daysText: string | undefined, month: number | null | undefined): void => {
    if (daysText === undefined || month === undefined || month === null) return
    for (const day of dayNumbersIn(daysText)) {
      const iso = normaliseDate(2000, month, day)
      if (iso !== null && !out.includes(iso.slice(5))) out.push(iso.slice(5))
    }
  }
  for (const match of text.matchAll(MONTH_AFTER_DAYS)) add(match[1], monthNumber(match[2] ?? ''))
  for (const match of text.matchAll(DAYS_AFTER_MONTH)) add(match[2], monthNumber(match[1] ?? ''))
  for (const match of text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])(${DAY_LIST})\\s+(${HINDI_MONTH_PATTERN})(?![\\p{L}\\p{N}])`, 'gu'))) {
    add(match[1], HINDI_MONTH_OF[match[2] ?? ''])
  }
  return out
}

// A row that names a day, a month and a two-digit year beside the month ("5 June 26"): the year it names. Read from
// the list alone, like a numeric short year, so it can only take a warning away.
const shortYearWordDates = (source: string): string[] => {
  const text = plain(source)
  const out: string[] = []
  const add = (daysText: string | undefined, monthWord: string | undefined, yearText: string | undefined): void => {
    if (daysText === undefined || monthWord === undefined || yearText === undefined) return
    const month = monthNumber(monthWord)
    if (month === null) return
    for (const day of dayNumbersIn(daysText)) {
      const iso = normaliseDate(shortYearOf(Number(yearText)), month, day)
      if (iso !== null && !out.includes(iso)) out.push(iso)
    }
  }
  for (const match of text.matchAll(new RegExp(`\\b(${DAY_LIST})\\s+(?:day\\s+of\\s+|of\\s+)?([A-Za-z]+)\\.?,?\\s+(\\d{2})\\b`, 'gi'))) {
    add(match[1], match[2], match[3])
  }
  for (const match of text.matchAll(new RegExp(`\\b([A-Za-z]+)\\.?\\s+(${DAY_LIST}),?\\s+(\\d{2})\\b`, 'gi'))) {
    add(match[2], match[1], match[3])
  }
  return out;
}

// A section date is supported when the chronology the list prints holds it, in either its machine date or its written
// form. A row that never reaches the page is no date of the list. A row that names a day and month without a year
// holds that day in any year.
interface ChronologyDates { full: ReadonlySet<string>; monthDay: ReadonlySet<string> }
const chronologyDates = (m: MatterBodyV1): ChronologyDates => {
  const full = new Set<string>()
  const monthDay = new Set<string>()
  for (const entry of printedChronology(m)) {
    const written = datesIn(entry.dateText)
    for (const date of written) full.add(date.iso)
    const short = entry.date === null ? shortYearDate(entry.dateText) : null
    if (short !== null) full.add(short)
    for (const day of yearlessMonthDays(entry.dateText)) monthDay.add(day)
    for (const date of shortYearWordDates(entry.dateText)) full.add(date)
    if (entry.date !== null) {
      for (const date of datesIn(entry.date)) full.add(date.iso)
    }
  }
  return { full, monthDay }
}

// ---------------------------------------------------------------------------------------------------------------
// Annexure labels. A written label is checked against the template's own pattern and numbering style, not its stored
// spelling. The numbers accepted are the ones the annexures themselves carry: removing No. 1 of three leaves No. 2
// and No. 3, so No. 3 is still valid and No. 1 is reported. A stored label the template cannot read back falls back
// to its place in the list.
// ---------------------------------------------------------------------------------------------------------------

const alphaLabel = (n: number, firstCodePoint: number): string => {
  let value = n
  let label = ''
  while (value > 0) {
    label = String.fromCharCode(firstCodePoint + ((value - 1) % 26)) + label
    value = Math.floor((value - 1) / 26)
  }
  return label
}

const ROMAN_GLYPHS: readonly (readonly [number, string])[] = [
  [1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'],
  [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i'],
]

const romanLabel = (n: number): string => {
  let rest = n
  let label = ''
  for (const [value, glyph] of ROMAN_GLYPHS) {
    while (rest >= value) {
      label += glyph
      rest -= value
    }
  }
  return label
}

// The four styles the numbering contract names. An unrecognised style falls back to plain digits so a broken template
// cannot make the check crash on a whole matter.
const numeral = (n: number, style: NumberStyle): string => {
  switch (style) {
    case 'arabic': return String(n)
    case 'upper_alpha': return alphaLabel(n, 65)
    case 'lower_alpha': return alphaLabel(n, 97)
    case 'lower_roman': return romanLabel(n)
    default: return String(n)
  }
}

interface AnnexureLabels { numerals: ReadonlySet<string>; matcher: RegExp }

const annexureLabels = (m: MatterBodyV1, template: CourtTemplate): AnnexureLabels => {
  const { pattern, style } = template.annexure
  const labelOf = (n: number): string => pattern.split('{n}').join(numeral(n, style))
  const labelNumbers = annexureLabelNumbers(labelOf)
  const numerals = new Set<string>()
  for (const [index, annexure] of m.annexures.entries()) {
    const carried = numberOfLabel(labelNumbers, annexure.label) ?? index + 1
    numerals.add(numeral(carried, style).toLowerCase())
  }
  const [head = '', ...rest] = pattern.split('{n}')
  const tail = rest.join('')
  const source = escapeRegex(head).replace(/\s+$/, '') + '\\s*([A-Za-z0-9\\u0966-\\u096F]+)'
    + escapeRegex(tail).replace(/^\s+/, '')
  return { numerals, matcher: new RegExp(source, 'gi') }
}

const firstUnknownLabel = (text: string, labels: AnnexureLabels): string | null => {
  labels.matcher.lastIndex = 0
  for (let match = labels.matcher.exec(text); match !== null; match = labels.matcher.exec(text)) {
    const written = match[1] ?? ''
    if (!labels.numerals.has(plain(written).toLowerCase())) return collapse(match[0])
  }
  return null
}

// ---------------------------------------------------------------------------------------------------------------
// Cross-references. Only paragraph ids that exist in a section's current revision can be referred to.
// ---------------------------------------------------------------------------------------------------------------

const PARA_REF = /\{\{para:([^{}]+)\}\}/g

const firstUnknownRef = (text: string, known: ReadonlySet<string>): string | null => {
  PARA_REF.lastIndex = 0
  for (let match = PARA_REF.exec(text); match !== null; match = PARA_REF.exec(text)) {
    const id = match[1] ?? ''
    if (!known.has(id)) return id
  }
  return null
}

// ---------------------------------------------------------------------------------------------------------------
// Party roles. A party is identified by its register name or alias, or by its mask token, and the role word nearest
// to that mention is what the paragraph claims it is. Roles are compared as tokens against the register, never by
// name, and "respondent No. 2" is compared against the party holding that place in the register.
// ---------------------------------------------------------------------------------------------------------------

const ROLE_WORDS: readonly (readonly [string, PartyRole])[] = [
  ['proforma respondent', 'proforma_respondent'],
  ['औपचारिक प्रतिवादी', 'proforma_respondent'],
  ['other person', 'other_person'],
  ['petitioner', 'petitioner'],
  ['याचिकाकर्ता', 'petitioner'],
  ['याची', 'petitioner'],
  ['प्रार्थी', 'petitioner'],
  ['respondent', 'respondent'],
  ['विपक्षी', 'respondent'],
  ['प्रतिवादी', 'respondent'],
  ['deponent', 'deponent'],
  ['शपथकर्ता', 'deponent'],
  ['शपथी', 'deponent'],
]

const ROLE_WORD_OF: Readonly<Record<PartyRole, string>> = {
  petitioner: 'petitioner', respondent: 'respondent', proforma_respondent: 'proforma respondent',
  deponent: 'deponent', other_person: 'other person',
}

// The edge of a role word. `\b` finds no edge beside a Devanagari letter, because that letter is not a word
// character, so the edge is stated with the letter and number classes, with the underscore a word carries.
const ROLE_EDGE = '[\\p{L}\\p{N}_]'
// A new draft also counts a vowel sign as part of the word, so a word inside a longer Devanagari word is never read.
const ROLE_EDGE_WITH_MARKS = '[\\p{L}\\p{M}\\p{N}_]'
// "respondent no. 2", "respondent no-2", "विपक्षी संख्या 2", "याची नं0 1": the party is named by its number. A
// bare number is not read: it may be something else ("the petitioner 3 times applied").
const ROLE_NUMBER_LEAD = '\\s*(?:no\\.?|number|संख्या|क्रमांक|सं[.०0]|नंबर|नम्बर|नं[.०0]?)\\s*[-:]?\\s*'
const NO_PARTY_NUMBER = '(?![0-9०-९]|[./-][0-9०-९])'
// A word the check reads: the register role words above, and the paper's own side words (true) for a new draft.
type RoleWord = readonly [string, PartyRole, boolean]

const roleSource = (words: readonly RoleWord[], edge: string = ROLE_EDGE): string =>
  `(?<!${edge})(?:${words.map(([phrase]) => escapeRegex(phrase)).join('|')})`
  + `(?!${edge})(?:${ROLE_NUMBER_LEAD}([0-9०-९]{1,3})${NO_PARTY_NUMBER})?`

const ROLE_MATCHER = new RegExp(roleSource(ROLE_WORDS.map(([phrase, role]): RoleWord => [phrase, role, false])), 'giu')

// A side word with its singular, plural and oblique forms, built from the word's own ending: a word in ी takes ियों
// and ियो (प्रत्यर्थी -> प्रत्यर्थियों), one in ा takes ओं (याचिकाकर्ता -> याचिकाकर्ताओं), any other takes ों
// (आवेदक -> आवेदकों); the plural adds गण (प्रत्यर्थीगण). No list of other words.
const sideWordForms = (word: string): string[] => {
  const base = word.trim()
  if (base === '') return []
  const forms = new Set<string>([base])
  if (/[\u0900-\u097F]/u.test(base)) {
    const stem = base.endsWith('गण') && base.length > 3 ? base.slice(0, -2) : base
    if (stem !== base) {
      forms.add(stem)
    } else {
      forms.add(`${base}गण`)
    }
    if (stem.endsWith('ी')) {
      const drop = stem.slice(0, -1)
      forms.add(`${drop}ियों`)
      forms.add(`${drop}ियो`)
    } else if (stem.endsWith('ा')) {
      forms.add(`${stem}ओं`)
    } else {
      forms.add(`${stem}ों`)
    }
  } else if (/ies$/i.test(base)) {
    forms.add(`${base.slice(0, -3)}y`)
  } else if (/y$/i.test(base)) {
    forms.add(`${base.slice(0, -1)}ies`)
  } else if (/s$/i.test(base) && !/ss$/i.test(base)) {
    forms.add(base.slice(0, -1))
  } else {
    forms.add(`${base}s`)
  }
  return [...forms]
}

// The paper's own two side words for a new non-notice draft, beside the register words. An appeal never adds
// plaintiff or defendant: those are the court below's names. A Hindi draft reads every Hindi word the title can
// print for a side, whatever the Hindi lines switch says, and the paper's own title decides which side its word
// means (shadowing a register word of the same shape, so the paper's own quotation and court-below rules apply).
const ownRoleWordsFor = (m: MatterBodyV1): RoleWord[] => {
  if (m.docTypeId === undefined) return []
  const definition = definitionFor(m.docTypeId)
  if (definition === null || definition.family === 'notice') return []
  const sides = paperSidesFor(definition, m)
  if (sides === null) return []
  const hindi = printLanguageOf(m) === 'hi'
  const pairs: [string, PartyRole][] = [[sides.petitioner, 'petitioner'], [sides.respondent, 'respondent']]
  if (hindi) {
    const switched = paperSidesFor(definition, m, { hindiLines: true })
    if (switched !== null) pairs.push([switched.petitioner, 'petitioner'], [switched.respondent, 'respondent'])
  }
  const words: RoleWord[] = []
  const given = new Set(ROLE_WORDS.map(([phrase]) => phrase))
  const seen = new Set<string>()
  for (const [word, role] of pairs) {
    for (const form of sideWordForms(word)) {
      const phrase = form.toLowerCase()
      if (phrase.length < 3 || seen.has(phrase)) continue
      if (!hindi && given.has(phrase)) continue
      if (definition.family === 'appeal' && /^plaintiffs?$|^defendants?$/i.test(form)) continue
      seen.add(phrase)
      words.push([phrase, role, true])
    }
  }
  return words
}

interface RoleMention { role: PartyRole; number: number | null; start: number; end: number; own: boolean }

const roleMentionsIn = (text: string, words: readonly RoleWord[], matcher: RegExp): RoleMention[] => {
  const mentions: RoleMention[] = []
  matcher.lastIndex = 0
  for (let match = matcher.exec(text); match !== null; match = matcher.exec(text)) {
    const written = collapse(match[0]).toLowerCase()
    const found = words.find(([phrase]) => written.startsWith(phrase))
    if (!found) continue
    const claimed = match[1]
    mentions.push({
      role: found[1],
      number: claimed === undefined ? null : Number(plain(claimed)),
      start: match.index,
      end: match.index + match[0].length,
      own: found[2],
    })
  }
  return mentions
}

interface Span { start: number; end: number }

const QUOTED_ROLE = /"[^"]*"|“[^”]*”|‘[^’]*’|(?<![\p{L}\p{M}])'[^']*'(?![\p{L}\p{M}])/gu

const quotationSpansOf = (text: string): Span[] => {
  const spans: Span[] = []
  QUOTED_ROLE.lastIndex = 0
  for (;;) {
    const match = QUOTED_ROLE.exec(text)
    if (match === null) return spans
    if (match[0].length === 0) { QUOTED_ROLE.lastIndex += 1; continue }
    spans.push({ start: match.index, end: match.index + match[0].length })
  }
}

// A sentence that speaks of another case or of the court below is not about this paper's own sides.
const THIRD_PARTY_CUE = new RegExp([
  '\\b(?:in|of|from|by)\\s+(?:that|another|the said|the other|a different|an earlier|the earlier)\\s+'
  + '(?:case|suit|matter|proceeding|proceedings|petition|appeal|complaint)\\b',
  '\\b(?:another|a different|the other)\\s+(?:case|suit|matter)\\b',
  '\\b(?:the\\s+)?(?:court below|lower court|trial court|subordinate court)\\b',
  '\\bthe court(?: also)?\\s+(?:held|observed|found|noted|ruled|recorded)\\b',
  '(?:उस|किसी अन्य)\\s+(?:मामले|वाद|केस|याचिका|अपील)\\s+(?:में|की|का)',
  '(?:निचली अदालत|निचले न्यायालय|अधीनस्थ न्यायालय)',
  '(?:न्यायालय|अदालत)\\s+ने\\s+(?:कहा|पाया|अभिलिखित|अवलोकित)',
].join('|'), 'iu')

interface Occluder { start: number; end: number }

// A role word near a name is read as describing it, except where the sentence plainly speaks of two persons: "The
// petitioner filed a complaint against X", "X heard the petitioner", "the petitioner's landlord X". Only such shapes are
// passed over, so an unusual way of naming a party with the wrong role is still flagged.
const POINTING_WORDS: ReadonlySet<string> = new Set(['to', 'by', 'against', 'with', 'from', 'before', 'of', 'for', 'on', 'upon',
  'at', 'after', 'and', 'or', 'nor', 'that', 'than', 'between', 'through', 'towards', 'unto', 'over', 'when', 'while', 'if', 'because',
  'met', 'sued', 'told', 'gave', 'paid', 'saw', 'beat', 'sent', 'sold', 'left', 'hear', 'heard', 'took', 'threw', 'sought', 'wrote', 'hit', 'let',
  // These open a clause of their own: "a representation which the respondent ignored".
  'which', 'whom', 'whereas', 'until', 'unless', 'how', 'what', 'why'])
// Words in "-ed" that describe a party and are no verb between two persons.
const DESCRIBING_ED = /^(?:aggrieved|(?:above|afore|under|said)?-?named|aforementioned|abovementioned|undersigned|deceased|accused|termed|styled|referred|arrayed|impleaded|aged|retired|married|described|so-called)$/u
// Words between that word and the role or the name: "to the said petitioner", "met Shri X".
const LEADING_WORDS = /(?:(?<![\p{L}\p{N}])(?:the|a|an|said|sole|only|present|original|main|first|second|third|\d(?:st|nd|rd|th)|writ|answering|contesting|private|shri|sri|smt|late|kumari|mr|mrs|ms|dr)\.?\s+)+$/iu

/** The words between end with a preposition or a verb that points at somebody else: "sent a notice to the", "heard". */
const pointsElsewhere = (between: string): boolean => {
  // Only a plain English word in small letters counts: after a comma, a bracket, a quotation mark or a name nothing does.
  const last = /(?<![\p{L}\p{M}\p{N}/'’-])[a-z]+$/u.exec(between.replace(LEADING_WORDS, '').trimEnd())?.[0]
  if (last === undefined) return false
  // "X called the petitioner" is a call; "X (called the petitioner)" and "hereinafter called the petitioner" are names.
  if (last === 'called') return /^\s+called\b/u.test(between)
  return POINTING_WORDS.has(last) || (last.length > 4 && last.endsWith('ed') && !DESCRIBING_ED.test(last))
}

const POSSESSIVE = /^['’]s(?![\p{L}])/iu
// "By order of X, the petitioner was removed", "After hearing X, the petitioner left": the name ends its own clause.
const NAME_ENDS_CLAUSE =
  /(?:\b(?:orders?|directions?|instructions?|instance|behest|request)\s+(?:of|from)\s+(?:(?:the|shri|sri|smt|mr|mrs|ms|dr)\.?\s+)*|\b(?:after|when|while|since|because|if|upon)\b[^,;.]*)$/iu
// What may follow a role word that only describes the name before it. A verb there starts a new clause.
const APPOSITION_CLOSES = /^\s*(?:$|[,)\]।:;.!?]|(?:herein|in|who|above[\s-]?named)\b|(?:है|हैं|था|थे|थी)(?![\p{L}\p{M}]))/iu
// "did not pay, as the petitioner had objected": "as" gives a reason here.
const AS_REASON = /,\s*as\s+(?:the\s+)?$/iu
const VERB_NEXT = /^\s+(?:had|has|have|was|is|did|does|could|would|will)\b/iu
// Hindi: the small word after a noun says who acts and on whom.
const HINDI_CASE_AFTER_ROLE = /^\s+(?:ने|को|से|द्वारा|के(?!\s+रूप\s+में)|की|का(?!\s+(?:(?:पूरा|सही|वास्तविक|असली)\s+)?नाम))\s/u
// "याची के रूप में": as the petitioner.
const HINDI_AS_ROLE = /^\s+के\s+रूप\s+में(?![\p{L}\p{M}])/u
const HINDI_ACTOR_BETWEEN = /(?:^|\s)(?:ने|द्वारा)\s/u
const HINDI_CASE_AFTER_NAME = /^\s+(?:को|से|के|की|का)\s/u
const HINDI_MADE = /^\s+(?:बनाया|बनाई|माना|कहा)(?![\p{L}\p{M}])/u
const HINDI_RELATION = /^\s+(?:से\s|(?:का|की|के)\s+(?:पिता|माता|भाई|बहन|पुत्र|पुत्री|बेटा|बेटी|पत्नी|पति|चाचा|मामा|ससुर|सास|दामाद|पड़ोसी|मित्र|मकान\s*मालिक|किरायेदार|अधिवक्ता|वकील|नियोक्ता|कर्मचारी)(?![\p{L}\p{M}]))/u

// "X runs a shop, but the respondent sealed it": a clause of its own when a verb follows. "X, though the respondent, was not
// heard" and "X is not a stranger, but the respondent." name a role.
const NEW_CLAUSE = /(?:,\s*(?:but|so|yet)|\b(?:although|though|where))\s+(?:the\s+)?(?:said\s+)?$/u
const ACTS_NEXT = /^\s+(?:(?:never|then|also|later|only|still|himself|herself|itself)\s+)?(?:(?!impleaded|arrayed|described|named|aged|referred|mentioned)[a-z]+ed\b(?!\s+(?:in|at|as|by|to|here|above|below)\b)|(?:has|had|have|was|is|did|does|will|would|could|can|may|must|shall|should|made|took|gave|came|went|sent|told|said|kept|held|sold|paid|put|cut|left|knew|saw|got|chose|broke|wrote|began|claims|says|sits|knows|wants)\b)/u

const describesName = (text: string, hit: Occluder, mention: RoleMention): boolean => {
  if (mention.end <= hit.start) {
    const between = text.slice(mention.end, hit.start)
    if (POSSESSIVE.test(between) && !/\bname\s+is\s+/i.test(between)) return false
    if (/\b(?:is|was)\b/i.test(between) && POSSESSIVE.test(text.slice(hit.end))) return false
    return !HINDI_CASE_AFTER_ROLE.test(between) && !pointsElsewhere(between)
  }
  const between = text.slice(hit.end, mention.start)
  const rest = text.slice(mention.end)
  if (HINDI_AS_ROLE.test(rest)) return true
  if (POSSESSIVE.test(rest) || HINDI_RELATION.test(rest) || HINDI_ACTOR_BETWEEN.test(between)) return false
  if (HINDI_CASE_AFTER_NAME.test(between) && !HINDI_MADE.test(rest)) return false
  if (AS_REASON.test(between) && VERB_NEXT.test(rest)) return false
  if (pointsElsewhere(between) || (NEW_CLAUSE.test(between) && ACTS_NEXT.test(rest))) return false
  // ", the petitioner": in apposition, or the start of the next clause.
  if (/,\s*(?:the\s+)?$/i.test(between) && !APPOSITION_CLOSES.test(rest)) {
    if (NAME_ENDS_CLAUSE.test(text.slice(0, hit.start))) return false
    if (/^\s+[a-z]+\b(?!\/)/.test(between)) return false
  }
  return true
}

// The matcher of one name or alias, made once for the whole check rather than once for every paragraph.
const occurrenceMatcher = (needle: string): RegExp | null => {
  const trimmed = needle.trim()
  if (trimmed === '') return null
  // A mark is part of the word it sits on: "राम कुमार" is not found inside "राम कुमारी".
  return new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${escapeRegex(trimmed)}(?![\\p{L}\\p{M}\\p{N}])`, 'giu')
}

const occurrencesWith = (text: string, matcher: RegExp | null): Occluder[] => {
  if (matcher === null) return []
  const hits: Occluder[] = []
  matcher.lastIndex = 0
  for (let match = matcher.exec(text); match !== null; match = matcher.exec(text)) {
    hits.push({ start: match.index, end: match.index + match[0].length })
  }
  return hits
}

// The mask map numbers parties in register order, so [[PARTY_<n>]] is the n-th party. Reading it here means a masked
// paragraph is checked like a plain one instead of being passed over.
const occurrencesOfToken = (text: string, place: number): Occluder[] => {
  const needle = `[[PARTY_${String(place)}]]`
  const hits: Occluder[] = []
  for (let at = text.indexOf(needle); at !== -1; at = text.indexOf(needle, at + needle.length)) {
    hits.push({ start: at, end: at + needle.length })
  }
  return hits
}

const partyPlaces = (parties: readonly Party[]): ReadonlyMap<string, number> => {
  const places = new Map<string, number>()
  const byOrder = [...parties].sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  for (const [index, party] of byOrder.entries()) places.set(party.id, index + 1)
  return places
}

// Register order within one role: the first petitioner is 1, the first respondent is 1.
const placeWithinRole = (parties: readonly Party[], party: Party): number => {
  const group = parties
    .filter((other) => other.role === party.role)
    .sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  return group.findIndex((other) => other.id === party.id) + 1
}

type RoleClaim = { claimed: PartyRole; registered: PartyRole } | null

interface ActiveParty { party: Party; matchers: readonly RegExp[]; tokenPlace: number }

const roleConflict = (text: string, active: readonly ActiveParty[],
  placesOfRole: ReadonlyMap<string, number>, words: readonly RoleWord[], matcher: RegExp,
  generalApp: boolean): RoleClaim => {
  let mentions = roleMentionsIn(text, words, matcher)
  if (mentions.some((one) => one.own)) {
    const quotes = quotationSpansOf(text)
    const { starts } = sentenceBoundaries(text)
    const sentenceAt = (at: number): string | null => {
      const index = starts.findIndex((start, i) => at >= start && (i + 1 === starts.length || at < (starts[i + 1] ?? text.length)))
      if (index === -1) return null
      return text.slice(starts[index] ?? 0, starts[index + 1] ?? text.length)
    }
    mentions = mentions.filter((one) => {
      if (!one.own) return true
      if (quotes.some((range) => one.start < range.end && range.start < one.end)) return false
      const sentence = sentenceAt(one.start)
      return sentence === null || !THIRD_PARTY_CUE.test(sentence)
    })
  }
  if (mentions.length === 0) return null
  // A general application moved by the respondent: the mover called applicant is no mismatch.
  const petitionerOrders = active.filter((entry) => entry.party.role === 'petitioner').map((entry) => entry.party.order)
  const leastPetitionerOrder = petitionerOrders.length === 0 ? null : Math.min(...petitionerOrders)
  const moverRespondent = (one: Party): boolean => generalApp && one.role === 'respondent'
    && (leastPetitionerOrder === null || one.order <= leastPetitionerOrder)
  const exemptMover = (mention: RoleMention, list: readonly Party[]): boolean =>
    mention.own && generalApp && mention.role === 'petitioner' && list.length > 0 && list.every(moverRespondent)
  // The matcher of each party is made once for the whole check; only this paragraph's own hits are read here.
  const hitsOfParty = (entry: ActiveParty): Occluder[] => [
    ...entry.matchers.flatMap((matcher) => occurrencesWith(text, matcher)),
    ...occurrencesOfToken(text, entry.tokenPlace),
  ]
  const activeHits = active.map((entry) => ({ party: entry.party, hits: hitsOfParty(entry) }))
  const withHits = activeHits.filter((one) => one.hits.length > 0)
  // The parties that own an occurrence: a name standing inside a longer party's name belongs to the longer name, and
  // two parties with one name share it.
  const ownersOf = (hit: Occluder): Party[] => {
    let longest = 0
    let owners: Party[] = []
    for (const { party: other, hits } of withHits) {
      for (const span of hits) {
        if (span.start > hit.start || span.end < hit.end) continue
        const length = span.end - span.start
        if (length > longest) { longest = length; owners = [] }
        if (length === longest && !owners.some((one) => one.id === other.id)) owners.push(other)
      }
    }
    return longest > hit.end - hit.start ? [] : owners
  }
  for (const { party, hits } of withHits) {
    for (const hit of hits) {
      const owners = ownersOf(hit)
      if (owners.length === 0) continue
      let nearest: { mention: RoleMention; distance: number } | null = null
      for (const mention of mentions) {
        const after = mention.start >= hit.end
        const before = mention.end <= hit.start
        if (!after && !before) continue
        const distance = after ? mention.start - hit.end : hit.start - mention.end
        if (distance > ROLE_WINDOW) continue
        const between = after ? text.slice(hit.end, mention.start) : text.slice(mention.end, hit.start)
        if (/[.;\n!?]/.test(between)) continue
        if (nearest === null || distance < nearest.distance) nearest = { mention, distance }
      }
      // The nearest word decides, and it alone: when it speaks of somebody else, no farther word takes its place.
      const mention = nearest?.mention
      if (mention === undefined || !describesName(text, hit, mention)) continue
      if (mention.number !== null) {
        const named = active.find((other) => other.party.role === mention.role
          && placesOfRole.get(other.party.id) === mention.number)?.party
        // A numbered mention that no party holds says nothing about this party.
        if (named !== undefined && !owners.some((one) => one.id === named.id) && !exemptMover(mention, owners)) {
          return { claimed: mention.role, registered: party.role }
        }
      } else if (!owners.some((one) => one.role === mention.role) && !exemptMover(mention, owners)) {
        return { claimed: mention.role, registered: party.role }
      }
    }
  }
  return null
}

// ---------------------------------------------------------------------------------------------------------------
// The check itself.
// ---------------------------------------------------------------------------------------------------------------

interface Naming { sectionId: SectionId; paragraphs: readonly Paragraph[] }

const currentParagraphs = (m: MatterBodyV1, sectionIds: readonly string[] = SECTION_ORDER): Naming[] => {
  const drafted: Naming[] = []
  for (const sectionId of sectionIds as readonly SectionId[]) {
    const draft: SectionDraft | undefined = m.sections[sectionId]
    if (draft === undefined) continue
    const revision = revisionInForce(draft) ?? draft.revisions[draft.revisions.length - 1]
    if (revision === undefined) continue
    drafted.push({ sectionId, paragraphs: revision.paragraphs })
  }
  return drafted
}

/** The sections the check reads; any other section of a document is not compared. */
export const CONTRADICTION_SECTIONS: readonly string[] = SECTION_ORDER;

export const findContradictions: FindContradictionsFn = (m, template, newId) => {
  const drafted = currentParagraphs(m)
  const knownDates = chronologyDates(m)
  const knownParagraphs = new Set<string>()
  // Every section of the document counts here, also one the check does not compare: the verification of a counter
  // affidavit refers to paragraphs of its preliminary submissions and its para-wise reply.
  for (const section of currentParagraphs(m, Object.keys(m.sections))) {
    for (const paragraph of section.paragraphs) knownParagraphs.add(paragraph.id)
  }
  const labels = annexureLabels(m, template)
  // A hidden word is no party: the role check reads the parties the advocate registered, and the numbers it reads are
  // the numbers the mask map writes, because that map numbers the real parties first too (masking.ts).
  const parties = realParties(m.parties)
  const places = partyPlaces(parties)
  // A party whose role is not chosen yet holds only a placeholder role and is no party of it. Its name matcher and its
  // place within its role are read once for the whole check, not once for every paragraph.
  const activeParties = parties.filter((party) => party.roleChosen !== false)
  const active: ActiveParty[] = activeParties.map((party) => ({
    party,
    matchers: [party.name, ...party.aliases, party.signingFor ?? ''].map(occurrenceMatcher)
      .filter((matcher): matcher is RegExp => matcher !== null),
    tokenPlace: places.get(party.id) ?? 0,
  }))
  const placesOfRole = new Map<string, number>()
  for (const party of activeParties) placesOfRole.set(party.id, placeWithinRole(activeParties, party))
  const ownWords = ownRoleWordsFor(m)
  // The paper's own words come first: an own word that has the shape of a register word is read as this paper's
  // title uses it.
  const ownPhrases = new Set(ownWords.map(([phrase]) => phrase))
  const roleWords: RoleWord[] = [...ownWords, ...ROLE_WORDS
    .filter(([phrase]) => !ownPhrases.has(phrase.toLowerCase()))
    .map(([phrase, role]): RoleWord => [phrase, role, false])]
  const roleMatcher = ownWords.length === 0 ? ROLE_MATCHER : new RegExp(roleSource(roleWords, ROLE_EDGE_WITH_MARKS), 'giu')
  const generalApp = isGeneralApplicationDocType(m.docTypeId)

  const contradictions: Contradiction[] = []
  for (const { sectionId, paragraphs } of drafted) {
    for (const paragraph of paragraphs) {
      const add = (kind: Contradiction['kind'], message: string): void => {
        contradictions.push({
          id: newId(), kind, sectionIds: [sectionId], paragraphIds: [paragraph.id], message,
        })
      }

      const unsupported = datesIn(paragraph.text).find((date) =>
        !knownDates.full.has(date.iso) && !knownDates.monthDay.has(date.iso.slice(5)))
      if (unsupported !== undefined) {
        add('date_not_in_chronology', `This paragraph uses the date ${unsupported.text}, which the chronology does not list.`)
      }

      const claim = roleConflict(paragraph.text, active, placesOfRole, roleWords, roleMatcher, generalApp)
      if (claim !== null) {
        add('party_role_mismatch',
          `This paragraph describes a party as the ${ROLE_WORD_OF[claim.claimed]} but the register lists that party as the ${ROLE_WORD_OF[claim.registered]}.`)
      }

      const label = firstUnknownLabel(paragraph.text, labels)
      if (label !== null) {
        add('annexure_unknown', `This paragraph calls the document ${label}, which is not an annexure label under this template.`)
      }

      const ref = firstUnknownRef(paragraph.text, knownParagraphs)
      if (ref !== null) {
        add('para_ref_unknown', `This paragraph refers to paragraph ${ref}, which does not exist in the matter.`)
      }
    }
  }
  return contradictions
}
