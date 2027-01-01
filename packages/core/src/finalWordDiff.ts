// Compare the text the app produced for download with the finished Word file, word by word, and list every difference.
// Formatting alone (whitespace, line breaks, page numbers and running headers, smart quotes, dash kinds) is not a
// difference. Rules only sort a difference into 'check' or 'other'; they never hide one. Pure code: no model call.
import { PAGE_MARK_CLOSE, PAGE_MARK_OPEN } from './pageFieldText'

/** The confirmed facts of the matter, each as the advocate confirmed it. */
export interface ConfirmedFacts {
  readonly facts: readonly string[]
}

export type FinalWordDiffChange = 'removed' | 'added' | 'changed'
export type FinalWordDiffGroup = 'check' | 'other'
export type FinalWordDiffReason =
  | 'date' | 'amount' | 'section' | 'case' | 'number' | 'side' | 'not' | 'relief' | 'name' | 'other'

export interface FinalWordDifference {
  change: FinalWordDiffChange
  group: FinalWordDiffGroup
  reason: FinalWordDiffReason
  /** Words gone from the app's text (empty when nothing was removed). */
  gone: string
  /** Words added in the Word file (empty when nothing was added). */
  added: string
  /** The line the difference is on: the Word file's line, or the app text's line for a removal. */
  line: string
  /** True when a check item's new (added) value is not among the confirmed facts. */
  notInFacts: boolean
}

export type FinalWordDiffResult =
  | { noDraft: true }
  | { noDraft?: false; differences: FinalWordDifference[]; check: number; other: number }

const DEVA_DIGITS = '०१२३४५६७८९'
const asciiDigits = (text: string): string =>
  text.replace(/[\u0966-\u096F]/g, (ch) => String(DEVA_DIGITS.indexOf(ch)))

// Smart quotes and dash kinds are formatting only: one spelling stands for the same word.
const foldMarks = (text: string): string =>
  text
    .replace(/[\u2018\u2019\u201A\u201B\u2032]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F\u2033]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[\u00A0\u2007\u202F]/g, ' ')

const PAGE_NUM = '(?:\\d{1,3}|[ivxlcdm]{1,6})'
const EXPLICIT_PAGE_LINE = new RegExp(
  '^(?:' +
    '(?:page|पृष्ठ|पृ\\.?)\\s*(?:no\\.?\\s*)?' + PAGE_NUM +
      '(?:\\s*(?:of|\\/|to|-|–)\\s*' + PAGE_NUM + ')?' +
    '|[-–—]\\s*' + PAGE_NUM + '(?:\\s*[-–—])?' +
    '|' + PAGE_NUM + '\\s*[-–—]' +
    '|' + PAGE_NUM + '\\s*(?:of|\\/)\\s*' + PAGE_NUM +
  ')\\.?$', 'iu')
const BARE_PAGE_LINE = new RegExp('^' + PAGE_NUM + '\\.?$', 'iu')

const DATE_START = /^\s*[0-9\u0966-\u096F]{1,2}[./-][0-9\u0966-\u096F]{1,2}[./-][0-9\u0966-\u096F]{2,4}(?![0-9\u0966-\u096F])/u
const PARA_PREFIX = /^\s*(?:\(?[0-9\u0966-\u096F]{1,4}[.)]|[0-9\u0966-\u096F]{1,4}(?:\.[0-9\u0966-\u096F]{1,4})+[.)]?)\s+/u

const stripParagraphNumber = (line: string): string => {
  if (DATE_START.test(line)) return line
  return line.replace(PARA_PREFIX, '')
}

const lineKey = (line: string): string => foldMarks(line).replace(/\s+/g, ' ').trim()

const splitClean = (text: string): string[] => {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line
      .replace(new RegExp(`${PAGE_MARK_OPEN}[^${PAGE_MARK_CLOSE}]*${PAGE_MARK_CLOSE}`, 'g'), ' ')
      .replace(new RegExp(`[${PAGE_MARK_OPEN}${PAGE_MARK_CLOSE}]`, 'g'), '')
      .trim())
  const explicit = lines.map((line) =>
    line !== '' && EXPLICIT_PAGE_LINE.test(asciiDigits(foldMarks(line)).trim()))
  const out: string[] = []
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!
    if (line === '' || explicit[index]) continue
    if (BARE_PAGE_LINE.test(asciiDigits(foldMarks(line)).trim())) {
      let prev = index - 1
      while (prev >= 0 && lines[prev] === '') prev -= 1
      let next = index + 1
      while (next < lines.length && lines[next] === '') next += 1
      if ((prev >= 0 && explicit[prev]) || (next < lines.length && explicit[next])) continue
    }
    out.push(line)
  }
  return out
}

interface Token {
  text: string
  line: string
}

const toTokens = (lines: readonly string[]): Token[] => {
  const tokens: Token[] = []
  for (const line of lines) {
    const body = stripParagraphNumber(line)
    for (const raw of body.split(/\s+/)) {
      if (raw === '') continue
      tokens.push({ text: foldMarks(raw), line })
    }
  }
  return tokens
}

interface WordToken {
  type: 'equal' | 'delete' | 'insert'
  token: Token
}

// Linear-space diff (Hirschberg LCS): memory stays linear in the text length.
const diffMiddle = (a: readonly Token[], b: readonly Token[]): WordToken[] => {
  const n = a.length
  const m = b.length
  if (n === 0) return b.map((token) => ({ type: 'insert', token }))
  if (m === 0) return a.map((token) => ({ type: 'delete', token }))
  const small = n <= m ? a : b
  const large = n <= m ? b : a
  const smallTexts = new Set(small.map((token) => token.text))
  let shares = false
  for (const token of large) {
    if (smallTexts.has(token.text)) { shares = true; break }
  }
  if (!shares) {
    const out: WordToken[] = []
    for (const token of a) out.push({ type: 'delete', token })
    for (const token of b) out.push({ type: 'insert', token })
    return out
  }
  const ids = new Map<string, number>()
  const idOf = (text: string): number => {
    const found = ids.get(text)
    if (found !== undefined) return found
    const next = ids.size
    ids.set(text, next)
    return next
  }
  const aIds = new Int32Array(n)
  for (let i = 0; i < n; i += 1) aIds[i] = idOf(a[i]!.text)
  const bIds = new Int32Array(m)
  for (let j = 0; j < m; j += 1) bIds[j] = idOf(b[j]!.text)
  const out: WordToken[] = []
  const rowForward = (a0: number, a1: number, b0: number, b1: number): Int32Array => {
    const width = b1 - b0
    let prev = new Int32Array(width + 1)
    let curr = new Int32Array(width + 1)
    for (let i = a0; i < a1; i += 1) {
      const id = aIds[i]!
      curr[0] = 0
      for (let j = 0; j < width; j += 1) {
        if (id === bIds[b0 + j]!) curr[j + 1] = prev[j]! + 1
        else curr[j + 1] = curr[j]! >= prev[j + 1]! ? curr[j]! : prev[j + 1]!
      }
      const swap = prev
      prev = curr
      curr = swap
    }
    return prev
  }
  const rowBackward = (a0: number, a1: number, b0: number, b1: number): Int32Array => {
    const width = b1 - b0
    let prev = new Int32Array(width + 1)
    let curr = new Int32Array(width + 1)
    for (let i = a1 - 1; i >= a0; i -= 1) {
      const id = aIds[i]!
      curr[0] = 0
      for (let j = 0; j < width; j += 1) {
        if (id === bIds[b1 - 1 - j]!) curr[j + 1] = prev[j]! + 1
        else curr[j + 1] = curr[j]! >= prev[j + 1]! ? curr[j]! : prev[j + 1]!
      }
      const swap = prev
      prev = curr
      curr = swap
    }
    return prev
  }
  const solve = (a0: number, a1: number, b0: number, b1: number): void => {
    const countA = a1 - a0
    const countB = b1 - b0
    if (countA === 0) {
      for (let j = b0; j < b1; j += 1) out.push({ type: 'insert', token: b[j]! })
      return
    }
    if (countB === 0) {
      for (let i = a0; i < a1; i += 1) out.push({ type: 'delete', token: a[i]! })
      return
    }
    if (countA === 1) {
      let match = -1
      for (let j = b0; j < b1; j += 1) {
        if (aIds[a0] === bIds[j]) { match = j; break }
      }
      const token = a[a0]!
      if (match < 0) {
        out.push({ type: 'delete', token })
        for (let j = b0; j < b1; j += 1) out.push({ type: 'insert', token: b[j]! })
        return
      }
      for (let j = b0; j < match; j += 1) out.push({ type: 'insert', token: b[j]! })
      out.push({ type: 'equal', token })
      for (let j = match + 1; j < b1; j += 1) out.push({ type: 'insert', token: b[j]! })
      return
    }
    const midA = a0 + (countA >> 1)
    const left = rowForward(a0, midA, b0, b1)
    const right = rowBackward(midA, a1, b0, b1)
    let bestK = 0
    let best = -1
    for (let k = 0; k <= countB; k += 1) {
      const value = left[k]! + right[countB - k]!
      if (value > best) { best = value; bestK = k }
    }
    solve(a0, midA, b0, b0 + bestK)
    solve(midA, a1, b0 + bestK, b1)
  }
  solve(0, n, 0, m)
  return out
}


const diffTokens = (a: readonly Token[], b: readonly Token[]): WordToken[] => {
  let start = 0
  while (start < a.length && start < b.length && a[start]!.text === b[start]!.text) start += 1
  let endA = a.length
  let endB = b.length
  while (endA > start && endB > start && a[endA - 1]!.text === b[endB - 1]!.text) {
    endA -= 1
    endB -= 1
  }
  const out: WordToken[] = []
  for (let i = 0; i < start; i += 1) out.push({ type: 'equal', token: a[i]! })
  out.push(...diffMiddle(a.slice(start, endA), b.slice(start, endB)))
  for (let i = endA; i < a.length; i += 1) out.push({ type: 'equal', token: a[i]! })
  return out
}

const cleanToken = (token: string): string =>
  foldMarks(token).replace(/^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, '')

const normText = (text: string): string =>
  asciiDigits(foldMarks(text)).toLowerCase().replace(/\s+/g, ' ').trim()

const SIDE_WORDS = new Set([
  'petitioner', 'respondent', 'applicant', 'plaintiff', 'defendant', 'appellant', 'sender', 'addressee',
  'complainant', 'accused', 'informant', 'revisionist',
  'याचिकाकर्ता', 'प्रार्थी', 'प्रतिवादी', 'प्रत्यर्थी', 'आवेदक', 'वादी', 'परिवादी', 'अभियुक्त',
  'अपीलार्थी', 'विपक्षी', 'प्रेषक', 'प्राप्तकर्ता', 'पाने वाला', 'अभिवादक',
])

const RELIEF_WORDS = new Set([
  'quashed', 'dismissed', 'allowed', 'granted', 'refused', 'rejected', 'directed', 'declared', 'restrained',
  'खारिज', 'अस्वीकृत', 'स्वीकार', 'मंजूर', 'मंज़ूर', 'अनुमत', 'अनुमोदित', 'निरस्त', 'रद्द', 'प्रत्याख्यात',
  'निदेश', 'निर्देशित', 'घोषित', 'उद्घोषित', 'निषिद्ध',
])

const NOT_WORDS = new Set(['not', 'नहीं', 'नही'])

const COMMON_HI_WORDS = new Set([
  'याचिकाकर्ता', 'प्रार्थी', 'प्रतिवादी', 'प्रत्यर्थी', 'आवेदक', 'वादी', 'परिवादी', 'अभियुक्त',
  'की', 'का', 'के', 'को', 'में', 'पर', 'से', 'ने', 'और', 'यह', 'वह', 'एक', 'दो', 'तीन', 'चार', 'पांच',
  'है', 'हैं', 'था', 'थी', 'थे', 'हो', 'हुआ', 'हुई', 'गया', 'गई', 'जाता', 'जाती', 'किया', 'दिया',
  'दुकान', 'बाज़ार', 'आदेश', 'दिनांक', 'धारा', 'अधीन', 'पारित', 'माँग', 'नोटिस', 'जारी', 'भेजी',
  'अर्ध-न्यायिक', 'हवाला', 'याचिका', 'स्वीकार', 'रद्द', 'क्लर्क', 'सील', 'प्रति', 'प्राप्त', 'लिखा',
  'शुल्क', 'खजाने', 'रखा', 'धरा', 'आवेदन', 'खारिज', 'बनाम', 'रिट', 'संख्या', 'वर्ष', 'उच्च',
  'न्यायालय', 'इंदौर', 'खंड', 'माननीय', 'रुपये', 'रुपए', 'लाख', 'करोड़', 'करोड', 'हजार', 'हज़ार',
  'मत', 'विचार', 'सौ', 'पाँच', 'छह', 'सात', 'आठ', 'नौ', 'दस', 'बीस', 'तीस', 'चालीस', 'पचास',
  'साठ', 'सत्तर', 'अस्सी', 'नब्बे', 'अस्वीकृत', 'स्वीकार', 'मंजूर', 'मंज़ूर', 'अनुमत', 'अनुमोदित',
  'निरस्त', 'प्रत्याख्यात', 'निदेश', 'निर्देशित', 'घोषित', 'उद्घोषित', 'निषिद्ध',
  'अदालत', 'सुनवाई', 'सुनवायी', 'कहा', 'बोला', 'दस्तावेज़', 'कागज़', 'अनुसार', 'मुताबिक', 'समक्ष', 'सामने',
  'उसने', 'पढ़ा', 'नियम', 'मेरा', 'तथा', 'भी', 'हुए', 'कर', 'दिया', 'गई', 'गए', 'कोई', 'कुछ', 'सभी', 'जो',
])

const isLatinName = (token: string): boolean => /^\p{Lu}/u.test(token)

// A changed Devanagari word that is not ordinary vocabulary is taken for a name (a one-word name
// or a place); ordinary words stay folded as other.
const isHindiNameWord = (token: string): boolean =>
  /[\u0900-\u097F]/u.test(token) && !COMMON_HI_WORDS.has(token.toLowerCase())

const NUMBER_WORDS = new Set([
  'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety',
  'hundred', 'thousand', 'lakh', 'lakhs', 'lac', 'lacs', 'crore', 'crores',
  'एक', 'दो', 'तीन', 'चार', 'पाँच', 'पांच', 'छह', 'छः', 'सात', 'आठ', 'नौ', 'दस', 'बीस', 'तीस', 'चालीस',
  'पचास', 'साठ', 'सत्तर', 'अस्सी', 'नब्बे', 'सौ', 'हजार', 'हज़ार', 'लाख', 'करोड़', 'करोड',
])

const SECTION_MARK = /\b(?:section|sec\.?|article|regulation|rule)\b|धारा|अनुच्छेद|नियम/iu
const CASE_MARK = /\b(?:case|petition|appeal|application|no\.?|number|fir)\b|संख्या|क्रमांक/iu
const AMOUNT_MARK = /(?:₹|\brs\b\.?|rupees?|रुपये|रुपए|रु\.?|lakhs?|lacs?|crores?|thousand|hundred|लाख|करोड़|करोड|हज़ार|हजार|सौ|\bfees?\b|\bcosts?\b|शुल्क|खर्च)/iu

const DATE_NUM = /(?<!\d)\d{1,2}[./-]\d{1,2}[./-]\d{2,4}(?!\d)/
const MONTHS = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*'
const DATE_EN = new RegExp(
  `\\b\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTHS}\\.?,?\\s+\\d{2,4}\\b|\\b${MONTHS}\\.?\\s+\\d{1,2},?\\s+\\d{2,4}\\b`, 'iu')
const HI_MONTHS = '(?:जनवरी|फ़रवरी|फरवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|सितम्बर|अक्टूबर|अक्तूबर|नवंबर|नवम्बर|दिसंबर|दिसम्बर)'
const DATE_HI = new RegExp(`(?:${HI_MONTHS})\\s*\\d{1,2},?\\s*\\d{2,4}|\\d{1,2}\\s*(?:${HI_MONTHS})\\s*\\d{2,4}`, 'u')

const isDateText = (text: string): boolean => {
  const plain = asciiDigits(foldMarks(text))
  return DATE_NUM.test(plain) || DATE_EN.test(plain) || DATE_HI.test(plain)
}

const classify = (
  gone: readonly Token[],
  added: readonly Token[],
  line: string,
  nearby: string,
): { reason: FinalWordDiffReason; group: FinalWordDiffGroup } => {
  const goneText = gone.map((token) => token.text).join(' ')
  const addedText = added.map((token) => token.text).join(' ')
  const both = asciiDigits(foldMarks(`${goneText} ${addedText}`))
  const plainLine = asciiDigits(foldMarks(line))
  const plainNearby = asciiDigits(foldMarks(nearby))
  const rawTokens = [...gone, ...added].map((token) => cleanToken(token.text)).filter((token) => token !== '')
  const lowTokens = rawTokens.map((token) => token.toLowerCase())
  const hasDigit = /\d/.test(both)
  const numberToken = hasDigit || lowTokens.some((token) => NUMBER_WORDS.has(token))
  if (isDateText(goneText) || isDateText(addedText)) return { reason: 'date', group: 'check' }
  if (numberToken && SECTION_MARK.test(plainLine)) return { reason: 'section', group: 'check' }
  if (hasDigit && CASE_MARK.test(plainLine) && !AMOUNT_MARK.test(plainLine)) return { reason: 'case', group: 'check' }
  if (numberToken && (AMOUNT_MARK.test(plainLine) || AMOUNT_MARK.test(plainNearby) || AMOUNT_MARK.test(both))) return { reason: 'amount', group: 'check' }
  if (lowTokens.some((token) => NOT_WORDS.has(token))) return { reason: 'not', group: 'check' }
  if (lowTokens.some((token) => SIDE_WORDS.has(token))) return { reason: 'side', group: 'check' }
  if (lowTokens.some((token) => RELIEF_WORDS.has(token))) return { reason: 'relief', group: 'check' }
  if (rawTokens.some(isLatinName)) return { reason: 'name', group: 'check' }
  const goneHi = gone.map((token) => cleanToken(token.text)).filter(isHindiNameWord).length
  const addedHi = added.map((token) => cleanToken(token.text)).filter(isHindiNameWord).length
  if (goneHi >= 1 || addedHi >= 1) return { reason: 'name', group: 'check' }
  if (numberToken) return { reason: 'number', group: 'check' }
  return { reason: 'other', group: 'other' }
}

const factToken = (token: string): string => {
  // An amount is compared by its value: a currency mark joined to the figure, a closing dash and
  // thousands separators do not make a different number, and paise keep their places.
  const clean = cleanToken(token).replace(/^(?:₹|rs\.?|रु\.?|rupees?|inr)/iu, '')
  if (/^\d[\d,]*(?:\.\d+)?$/.test(clean)) {
    const [whole = '', frac] = clean.replace(/,/g, '').split('.')
    const digits = whole.replace(/^0+(?=\d)/, '')
    if (frac === undefined) return digits
    const paise = frac.replace(/0+$/, '')
    return paise === '' ? digits : `${digits}.${paise}`
  }
  return clean
}

const factTokensOf = (facts: ConfirmedFacts): Set<string> => {
  const set = new Set<string>()
  const list = Array.isArray(facts?.facts) ? facts.facts : []
  for (const fact of list) {
    if (typeof fact !== 'string') continue
    for (const token of normText(fact).split(' ')) {
      const clean = factToken(token)
      if (clean !== '') set.add(clean)
    }
  }
  return set
}

const factsHave = (factTokens: Set<string>, value: string): boolean => {
  const parts = normText(value).split(' ').map(factToken).filter((part) => part !== '')
  if (parts.length === 0) return false
  return parts.every((part) => factTokens.has(part))
}

const nearbyByLine = (producedLines: readonly string[], wordLines: readonly string[]): Map<string, string> => {
  const map = new Map<string, string>()
  const add = (lines: readonly string[]): void => {
    for (let index = 0; index < lines.length; index += 1) {
      const key = lineKey(lines[index]!)
      const near = [lines[index - 1], lines[index], lines[index + 1]]
        .filter((one): one is string => typeof one === 'string')
        .join(' ')
      map.set(key, `${map.get(key) ?? ''} ${near}`)
    }
  }
  add(producedLines)
  add(wordLines)
  return map
}

const toDifferences = (
  ops: readonly WordToken[],
  facts: ConfirmedFacts,
  nearby: ReadonlyMap<string, string>,
  producedLines: readonly string[],
): FinalWordDifference[] => {
  const factTokens = factTokensOf(facts)
  const differences: FinalWordDifference[] = []
  let index = 0
  while (index < ops.length) {
    if (ops[index]!.type === 'equal') {
      index += 1
      continue
    }
    const gone: Token[] = []
    const added: Token[] = []
    while (index < ops.length && ops[index]!.type !== 'equal') {
      const op = ops[index]!
      if (op.type === 'delete') gone.push(op.token)
      else added.push(op.token)
      index += 1
    }
    const goneText = gone.map((token) => token.text).join(' ')
    let addedText = added.map((token) => token.text).join(' ')
    let line = (gone.length > 0 && added.length === 0 ? gone[0]! : (added[0] ?? gone[0]!)).line
    // An added paragraph equal to a line the app already has can be matched token by token across
    // the line break, leaving a fragment of the next line in the quote. Quote the whole duplicated
    // line instead.
    if (added.length > 0 && gone.length === 0) {
      const byLine = new Map<string, number>()
      for (const token of added) byLine.set(token.line, (byLine.get(token.line) ?? 0) + 1)
      if (byLine.size > 1) {
        let bestLine = ''
        let bestCount = 0
        for (const [candidate, count] of byLine) {
          if (count > bestCount) { bestLine = candidate; bestCount = count }
        }
        const body = stripParagraphNumber(bestLine).trim()
        const bodyKey = lineKey(body)
        if (body !== '' && producedLines.some((one) => lineKey(stripParagraphNumber(one)) === bodyKey)) {
          addedText = foldMarks(body)
          line = bestLine
        }
      }
    }
    const change: FinalWordDiffChange = gone.length > 0 && added.length > 0 ? 'changed'
      : gone.length > 0 ? 'removed' : 'added'
    const { reason, group } = classify(gone, added, line, nearby.get(lineKey(line)) ?? line)
    const notInFacts = change === 'removed'
      ? !factsHave(factTokens, goneText)
      : !factsHave(factTokens, addedText)
    differences.push({ change, group, reason, gone: goneText, added: addedText, line, notInFacts })
  }
  return differences
}

export const compareFinalWord = (produced: string, word: string, facts: ConfirmedFacts): FinalWordDiffResult => {
  if (typeof produced !== 'string' || produced.trim() === '') return { noDraft: true }
  const producedLines = splitClean(produced)
  // A running header has no typed paragraph number, so its copies are counted by the line without
  // one: a numbered paragraph of the Word file that only changed its number is not a header.
  const headerLineKey = (line: string): string => lineKey(stripParagraphNumber(line))
  const producedCounts = new Map<string, number>()
  for (const line of producedLines) {
    const key = headerLineKey(line)
    producedCounts.set(key, (producedCounts.get(key) ?? 0) + 1)
  }
  const wordRaw = splitClean(typeof word === 'string' ? word : '')
  const wordCounts = new Map<string, number>()
  for (const line of wordRaw) {
    const key = headerLineKey(line)
    wordCounts.set(key, (wordCounts.get(key) ?? 0) + 1)
  }
  const seen = new Map<string, number>()
  const wordLines: string[] = []
  let lastKeptKey = ''
  for (let index = 0; index < wordRaw.length; index += 1) {
    const line = wordRaw[index]!
    const key = headerLineKey(line)
    const total = wordCounts.get(key) ?? 0
    const allowed = producedCounts.get(key) ?? 0
    const already = seen.get(key) ?? 0
    seen.set(key, already + 1)
    // A running header sits at the start of a page and repeats across pages: its extra copies are
    // dropped. One extra copy is a duplicated paragraph and is listed; a copy at the very end or
    // next to itself is new words and is listed too.
    const next = index + 1 < wordRaw.length ? wordRaw[index + 1]! : null
    const startsPage = next !== null && headerLineKey(next) !== key
    const extra = total - allowed
    const headerRepeat = key !== '' && key !== lastKeptKey && startsPage
      && extra >= 2 && total >= 2 && already >= allowed
    if (headerRepeat) continue
    wordLines.push(line)
    lastKeptKey = key
  }
  const ops = diffTokens(toTokens(producedLines), toTokens(wordLines))
  const differences = toDifferences(ops, facts, nearbyByLine(producedLines, wordLines), producedLines)
  const check = differences.filter((one) => one.group === 'check').length
  const other = differences.filter((one) => one.group === 'other').length
  return { differences, check, other }
}
