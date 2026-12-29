// S1-2 PAGES: reading order of a PDF page's text items, the scanned and old font Hindi checks, Word and text
// paragraphs as numbered units, and the refs that were not read. English helper only: no i18n, no DOM, no pdfjs.
import type { DocumentFromParagraphsFn, LooksLikeLegacyHindiFn, OrderPageTextFn, PageStatusFn, PlaceRef, PdfTextItem,
  ReadDocument, UnreadRefsFn, DescribeRefsFn } from './contract'
import { SCANNED_MIN_CHARS } from './contract'

// ---- reading order ----

interface Line { y: number; height: number; items: PdfTextItem[] }

/** A height we can trust for the "half the item height" rule; pdfjs always gives one but a zero must not merge all. */
function heightOf(item: PdfTextItem): number {
  const h = typeof item.height === 'number' && Number.isFinite(item.height) ? Math.abs(item.height) : 0
  return h > 0 ? h : 10
}

function widthOf(item: PdfTextItem): number {
  if (typeof item.width === 'number' && Number.isFinite(item.width) && item.width > 0) return item.width
  return item.str.length * heightOf(item) * 0.5
}

const endOf = (item: PdfTextItem): number => item.x + widthOf(item)
const blank = (str: string): boolean => typeof str !== 'string' || str.trim() === ''
/** An item with no place on the page cannot be read in order: it is dropped, never guessed at. */
const placed = (item: PdfTextItem): boolean =>
  !!item && typeof item.str === 'string' && Number.isFinite(item.x) && Number.isFinite(item.y)

/** A raised 'th' of '12th' sits too high to share its number's line by height: it is set down beside that number. */
function lowerOrdinals(items: PdfTextItem[]): PdfTextItem[] {
  return items.map((item) => {
    if (!/^(?:st|nd|rd|th)$/.test(item.str.trim())) return item
    const height = heightOf(item)
    const number = items.find((other) => /\d$/.test(other.str) && height < 0.85 * heightOf(other)
      && Math.abs(item.x - endOf(other)) <= 0.2 * heightOf(other)
      && item.y > other.y && item.y - other.y < 0.6 * heightOf(other))
    return number ? { ...item, y: number.y } : item
  })
}

/** Groups items into lines: items whose y differ by less than half the item height share a line. y grows upwards. */
function groupLines(items: readonly PdfTextItem[]): Line[] {
  const kept = lowerOrdinals(items.filter((item) => placed(item) && !blank(item.str)))
  // top of the page downwards; inside one y, left to right
  const sorted = [...kept].sort((a, b) => (b.y - a.y) || (a.x - b.x))
  const lines: Line[] = []
  for (const item of sorted) {
    const height = heightOf(item)
    const last = lines[lines.length - 1]
    if (last && Math.abs(last.y - item.y) < 0.5 * Math.min(height, last.height)) {
      last.items.push(item)
      if (height > last.height) { last.y = item.y; last.height = height }
    } else {
      lines.push({ y: item.y, height, items: [item] })
    }
  }
  for (const line of lines) line.items.sort((a, b) => a.x - b.x)
  return lines
}

/** One line left to right. A space goes between two runs when they sat apart or when the runs carried one. */
function lineText(line: Line): string {
  let out = ''
  let prevEnd = 0
  let prevRaw = ''
  let prevHeight = 0
  for (const item of line.items) {
    const raw = item.str
    const text = raw.trim()
    if (text === '') continue
    if (out === '') {
      out = text
    } else {
      const gap = item.x - prevEnd
      const room = 0.25 * Math.min(heightOf(item), prevHeight || heightOf(item))
      const spaced = /\s$/.test(prevRaw) || /^\s/.test(raw) || gap > room
      out += (spaced ? ' ' : '') + text
    }
    prevRaw = raw
    prevEnd = endOf(item)
    prevHeight = heightOf(item)
  }
  return out
}

/** Where the largest gap sits inside a line, when that gap is wide enough to be a gutter. */
function widestGap(line: Line, minGap: number): number | null {
  let best: number | null = null
  let widest = 0
  for (let i = 1; i < line.items.length; i++) {
    const prev = line.items[i - 1]
    const cur = line.items[i]
    if (!prev || !cur) continue
    const gap = cur.x - endOf(prev)
    if (gap >= minGap && gap > widest) {
      widest = gap
      best = (endOf(prev) + cur.x) / 2
    }
  }
  return best
}

/**
 * The x of a gutter that most lines share, or null. A gap counts only when it is wider than 5 percent of the page and
 * most lines have one near the same x, so one wide title line never splits a page.
 */
function findGutter(lines: Line[], pageWidth: number): number | null {
  const tol = pageWidth * 0.05
  const minGap = pageWidth * 0.05
  const mids: number[] = []
  for (const line of lines) {
    const mid = widestGap(line, minGap)
    if (mid !== null) mids.push(mid)
  }
  if (mids.length * 2 <= lines.length) return null
  if (lines.length < 3 || mids.length < 2) return null   // one wide line never splits a page
  let best: { x: number; count: number } = { x: 0, count: 0 }
  for (const mid of mids) {
    let sum = 0
    let count = 0
    for (const other of mids) {
      if (Math.abs(other - mid) <= tol) { sum += other; count += 1 }
    }
    if (count > best.count) best = { x: sum / count, count }
  }
  return best.count * 2 > lines.length ? best.x : null
}

/** Splits the lines at the gutter: left part, right part, and the lines that cross it whole. */
function splitAtGutter(lines: Line[], gutter: number, pageWidth: number):
  { left: Line[]; right: Line[]; spanning: Line[] } {
  const tol = pageWidth * 0.05
  const left: Line[] = []
  const right: Line[] = []
  const spanning: Line[] = []
  for (const line of lines) {
    let cut = -1
    for (let i = 1; i < line.items.length; i++) {
      const prev = line.items[i - 1]
      const cur = line.items[i]
      if (!prev || !cur) continue
      const mid = (endOf(prev) + cur.x) / 2
      if (Math.abs(mid - gutter) <= tol) { cut = i; break }
    }
    if (cut > 0) {
      left.push({ ...line, items: line.items.slice(0, cut) })
      right.push({ ...line, items: line.items.slice(cut) })
    } else if (line.items.every((item) => endOf(item) <= gutter)) {
      left.push(line)
    } else if (line.items.every((item) => item.x >= gutter)) {
      right.push(line)
    } else {
      spanning.push(line)   // a title or a note that runs across both columns
    }
  }
  return { left, right, spanning }
}

// Words legal English writes with a hyphen: a line that ends at that hyphen has not broken a word, and the hyphen
// stays. A closed list on purpose: each pair is certain, and any other line-end hyphen is joined as before.
const WRITTEN_HYPHENS: readonly (readonly [string, string])[] = [
  ['cross', 'examin|objection|appeal|reference'],
  ['non', '(?:bailable|cognizable|compliance|joinder|appearance|payment|compoundable|applicants?)(?![\\p{L}])'],
  ['self', '(?:acquired|help|defence|evident|explanatory|contained|incrimination|attested|employed|made|serving)(?![\\p{L}])'],
  ['co', '(?:accused|owners?|sharers?|operative|defendants?|convicts?|petitioners?|respondents?)(?![\\p{L}])'],
  ['ex', '(?:parte|gratia|officio)(?![\\p{L}])'],
  ['sub', '(?:sections?|rules?|clauses?|inspector|registrar|paragraphs?|tenants?)(?![\\p{L}])'],
  ['[\\p{L}]-in', '(?:law|chief)(?![\\p{L}])'],
  ['[\\p{L}]', 'in-(?:law|chief)(?![\\p{L}])'],
  ['vis-[a\u00e0]', 'vis(?![\\p{L}])'],
  ['vis', '[a\u00e0]-vis(?![\\p{L}])'],
  ['counter', 'affidavits?(?![\\p{L}])'],
  ['court', 'fees?(?![\\p{L}])'],
  ['e', '(?:filings?|sign(?:ed|ing)?|stamp(?:ed|s)?)(?![\\p{L}])'],
  ['well', 'settled(?![\\p{L}])'],
  ['above', '(?:named|mentioned)(?![\\p{L}])'],
  ['para', 'wise(?![\\p{L}])'],
  ['element', 'wise(?![\\p{L}])'],
  ['section', 'wise(?![\\p{L}])'],
  ['issue', 'wise(?![\\p{L}])'],
  ['party', 'wise(?![\\p{L}])'],
  ['post', 'dated(?![\\p{L}])'],
]
const WRITTEN_BREAK = new RegExp(WRITTEN_HYPHENS
  .map(([before, after]) => {
    // A short first half must be a whole word: the end of a longer word ('pro-duced') is not 'co' or 'ex'.
    const whole = before.startsWith('[') ? '' : '(?<![\\p{L}])'
    const first = before.replace(/^([a-z])/, (c) => `[${c}${c.toUpperCase()}]`)
    return `(?<=${whole}${first}-)\\n(?=${after})`
  })
  .join('|'), 'gu')

/**
 * Lines of one block as text. A hyphen at a line end before a lower case letter is one word broken in two, save in a
 * word that is written with that hyphen ('cross-examination', 'sister-in-law'): there only the line end goes.
 */
function blockText(lines: readonly Line[]): string {
  return lines.map(lineText).filter((part) => part !== '').join('\n')
    .replace(WRITTEN_BREAK, '').replace(/-\n(?=\p{Ll})/gu, '')
}

export const orderPageText: OrderPageTextFn = (items) => {
  const lines = groupLines(items ?? [])
  if (lines.length === 0) return ''
  let sections: Line[][] = [lines]
  const pageWidth = lines.reduce((max, line) => line.items.reduce((m, item) => Math.max(m, endOf(item)), max), 0)
  if (pageWidth > 0) {
    const gutter = findGutter(lines, pageWidth)
    if (gutter !== null) {
      const { left, right, spanning } = splitAtGutter(lines, gutter, pageWidth)
      if (left.length > 0 && right.length > 0) {
        // a title or a note that runs across both columns keeps its own place; the two columns are read one by one
        const columnTop = Math.max(...[...left, ...right].map((line) => line.y))
        sections = [
          spanning.filter((line) => line.y >= columnTop),
          left,
          right,
          spanning.filter((line) => line.y < columnTop),
        ].filter((section) => section.length > 0)
      }
    }
  }
  return sections.map(blockText).filter((part) => part !== '').join('\n')
}

// ---- page status and old font Hindi ----

const DEVANAGARI = /[\u0900-\u097F]/g
const LATIN = /[A-Za-z]/g

const countOf = (text: string, re: RegExp): number => (text.match(re) ?? []).length

// English legal abbreviations and unit forms that old font Hindi must not read as capitals typed in a word. A closed
// list: each entry is compared as a whole token after the edge punctuation is gone, and a listed token says nothing
// either way (it is left out of the score and out of the count the score is divided by).
const ENGLISH_ABBREVIATIONS: ReadonlySet<string> = new Set([
  // Statutes and reports
  'Cr.P.C.', 'C.P.C.', 'I.P.C.', 'CrPC', 'CPC', 'IPC', 'INV', 'AIR', 'SCC', 'SLP(C)', 'W.P.(C)', 'C.C.', 'C.M.P.',
  'I.A.', 'O.A.', 'T.A.', 'K.P.', 'P.F.', 's.', 'ss.', 'r.', 'rr.', 'O.', 'No.', 'NO', 'Exs.', 'Grs.',
  // Officers, parties and evidence
  'PWs', 'DWs', 'FIRs', 'LRs', 'Ors.', 'Anr.', 'IO', 'SHO', 'CJM', 'ASJ', 'PO', 'AO', 'TO', 'PF', 'POs', 'AOs', 'TOs',
  'PFs', 'SOs', 'HODs', 'JEs', 'AEs', 'DEOs', 'UDCs', 'LDCs', 'KWs', 'KFs', 'FIs', 'FKs', 'MOs', 'PSUs', 'LLPs',
  // Departments, instruments and units
  'w.e.f.', 'u/s', 'i.e.', 'DoPT', 'MoU', 'MoEF', 'GoI', 'DoT', 'PoA', 'SoS', 'NoC', 'SOPs', 'NHAI', 'kWh', 'LLB',
  'PhD', 'LtCol',
])

// Edge punctuation goes in any order: 'Cr.P.C.;' is 'Cr.P.C' as much as 'Cr.P.C.' is, so a listed form matches both.
const stripEdges = (raw: string): string => {
  let token = raw
  for (;;) {
    const next = token.replace(/^[.,:!?"'([]+/, '').replace(/[,.:!?"')\];]+$/, '')
    if (next === token) return token
    token = next
  }
}
const LISTED: ReadonlySet<string> = new Set([...ENGLISH_ABBREVIATIONS].map(stripEdges))

// On a short page the listed forms leave a few words, and a stray 'k' or 'f' in an ordinary English word (affidavit,
// offence, bookkeeping) must not decide alone. So few words are judged by signs English writing does not have: a
// letter pair no English word has, a word with no vowel, or a sign or a capital inside the word.
const NON_ENGLISH_PAIRS = /q(?!u)|lq|kj|j[bcdfghjklmnpqrstvwxz]|vk|vf|vd|fj|zd|zk|tk|yk/
const OLD_FONT_SIGNS = /[;{}¼½`="]/             // kept inside a word only; the edges were stripped
// English titles and units written with no vowel letter, so the vowel test leaves them alone.
const ENGLISH_CONSONANT_FORMS: ReadonlySet<string> = new Set([
  'mr', 'mrs', 'ms', 'dr', 'st', 'jr', 'sr', 'vs', 'rs', 'kg', 'km', 'cm', 'mm', 'ft', 'lb', 'lbs', 'hr', 'hrs', 'yr',
  'yrs', 'pc', 'pcs', 'pt', 'pts', 'sq', 'kms', 'cms', 'mms', 'sqm', 'sqft',
])

const hasOldFontSign = (token: string): boolean => {
  if (token.length < 2) return false
  const lower = token.toLowerCase()
  if (OLD_FONT_SIGNS.test(token) || /[HF]k/.test(token)) return true
  if (!/[a-z]/.test(token)) return NON_ENGLISH_PAIRS.test(lower)
  if (/[A-Z]/.test(token.slice(1))) return true
  if (!/[aeiouy]/.test(lower) && !ENGLISH_CONSONANT_FORMS.has(lower)) return true
  return NON_ENGLISH_PAIRS.test(lower)
}

/**
 * Old non Unicode Hindi fonts (Kruti Dev, Chanakya and the like) type Devanagari as Latin letters. The text then holds
 * ';', '{', '¼' and '½' inside words, capitals in the middle of a word and stray k and f. A page is flagged only when
 * that pattern is the rule and not the exception, so English with semicolons, citations and numbers stays read.
 */
export const looksLikeLegacyHindi: LooksLikeLegacyHindiFn = (text) => {
  if (typeof text !== 'string' || text === '') return false
  // Unicode Hindi is readable. A little of it beside a page of Latin letters (a stamp, a page number) says nothing
  // about the rest, so it counts only from one Devanagari sign to four Latin letters.
  if (countOf(text, DEVANAGARI) * 4 >= Math.max(1, countOf(text, LATIN))) return false
  const tokens: string[] = []
  let words = 0
  for (const raw of text.split(/\s+/)) {
    if (raw === '') continue
    // English punctuation at the edges goes; ';' at the end of a word is an English semicolon, not a typed य
    const token = stripEdges(raw)
    if (!/[A-Za-z]/.test(token)) continue          // numbers, dates and dots say nothing either way
    words += 1
    if (LISTED.has(token)) continue                 // a listed English abbreviation says nothing either way
    tokens.push(token)
  }
  // A page of fewer than five words is too short to judge. The listed ones count here, so a short page in the old font
  // stays recognised when most of it is citations; a page of nothing but listed ones is English.
  if (words < 5 || tokens.length === 0) return false
  // Fewer than five words are left unlisted: judge that handful by its signs, not by the stray k and f score.
  if (tokens.length < 5) return tokens.some(hasOldFontSign)
  let score = 0
  for (const token of tokens) {
    const hasLower = /[a-z]/.test(token)
    for (let i = 0; i < token.length; i++) {
      const c = token.charAt(i)
      if (c === '¼' || c === '½' || c === '{' || c === '}') score += 3
      else if (c === ';') score += 3                 // only kept inside a word; edges were stripped
      else if (c >= 'A' && c <= 'Z' && i > 0 && hasLower) score += 2
      else if (c === 'k' || c === 'f') score += 0.5
    }
  }
  return score / tokens.length >= 0.8
}

// A PDF whose Hindi font carries a broken character map gives control characters where matras and conjuncts stood,
// and the words around them come out wrong. Only one that touches a Hindi letter or sign counts: a page or line break of
// the file is no sign of it.
// eslint-disable-next-line no-control-regex
const CONTROLS = /(?<=[\u0900-\u097F])[\u0001-\u0008\u000e-\u001f]|[\u0001-\u0008\u000e-\u001f](?=[\u0900-\u097F])/gu

function looksLikeBrokenHindi(text: string): boolean {
  const controls = countOf(text, CONTROLS)
  return controls >= 5 && controls * 100 >= countOf(text, DEVANAGARI) && countOf(text, DEVANAGARI) >= countOf(text, LATIN)
}

export const pageStatus: PageStatusFn = (text) => {
  const str = typeof text === 'string' ? text : ''
  if (looksLikeLegacyHindi(str) || looksLikeBrokenHindi(str)) return 'unreadable'
  // A Hindi vowel sign or halant is a mark of its own and counts too: a short Hindi page is as readable as an English one.
  // Never more marks than letters: a text layer that lost its consonants is only signs, and that page was not read.
  const base = countOf(str, /\p{L}/gu)
  const letters = base + Math.min(base, countOf(str, /\p{M}/gu))
  const digits = countOf(str, /\p{N}/gu)
  const total = letters + digits
  if (total < SCANNED_MIN_CHARS) return 'scanned'
  // a page of numbers, dots and dashes is the debris of a scan, not a page that was read
  if (letters < SCANNED_MIN_CHARS && digits >= letters * 4) return 'scanned'
  return 'read'
}

// ---- Word and text paragraphs ----

export const documentFromParagraphs: DocumentFromParagraphsFn = (name, source, paragraphs) => {
  const pages: ReadDocument['pages'] = []
  let n = 0
  for (const paragraph of paragraphs ?? []) {
    if (typeof paragraph !== 'string' || paragraph.trim() === '') continue
    n += 1
    const legacy = looksLikeLegacyHindi(paragraph)
    pages.push({
      ref: { kind: 'para', n },
      status: legacy ? 'unreadable' : 'read',        // a paragraph is never 'scanned'
      text: legacy ? '' : paragraph,
    })
  }
  return { name, source, pages }
}

// ---- refs that were not read, and how to name them ----

export const unreadRefs: UnreadRefsFn = (doc) =>
  (doc?.pages ?? []).filter((page) => page.status !== 'read').map((page) => page.ref)

function refNumber(ref: PlaceRef): number | null {
  if (!ref || (ref.kind !== 'page' && ref.kind !== 'para')) return null
  return Number.isInteger(ref.n) && ref.n >= 1 ? ref.n : null
}

function namesFor(kind: 'page' | 'para', numbers: number[]): string {
  if (numbers.length === 1) return `${kind} ${numbers[0]}`
  const last = numbers[numbers.length - 1]
  const head = numbers.slice(0, -1).join(', ')
  return `${kind}s ${head} and ${last}`
}

export const describeRefs: DescribeRefsFn = (refs) => {
  const pages = new Set<number>()
  const paras = new Set<number>()
  for (const ref of refs ?? []) {
    const n = refNumber(ref)
    if (n === null) continue
    if (ref.kind === 'page') pages.add(n)
    else paras.add(n)
  }
  const parts: string[] = []
  if (pages.size > 0) parts.push(namesFor('page', [...pages].sort((a, b) => a - b)))
  if (paras.size > 0) parts.push(namesFor('para', [...paras].sort((a, b) => a - b)))
  return parts.join(', ')
}
