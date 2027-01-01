// Piece N13. The notes an advocate reads before the download: what is odd, where it stands, and a link to the place.
//
// What this file is, in one paragraph. A paper can be complete enough for the download gate and still leave the reader
// with questions: a part the type of paper normally carries is empty, a reference says "the said order" while nothing
// in the paper dates an order, one date is written two ways, a date cannot be right against the filing date, the text
// speaks of petitioners while the register holds one, or a party has no address. The gate is right to let all of these
// through: none of them stops a file that is free today, and none of them changes a word of the text. They are notes,
// not checks, so they are gathered here and shown as one calm list beside the download.
//
// Two rules decide every note. First, a note is only given when the paper really leaves the question open: false
// alarms matter more than finding everything, so a reference counts as identified when ANY sentence of the printed
// text, the facts or the impugned order dates or numbers it. Second, a note the advocate leaves stays left until the
// text it was found in changes: the record holds the note's key and a fingerprint of the text, so an edit lapses it
// and a note with no edit never comes back.
//
// Nothing here is stored in the matter except the advocate's own "Leave it" record, which travels with the draft to
// the advocate's own Drive and nowhere else. Nothing here is sent to the relay or to a model, nothing here is printed,
// and a damaged record is dropped: it never blocks opening a draft and never blocks a download.
import { sha256Hex } from './hash'
import type { CourtTemplateV1 } from './courtFormat'
import type { ChronologyEntry, DocumentId, MatterBodyV1, Paragraph } from './matter'
import { revisionInForce } from './sections'
import { definitionFor, printsListOfDates, sectionHasText } from './buildDocument'
import { resolveSlots } from './doctypeRegistry'
import { AFFIDAVIT_OPENING_SECTIONS, asciiDigits, byRegisterOrder, chronologyDateText,
  chronologyPrints, printedChronology, printedRolesFor, printedTexts, sectionsOf } from './printedTexts'
import type { PrintedText } from './printedTexts'
import { deponentEntry, deponentOnRegister, deponentOnRegisterFor } from './filingChoices'
import { unplacedSigningCapacities } from './parts'
import { hasDraftText, hasVisibleText } from './visibleText'
import { paperChoicesOf } from './paperChoices'
import { PLACE_NAMES } from './placeNames'
import { MONTH_NAMES_HI } from './monthNames'
import { draftNumerals } from './draftLanguage'
import { realParties } from './hiddenWords'
import { hindiSideLabel } from './hindiPrint'
import { nameIsMissingFrom } from './noticePartyNames'
import { isIsoDate } from './drafts'
import { splitSentences } from './sentences'
import { withoutDateLead } from './dateLeadIn'
import { namesParty, PARTY_NAME_REASON, reasonsOf } from './staleReasons'
import { HINDI_ERA } from './hindiEra'
import { docAnswerOf, docQuestionScreenLabel } from './docAnswers'
import type { DocQuestion } from './doctype'

import { verificationRefIdsFor } from './buildDocument'
import { paragraphLabels } from './paragraphLabels'
import { isNewPaperLayout } from './paperLayout'
import { noticeBodyTypedOpening, noticeOpeningFound, noticeOpeningPrintsTo, noticeOpeningWanted } from './noticeParties'

// ---- what a note is -----------------------------------------------------------------------------------------------

export type NoteKind =
  | 'part_missing'          // a part this kind of paper normally carries, empty or absent here
  | 'reference_undefined'   // "the said order", "the notice" ... with no date and no number anywhere
  | 'date_two_forms'        // one date written two ways in one paper
  | 'date_order'            // a date that cannot be right against the filing date or another date
  | 'party_count'           // one petitioner but "petitioners", or the other way round
  | 'party_address'         // a printed party with no address in the register
  | 'deponent_particulars'  // the opening line prints a blank for the deponent's age, parentage or address
  | 'capacity_unplaced'       // more than one deponent-role party signs in a capacity
  | 'typed_answer_unprinted'  // a typed answer to a document-type question appears nowhere in the paper
  | 'party_unnamed'         // a notice whose text holds no word of a party's name, which it prints nowhere else
  | 'blank_left'            // "[date]", "______": a place left to fill in a drafted paragraph
  | 'section_stale'         // a drafted section marked out of date, which the download gate lets through
  | 'section_party'         // a drafted section that still names a party as the register no longer does

  | 'verification_reference' // a link to a verification paragraph, which now prints as one unnumbered clause
  | 'notice_opening_printed' // a new-draft notice body holds an opening line the app prints itself at the head

/** A place no section can be edited at, and the tab it opens: the register, the impugned order and the list of dates. */
export const PARTY_REGISTER_PLACE = 'party_register'
export const IMPUGNED_ORDER_PLACE = 'impugned_order'

export interface DownloadNote {
  /** Stable across runs and independent of the text: the same oddity in the same place keeps its key. */
  key: string
  kind: NoteKind
  /** The place as the checks name it: a fixed phrase and a number, never a value of the matter. */
  place: string
  /** The section the place prints in, or one of the two places above. The screen links the note by it. */
  sectionId: string
  /** The paragraph, row or party the place names, or null where the place is a whole part. */
  itemId: string | null
  /** A fixed word the screen turns into its own sentence: never matter text. */
  detail: string
  /** A short hash of the text the note was found in: the note lapses when that text changes. */
  fingerprint: string
  /** The document of the draft the note belongs to. */
  document: DocumentId
}

export interface NotesBeforeDownloadInput {
  matter: MatterBodyV1
  document: DocumentId
  template: CourtTemplateV1 | null
  /** The records read from the draft (readLeftNotes): a note whose key and fingerprint are both held is not given. */
  left?: readonly string[]
  /** Sections the case register holds the download for (registerBlocks redraft): the gate names them already. */
  registerStops?: readonly string[]
}

// ---- dates as a paper writes them ---------------------------------------------------------------------------------
// One reader for the whole file. It reads FULL dates only, a day, a month and a four-digit year: a date without a
// year says too little to be compared with another, and reading it anyway is how a check starts guessing. The same
// reader answers the two questions this file asks: which dates a text holds, and in which shape it wrote them.

export type DateForm = 'iso' | 'numbers' | 'names'

interface WrittenDate { start: number; end: number; text: string; date: string; form: DateForm }

const MONTH_NUMBER: Readonly<Record<string, number>> = {
  january: 1, jan: 1, february: 2, feb: 2, march: 3, mar: 3, april: 4, apr: 4, may: 5, june: 6, jun: 6,
  july: 7, jul: 7, august: 8, aug: 8, september: 9, sept: 9, sep: 9, october: 10, oct: 10,
  november: 11, nov: 11, december: 12, dec: 12,
}
// The Hindi months, in the usual spellings, folded the same way as the text before they are matched (see fold). One
// shared list with every other reader of a written date (monthNames.ts).

// One spelling for every keyboard and both scripts: letters decomposed, the nukta and the joiners dropped, and
// Devanagari digits read as the digits of the same value. Only the reading uses this copy; no text is ever rewritten.
const DEVA_DIGIT = /[\u0966-\u096F]/g
/** The reading copy of a text; exported so a test can check the folded form itself. */
export const fold = (text: string): string => text.normalize('NFD')
  .replace(/\u200C/g, '').replace(/\u200D/g, '').replace(/\u093C/g, '')
  .replace(DEVA_DIGIT, (digit) => String.fromCharCode(0x30 + digit.charCodeAt(0) - 0x0966))
const HINDI_MONTHS: readonly (readonly [string, number])[] = MONTH_NAMES_HI.flatMap((names, at) =>
  names.map((name): readonly [string, number] => [name, at + 1]))

const MONTH_WORDS: string = [
  ...Object.keys(MONTH_NUMBER), ...HINDI_MONTHS.map(([name]) => fold(name)),
].sort((a, b) => b.length - a.length).join('|')
const MONTH_OF: ReadonlyMap<string, number> = new Map([
  ...Object.entries(MONTH_NUMBER),
  ...HINDI_MONTHS.map(([name, number]) => [fold(name), number] as const),
])

const DAYS_IN_MONTH: readonly number[] = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
const isLeap = (year: number): boolean => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
const lastDay = (month: number, year: number): number =>
  month === 2 && isLeap(year) ? 29 : (DAYS_IN_MONTH[month - 1] ?? 0)

// A calendar date as the draft stores it, or null: a day the month does not hold is no date at all.
const isoOf = (year: number, month: number, day: number): string | null => {
  if (!(year >= 1000 && year <= 9999) || !(month >= 1 && month <= 12)) return null
  if (!(day >= 1) || day > lastDay(month, year)) return null
  return `${String(year)}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

// A letter or a digit on either side of a match means the match stands inside a word: the classes are the Unicode
// ones, because a Devanagari letter has no word edge for \b to find.
const EDGE_BEFORE = '(?<![\\p{L}\\p{N}])'
const EDGE_AFTER = '(?![\\p{L}\\p{N}])'

const SOURCES: readonly { pattern: RegExp; form: DateForm; read: (m: RegExpExecArray) => string | null }[] = [
  // 2021-04-12, the year first.
  { pattern: new RegExp(`${EDGE_BEFORE}(\\d{4})-(\\d{1,2})-(\\d{1,2})${EDGE_AFTER}`, 'gu'), form: 'iso',
    read: (m) => isoOf(Number(m[1]), Number(m[2]), Number(m[3])) },
  // 12.04.2021, 12/04/2021, 12-04-2021, the day first; the month first where the day first is no date (04/12/2021 is
  // not read twice: the first reading that makes a date wins, exactly as a reader of Indian papers reads it).
  { pattern: new RegExp(`${EDGE_BEFORE}(\\d{1,2})[./-](\\d{1,2})[./-](\\d{4})${EDGE_AFTER}`, 'gu'), form: 'numbers',
    read: (m) => isoOf(Number(m[3]), Number(m[2]), Number(m[1])) ?? isoOf(Number(m[3]), Number(m[1]), Number(m[2])) },
  // 12 April 2021, 12th April, 2021, 12th day of April 2021, 12 अप्रैल 2021, and the same with a Hindi era word
  // (hindiEra.ts: सन्, सन, ई., ईस्वी, ईसवी) between the month and the year: १२ अप्रैल सन् २०२१.
  { pattern: new RegExp(`${EDGE_BEFORE}(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:day\\s+of\\s+|of\\s+)?(${MONTH_WORDS})\\.?(?:[\\s,]+${HINDI_ERA})?[\\s,]+(\\d{4})${EDGE_AFTER}`, 'giu'),
    form: 'names',
    read: (m) => isoOf(Number(m[3]), MONTH_OF.get(fold(m[2] ?? '').toLowerCase()) ?? 0, Number(m[1])) },
  // April 12, 2021 / April 12 2021 / April, 2021 is no full date and is left alone.
  { pattern: new RegExp(`${EDGE_BEFORE}(${MONTH_WORDS})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:[\\s,]+${HINDI_ERA})?[\\s,]+(\\d{4})${EDGE_AFTER}`, 'giu'),
    form: 'names',
    read: (m) => isoOf(Number(m[3]), MONTH_OF.get(fold(m[1] ?? '').toLowerCase()) ?? 0, Number(m[2])) },
]

/** Every full date a text holds, in the order it stands in the text, longest written form first and never twice. */
const writtenDates = (text: string): WrittenDate[] => {
  // Every form of a date this file reads holds a digit; a text with none holds no date, and folding it is wasted.
  if (!/[0-9\u0966-\u096F]/u.test(text)) return []
  const folded = fold(text)
  const found: WrittenDate[] = []
  for (const source of SOURCES) {
    for (const match of folded.matchAll(source.pattern)) {
      const date = source.read(match)
      if (date === null) continue
      const start = match.index
      const end = start + match[0].length
      found.push({ start, end, text: match[0], date, form: source.form })
    }
  }
  // A span already read by a longer written form is never read again: '12 April 2021' is one date, not a day and a
  // year. The sort is by where the span starts and then by length, so the reading is deterministic.
  found.sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start))
  const out: WrittenDate[] = []
  let covered = -1
  for (const span of found) {
    if (span.start < covered) continue
    covered = span.end
    out.push(span)
  }
  return out
}

/**
 * A date a person typed, read as the paper writes it: the whole field, and only a whole field, gives a date. A field
 * that holds anything else gives null, so a check that needs the filing date stays quiet instead of guessing it.
 */
// What may stand round one clear full date in a date box without changing it: "dt." or "dated" before it (read by
// withoutDateLead), one stop after it, and the hyphens of 12-Mar-2020.
const DATE_STOP = /\s*[.,;।]$/u
const HYPHENED = /^(\d{1,2}(?:st|nd|rd|th)?)-(\p{L}[\p{L}\p{M}]*\.?)-(\d{4})$/u

export const readWrittenDate = (text: string): string | null => {
  if (typeof text !== 'string') return null
  const folded = withoutDateLead(fold(text)).replace(DATE_STOP, '').replace(HYPHENED, '$1 $2 $3')
  if (folded === '') return null
  const dates = writtenDates(folded)
  if (dates.length !== 1) return null
  const only = dates[0]
  if (only === undefined || only.start !== 0 || only.end !== folded.length) return null
  return only.date
}

/** The dates of one text as the calendar values they name, never twice for one value, in text order. */
const datesOf = (text: string): string[] => {
  const out: string[] = []
  for (const span of writtenDates(text)) if (!out.includes(span.date)) out.push(span.date)
  return out
}

// ---- words this file reads -----------------------------------------------------------------------------------------
// Families of reference: the words a paper uses for a thing it should be able to point to. The family of a phrase and
// the family of an identifying sentence are the same table, so a reference and its identification can never disagree.
type ReferenceWhat = 'order' | 'notice' | 'judgment' | 'application' | 'report' | 'letter' | 'agreement'

// "कोई आदेश", "अथवा अन्य निर्देश या आदेश", "उचित आदेश": no one order or notice is meant, so there is none to date. "ऐसा आदेश"
// and "उक्त अन्य आदेश" point at one. Hindi has no "the", so the bare word is a reference everywhere else.
const NOT_ONE_MEANT = String.raw`(?:(?:कोई(?:\s{1,5}भी)?|या|अथवा|एवं)\s{1,5}अन्य|कोई(?:\s{1,5}भी)?|(?<!\p{M}|\p{L})(?:उचित|समुचित))(?:\s{1,5}(?:उचित|समुचित|उपयुक्त))?\s{1,5}(?:निर्देश\s{0,5}(?:या|अथवा|एवं|व|\/)\s{0,5})?`
// "ऐसा आदेश पारित करे", "तथा अन्य आदेश प्रदान किया जाए": the order asked for, in a prayer.
const ASKED_FOR = String.raw`(?<=(?:ऐसा|ऐसे|अन्य)\s{1,5})(?:आदेश|नोटिस)\s{1,5}(?:पारित|जारी|प्रदान)\s{1,5}(?:करें?|करने\s{1,5}की\s{1,5}कृपा|कि(?:या|ए|ये)\s{1,5}जा(?:एं|एँ|ए|यें|ये|वें|वे))(?!\p{L}|\p{M})`
// A thing said not to exist needs no date: "without notice", "no notice", "बिना नोटिस", "नोटिस के बिना",
// "बिना किसी करार / आदेश" name no notice or order to identify.
const NOT_GIVEN_BEFORE = String.raw`(?:\bno\s{1,5}|\bwithout\s{1,5}(?:any\s{1,5})?|(?:बिना|बगैर)\s{1,5}(?:किसी\s{1,5})?(?:(?:पूर्व|पहले|पिछले|पहला)\s{1,5})?(?:[\p{L}\p{M}]{1,20}\s{0,5}(?:[/,]\s{0,5}|(?:या|अथवा|एवं|और|व)\s{1,5})){0,2})`
const NOT_GIVEN_AFTER = String.raw`(?:\s{0,5}(?:के\s{1,5})?(?:बिना|बगैर|अभाव)(?![\p{L}\p{M}]))`
// Hindi has no "the": a bare नोटिस or निर्णय is an ordinary word ("वाद के निर्णय तक", "नोटिस देने का समय नहीं").
// Only a word that points to a certain one makes it a reference: "उक्त नोटिस", "दिनांकित नोटिस", "उपर्युक्त निर्णय".
const POINTED_HI = String.raw`(?:प्रश्नगत|उक्त|पूर्वोक्त|वर्णित|उपर्युक्त|उपरोक्त|दिनांकित|उत्तराधीन|भेजा\s{1,5}गया|भेजे\s{1,5}गए|आपके|आपका|आपकी|पहला|पहले(?:\s{1,5}(?:भी|ही|में))?|पिछले|पूर्व(?:\s{1,5}में)?|इस|यह|प्रस्तुत|ऐसा|ऐसे|ऐसी)`
const FAMILIES: readonly { what: ReferenceWhat; word: RegExp; phrase: RegExp }[] = [
  { what: 'order', word: /\borders?\b|आदेश/iu,
    phrase: new RegExp(String.raw`(?<!${NOT_GIVEN_BEFORE})\b(?:impugned|said|aforesaid|aforementioned|the)\s+orders?\b|(?:प्रश्नगत|उक्त|पूर्वोक्त|वर्णित)\s+आदेश|(?<!${NOT_GIVEN_BEFORE})(?<!${NOT_ONE_MEANT})(?!${ASKED_FOR})आदेश(?!${NOT_GIVEN_AFTER})`, 'iu') },
  { what: 'notice', word: /\bnotices?\b|नोटिस|सूचना/iu,
    phrase: new RegExp(String.raw`(?<!${NOT_GIVEN_BEFORE})\b(?:impugned|said|aforesaid|aforementioned|the)\s+notices?\b|(?<!${NOT_GIVEN_BEFORE})(?<!${NOT_ONE_MEANT})(?!${ASKED_FOR})(?:${POINTED_HI})\s{1,5}(?:(?:विधिक|कानूनी)\s{1,5})?नोटिस(?!${NOT_GIVEN_AFTER})|(?<!${NOT_GIVEN_BEFORE})(?:प्रश्नगत|उक्त|पूर्वोक्त)\s{1,5}(?:(?:विधिक|कानूनी)\s{1,5})?सूचना(?!${NOT_GIVEN_AFTER})`, 'iu') },
  { what: 'judgment', word: /\bjudg?ments?\b|निर्णय|फैसला/iu,
    phrase: new RegExp(String.raw`(?<!${NOT_GIVEN_BEFORE})\b(?:impugned|said|aforesaid|aforementioned|the)\s+judg?ments?\b|(?<!${NOT_GIVEN_BEFORE})(?:${POINTED_HI})\s{1,5}(?:निर्णय|फैसला)(?!${NOT_GIVEN_AFTER})`, 'iu') },
  { what: 'application', word: /\bapplications?\b|आवेदन|प्रार्थनापत्र/iu,
    phrase: new RegExp(String.raw`(?<!${NOT_GIVEN_BEFORE})\b(?:impugned|said|aforesaid|aforementioned|the)\s+applications?\b|(?:प्रश्नगत|उक्त)\s+(?:आवेदन|प्रार्थनापत्र)`, 'iu') },
  { what: 'report', word: /\breports?\b|रिपोर्ट/iu,
    phrase: new RegExp(String.raw`(?<!${NOT_GIVEN_BEFORE})\b(?:said|aforesaid|aforementioned|the)\s+reports?\b|(?:उक्त)\s+रिपोर्ट`, 'iu') },
  { what: 'letter', word: /\bletters?\b|(?<![\p{L}\p{M}])पत्र/iu,
    phrase: new RegExp(String.raw`(?<!${NOT_GIVEN_BEFORE})\b(?:said|aforesaid|aforementioned|the)\s+letters?\b|(?:उक्त)\s+पत्र`, 'iu') },
  { what: 'agreement', word: /\bagreements?\b|करार|अनुबंध|समझौता/iu,
    phrase: new RegExp(String.raw`(?<!${NOT_GIVEN_BEFORE})\b(?:impugned|said|aforesaid|aforementioned|the)\s+agreements?\b|(?:प्रश्नगत|उक्त)\s+(?:करार|अनुबंध|समझौता)`, 'iu') },
]

// The words that name a decision in one of its three names, with their Hindi: a date beside any of them dates the
// decision the paper speaks of. "in order to", "in order that", "in order for", "law and order" and "public order"
// name no decision.
const DECISION_WORD = /\borders?\b|\bjudg?ments?\b|\bdecrees?\b|आदेश|निर्णय|फैसला|फ़ैसला|डिक्री|डिग्री/iu
const NO_DECISION_ORDER = /\bin[-\s]+order[-\s]+(?:to|that|for)\b|\blaw[-\s]*(?:and|&)[-\s]*order\b|\bpublic[-\s]+order\b/giu
const namesDecision = (sentence: string): boolean => DECISION_WORD.test(sentence.replace(NO_DECISION_ORDER, ' '))

// On a paper that is itself a notice, "the notice" and a bare "नोटिस" ("इस नोटिस", "नोटिस की प्रति") are this paper.
// Another notice is meant only where a word points away from it, or where the paper answers one.
const ANOTHER_NOTICE = new RegExp([
  String.raw`\b(?:impugned|said|aforesaid|aforementioned|(?:the|your)\s+(?:previous|earlier|first))\s+(?:legal\s+)?notices?\b`,
  String.raw`\b(?:reply|response)\s+to\s+(?:the|your)\s+(?:legal\s+)?notices?\b`,
  String.raw`\bthe\s+(?:legal\s+)?notices?\s+(?:under\s+reply|referred\s+to|(?:sent|issued|received)\s+by|of\s+your\s+client)\b`,
  // "बिना पूर्व सूचना" and "वाद से पूर्व नोटिस" speak of no notice that was given.
  '(?<!(?:से|बिना|किसी)\\s+)(?:पूर्व|पहले|पहला|पिछले|पिछला)(?:\\s+(?:भी|ही|में))?\\s+(?:(?:विधिक|कानूनी)\\s+)?नोटिस',
  '(?:प्रश्नगत|उक्त|पूर्वोक्त|उपरोक्त|उपर्युक्त|उत्तराधीन|भेजा\\s+गया|भेजे\\s+गए)\\s+(?:(?:विधिक|कानूनी)\\s+)?(?:नोटिस|सूचना)',
  '(?:आपके|आपका|आपकी)\\s+(?:(?:विधिक|कानूनी)\\s+)?नोटिस',
].join('|'), 'iu')

// A sentence of a paper, cut at the same stops as every other reading of a sentence in the core (sentences.ts).
const sentencesOf = (text: string): string[] => splitSentences(asciiDigits(text))

// A number that points to a thing: any digit at all. The reading is generous on purpose: a paragraph that numbers
// anything is not the paragraph this note is about.
const ANY_DIGIT = /\d/u

// True when a text dates or numbers a thing of this family anywhere in one of its sentences: 'the order dated 12
// April 2021', 'notice No. 42', 'आदेश दिनांक 12 अप्रैल 2021'.
const identifies = (texts: readonly string[], what: ReferenceWhat): boolean => {
  const family = FAMILIES.find((one) => one.what === what)
  if (family === undefined) return false
  return texts.some((text) => sentencesOf(text).some((sentence) =>
    family.word.test(sentence) && (ANY_DIGIT.test(asciiDigits(sentence)) || datesOf(sentence).length > 0)))
}

// The words a party count is spoken in: one family for each side the document prints. The English plural and its
// Hindi forms; the English singular never matches 'petitioners', because a word edge cannot fall before the s.
type SideRole = 'petitioner' | 'respondent' | 'proforma_respondent'
interface SideWords {
  role: SideRole
  singularDetail: string
  pluralDetail: string
  singular: RegExp
  plural: RegExp
  hindiSingular: RegExp
  hindiPlural: RegExp
}
// A vowel sign goes on with the word: 'आवेदक' is no word of its own inside 'आवेदकों'.
const REGEX_EDGE = '[\\p{L}\\p{M}\\p{N}]'
const escapeWord = (word: string): string => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const pluralLabel = (label: string): string => {
  const match = /^(.*?)([A-Za-z]+)$/.exec(label)
  if (match === null) return label
  const head = match[1] ?? ''
  const word = match[2] ?? ''
  if (/[^aeiouAEIOU]y$/.test(word)) return `${head}${word.slice(0, -1)}ies`
  if (/(?:s|x|z|ch|sh)$/i.test(word)) return `${head}${word}es`
  return `${head}${word}s`
}
const detailSlug = (label: string): string =>
  label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
// A Hindi side word's plural forms: गण, and the direct/oblique plural the word takes by its ending.
const HINDI_PLURAL_EXTRA: Readonly<Record<string, readonly string[]>> = {
  'याचिकाकर्ता': ['याचिकाकर्तागण', 'याचिकाकर्ताओं', 'याचिकाकर्ताएँ', 'याचीगण', 'याचियों'],
}
const hindiPlurals = (word: string): string[] => {
  const forms = new Set<string>(HINDI_PLURAL_EXTRA[word] ?? [])
  forms.add(`${word}गण`)
  if (word.endsWith('ा')) {
    const stem = word.slice(0, -1)
    forms.add(`${stem}ाओं`)
    forms.add(`${stem}ाएँ`)
  } else if (word.endsWith('ी')) {
    forms.add(`${word.slice(0, -1)}ियों`)
  } else {
    forms.add(`${word}ों`)
  }
  return [...forms]
}
const sideWordsOf = (role: SideRole, label: string): SideWords => {
  const english = label.trim()
  const englishPlural = pluralLabel(english)
  const hindiOwn: Readonly<Record<string, string>> = {
    sender: 'प्रेषक', addressee: 'प्राप्तकर्ता', plaintiff: 'वादी', defendant: 'प्रतिवादी',
  }
  const hindi = hindiOwn[english.toLowerCase()] ?? hindiSideLabel(role, english)
  const proforma = /^respondent$/i.test(english) ? '(?<!\\bproforma\\s)(?<!औपचारिक\\s)(?<!प्रपत्र\\s)' : ''
  const wordEdges = (source: string, flags: string): RegExp =>
    new RegExp(`(?<!${REGEX_EDGE})${source}(?!${REGEX_EDGE})`, flags)
  const pluralWords = [englishPlural, ...hindiPlurals(hindi)]
  const plural = new RegExp(`(?<!${REGEX_EDGE})${proforma}(?:${pluralWords.map(escapeWord).join('|')})(?!${REGEX_EDGE})`, 'giu')
  return {
    role,
    singularDetail: detailSlug(english),
    pluralDetail: detailSlug(englishPlural),
    singular: wordEdges(`${proforma}${escapeWord(english)}`, 'giu'),
    plural,
    hindiSingular: wordEdges(`${proforma}${escapeWord(hindi)}`, 'gu'),
    hindiPlural: plural,
  }
}
const sidesOf = (document: DocumentId): SideWords[] => {
  const definition = definitionFor(document)
  const declared = definition?.parties ?? [
    { role: 'petitioner' as const, label: 'Petitioner' }, { role: 'respondent' as const, label: 'Respondent' },
  ]
  const out: SideWords[] = []
  const seen = new Set<string>()
  for (const side of declared) {
    if (side.role !== 'petitioner' && side.role !== 'respondent' && side.role !== 'proforma_respondent') continue
    if (seen.has(side.role)) continue
    seen.add(side.role)
    out.push(sideWordsOf(side.role, side.label))
  }
  return out
}
// A numbered party is a single person named out of the side: 'the petitioner No. 2' is no fault at all.
const PETITIONER_NUMBERED = /^\s*\.?\s*(?:nos?\.?|no\.?|\d)|^[-\u2013](?:nos?\.?\s*)?\d/iu
// "the first petitioner", "each petitioner", "प्रत्येक याचिकाकर्ता": one of the side is meant, and the word before says so.
// "पहले", "एक", "at first" and "one" are left out: they also mean "earlier" and "a".
const ONE_OF_SIDE = /(?<![\p{L}\p{M}\p{N}])(?:the\s+(?:said\s+)?(?:first|second|third|fourth|fifth|\d{1,2}(?:st|nd|rd|th))|each|every|either|neither|other|another|प्रथम|पहला|पहली|द्वितीय|दूसरा|दूसरी|दूसरे|तृतीय|तीसरा|तीसरी|तीसरे|प्रत्येक|हर|अन्य)\s+$/iu
const HINDI_NUMBERED = /^\s*(?:सं\.?|संख्या|क्रमांक|\d)/u

const speaksOfPlural = (text: string, side: SideWords): boolean => {
  side.plural.lastIndex = 0
  return side.plural.test(text)
}

// True when the singular is used of the whole side somewhere in the text: 'the petitioner', but not 'the petitioner No. 2'.
const speaksOfOne = (text: string, side: SideWords): boolean => {
  for (const matcher of [side.singular, side.hindiSingular]) {
    matcher.lastIndex = 0
    for (const match of text.matchAll(matcher)) {
      const rest = text.slice((match.index ?? 0) + match[0].length)
      const numbered = matcher === side.singular ? PETITIONER_NUMBERED : HINDI_NUMBERED
      if (!numbered.test(rest) && !ONE_OF_SIDE.test(text.slice(0, match.index ?? 0))) return true
    }
  }
  return false
}

// A sentence that says a licence, a lease or a stay is still running, and the words that make the claim.
const STILL_VALID = /\b(?:is|are|remains?|shall\s+remain|continues?\s+to\s+be|subsists?)\b[^.!?\u0964]{0,40}\b(?:valid|in\s+force|effective|subsisting)\b/u
// A Hindi sentence says a thing is still valid only when a date stands directly before तक and वैध/प्रभावी is present
// tense: 'दिनांक 12.03.2026 तक वैध है' counts; 'सुनवाई तक प्रभावी रहेगी' and 'वैध था' do not.
const HINDI_TILL_DATE = /(?<![\p{L}\p{N}])\d[\d./-]*\s*तक(?![\p{L}\p{N}])/u
const HINDI_STILL_VALID = /(?<![\p{L}\p{N}\p{M}])(?:वैध|प्रभावी)(?![\p{L}\p{N}])\s+(?:हैं|है)(?![\p{L}\p{N}\p{M}])(?!\s+या\s+नहीं)/u
const VALID_TILL = /\b(?:till|until|upto|up\s+to|expires?|expiry)\b|(?<![\p{L}\p{N}])तक(?![\p{L}\p{N}])/u
const VALID_THING = /\b(?:licen[cs]e|lease|stay|permit|registration|approval|sanction|order)\b|लाइसेंस|अनुज्ञा|पट्टा|स्थगन|रोक|वैधता/u
// A date being fixed for later is not a hearing that already happened: 'the matter is listed on 12.03.2027'.
const FOR_LATER = /\b(?:next|listed|posted|fixed|shall|will|is\s+to\s+be|would\s+be)\b|अगल[ीे]|तारीख|नियत|होगी|होगा/u
const A_PROCEEDING = /\b(?:hearing|hearings|orders?|judg?ments?|arguments?)\b|सुनवाई|आदेश|निर्णय|बहस/iu

// ---- the notes -----------------------------------------------------------------------------------------------
const shortHash = (text: string): string => sha256Hex(text).slice(0, 16)

interface Draft {
  key: string; kind: NoteKind; place: string; sectionId: string; itemId: string | null; detail: string;
  fingerprint: string; document: DocumentId
}

const noteOf = (document: DocumentId, kind: NoteKind, place: string, sectionId: string, itemId: string | null,
  detail: string, text: string): Draft => ({
  key: [kind, sectionId, itemId ?? '-', detail].join('|'),
  kind, place, sectionId, itemId, detail, fingerprint: shortHash(text), document,
})

// The paragraphs of the facts, whichever document is being read: a reference in the grounds is defined by the facts
// of the same draft, and the facts are one section of the petition the stay belongs to.
const factsTexts = (m: MatterBodyV1): string[] => {
  const revision = revisionInForce(m.sections?.facts)
  return revision === null ? [] : revision.paragraphs.map((paragraph) => paragraph.text).filter((text) => text.trim() !== '')
}

const impugnedTexts = (m: MatterBodyV1): string[] => {
  const order = m.impugnedOrder
  if (order === null || order === undefined) return []
  return [order.text, order.reference, order.authority, order.date ?? ''].filter((one) => typeof one === 'string' && one.trim() !== '')
}

// One entry for every place the file prints, in document order: the same paragraph is printed once even where the
// template prints two columns of one row.
interface Place { place: string; section: string; sectionId: string; itemId: string; texts: string[] }

const placesOf = (printed: readonly PrintedText[]): Place[] => {
  const out: Place[] = []
  const at = new Map<string, Place>()
  for (const one of printed) {
    // A heading is a title of the paper, not a sentence of it: "Subject of the notice" refers to nothing.
    if (one.section === 'Headings') continue
    const id = `${one.sectionId}\u001f${one.itemId}`
    const held = at.get(id)
    if (held !== undefined) {
      held.texts.push(one.text)
      continue
    }
    const place = { place: one.place, section: one.section, sectionId: one.sectionId, itemId: one.itemId, texts: [one.text] }
    at.set(id, place)
    out.push(place)
  }
  return out
}

/** The parts this kind of paper normally carries that the file leaves empty, and that the download gate stays silent
 *  about: the gate already names every required section, so naming those again would be one warning twice. */
const partNotes = (m: MatterBodyV1, document: DocumentId, template: CourtTemplateV1 | null): Draft[] => {
  const definition = definitionFor(document)
  if (definition === null) return []
  const out: Draft[] = []
  const drafted = new Set(definition.layout.flatMap((slot) =>
    slot.kind === 'model' ? [slot.section] : slot.kind === 'part' && slot.sectionId !== null ? [slot.sectionId] : []))
  for (const section of definition.sections) {
    // A required section is the gate's own item; a code section is built from the matter and never drafted.
    if (section.required || section.source !== 'model' || section.printOnlyWithText === true || !drafted.has(section.key)) continue
    if (sectionHasText(m, section.key)) continue
    out.push(noteOf(document, 'part_missing', section.title, section.key, null, section.key, ''))
  }
  // The list of dates is not a section the advocate drafts: it prints the rows of the chronology, and with no row it is
  // dropped from the file without a word. Only a file that really carries it is asked.
  if (printsListOfDates(definition, template) && printedChronology(m).length === 0) {
    const listed = definition.sections.find((section) => section.key === 'list_of_dates')
    out.push(noteOf(document, 'part_missing', listed?.title ?? 'List of dates', 'list_of_dates', null, 'list_of_dates', ''))
  }
  return out
}

const referenceNotes = (m: MatterBodyV1, document: DocumentId,
  printed: readonly PrintedText[]): Draft[] => {
  const places = placesOf(printed)
  // A row of the list of dates is read as one sentence of its own: its date and its event together name the order it
  // speaks of. The facts and the impugned order are read as well, because a reference in the grounds is defined there.
  // The date of a row is the one the file prints (chronologyDateText): a row dated only in the calendar dates its
  // order here too, so the note checker reads the same date the list of dates prints.
  const style = paperChoicesOf(m).dateStyle
  const rows = printedChronology(m).map((entry) => `${chronologyDateText(entry, style, m.draftLanguage ?? 'en', draftNumerals(m))} ${entry.event ?? ''}`)
  const corpus = [...places.flatMap((place) => place.texts), ...rows, ...factsTexts(m), ...impugnedTexts(m)]
  const known = new Map<ReferenceWhat, boolean>()
  const familyOf = definitionFor(document)?.family
  const isNotice = familyOf === 'notice'
  // A paper that speaks of itself needs no note: an application says "the application" of itself (and an affidavit,
  // petition, appeal, plaint or reply its own word, which is no reference family in this file). On an application
  // paper "the said application" is silent only where the sentence does not point to another application: allowed by,
  // rejected by, dated or filed earlier name a different one.
  const anotherApplication = new RegExp([
    String.raw`\b(?:allowed|rejected|dismissed|refused)\s+by\b`,
    String.raw`\b(?:was|were|is|are|been|got|has\s+been|have\s+been|had\s+been)\s+(?:allowed|rejected|dismissed)\b`,
    String.raw`\bdated\b`,
    String.raw`\b(?:filed|moved)\s+earlier\b`,
    String.raw`\bearlier\s+filed\b`,
    String.raw`द्वारा\s+(?:अनुमत|अस्वीकृत|खारिज|नामंजूर)`,
    'दिनांकित',
    String.raw`(?:पहले|पूर्व\s+में)\s+(?:दाखिल|आवेदित)`,
  ].join('|'), 'iu')
  const speaksOfItself = (what: ReferenceWhat, text: string): boolean =>
    familyOf === 'application' && what === 'application' && !anotherApplication.test(text)
  // A date standing anywhere in the paper beside the words order, judgment or decree (or their Hindi) dates the
  // decision: judgment, decree and order of one decision are one thing. So the note about an undated order or
  // judgment is given only when no such dated sentence stands anywhere in the paper. The date answered for the
  // impugned order counts as that date too.
  const impugnedDated = typeof m.impugnedOrder?.date === 'string' && isIsoDate(m.impugnedOrder.date.trim())
  const decisionDated = impugnedDated || corpus.some((text) => sentencesOf(text).some((sentence) =>
    namesDecision(sentence) && datesOf(sentence).length > 0))
  const out: Draft[] = []
  for (const place of places) {
    // A section heading is the app's own fixed wording, not a reference the advocate wrote: "Subject of the notice"
    // is no dangling reference to a notice.
    if (place.section === 'Headings') continue
    for (const text of place.texts) {
      const plain = asciiDigits(text)
      const numbered = ANY_DIGIT.test(plain) || datesOf(text).length > 0
      // A paragraph that dates or numbers anything is not a paragraph with a dangling reference.
      if (numbered) continue
      for (const family of FAMILIES) {
        if (speaksOfItself(family.what, plain)) continue
        if (!family.phrase.test(plain) || (isNotice && family.what === 'notice' && !ANOTHER_NOTICE.test(plain))) continue
        let identified = known.get(family.what)
        if (identified === undefined) {
          identified = identifies(corpus, family.what)
            || (decisionDated && (family.what === 'order' || family.what === 'judgment'))
          known.set(family.what, identified)
        }
        if (identified) continue
        out.push(noteOf(document, 'reference_undefined', place.place, place.sectionId, place.itemId, family.what, text))
      }
    }
  }
  return out
}

const dateFormNotes = (document: DocumentId, printed: readonly PrintedText[]): Draft[] => {
  const seen = new Map<string, { form: DateForm; place: string }>()
  const out: Draft[] = []
  for (const one of printed) {
    for (const span of writtenDates(one.text)) {
      const held = seen.get(span.date)
      if (held === undefined) {
        seen.set(span.date, { form: span.form, place: one.place })
        continue
      }
      if (held.form === span.form) continue
      out.push(noteOf(document, 'date_two_forms', one.place, one.sectionId, one.itemId,
        `${held.form}|${span.form}`, one.text))
    }
  }
  return out
}

// The date a row of the list of dates names: the written date the file prints when that box is filled, else the
// stored calendar date, exactly as chronologyDateText chooses the printed one.
const rowDate = (entry: ChronologyEntry): string | null => {
  const written = typeof entry.dateText === 'string' && entry.dateText.trim() !== ''
    ? readWrittenDate(entry.dateText) : null
  if (written !== null) return written
  if (typeof entry.date === 'string' && isIsoDate(entry.date)) return entry.date
  return null
}

/**
 * The list with one row, noted as earlier than a row above it, moved up to where its date belongs: before the first
 * printed row of a later date, so after any row of the same day. No other row moves and no word changes. The same list
 * comes back where there is nothing to do: the row is gone, has no date that can be read, or already stands there.
 */
export const moveRowToItsPlace = (rows: MatterBodyV1['chronology'], id: string): MatterBodyV1['chronology'] => {
  const from = rows.findIndex((entry) => entry.id === id)
  const row = rows[from]
  const date = row === undefined ? null : rowDate(row)
  if (row === undefined || date === null) return rows
  const to = rows.findIndex((entry, at) => at < from && chronologyPrints(entry) && (rowDate(entry) ?? '') > date)
  if (to < 0) return rows
  return [...rows.slice(0, to), row, ...rows.slice(to, from), ...rows.slice(from + 1)]
}

const chronologyText = (entry: ChronologyEntry): string => `${entry.dateText ?? ''}\u001f${entry.event ?? ''}`

const dateOrderNotes = (m: MatterBodyV1, document: DocumentId, template: CourtTemplateV1 | null,
  printed: readonly PrintedText[]): Draft[] => {
  const out: Draft[] = []
  const typed = m.caseDetails?.date
  const filing = typeof typed === 'string' ? readWrittenDate(typed) : null
  const rows = printsListOfDates(definitionFor(document), template) ? printedChronology(m) : []
  let latest: string | null = null
  rows.forEach((entry, at) => {
    const place = `List of dates, row ${String(at + 1)}`
    // The file prints the written words, so a row whose words name another day than the calendar date prints a day the
    // advocate may have corrected in the calendar only. The date is part of the text the note was found in.
    const written = typeof entry.dateText === 'string' ? readWrittenDate(entry.dateText) : null
    if (written !== null && typeof entry.date === 'string' && isIsoDate(entry.date) && written !== entry.date) {
      out.push(noteOf(document, 'date_order', place, 'list_of_dates', entry.id, 'row_two_days',
        `${entry.date}\u001f${chronologyText(entry)}`))
    }
    const date = rowDate(entry)
    if (date === null) return
    const after = filing !== null && date > filing
    const disorder = latest !== null && date < latest
    if (disorder || after) {
      out.push(noteOf(document, 'date_order', place, 'list_of_dates', entry.id,
        disorder ? 'list_out_of_order' : 'list_after_filing', chronologyText(entry)))
    }
    if (latest === null || date > latest) latest = date
  })
  // The order the petition is against cannot be passed after the petition is filed. It is the one date of the file the
  // advocate typed into the order itself, so the reading is exact.
  const order = m.impugnedOrder
  const orderDate = order !== null && order !== undefined && typeof order.date === 'string' && isIsoDate(order.date)
    ? order.date : null
  if (filing !== null && orderDate !== null && orderDate > filing) {
    out.push(noteOf(document, 'date_order', 'Impugned order', IMPUGNED_ORDER_PLACE, null, 'order_after_filing',
      `${orderDate}\u001f${order?.reference ?? ''}\u001f${order?.text ?? ''}`))
  }
  if (filing === null) return out
  // A sentence of the paper that puts a hearing or an order after the filing date, and a licence, a lease or a stay
  // said to run till a day that is already past, are dates that cannot be right in a paper filed on that day.
  for (const one of printed) {
    for (const sentence of sentencesOf(one.text)) {
      const dates = datesOf(sentence)
      if (dates.length === 0) continue
      const plain = asciiDigits(sentence)
      const allAfter = dates.every((date) => date > filing)
      // Its last day is before the filing date only when every date the sentence names is before it: a sentence that
      // also gives the day the licence or lease began, or any later day, does not say a thing has run out.
      const allBefore = dates.every((date) => date < filing)
      if (allAfter && A_PROCEEDING.test(plain) && !FOR_LATER.test(plain)) {
        out.push(noteOf(document, 'date_order', one.place, one.sectionId, one.itemId,
          'hearing_after_filing', one.text))
        continue
      }
      const stillValid = STILL_VALID.test(plain)
        || (HINDI_TILL_DATE.test(plain) && HINDI_STILL_VALID.test(plain))
      if (allBefore && stillValid && VALID_TILL.test(plain) && VALID_THING.test(plain)) {
        out.push(noteOf(document, 'date_order', one.place, one.sectionId, one.itemId,
          'valid_ended', one.text))
      }
    }
  }
  return out
}

// True when this paper prints the memo of parties, the one place a party's address prints (the same condition
// printedTexts reads: the type's layout holds the part, the template keeps the component and has a party layout, and
// its memo lines ask for the party list). A paper with no memo of parties prints no address, so no address is missing.
const printsPartyAddresses = (document: DocumentId, template: CourtTemplateV1 | null): boolean => {
  const definition = definitionFor(document)
  if (definition === null || template === null) return false
  if (!resolveSlots(definition).some((slot) => slot.kind === 'part' && slot.part === 'memo_of_parties')) return false
  if (template.components?.memoOfParties !== true || template.causeTitle?.partyLayout === undefined) return false
  return (template.parts?.memoOfParties?.lines ?? []).some((raw) =>
    /^\{\{\s*(?:parties|petitioners|respondents)\s*\}\}$/.test(raw.trim()))
}

// An office or the State described through its officer ("through ...", "THROUGH ITS ...", Hindi "के माध्यम से",
// "जरिये", "... द्वारा") needs no separate address: the description already says how it is served and where it is.
const DESCRIPTION_OFFICE = /\bthrough\b|(?<![\p{L}\p{M}])(?:के\s+माध्यम\s+से|माध्यम\s+से|जरिये|ज़रिये|जरिए|ज़रिए|द्वारा)(?![\p{L}\p{M}])/iu;
// A place word, in English and in Hindi; Road, Street, Nagar, Colony and Vihar count only as part of a name ("Gandhi
// Road", "Lajpat Nagar"), never as an occupation ("Road contractor").
// Any place word in a description, English or Hindi. A bare "district" is not one: only a named district counts.
const DESCRIPTION_WORD = new RegExp('(?<![\\p{L}\\p{M}])(?:' + [
  'villages?', 'vill\\.?', 'mohalla', 'galis?', 'gallis?', 'c\\s*/\\s*o\\.?', 'house\\s*(?:no\\.?|number)', 'h\\.?\\s*no\\.?', 'post\\s+office',
  'r\\s*/\\s*o\\.?', 'resident\\s+of', 'tehsil', 'taluka',
  'chauraha', 'tiraha', 'purwa', 'kheda', 'kasba', 'qasba', 'katra', 'civil\\s+lines', 'cantt\\.?',
  'p\\.\\s*o\\.?', 'p\\.\\s*s\\.?', 'निवासी', 'ग्राम', 'गाँव', 'गांव', 'मोहल्ला', 'तहसील', 'थाना',
  'चौराहा', 'तिराहा', 'पुरवा', 'खेड़ा', 'कस्बा', 'कटरा', 'सिविल\\s+लाइन्स',
].join('|') + ')(?![\\p{L}\\p{M}])', 'iu');
// A named place: a place word in any case, English or Hindi, with a word or a number beside it ("12, GANDHI ROAD",
// "12, Gandhi Marg", "Plot 5, River Enclave", "Ram Chowk", "Near Bus Stand", "गांधी मार्ग"). A bare place word
// ("Road contractor") or a stop word before it ("the road") is no address.
const NAMED_PLACE_WORD = /(?<![\p{L}\p{M}])(?:roads?|streets?|lanes?|margs?|paths?|nagars?|colon(?:y|ies)|vihars?|enclaves?|chowks?|baza+r?s?|ganjs?|purams?|stands?|houses?|extensions?|sectors?|blocks?|wards?|phases?|pockets?|plots?|मार्ग|रोड|स्ट्रीट|गली|लेन|पथ|रास्ता|नगर|कॉलोनी|विहार|एन्क्लेव|चौक|बाज़ार|बाजार|गंज|पुरम|स्टैंड)(?![\p{L}\p{M}])/giu;
const NAMED_PLACE_STOP: ReadonlySet<string> = new Set([
  'the', 'a', 'an', 'this', 'that', 'these', 'those', 'there', 'here', 'near', 'at', 'in', 'on', 'of', 'to', 'from',
  'by', 'for', 'and', 'or', 'is', 'are', 'was', 'were', 'be', 'his', 'her', 'their', 'our', 'my', 'its', 'said',
  'aforesaid', 'same', 'which', 'who',
]);
const hasNamedPlace = (text: string): boolean => {
  for (const found of text.matchAll(NAMED_PLACE_WORD)) {
    const at = found.index ?? 0;
    const before = text.slice(0, at).replace(/[\s,;:.-]+$/u, '');
    const last = before.match(/(?:[\p{L}\p{M}][\p{L}\p{M}'.-]*|[\p{N}]+)$/u);
    if (last !== null && (/\p{N}/u.test(last[0]) || !NAMED_PLACE_STOP.has(last[0].toLowerCase()))) return true;
    const after = text.slice(at + found[0].length);
    if (/^[\s,]*(?:no\.?\s*|number\s*|नं(?:बर)?\.?\s*)?[\p{N}]+/iu.test(after)) return true;
    if (/^[\s,]*(?:[A-Z](?![\p{L}\p{M}])|[\u0900-\u097F](?![\p{L}\p{M}]))[,.\s]/u.test(after)) return true;
  }
  return false;
};
// The bare place names (UP district towns and the capitals and High Court seats of India, English and Hindi) live
// in their own data file; longer names are tried first so "New Delhi" wins over "Delhi".
const KNOWN_PLACES = [...PLACE_NAMES].sort((a, b) => b.length - a.length)
  .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
const DESCRIPTION_KNOWN = new RegExp(`(?<![\\p{L}\\p{M}])(?:${KNOWN_PLACES})(?![\\p{L}\\p{M}])`, 'iu');
// A six-digit PIN code, but not a six-digit employee, account or phone number.
const DESCRIPTION_PIN = /(?<![\p{L}\p{M}\p{N}])[1-9]\d{5}(?![\p{L}\p{M}\p{N}])/u;
const IDENTIFIER_BEFORE = /(?:employee|emp\.?|no\.?|number|phone|mobile|mob\.?|account|a\/c|registration|enrolment|roll)\s*\.?\s*$/iu;
const hasPin = (text: string): boolean => {
  const pin = new RegExp(DESCRIPTION_PIN.source, 'gu');
  for (const found of text.matchAll(pin)) {
    const at = found.index ?? 0;
    if (!IDENTIFIER_BEFORE.test(text.slice(Math.max(0, at - 30), at))) return true;
  }
  return false;
};
// A place named by where it stands: "Near Zorvan Stand", "Opposite Zorvan Temple", "Behind Zorvan Temple". A relation
// word before a common word ("Near Relative", "near the temple") is no address.
const PLACE_RELATION = /(?<![\p{L}\p{M}])(?:near|opposite|opp\.?|nr\.?|adj\.?|behind|beside|adjacent(?:\s+to)?|next\s+to|in\s+front\s+of|across\s+from)\s+(?!(?:the|a|an|his|her|its|their|our|my|this|that|these|those|which|who|and|or|of|to|for|from|is|are|was|were|relative|relatives|kin|officers?|ones?|part(y|ies)|side|future|past|term)\b)[\p{L}][\p{L}\p{M}]*/iu;
// The same in Hindi, where the relation follows the place: "शिव मंदिर के सामने, पनकी", "मंदिर के पीछे".
const PLACE_RELATION_HI = /(?<![\p{L}\p{M}])[\p{L}\p{M}]{2,}\s+(?:के\s+)?(?:सामने|पास|पीछे|बगल|बग़ल|निकट|आगे|दाएँ|बाएँ|दायें|बायें)(?![\p{L}\p{M}])/u;
// A named district: "District Sitapur", "जिला सीतापुर" — the word with a name after it, never a body or an office
// ("District Panchayat", "District Basic Education Officer") and never a post office word before a degree.
const DISTRICT_NAMED = /(?<![\p{L}\p{M}])(?:district|distt\.?|जिला)\s+(?!(?:panchayat|पंचायत|basic|बेसिक|education|शिक्षा|officer|अधिकारी|magistrate|मजिस्ट्रेट|judge|न्यायाधीश|sessions?|सत्र|collector|कलेक्टर|police|पुलिस|court|न्यायालय|board|बोर्ड|council|परिषद|hospital|अस्पताल|jail|जेल|development|विकास|rural|ग्रामीण|urban|शहरी|bank|banking|cooperative|co-operative|सहकारी|बैंक|सहकारिता|कोऑपरेटिव|the|of|and)(?![\p{L}\p{M}]))[\p{L}][\p{L}\p{M}]*/iu;
const POST_NAMED = /(?<![\p{L}\p{M}])पोस्ट\s+(?!ग्रेजुएशन|ग्रेजुएट|स्नातक|डॉक्टरेट|डॉक्टोरेट|पीएचडी|पी\.एच\.डी|परास्नातक|स्नातकोत्तर|डिग्री)/u;
// A number that is a house or plot number, never an age, a year, a pension or an enrolment number.
const NUMBER_NOT_ADDRESS_BEFORE = /(?:aged?|age|आयु|उम्र|उमर|enrolled|pension|पेंशन|employee|emp\.?|account|phone|mobile|mob\.?|no\.?|number|संख्या|क्रमांक)\s*\.?\s*[^\p{N}]{0,12}$/iu;
const NUMBER_NOT_ADDRESS_AFTER = /^\s*(?:years?|yrs?\.?|वर्ष|साल|months?|माह|महीने|days?|दिन)(?![\p{L}\p{M}])/iu;
const hasAddressNumber = (text: string): boolean => {
  for (const found of text.matchAll(/\p{N}+/gu)) {
    const at = found.index ?? 0;
    const before = text.slice(Math.max(0, at - 24), at);
    const after = text.slice(at + found[0].length);
    if (NUMBER_NOT_ADDRESS_BEFORE.test(before) || NUMBER_NOT_ADDRESS_AFTER.test(after)) continue;
    return true;
  }
  return false;
};
const descriptionNamesPlace = (description: string): boolean => description !== '' && (
  DESCRIPTION_OFFICE.test(description) || hasNamedPlace(description) || DESCRIPTION_KNOWN.test(description)
  || DISTRICT_NAMED.test(description) || POST_NAMED.test(description) || PLACE_RELATION.test(description)
  || PLACE_RELATION_HI.test(description)
  || hasPin(description) || DESCRIPTION_WORD.test(description) || hasAddressNumber(description));

const partyNotes = (m: MatterBodyV1, document: DocumentId, template: CourtTemplateV1 | null,
  printed: readonly PrintedText[]): Draft[] => {
  const out: Draft[] = []
  const register = [...realParties(m.parties)].sort(byRegisterOrder)
  const sides = sidesOf(document).map((side) => ({
    ...side,
    count: register.filter((party) => party.role === side.role && hasDraftText(m, party.name)).length,
  }))
  // A printed place for a party, from the texts this file really prints: a name the file never prints is never a note.
  const partyIds = new Set(register.map((party) => party.id))
  const printedNames = new Set<string>()
  for (const entry of printed) {
    if (partyIds.has(entry.itemId)) printedNames.add(entry.itemId)
    else if (entry.itemId.endsWith('_name') && partyIds.has(entry.itemId.slice(0, -5))) printedNames.add(entry.itemId.slice(0, -5))
  }
  // A notice prints its senders in the opening sentence and its addressees under To, so those two sides are named on
  // the page; any other role is printed nowhere in it.
  if (definitionFor(document)?.family === 'notice') {
    for (const party of register) {
      if ((party.role === 'petitioner' || party.role === 'respondent') && party.roleChosen !== false
        && hasDraftText(m, party.name)) printedNames.add(party.id)
    }
  }
  const places = placesOf(printed)
  for (const place of places) {
    for (const text of place.texts) {
      // The party count is spoken about in the paper's prose, so a name stands no place for it.
      if (place.sectionId === 'cause_title' && printedNames.has(place.itemId)) continue
      for (const side of sides) {
        if (side.count === 1 && speaksOfPlural(text, side)) {
          out.push(noteOf(document, 'party_count', place.place, place.sectionId, place.itemId,
            `one_${side.singularDetail}`, text))
        } else if (side.role === 'petitioner' && side.count > 1 && speaksOfOne(text, side)) {
          // Only for the filing side: a paper with several respondents rightly speaks of one of them all the time.
          out.push(noteOf(document, 'party_count', place.place, place.sectionId, place.itemId,
            `many_${side.pluralDetail}`, text))
        }
      }
    }
  }
  // A paper that prints no address leaves no address missing; an office whose description already gives the officer
  // or the place needs none either.
  if (!(definitionFor(document)?.family === 'notice' && isNewPaperLayout(m))
    && !printsPartyAddresses(document, template)) return out
  register.forEach((party, at) => {
    const shown = printedRolesFor(document, m).includes(party.role) && hasDraftText(m, party.name)
    if (!shown || !printedNames.has(party.id)) return
    const address = typeof party.address === 'string' ? party.address.trim() : ''
    if (address !== '') return
    const description = typeof party.description === 'string' ? party.description.trim() : ''
    if (descriptionNamesPlace(description)) return
    out.push(noteOf(document, 'party_address', `Party register, row ${String(at + 1)}`, PARTY_REGISTER_PLACE, party.id,
      'party_address', `${party.name}\u001f${address}`))
  })
  return out
}

// A notice prints its sender and addressees in the fixed opening and closing blocks, so a party it names there is
// named in the file even when the drafted words do not name it.
const unnamedPartyNotes = (m: MatterBodyV1, document: DocumentId, printed: readonly PrintedText[]): Draft[] => {
  if (definitionFor(document)?.family !== 'notice' || !sectionHasText(m, 'notice_body')) return []
  const text = printed.filter((one) => one.section !== 'Headings'
    && (one.sectionId === 'notice_subject' || one.sectionId === 'notice_body'
      || one.sectionId === 'notice_opening' || one.sectionId === 'notice_closing'))
    .map((one) => one.text).join('\n')
  const out: Draft[] = []
  ;[...realParties(m.parties)].sort(byRegisterOrder).forEach((party, at) => {
    if (party.roleChosen === false || (party.role !== 'petitioner' && party.role !== 'respondent')) return
    if (!nameIsMissingFrom([party.name, ...(Array.isArray(party.aliases) ? party.aliases : []), party.signingFor ?? ''], text)) return
    out.push(noteOf(document, 'party_unnamed', `Party register, row ${String(at + 1)}`, PARTY_REGISTER_PLACE, party.id,
      party.role === 'petitioner' ? 'sender' : 'addressee', `${party.name}\u001f${text}`))
  })
  return out
}

// A typed answer this paper's own questions ask for that appears nowhere in the printed text. The answer is read from
// the draft's own answers, and from the interview for an older draft that kept it there. Three words in a row, or a
// number, count as appearing; a Devanagari word keeps its combining marks.
const answerWords = (text: string): string[] =>
  text.toLowerCase().split(/[^\p{L}\p{N}\p{M}]+/u).filter((word) => word !== '')
// A run of whole words, never inside a longer word.
const hasWordRun = (haystack: readonly string[], needle: readonly string[]): boolean => {
  if (needle.length === 0 || needle.length > haystack.length) return false
  for (let at = 0; at + needle.length <= haystack.length; at += 1) {
    let same = true
    for (let step = 0; step < needle.length; step += 1) {
      if (haystack[at + step] !== needle[step]) { same = false; break }
    }
    if (same) return true
  }
  return false
}
const answerAppears = (answer: string, printedText: string): boolean => {
  const haystack = answerWords(printedText)
  const numbers = answer.match(/[0-9\u0966-\u096F]+/gu) ?? []
  if (numbers.some((number) => haystack.includes(number))) return true
  const words = answerWords(answer)
  if (words.length < 3) return hasWordRun(haystack, words)
  for (let at = 0; at + 3 <= words.length; at += 1) {
    if (hasWordRun(haystack, words.slice(at, at + 3))) return true
  }
  return false
}
const typedAnswerFor = (m: MatterBodyV1, question: DocQuestion): string => {
  const stored = docAnswerOf(m.docAnswers, question.key)
  if (typeof stored === 'string' && stored.trim() !== '') return stored.trim()
  const given = m.interview.find((one) => (one.key === question.key
    || (question.interviewKey !== null && one.key === question.interviewKey))
    && !one.notApplicable && typeof one.answer === 'string' && one.answer.trim() !== '')
  return given?.answer.trim() ?? ''
}
const typedAnswerNotes = (m: MatterBodyV1, document: DocumentId, printed: readonly PrintedText[]): Draft[] => {
  if (!isNewPaperLayout(m)) return []
  const definition = definitionFor(document)
  if (definition === null) return []
  const text = printed.filter((one) => one.section !== 'Headings').map((one) => one.text).join('\n')
  const out: Draft[] = []
  for (const question of definition.questions) {
    const answer = typedAnswerFor(m, question)
    if (answer === '') continue
    if (answerAppears(answer, text)) continue
    const section = definition.sections.find((one) => one.key === question.key) ?? definition.sections[0]
    const sectionKey = section?.key ?? 'facts'
    const label = docQuestionScreenLabel(definition, question, m.draftLanguage === 'hi' ? 'hi' : 'en')
    const detail = `${label}|${answer}`
    // The key is the question's stable id, never the answer text: a long answer keeps its Leave it record. The
    // answer stays in what is shown (detail) and in the fingerprint of the words it was read in.
    out.push({
      key: ['typed_answer_unprinted', sectionKey, '-', question.key].join('|'),
      kind: 'typed_answer_unprinted', place: section?.title ?? 'The paper', sectionId: sectionKey,
      itemId: null, detail, fingerprint: shortHash(`${label}\n${answer}`), document,
    })
  }
  return out
}

// The deponent's three particulars that print in the affidavit's opening line, each as a blank when the register entry
// does not hold it. The note points at the register row the blank is filled in at, or at the register where no party
// matches the deponent's printed name.
const DEPONENT_PARTICULARS = ['age', 'parentage', 'address'] as const

// The capacity the paper cannot place on the signature: more than one deponent-role party is recorded as signing in an
// capacity, so the signature prints DEPONENT and one note before the download says so, at the party register where
// those parties are recorded.
const capacityUnplacedNotes = (m: MatterBodyV1, document: DocumentId): Draft[] => {
  const printsLine = sectionsOf(document).some((id) => (AFFIDAVIT_OPENING_SECTIONS.includes(id) || id === 'verification')
    && sectionHasText(m, id))
  if (!printsLine) return []
  if (unplacedSigningCapacities(m).length === 0) return []
  return [noteOf(document, 'capacity_unplaced', 'Party register', PARTY_REGISTER_PLACE, null, '', 'multiple')]
}

const deponentParticularsNotes = (m: MatterBodyV1, document: DocumentId): Draft[] => {
  const printsOpening = sectionsOf(document).some((id) => AFFIDAVIT_OPENING_SECTIONS.includes(id)
    && sectionHasText(m, id))
  if (!printsOpening) return []
  const register = [...realParties(m.parties)].sort(byRegisterOrder)
  const typed = m.caseDetails?.deponent
  const printedName = typeof typed === 'string' && hasVisibleText(typed) ? typed
    : isNewPaperLayout(m) ? deponentOnRegisterFor(m, definitionFor(document))?.name ?? null : deponentOnRegister(m)?.name ?? null
  const entry = deponentEntry(m, printedName)
  const row = entry === null ? -1 : register.findIndex((party) => party.id === entry.id)
  const place = row >= 0 ? `Party register, row ${String(row + 1)}` : 'Party register'
  const out: Draft[] = []
  if (isNewPaperLayout(m) && (printedName === null || !hasVisibleText(printedName))) {
    out.push(noteOf(document, 'deponent_particulars', place, PARTY_REGISTER_PLACE, entry?.id ?? null,
      'name', ''))
  }
  for (const detail of DEPONENT_PARTICULARS) {
    const value = entry?.[detail]
    if (typeof value === 'string' && hasVisibleText(value)) continue
    out.push(noteOf(document, 'deponent_particulars', place, PARTY_REGISTER_PLACE, entry?.id ?? null, detail,
      `${printedName ?? ''}\u001f${typeof value === 'string' ? value : ''}`))
  }
  return out
}

// A place left to fill in the words of a drafted paragraph: a bracketed stand-in or a ruled blank. "XXX" is not read:
// it is also a person's name withheld on purpose, and a number in Roman figures (Order XXX).
// Words a template leaves between brackets. A closed list: brackets in a quotation hold the writer's own insertions
// ("[the Court]", "[sic]", "[blank]"), so only a label of something still to be typed is read.
const BLANK_LABEL = [
  String.raw`insert\b[^[\]]{0,60}`, String.raw`(?:date|name|amount|place|address)(?:\s+of\b[^[\]]{0,60})?`,
  String.raw`(?:(?:petitioner|respondent|applicant|deponent|father|mother|husband|case|order)(?:['’]s)?\s{1,3}){1,2}(?:name|date|number|no\.?|address|age)`,
  'number', 'age', 'tbd', String.raw`to\s+be\s+filled\b[^[\]]{0,40}`, String.raw`(?:fill\s+in|specify)\b[^[\]]{0,40}`,
  String.raw`dd[./-]mm[./-]yyyy`, '●{1,6}', '•{1,6}',
  String.raw`(?:(?:आदेश|याचिकाकर्ता|प्रत्यर्थी|आवेदक|पिता|पति|माता|प्रकरण|वाद)\s{1,3}(?:का|की)\s{1,3})?(?:दिनांक|तारी(?:ख\u093C?|\u0959)|तिथि|नाम|धनराशि|राशि|स्थान|पता|संख्या|क्रमांक)`,
  String.raw`रिक्त(?:\s{1,3}स्थान)?`,
].join('|')
const STAND_IN_BLANK = new RegExp(String.raw`\[\s*(?:${BLANK_LABEL})\s*\]`, 'iu')
// Three inside a word are a file name or an email address, and a rule before a figure is a number hidden on purpose.
const RULED_BLANK = /(?<!_)_{4,}(?![\p{N}_])|(?<![\p{L}\p{M}\p{N}_])_{2,}(?![\p{L}\p{N}_])|(?<=[\u0900-\u097F])_{2,}(?![\p{N}_])|(?<!_)_{2,}(?=[\u0900-\u0963\u0970-\u097F])|(?<![\p{L}\p{N}_])_{2,}[./-]_{2,}/u
// Blanks a paper rightly goes out with, taken out before the ruled blank is looked for: a number the registry has not
// given yet, a signing line, and the day and month written by hand when the paper is signed.
const BLANKS_FOR_LATER: readonly RegExp[] = [
  // The name of a file, whatever rules stand in it.
  /(?=_{0,20}[\p{L}\p{M}\p{N}()-])[\p{L}\p{M}\p{N}_()-]{1,120}\.(?:pdf|docx?|jpe?g|png|txt|xlsx?|zip)(?![\p{L}\p{N}])/giu,
  /(?:\bnos?\b\.?|\bnumber|संख्या|सं\.|(?<![\p{L}\p{M}])सं[0०]|क्रमांक)\s{0,5}[:：\-–]?\s{0,5}_{2,}/giu,
  /(?<![_/.-])_{2,}\s{0,5}(?:of|\/)\s{0,5}(?:19|20|२०|१९)[0-9०-९]{2}/giu,
  /(?:\bplace|\bdate|\bdated|\bsignature|स्थान|दिनांक|हस्ताक्षर)\s{0,5}[:：]\s{0,5}_{2,}/giu,
  /(?:(?<!_)_{2,}(?:st|nd|rd|th)?\s{0,5})?\bday\s{1,5}of\s{1,5}_{2,}(?:[\s,]*(?:19|20)[0-9_]{2})?/giu,
  /\bdated\s+this\s+_{2,}(?:\s+at\s+_{2,})?|\bverified\s+at\s+_{2,}/giu,
  /(?:\b(?:advocate|counsel)\s+for\b[^;\n_]{0,60}?|अधिवक्ता)\s{0,5}[:：]?\s{0,5}_{2,}/giu,
]
const holdsBlank = (text: string): boolean => STAND_IN_BLANK.test(text)
  || RULED_BLANK.test(BLANKS_FOR_LATER.reduce((rest, later) => rest.replace(later, ' '), text))

// Only the paragraphs a drafting step wrote are read. The affidavit and the verification are left out: their blanks are
// filled in by hand before the oath, and the app's own parts print such blanks on purpose.
const blankNotes = (document: DocumentId, printed: readonly PrintedText[]): Draft[] => {
  const drafted = new Set<string>((definitionFor(document)?.sections ?? [])
    .filter((section) => section.source === 'model' && !section.sworn).map((section) => section.key))
  return placesOf(printed).filter((place) => drafted.has(place.sectionId)).flatMap((place) => {
    const text = place.texts.find(holdsBlank)
    return text === undefined ? []
      : [noteOf(document, 'blank_left', place.place, place.sectionId, place.itemId, 'blank', text)]
  })
}

// A section marked out of date still prints its old words, and the gate holds the file only for the case register:
// that is not said twice. Redrafting or approving the section ends the mark and the note.
const staleNotes = (m: MatterBodyV1, document: DocumentId, registerStops: readonly string[]): Draft[] =>
  (definitionFor(document)?.sections ?? []).flatMap((section) => {
    const draft = m.sections[section.key]
    if (draft?.status !== 'stale'
      || registerStops.includes(section.key) || !sectionHasText(m, section.key)) return []
    const text = revisionInForce(draft)?.paragraphs.map((paragraph) => paragraph.text).join('\n') ?? ''
    const note = (kind: NoteKind, detail: string): Draft =>
      noteOf(document, kind, section.title, section.key, null, detail, `${detail}\n${text}`)
    // A party name mark has a note of its own; any other reason is still said.
    const party = namesParty(draft.staleBecause)
    const other = reasonsOf(draft.staleBecause).find((reason) => reason !== PARTY_NAME_REASON)
    return [...(party ? [note('section_party', 'party_name')] : []),
      ...(!party || other !== undefined ? [note('section_stale', other ?? '')] : [])]
  })

// A link to an unnumbered paragraph of the verification, which now prints as one clause without numbers: the note
// says so and asks the advocate to reword that sentence.
const VERIFICATION_LINK = /\{\{para:([A-Za-z0-9_-]+)\}\}/g
const verificationRefNotes = (m: MatterBodyV1, document: DocumentId, template: CourtTemplateV1 | null,
  printed: readonly PrintedText[]): Draft[] => {
  if (template === null) return []
  const labels = paragraphLabels(m, document, template.numbering)
  const ids = verificationRefIdsFor(m, document, labels)
  if (ids.size === 0) return []
  const out: Draft[] = []
  for (const place of placesOf(printed)) {
    const text = place.texts.find((one) => [...one.matchAll(VERIFICATION_LINK)].some((match) => ids.has(match[1] ?? '')))
    if (text === undefined) continue
    out.push(noteOf(document, 'verification_reference', place.place, place.sectionId, place.itemId, 'read', text))
  }
  return out
}

// A new draft's notice prints its own opening (date line, addressee block, salutation and opening sentence) at the
// head. A body with its own date line or salutation line near its top is used as it stands and the app leaves its
// own line out; any other opening line already in the body prints twice. One soft note says which line was used.
// A greeting typed anywhere in the body that the salutation rule did not take as the notice salutation: it
// stays in the body and prints after the app's printed salutation. Read only for this soft note; the salutation
// rule itself is not changed.
const GREETING_START = /^(?:dear|respected|sir|madam|sirs|good\s+(?:day|morning|afternoon|evening)|greetings|hello|namaste|नमस्ते|नमस्कार|प्रणाम|आदरणीय|आदरणीया|प्रिय|महोदय|महोदया|श्री|श्रीमती|सुश्री|श्रीमान|माननीय|सम्माननीय)(?![\p{L}\p{M}])/iu
const GREETING_READER_WORD = /(?<![\p{L}\p{M}])(?:please|kindly|you|your|must|shall|pay|within|days)(?![\p{L}\p{M}])|कृपया|आप|आपको|भुगतान|दिन/iu
const GREETING_MAX_WORDS = 8
const hasMissedGreeting = (paragraphs: readonly Paragraph[], typed: { dateLine: string | null; salutationLine: string | null }): boolean => {
  // The two lines the app took as its opening are left out once each: a second line written the same way still prints.
  let dateLeft = typed.dateLine !== null
  let salutationLeft = typed.salutationLine !== null
  return paragraphs.flatMap((paragraph) => paragraph.text.split(/\r?\n|\u2028/))
    .map((line) => line.trim()).filter((line) => line !== '')
    .some((line) => {
      if (dateLeft && line === typed.dateLine) { dateLeft = false; return false }
      if (salutationLeft && line === typed.salutationLine) { salutationLeft = false; return false }
      return /\p{L}/u.test(line) && !/\d/.test(line) && GREETING_START.test(line) && !GREETING_READER_WORD.test(line)
        && line.split(/\s+/u).length <= GREETING_MAX_WORDS
    })
}

const noticeOpeningNotes = (m: MatterBodyV1, document: DocumentId): Draft[] => {
  if (definitionFor(document)?.family !== 'notice' || !isNewPaperLayout(m)) return []
  const typed = noticeBodyTypedOpening(m)
  const paragraphs = revisionInForce(m.sections.notice_body)?.paragraphs ?? []
  const missedGreeting = hasMissedGreeting(paragraphs, typed)
  // A part the advocate asked to print Arzi's own line for is no longer left out, so the note does not speak of it.
  const dateLeftOut = typed.dateLine !== null && !noticeOpeningWanted(m, 'date')
  const salutationLeftOut = typed.salutationLine !== null && !noticeOpeningWanted(m, 'greeting')
  // A 'To,' line or a serving sentence typed in the body is still named by the general note ('detail' empty).
  // A "To," at the start of a later line inside a paragraph is paired with Arzi's own addressee block only while
  // that block prints; choosing 'keep' leaves it out, so no note speaks of a printed block then.
  const found = noticeOpeningFound(m)
  const toAtParagraphStart = found.to && found.toAtParagraphStart
  const toDuplicated = found.to && !found.toAtParagraphStart && noticeOpeningPrintsTo(m)
  const otherLike = typed.openingLike && (toAtParagraphStart || found.opening || toDuplicated
    || (typed.dateLine === null && typed.salutationLine === null && !found.to))
  if (!dateLeftOut && !salutationLeftOut && !missedGreeting && !otherLike) return []
  const detail = dateLeftOut && salutationLeftOut
    ? (missedGreeting ? 'date_salutation_greeting' : 'date_salutation')
    : dateLeftOut ? (missedGreeting ? 'date_greeting' : 'date')
      : salutationLeftOut ? (missedGreeting ? 'salutation_greeting' : 'salutation')
        : missedGreeting ? 'greeting' : toDuplicated ? 'to' : ''
  return [noteOf(document, 'notice_opening_printed', 'Body of the notice', 'notice_body', null, detail,
    paragraphs.map((paragraph) => paragraph.text).join('\n'))]
}


/** Every note this paper gives, before the advocate's own records are taken into account. */
const allNotes = (input: NotesBeforeDownloadInput): Draft[] => {
  const m = input.matter
  // A body damaged by hand is no reason to fail: nothing is read from a shape this file cannot read, and the download
  // goes on exactly as it did before.
  if (!readable(m)) return []
  // The printed text of every part is built once for the whole list, not once in each reader.
  const printed = printedTexts(m, input.document, input.template)
  return [
    ...staleNotes(m, input.document, input.registerStops ?? []),
    ...blankNotes(input.document, printed),
    ...partNotes(m, input.document, input.template),
    ...referenceNotes(m, input.document, printed),
    ...dateFormNotes(input.document, printed),
    ...dateOrderNotes(m, input.document, input.template, printed),
    ...partyNotes(m, input.document, input.template, printed),
    ...unnamedPartyNotes(m, input.document, printed),
    ...deponentParticularsNotes(m, input.document),
    ...capacityUnplacedNotes(m, input.document),
    ...verificationRefNotes(m, input.document, input.template, printed),
    ...noticeOpeningNotes(m, input.document),
    ...typedAnswerNotes(m, input.document, printed),
  ]
}

// The shape every reader below relies on: a list of parties, a record of sections and a list of rows. A body that is
// not one is not read at all.
const readable = (m: MatterBodyV1): boolean => {
  if (typeof m !== 'object' || m === null) return false
  const raw = m as unknown as Record<string, unknown>
  const isRecord = (value: unknown): boolean => typeof value === 'object' && value !== null && !Array.isArray(value)
  const rows = raw.chronology === undefined || Array.isArray(raw.chronology)
  return Array.isArray(raw.parties) && isRecord(raw.sections) && rows
}

// ---- the advocate's own record: "leave it" -----------------------------------------------------------------------

/** Where a draft keeps the notes the advocate left. Absent on every draft made before this piece. */
export const LEFT_NOTES_KEY = 'notesLeftBeforeDownload'

const PLACE_SEPARATOR = '\u001f'
const KEY_TEXT = /^[^\p{Cc}]{1,300}$/u
const FINGERPRINT = /^[0-9a-f]{16}$/

const entryOf = (key: string, fingerprint: string): string => `${key}${PLACE_SEPARATOR}${fingerprint}`

/** The records one draft holds. A damaged entry is dropped: it never blocks opening the draft. */
export const readLeftNotes = (m: MatterBodyV1): string[] => {
  const raw = (m as unknown as Record<string, unknown>)[LEFT_NOTES_KEY]
  if (!Array.isArray(raw)) return []
  const out: string[] = []
  for (const entry of raw) {
    if (typeof entry !== 'string') continue
    const parts = entry.split(PLACE_SEPARATOR)
    if (parts.length !== 2) continue
    const key = parts[0] ?? ''
    const fingerprint = parts[1] ?? ''
    if (!KEY_TEXT.test(key) || !FINGERPRINT.test(fingerprint)) continue
    if (!out.includes(entry)) out.push(entry)
  }
  return out
}

/** The body with one note left, or given back. The body is copied, never changed; nothing else is touched. */
export const setLeftNote = (m: MatterBodyV1, key: string, fingerprint: string, left: boolean): MatterBodyV1 => {
  const body: Record<string, unknown> = { ...(m as unknown as Record<string, unknown>) }
  if (typeof key !== 'string' || !KEY_TEXT.test(key) || !FINGERPRINT.test(fingerprint)) return body as unknown as MatterBodyV1
  const entry = entryOf(key, fingerprint)
  const held = readLeftNotes(m)
  const next = left ? (held.includes(entry) ? held : [...held, entry]) : held.filter((one) => one !== entry)
  // A draft that has nothing left keeps no field at all, so it saves back exactly as it was.
  if (next.length === 0) {
    delete body[LEFT_NOTES_KEY]
    return body as unknown as MatterBodyV1
  }
  Object.defineProperty(body, LEFT_NOTES_KEY, { value: next, enumerable: true, writable: true, configurable: true })
  return body as unknown as MatterBodyV1
}

/** True when the advocate left this very note against this very text. A changed text carries another fingerprint. */
export const noteIsLeft = (records: readonly string[], note: DownloadNote): boolean =>
  records.includes(entryOf(note.key, note.fingerprint))

/**
 * The notes of one paper, the ones the advocate left against the text as it stands now left out. A note left against
 * an older text comes back: the record is remembered by the fingerprint of the words it was read in.
 */
export const notesBeforeDownload = (input: NotesBeforeDownloadInput): DownloadNote[] => {
  const left = Array.isArray(input.left) ? input.left : []
  const out: DownloadNote[] = []
  const seen = new Set<string>()
  for (const note of allNotes(input)) {
    const id = entryOf(note.key, note.fingerprint)
    if (seen.has(id) || left.includes(id)) continue
    seen.add(id)
    out.push(note)
  }
  return out
}