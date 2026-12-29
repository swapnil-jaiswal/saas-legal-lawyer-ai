// One rule for the case number a paper shows: the number typed in Case details wins, else a type that asks for its
// own suit number prints that answer, else an application filed in a pending case (the type asks main_case) prints the
// pending case named in that answer, the advocate's own words trimmed, never a shortened version. An answer with no
// digit holds no number at all, and one that reads as a sentence and not as a case number (a kind or a label standing
// with a number, or a number with a year) holds none either; both print nothing, so the blank stays blank and the
// gate names it. A paper that asks
// neither prints its typed case number as before. The case-number reader below is shared with the calendar file
// reference, where a number is parted from a cause title so a lock screen names no party.
import type { MatterBodyV1 } from './matter';
import { ALL_DEFINITIONS } from './doctypes';
import { hasVisibleText } from './visibleText';

const ENGLISH_KIND_WORDS = new Set([
  'writ', 'petition', 'criminal', 'civil', 'miscellaneous', 'misc', 'bail', 'anticipatory', 'application', 'appeal',
  'revision', 'review', 'suit', 'case', 'original', 'execution', 'caveat', 'letters', 'administration', 'contempt',
  'reference', 'company', 'tax', 'income', 'gst', 'consumer', 'complaint', 'election', 'motor', 'accident',
  'claims', 'tribunal', 'transfer', 'maintenance', 'guardianship', 'succession', 'insolvency', 'arbitration',
  'interlocutory', 'trial', 'session', 'sessions', 'magistrate', 'preliminary', 'inquiry', 'enquiry', 'probate',
  'divorce', 'matrimonial', 'family', 'rent', 'revenue', 'labour', 'industrial', 'service', 'habeas', 'corpus',
  'mandamus', 'certiorari', 'quo', 'warranto', 'prohibition', 'public', 'interest', 'litigation', 'pil', 'first',
  'appellate', 'additional', 'district', 'senior', 'special', 'leave', 'regular', 'second', 'side', 'matter',
  'bench', 'division', 'full', 'single', 'judge', 'small', 'causes', 'cause', 'summary', 'suit', 'insolvency',
  'commercial', 'commercial', 'company', 'petition', 'complaint', 'appeal', 'revision', 'review', 'reference',
])

const HINDI_KIND_WORDS = new Set([
  'रिट', 'याचिका', 'दीवानी', 'फौजदारी', 'आपराधिक', 'सिविल', 'क्रिमिनल', 'दावा', 'वाद', 'मुकदमा', 'मुकदमे', 'मामला',
  'मामले', 'अपील', 'पुनरीक्षण', 'समीक्षा', 'अर्जी', 'प्रार्थना', 'प्रार्थनापत्र', 'पत्र', 'बंदी', 'जमानत', 'स्थगन',
  'निष्पादन', 'न्यायिक', 'राजस्व', 'कर', 'श्रम', 'पारिवारिक', 'विवाह', 'भरण', 'पोषण', 'अभिभावक', 'संरक्षकता',
  'उत्तराधिकार', 'दिवालिया', 'मध्यस्थता', 'कंपनी', 'चुनाव', 'मोटर', 'दुर्घटना', 'उपभोक्ता', 'शिकायत', 'संदर्भ',
  'अवमानना', 'स्थानांतरण', 'परिवार', 'दंड', 'प्रक्रिया', 'संहिता', 'अधिनियम', 'न्यायालय', 'फौजदारी',
  'प्रत्यक्षीकरण', 'उत्प्रेषण', 'परमादेश', 'निषेधाज्ञा', 'अधिकारपृच्छा', 'कॉर्पस', 'प्रतिकर', 'मुआवजा', 'औद्योगिक',
  'सेवा', 'तलाक', 'पोषण', 'संरक्षक', 'राजस्व', 'न्याय', 'सत्र', 'दीवानी', 'अपराध', 'दोष', 'जमानती', 'अग्रिम',
])

// Common abbreviations of Indian case kinds, in Latin letters without their dots, and the single letters that
// stand in a Hindi abbreviation. A dotted abbreviation is accepted only when each part is known, so initials of a
// party's name before the number are not taken for a kind.
const ABBREVIATIONS = new Set([
  'WP', 'WPC', 'WPPIL', 'CWP', 'CWJC', 'CWJCD', 'SLP', 'SLPCRL', 'CRL', 'CRLM', 'CRLA', 'CRLR', 'CRRC', 'CRP',
  'CRA', 'CA', 'CAA', 'CS', 'CSCOMM', 'CSOS', 'OS', 'OSM', 'RFA', 'RSA', 'FAO', 'FAOS', 'RSOS', 'LPA', 'MP',
  'MCC', 'CMP', 'IA', 'MA', 'CCP', 'CP', 'EP', 'TS', 'RCS', 'SCC', 'AS', 'OA', 'WA', 'PIL', 'CC', 'CBI', 'ED',
  'PC', 'IT', 'GST', 'VAT', 'ST', 'CST', 'HC', 'SC', 'LAB', 'ID', 'IC', 'LCA', 'MACT', 'DMC', 'DRC', 'DRAT',
  'NCLT', 'NCLAT', 'CAT', 'SAT', 'HCR', 'RC', 'TR', 'CR', 'COMM', 'COML', 'PAT', 'IPR', 'ARB', 'APP', 'MAT', 'EX',
  'W', 'C', 'S', 'B', 'A', 'P', 'M', 'R', 'L', 'D',
  'CRLMC', 'CRAV', 'MISC', 'CIVIL', 'CRIMINAL', 'APPEAL', 'REV', 'REVN', 'REVISION', 'SUIT', 'CASE', 'WRIT',
  'PETITION', 'APPLICATION', 'BAIL', 'COMPLAINT', 'MACT', 'CWP', 'WP', 'WPC',
])

const HINDI_ABBREVIATIONS = new Set([
  'सी', 'आर', 'पी', 'एम', 'डब्ल्यू', 'एस', 'एल', 'आई', 'ए', 'बी', 'डी', 'जी', 'टी', 'एन', 'ओ', 'यू', 'के',
  'एच', 'सीआर', 'डब्ल्यूपी',
])

const LABEL_WORDS = /^(?:no\.?|nos\.?|number|संख्या|क्रमांक|नंबर|सं\.?|नं\.?)$/iu

// Words that name a court rather than the kind of a case: a chain built only of these names a court, not a kind.
const COURT_ONLY_WORDS = new Set([
  'district', 'judge', 'judges', 'bench', 'division', 'full', 'single', 'session', 'sessions',
  'न्यायालय', 'सत्र', 'न्याय',
])

const unwrapToken = (raw: string): string => {
  const token = raw.replace(/[,;:]+$/u, '')
  if (token.startsWith('(') && token.endsWith(')')) return token.slice(1, -1)
  if (token.startsWith('[') && token.endsWith(']')) return token.slice(1, -1)
  if (token.startsWith('(') && !token.includes(')')) return token.slice(1)
  if (token.endsWith(')') && !token.includes('(')) return token.slice(0, -1)
  return token
}

const simplePartOk = (raw: string): boolean => {
  const part = raw.trim()
  if (part === '') return false
  if (LABEL_WORDS.test(part)) return false
  if (HINDI_KIND_WORDS.has(part) || HINDI_ABBREVIATIONS.has(part)) return true
  if (/[0-9\u0966-\u096F]/u.test(part)) return false
  const lower = part.toLowerCase().replace(/\.+$/u, '')
  if (ENGLISH_KIND_WORDS.has(lower)) return true
  if (!/^[A-Za-z.-]+$/u.test(part)) {
    // A dotted Hindi abbreviation such as सी.आर.पी. is read part by part.
    const segs = part.replace(/[.।]+$/u, '').split(/[.-]/u).filter(Boolean)
    return segs.length > 0 && segs.every((seg) => HINDI_KIND_WORDS.has(seg) || HINDI_ABBREVIATIONS.has(seg))
  }
  const joined = part.replace(/[.-]/gu, '').toUpperCase()
  if (ABBREVIATIONS.has(joined)) return true
  const segs = part.replace(/[.-]+$/u, '').split(/[.-]/u).filter(Boolean)
  return segs.length > 1 && segs.every((seg) =>
    ABBREVIATIONS.has(seg.toUpperCase()) || ENGLISH_KIND_WORDS.has(seg.toLowerCase()))
}

const kindTokenOk = (raw: string): boolean => {
  const token = unwrapToken(raw)
  if (token === '') return false
  if (LABEL_WORDS.test(token)) return false
  // Peel any bracketed qualifiers from the right: W.P.(C), SLP(Crl.), Crl.(Misc)
  let base = token
  const quals: string[] = []
  for (;;) {
    const match = /^(.*?)\(([^()]+)\)$/u.exec(base)
    if (match === null) break
    base = match[1] ?? ''
    quals.push(match[2] ?? '')
  }
  if (base === '' || /[()]/u.test(base)) return false
  if (!simplePartOk(base)) return false
  return quals.every((qual) => simplePartOk(qual))
}

const toLatinDigits = (value: string): string =>
  value.replace(/[\u0966-\u096F]/gu, (char) => String(char.codePointAt(0)! - 0x0966))

const numberStartOk = (text: string, at: number): boolean => {
  if (at === 0) return true
  const prev = text[at - 1] ?? ''
  return !/[0-9\u0966-\u096F/\\\-–—]/u.test(prev)
}

const numberEndOk = (text: string, at: number): boolean => {
  if (at >= text.length) return true
  const next = text[at] ?? ''
  if (/[\p{L}\p{N}/\\-–—]/u.test(next)) return false
  return true
}

// The words of a name that say nothing on their own: an article, a title, a joining word. Every other word of a
// registered party's name is a word the calendar file must never show, even when the court word list allows it.
const NAME_CONNECTORS = new Set([
  'the', 'of', 'and', 'or', 'a', 'an', 'in', 'on', 'at', 'to', 'for', 'by', 'with', 'from', 'as', 'vs', 'versus', 'v',
  'banam', 'm/s', 'messrs', 'shri', 'smt', 'sri', 'shree', 'shrimati', 'srimati', 'mr', 'mrs', 'ms', 'km', 'kumari',
  'dr', 'prof', 'late', 'बनाम', 'श्री', 'श्रीमती', 'के', 'की', 'का', 'में', 'पर', 'और', 'एवं', 'तथा', 'से', 'को',
  'द्वारा', 'स्व',
])

export const nameWords = (text: string): string[] =>
  text.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter((word) => word.length >= 2 && !NAME_CONNECTORS.has(word))

export const containsAnyName = (text: string, names: readonly string[] | undefined): boolean => {
  if (names === undefined || names.length === 0) return false
  const words = new Set<string>()
  for (const name of names) for (const word of nameWords(name)) words.add(word)
  if (words.size === 0) return false
  return nameWords(text).some((word) => words.has(word))
}

/**
 * The case number part of text typed into Case number: its kind, number and year, with no party name. Null when no
 * clear case number can be told apart, or when more than one stands in the text, so the caller uses neutral words.
 */
export const caseNumberOf = (raw: string | null | undefined, partyNames?: readonly string[]): string | null => {
  if (typeof raw !== 'string') return null
  const text = raw.replace(/\s+/gu, ' ').trim()
  if (text === '') return null
  const NUM = '[0-9\\u0966-\\u096F]+'
  const YEAR = '[0-9\\u0966-\\u096F]{4}'
  const pattern = new RegExp(
    `(${NUM})(?:\\s*[/\\\\\\-–—]\\s*|\\s+(?:of|वर्ष|के\\s+वर्ष)\\s+)(${YEAR})`, 'giu')
  const found: string[] = []
  for (const match of text.matchAll(pattern)) {
    const numStart = match.index ?? 0
    const yearEnd = numStart + match[0].length
    if (!numberStartOk(text, numStart) || !numberEndOk(text, yearEnd)) continue
    const numberText = match[1] ?? ''
    const yearText = match[2] ?? ''
    if (numberText.length > 8) continue
    const year = Number(toLatinDigits(yearText))
    if (!Number.isFinite(year) || year < 1800 || year > 2999) continue

    const before = text.slice(0, numStart)
    const trimmedEnd = before.replace(/[\s([{]+$/u, '')
    const label = /(^|[\s,;:—–([.])((?:no\.?|nos\.?|number|संख्या|क्रमांक|नंबर|सं\.?|नं\.?))[\s:]*$/iu.exec(trimmedEnd)
    const kindPart = label !== null
      ? trimmedEnd.slice(0, label.index + (label[1]?.length ?? 0)).replace(/[\s,;:—–([]+$/u, '')
      : trimmedEnd.replace(/[\s,;:—–]+$/u, '')
    if (kindPart === '') continue
    const tokens = [...kindPart.matchAll(/\S+/gu)].map((token) => ({
      text: token[0],
      start: token.index ?? 0,
    }))
    // 'of' may stand between a kind and its number; a branch is a kind token of its own.
    while (tokens.length > 0 && /^of$/iu.test(tokens[tokens.length - 1]!.text)) tokens.pop()
    let chainFrom = tokens.length
    for (let i = tokens.length - 1; i >= 0; i -= 1) {
      const token = tokens[i]
      if (token === undefined || !kindTokenOk(token.text)) break
      chainFrom = i
    }
    if (chainFrom >= tokens.length) continue
    // A chain of court words alone (District Judge, उच्च न्यायालय) names a court, not the kind of a case.
    const chainWord = (raw: string): string => raw.replace(/^[([{]+|[)\]}.,;:]+$/gu, '').toLowerCase()
    if (tokens.slice(chainFrom).every((token) => COURT_ONLY_WORDS.has(chainWord(token.text)))) continue
    // The kind must stand directly before its number. A kind word earlier, parted from this chain by other words
    // (court words, 'before', 'the' and the like), leaves no number that can be read with certainty. Words before
    // an earlier number belong to that other case and do not part this one.
    let afterNumber = 0
    for (let i = 0; i < chainFrom; i += 1) {
      if (/[0-9\u0966-\u096F]/u.test(tokens[i]?.text ?? '')) afterNumber = i + 1
    }
    const leadOk = tokens.slice(afterNumber, chainFrom).every((token) =>
      !kindTokenOk(token.text) || /^matter$/iu.test(token.text))
    if (!leadOk) continue
    const kindStart = tokens[chainFrom]!.start
    if (kindStart >= kindPart.length) continue

    let part = text.slice(kindStart, yearEnd).trim()
    part = part.replace(/^[([{]\s*/u, '')
    part = part.replace(/\s*\(\s*(?=[0-9\u0966-\u096F])/u, ' ')
    part = part.replace(/\s+/gu, ' ').trim()
    if (part === '' || containsAnyName(part, partyNames)) continue
    if (/(?:^|\s)(?:versus|vs\.?|v\.?)(?:\s|$)|बनाम/iu.test(part)) continue
    found.push(part)
  }
  const unique = [...new Set(found)]
  return unique.length === 1 ? unique[0]! : null
}

// How long a pending case answer may run and still be read as a case number: a sentence of a line or two is not one.
const CASE_NUMBER_MAX_LENGTH = 120

// A full date is no case number: its day, month and year are taken out before a number is looked for.
const WRITTEN_DATE = new RegExp('(?<![0-9\\u0966-\\u096F/])[0-9\\u0966-\\u096F]{1,2}(?:'
  + '\\s*[./-]\\s*[0-9\\u0966-\\u096F]{1,2}\\s*[./-]\\s*(?:[0-9\\u0966-\\u096F]{4}|[0-9\\u0966-\\u096F]{2})'
  + '|(?:st|nd|rd|th)?\\s+(?:day\\s+of\\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?,?\\s+[0-9]{4}'
  + '|\\s+(?:जनवरी|फरवरी|फ़रवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितम्बर|सितंबर|अक्टूबर|अक्तूबर|नवम्बर|नवंबर|दिसम्बर|दिसंबर),?\\s+[0-9\\u0966-\\u096F]{4}'
  + ')(?![0-9\\u0966-\\u096F/])', 'giu')

const NUMBER_TOKEN = /^[([{]?[0-9\u0966-\u096F]/u

// A token that can stand between a kind or a label and its number: another kind word, a label, 'of', a join mark.
const isJoinToken = (token: string): boolean => {
  const bare = unwrapToken(token)
  if (bare === '') return true
  if (/^(?:of|[-–—,:;./&])$/iu.test(bare)) return true
  if (LABEL_WORDS.test(bare)) return true
  return kindTokenOk(token)
}

/**
 * Whether a pending case answer looks like a case number rather than a sentence: a case kind word or abbreviation
 * standing with a number, a label standing with a number, or a number with a year; and no longer than a case number
 * runs. Connected cases separated by comma, 'and' or 'with' stay whole.
 */
const looksLikeCaseNumber = (whole: string): boolean => {
  if (whole.length > CASE_NUMBER_MAX_LENGTH) return false
  const answer = whole.replace(WRITTEN_DATE, ' ; ')
  const NUM = '[0-9\\u0966-\\u096F]+'
  const YEAR = '[0-9\\u0966-\\u096F]{4}'
  const yearPattern = new RegExp(
    `(${NUM})(?:\\s*[/\\\\\\-–—]\\s*|\\s+(?:of|वर्ष|के\\s+वर्ष)\\s+)(${YEAR})`, 'giu')
  for (const match of answer.matchAll(yearPattern)) {
    const start = match.index ?? 0
    const end = start + match[0].length
    if (!numberStartOk(answer, start) || !numberEndOk(answer, end)) continue
    const numberText = match[1] ?? ''
    const year = Number(toLatinDigits(match[2] ?? ''))
    if (numberText.length <= 8 && Number.isFinite(year) && year >= 1800 && year <= 2999) return true
  }
  const tokens = answer.split(/\s+/u).filter(Boolean)
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i]!
    if (!LABEL_WORDS.test(unwrapToken(token)) && !kindTokenOk(token)) continue
    for (let j = i + 1; j < tokens.length && j <= i + 4; j += 1) {
      const next = tokens[j]!
      if (NUMBER_TOKEN.test(next)) return true
      if (!isJoinToken(next)) break
    }
  }
  return false
}

const recordOf = (value: unknown): Record<string, unknown> =>
  (value !== null && typeof value === 'object' ? value as Record<string, unknown> : {})

const textOf = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

/**
 * The case number this paper shows, in one place for the hearing sheet, the Word file, the printed-text checks and
 * the calendar reference. The typed Case details number wins; a type whose own cause-title questions ask the suit
 * number prints that answer; an application filed in a pending case prints the whole main_case answer, trimmed, as
 * the advocate wrote it. An answer with no digit holds no number at all and prints as a blank. A paper that asks
 * neither prints its typed number as before. Empty string when there is nothing to print.
 */
export const caseNumberFor = (matter: unknown, document?: string): string => {
  const m = recordOf(matter)
  const doc = document ?? textOf(m.docTypeId)
  const definition = ALL_DEFINITIONS.find((one) => one.id === doc) ?? null
  const details = recordOf(m.caseDetails)
  const answers = recordOf(m.docAnswers)
  const suitKey = definition?.causeTitleQuestions?.suitNumber
  const suit = suitKey === undefined ? '' : textOf(answers[suitKey])
  if (hasVisibleText(suit)) return suit
  const typed = textOf(details.caseNumber)
  if (hasVisibleText(typed)) return typed
  if (definition === null || !definition.questions.some((one) => one.key === 'main_case')) return ''
  const answer = textOf(answers.main_case)
  if (!hasVisibleText(answer) || !/[0-9\u0966-\u096F]/u.test(answer)) return ''
  // An answer that reads as a sentence rather than a case number prints nothing, as an empty one does.
  if (!looksLikeCaseNumber(answer)) return ''
  return answer
}

/**
 * The case number the calendar file names for a paper: the number typed in Case details, as before. For a paper
 * filed in a pending case and holding no typed number, the readable number of its main_case answer; an answer that
 * holds no number that can be read with certainty gives '' here, so the calendar keeps the draft's title.
 */
export const calendarCaseNumberOf = (matter: unknown, document?: string): string => {
  const m = recordOf(matter)
  const doc = document ?? textOf(m.docTypeId)
  const definition = ALL_DEFINITIONS.find((one) => one.id === doc) ?? null
  const typed = textOf(recordOf(m.caseDetails).caseNumber)
  if (hasVisibleText(typed)) return typed
  if (definition === null || !definition.questions.some((one) => one.key === 'main_case')) return ''
  const answer = textOf(recordOf(m.docAnswers).main_case)
  if (!hasVisibleText(answer)) return ''
  return caseNumberOf(answer) ?? ''
}

/** The matter's case number for a document of this type. Kept as a named export for readers of the shared rule. */
export const caseNumberOfMatter = (matter: MatterBodyV1, document?: string): string => caseNumberFor(matter, document)
