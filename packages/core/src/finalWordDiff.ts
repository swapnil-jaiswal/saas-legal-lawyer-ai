// Compare the text the app produced for download with the finished Word file, paragraph by paragraph, and list every
// difference. Formatting alone (whitespace, line breaks, smart quotes, dash kinds) is not a difference. The body of the
// file is compared; headers, footers and page numbers live in their own parts and are not read. A body paragraph that
// merely looks like a page line is still listed, sorted into group 'page'. Rules only sort a difference into 'check',
// 'other' or 'page'; they never hide one. Pure code: no model call.
import { PAGE_MARK_CLOSE, PAGE_MARK_OPEN } from './pageFieldText'

/** The confirmed facts of the matter, each as the advocate confirmed it, and the case's own list of names. */
export interface ConfirmedFacts {
  readonly facts: readonly string[]
  /** Party names and aliases and persons of the case register, in any language. */
  readonly names?: readonly string[]
}

export type FinalWordDiffChange = 'removed' | 'added' | 'changed'
export type FinalWordDiffGroup = 'check' | 'other' | 'page'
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
  /** The line the difference is on: the Word file's raw paragraph, or the app text's raw paragraph for a removal. */
  line: string
  /** True when a check item's new (added) value is not among the confirmed facts. */
  notInFacts: boolean
}

export type FinalWordDiffResult =
  | { noDraft: true }
  | { noDraft?: false; differences: FinalWordDifference[]; check: number; other: number; page: number }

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

// One Word paragraph may hold several typed numbered paragraphs run together. For sorting only, the classify rules
// look at the numbered part that holds the changed words; the raw paragraph is still what is shown to the advocate.
const NUMBERED_START = /(?:^|\s)(?=(?:[0-9]{1,4}|[\u0966-\u096F]{1,4})[.)]\s)/gu
const numberedContext = (line: string, words: readonly string[]): string => {
  const starts: number[] = []
  for (const match of line.matchAll(NUMBERED_START)) {
    const at = match.index + (match[0].length - (match[0].trim().length === 0 ? 1 : 0))
    starts.push(at)
  }
  if (starts.length < 2 || words.length === 0) return line
  for (let i = 0; i < starts.length; i += 1) {
    const from = starts[i]!
    const to = i + 1 < starts.length ? starts[i + 1]! : line.length
    const part = line.slice(from, to).trim()
    if (words.every((word) => part.includes(word))) return part
  }
  return line
}

const isPageLine = (raw: string): boolean => {
  const flat = asciiDigits(foldMarks(raw)).replace(/\s+/g, ' ').trim()
  if (flat === '') return false
  return EXPLICIT_PAGE_LINE.test(flat) || BARE_PAGE_LINE.test(flat)
}

interface Paragraph {
  /** The paragraph exactly as the text has it, for showing to the advocate. */
  raw: string
  /** Folded marks, collapsed spaces, ASCII digits and one leading paragraph number off, for comparing only. */
  key: string
  /** The words of the key, for the half-overlap pairing only. */
  words: string[]
}

const paragraphsOf = (text: string): Paragraph[] => {
  if (typeof text !== 'string') return []
  const out: Paragraph[] = []
  const marked = new RegExp(`${PAGE_MARK_OPEN}[^${PAGE_MARK_CLOSE}]*${PAGE_MARK_CLOSE}`, 'g')
  const marks = new RegExp(`[${PAGE_MARK_OPEN}${PAGE_MARK_CLOSE}]`, 'g')
  for (const original of text.split(/\r?\n/)) {
    let raw = original
    if (raw.includes(PAGE_MARK_OPEN) || raw.includes(PAGE_MARK_CLOSE)) {
      raw = raw.replace(marked, ' ').replace(marks, '').trim()
    }
    if (raw.trim() === '') continue
    const flat = asciiDigits(foldMarks(raw)).replace(/\s+/g, ' ').trim()
    const key = stripParagraphNumber(flat)
    out.push({ raw, key, words: key.split(' ').filter((word) => word !== '') })
  }
  return out
}

interface Token {
  /** The word as the text has it, for showing to the advocate. */
  text: string
  /** The word with quotes and dashes made equal, for comparing only. */
  key: string
  line: string
}

const wordTokensOf = (paragraph: Paragraph, line: string): Token[] => {
  const tokens: Token[] = []
  const body = stripParagraphNumber(paragraph.raw)
  for (const raw of body.split(/\s+/)) {
    if (raw === '') continue
    tokens.push({ text: raw, key: asciiDigits(foldMarks(raw)), line })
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
  const smallTexts = new Set(small.map((token) => token.key))
  let shares = false
  for (const token of large) {
    if (smallTexts.has(token.key)) { shares = true; break }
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
  for (let i = 0; i < n; i += 1) aIds[i] = idOf(a[i]!.key)
  const bIds = new Int32Array(m)
  for (let j = 0; j < m; j += 1) bIds[j] = idOf(b[j]!.key)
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
  let endA = a.length
  let endB = b.length
  while (endA > 0 && endB > 0 && a[endA - 1]!.key === b[endB - 1]!.key) {
    endA -= 1
    endB -= 1
  }
  let start = 0
  while (start < endA && start < endB && a[start]!.key === b[start]!.key) start += 1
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

const nameWord = (text: string): string => cleanToken(foldMarks(text)).toLowerCase()

/** Every word of the case's own names: party names, aliases and persons of the register. */
const nameWordsOf = (facts: ConfirmedFacts): Set<string> => {
  const set = new Set<string>()
  const list = Array.isArray(facts?.names) ? facts.names : []
  for (const name of list) {
    if (typeof name !== 'string') continue
    for (const token of name.split(/\s+/)) {
      const clean = nameWord(token)
      if (clean !== '') set.add(clean)
    }
  }
  return set
}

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
  nameWords: ReadonlySet<string>,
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
  if (lowTokens.some((token) => nameWords.has(token))) {
    return { reason: 'name', group: 'check' }
  }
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

const overlapOf = (a: Paragraph, b: Paragraph): number => {
  const total = a.words.length + b.words.length
  if (total === 0) return 0
  const counts = new Map<string, number>()
  for (const word of a.words) counts.set(word, (counts.get(word) ?? 0) + 1)
  let common = 0
  for (const word of b.words) {
    const left = counts.get(word) ?? 0
    if (left > 0) {
      common += 1
      counts.set(word, left - 1)
    }
  }
  return (2 * common) / total
}

const toDifferences = (
  produced: readonly Paragraph[],
  word: readonly Paragraph[],
  facts: ConfirmedFacts,
  nearby: ReadonlyMap<string, string>,
): FinalWordDifference[] => {
  const factTokens = factTokensOf(facts)
  const nameWords = nameWordsOf(facts)
  const differences: FinalWordDifference[] = []

  const pushDifference = (
    change: FinalWordDiffChange,
    goneText: string,
    addedText: string,
    line: string,
    goneTokens: readonly Token[],
    addedTokens: readonly Token[],
    notInFacts: boolean,
    contextLine: string = line,
  ): void => {
    let group: FinalWordDiffGroup
    let reason: FinalWordDiffReason
    if (isPageLine(line)) {
      group = 'page'
      reason = 'other'
    } else {
      const sorted = classify(goneTokens, addedTokens, contextLine, nearby.get(lineKey(line)) ?? line, nameWords)
      group = sorted.group
      reason = sorted.reason
    }
    differences.push({ change, group, reason, gone: goneText, added: addedText, line, notInFacts })
  }

  const emitChangedPair = (removedPara: Paragraph, addedPara: Paragraph): void => {
    const aTokens = wordTokensOf(removedPara, removedPara.raw)
    const bTokens = wordTokensOf(addedPara, addedPara.raw)
    const ops = diffTokens(aTokens, bTokens)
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
      if (gone.length === 0 && added.length === 0) continue
      const goneText = gone.map((token) => token.text).join(' ')
      const addedText = added.map((token) => token.text).join(' ')
      const change: FinalWordDiffChange = gone.length > 0 && added.length > 0 ? 'changed'
        : gone.length > 0 ? 'removed' : 'added'
      const line = change === 'removed' ? removedPara.raw : addedPara.raw
      const notInFacts = change === 'removed'
        ? !factsHave(factTokens, goneText)
        : !factsHave(factTokens, addedText)
      const shown = (change === 'removed' ? gone : added).map((token) => token.text)
      pushDifference(change, goneText, addedText, line, gone, added, notInFacts, numberedContext(line, shown))
    }
  }

  const emitRemovedParagraph = (para: Paragraph): void => {
    const tokens = wordTokensOf(para, para.raw)
    pushDifference('removed', para.raw, '', para.raw, tokens, [], !factsHave(factTokens, para.raw))
  }

  const emitAddedParagraph = (para: Paragraph): void => {
    const tokens = wordTokensOf(para, para.raw)
    pushDifference('added', '', para.raw, para.raw, [], tokens, !factsHave(factTokens, para.raw))
  }

  const processGap = (removed: Paragraph[], added: Paragraph[]): void => {
    if (removed.length === 0 && added.length === 0) return
    const usedRemoved = new Array<boolean>(removed.length).fill(false)
    const usedAdded = new Array<boolean>(added.length).fill(false)

    // A split (one paragraph becomes two lines) or a join (two lines become one) gives no difference.
    // A page-shaped line between the two content lines does not break the pair; it is sorted later as a page line.
    let matched = true
    while (matched) {
      matched = false
      outerAdded: for (let i = 0; i < added.length; i += 1) {
        if (usedAdded[i] || isPageLine(added[i]!.raw)) continue
        let joined = added[i]!.key
        for (let j = i + 1; j < added.length; j += 1) {
          if (usedAdded[j]) break
          if (isPageLine(added[j]!.raw)) continue
          joined = `${joined} ${added[j]!.key}`
          const ri = removed.findIndex((one, at) => !usedRemoved[at] && one.key === joined)
          if (ri >= 0) {
            for (let k = i; k <= j; k += 1) if (!isPageLine(added[k]!.raw)) usedAdded[k] = true
            usedRemoved[ri] = true
            matched = true
            break outerAdded
          }
        }
      }
      if (matched) continue
      outerRemoved: for (let i = 0; i < removed.length; i += 1) {
        if (usedRemoved[i] || isPageLine(removed[i]!.raw)) continue
        let joined = removed[i]!.key
        for (let j = i + 1; j < removed.length; j += 1) {
          if (usedRemoved[j]) break
          if (isPageLine(removed[j]!.raw)) continue
          joined = `${joined} ${removed[j]!.key}`
          const ai = added.findIndex((one, at) => !usedAdded[at] && one.key === joined)
          if (ai >= 0) {
            for (let k = i; k <= j; k += 1) if (!isPageLine(removed[k]!.raw)) usedRemoved[k] = true
            usedAdded[ai] = true
            matched = true
            break outerRemoved
          }
        }
      }
    }

    // Each remaining removed paragraph is paired with the first later added paragraph that shares at least half.
    const pairedWith = new Array<number>(removed.length).fill(-1)
    const pairedAdded = new Array<boolean>(added.length).fill(false)
    for (let ri = 0; ri < removed.length; ri += 1) {
      if (usedRemoved[ri]) continue
      for (let ai = 0; ai < added.length; ai += 1) {
        if (usedAdded[ai] || pairedAdded[ai]) continue
        if (overlapOf(removed[ri]!, added[ai]!) >= 0.5) {
          pairedWith[ri] = ai
          pairedAdded[ai] = true
          break
        }
      }
    }

    for (let ri = 0; ri < removed.length; ri += 1) {
      if (usedRemoved[ri]) continue
      const ai = pairedWith[ri] ?? -1
      if (ai >= 0) emitChangedPair(removed[ri]!, added[ai]!)
      else emitRemovedParagraph(removed[ri]!)
    }
    for (let ai = 0; ai < added.length; ai += 1) {
      if (usedAdded[ai] || pairedAdded[ai]) continue
      emitAddedParagraph(added[ai]!)
    }
  }

  const paraToken = (para: Paragraph): Token => ({ text: para.raw, key: para.key, line: para.raw })
  const producedTokens = produced.map(paraToken)
  const wordTokens = word.map(paraToken)
  const ops = diffTokens(producedTokens, wordTokens)
  let removed: Paragraph[] = []
  let added: Paragraph[] = []
  for (const op of ops) {
    if (op.type === 'equal') {
      processGap(removed, added)
      removed = []
      added = []
    } else if (op.type === 'delete') {
      const at = producedTokens.indexOf(op.token)
      const para = at >= 0 ? produced[at]! : { raw: op.token.text, key: op.token.key, words: op.token.key.split(' ').filter((word) => word !== '') }
      removed.push(para)
    } else {
      const at = wordTokens.indexOf(op.token)
      const para = at >= 0 ? word[at]! : { raw: op.token.text, key: op.token.key, words: op.token.key.split(' ').filter((word) => word !== '') }
      added.push(para)
    }
  }
  processGap(removed, added)
  return differences
}

export const compareFinalWord = (produced: string, word: string, facts: ConfirmedFacts): FinalWordDiffResult => {
  if (typeof produced !== 'string' || produced.trim() === '') return { noDraft: true }
  const producedParas = paragraphsOf(produced)
  const wordParas = paragraphsOf(typeof word === 'string' ? word : '')
  const differences = toDifferences(
    producedParas,
    wordParas,
    facts,
    nearbyByLine(producedParas.map((para) => para.raw), wordParas.map((para) => para.raw)),
  )
  const check = differences.filter((one) => one.group === 'check').length
  const other = differences.filter((one) => one.group === 'other').length
  const page = differences.filter((one) => one.group === 'page').length
  return { differences, check, other, page }
}
