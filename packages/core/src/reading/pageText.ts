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
  type Shape = { kind: 'column'; cut: number } | { kind: 'left' } | { kind: 'right' }
    | { kind: 'spanning' } | { kind: 'both' }
  const shapes: Shape[] = []
  const rightEdges: number[] = []
  const leftEnds: number[] = []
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
      const first = line.items[cut]
      const lastLeft = line.items[cut - 1]
      if (first) rightEdges.push(first.x)
      if (lastLeft) leftEnds.push(endOf(lastLeft))
      shapes.push({ kind: 'column', cut })
    } else if (line.items.some((item) => item.x < gutter && endOf(item) > gutter)) {
      shapes.push({ kind: 'spanning' })   // a title or a note that itself runs across the gutter
    } else if (line.items.every((item) => endOf(item) <= gutter)) {
      shapes.push({ kind: 'left' })
    } else if (line.items.every((item) => item.x >= gutter)) {
      shapes.push({ kind: 'right' })
    } else {
      shapes.push({ kind: 'both' })
    }
  }
  // The edges the columns' own lines share: a line of both columns must sit inside the left edge and start right on the right column's edge.
  rightEdges.sort((a, b) => a - b)
  const rightEdge = rightEdges.length > 0 ? rightEdges[Math.floor(rightEdges.length / 2)] ?? null : null
  leftEnds.sort((a, b) => a - b)
  const leftEdge = leftEnds.length > 0 ? leftEnds[Math.floor(leftEnds.length / 2)] ?? null : null
  const edgeTol = pageWidth * 0.02
  for (let n = 0; n < lines.length; n++) {
    const line = lines[n]
    const shape = shapes[n]
    if (!line || !shape) continue
    if (shape.kind === 'column') {
      left.push({ ...line, items: line.items.slice(0, shape.cut) })
      right.push({ ...line, items: line.items.slice(shape.cut) })
    } else if (shape.kind === 'left') {
      left.push(line)
    } else if (shape.kind === 'right') {
      right.push(line)
    } else if (shape.kind === 'both') {
      // Only a real line of both columns splits: exactly one wide gap, over the gutter, its right part on the right
      // column's left edge, and a column line above or below it. Tables and court titles stay whole.
      const wide: number[] = []
      for (let i = 1; i < line.items.length; i++) {
        const prev = line.items[i - 1]
        const cur = line.items[i]
        if (prev && cur && cur.x - endOf(prev) >= tol) wide.push(i)
      }
      const at = wide.length === 1 ? (wide[0] ?? -1) : -1
      const prev = at > 0 ? line.items[at - 1] : undefined
      const cur = at > 0 ? line.items[at] : undefined
      const covers = !!prev && !!cur && endOf(prev) <= gutter && cur.x >= gutter
      const aligned = !!cur && rightEdge !== null && Math.abs(cur.x - rightEdge) <= edgeTol
      const inside = !!prev && leftEdge !== null && endOf(prev) <= leftEdge + edgeTol
      const isColumn = (s: Shape | undefined): boolean =>
        !!s && (s.kind === 'column' || s.kind === 'left' || s.kind === 'right')
      const beside = isColumn(shapes[n - 1]) || isColumn(shapes[n + 1])
      if (covers && aligned && inside && beside && at > 0) {
        left.push({ ...line, items: line.items.slice(0, at) })
        right.push({ ...line, items: line.items.slice(at) })
      } else {
        spanning.push(line)
      }
    } else {
      spanning.push(line)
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
  ['e', '(?:filings?|sign(?:ature|ed|ing)?|stamp(?:ed|s)?)(?![\\p{L}])'],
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
  .join('|'), 'giu')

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
  for (const raw of text.split(/\s+/)) {
    if (raw === '') continue
    // English punctuation at the edges goes; ';' at the end of a word is an English semicolon, not a typed य
    const token = raw.replace(/^[.,:!?"'([]+/, '').replace(/[,.:!?"')\]]+$/, '').replace(/;+$/, '')
    if (!/[A-Za-z]/.test(token)) continue          // numbers, dates and dots say nothing either way
    tokens.push(token)
  }
  if (tokens.length < 5) return false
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
  // Judge the Hindi part by itself: a page half English and half broken Hindi is still not read, however many
  // Latin letters the English half carries. Sound Hindi beside English has no control beside a Devanagari letter.
  return controls >= 5 && controls * 100 >= countOf(text, DEVANAGARI)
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
