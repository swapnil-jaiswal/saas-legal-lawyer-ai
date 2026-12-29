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

const NARROW_GAP = 0.025
const NARROW_MIN_LINES = 4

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

/**
 * A law report sets its two columns closer than 5 percent of the page. A narrower gap counts only when it stands near
 * the middle of the text and most lines that have it carry a long run of words on BOTH sides, so a list of dates, a
 * label and its value or a small table is still read line by line.
 */
function findNarrowGutter(lines: Line[], pageWidth: number): number | null {
  const startX = lines.reduce((min, line) => Math.min(min, line.items[0]?.x ?? min), pageWidth)
  const textWidth = pageWidth - startX
  // a candidate is the middle of one line's gap; every line with a real gap across it counts for it
  const middle = (startX + pageWidth) / 2
  for (const line of lines) {
    const x = widestGap(line, pageWidth * NARROW_GAP)
    if (x === null || Math.abs(x - middle) > textWidth * 0.12) continue
    let across = 0
    let full = 0
    for (const other of lines) {
      const cut = gapAcross(other, x, pageWidth * NARROW_GAP)
      if (cut === 0) continue
      across += 1
      const first = other.items[0]
      const last = other.items[other.items.length - 1]
      if (first && last && x - first.x > textWidth * 0.38 && endOf(last) - x > textWidth * 0.38) full += 1
    }
    if (across * 2 > lines.length && full >= NARROW_MIN_LINES && full * 3 >= across * 2) return x
  }
  return null
}

/** The index of the item that starts after a gap of at least this width lying across x, or 0 when there is none. */
function gapAcross(line: Line, x: number, minGap: number): number {
  for (let i = 1; i < line.items.length; i++) {
    const prev = line.items[i - 1]
    const cur = line.items[i]
    if (prev && cur && endOf(prev) <= x && cur.x >= x && cur.x - endOf(prev) >= minGap) return i
  }
  return 0
}

/** Splits the lines at the gutter: left part, right part, and the lines that cross it whole. */
function splitAtGutter(lines: Line[], gutter: number, pageWidth: number, narrow: boolean):
  { left: Line[]; right: Line[]; spanning: Line[] } {
  const tol = pageWidth * 0.05
  const left: Line[] = []
  const right: Line[] = []
  const spanning: Line[] = []
  for (const line of lines) {
    // a short last line of a paragraph leaves a long gap whose middle is far from the gutter: it still lies across it
    let cut = gapAcross(line, gutter, pageWidth * (narrow ? NARROW_GAP : 0.05))
    if (cut === 0 && !narrow) {
      for (let i = 1; i < line.items.length; i++) {
        const prev = line.items[i - 1]
        const cur = line.items[i]
        if (!prev || !cur) continue
        const mid = (endOf(prev) + cur.x) / 2
        if (Math.abs(mid - gutter) <= tol) { cut = i; break }
      }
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

/** Lines of one block as text. A hyphen at a line end before a lower case letter is one word broken in two. */
function blockText(lines: readonly Line[]): string {
  return lines.map(lineText).filter((part) => part !== '').join('\n').replace(/-\n(?=\p{Ll})/gu, '')
}

export const orderPageText: OrderPageTextFn = (items) => {
  const lines = groupLines(items ?? [])
  if (lines.length === 0) return ''
  let sections: Line[][] = [lines]
  const pageWidth = lines.reduce((max, line) => line.items.reduce((m, item) => Math.max(m, endOf(item)), max), 0)
  if (pageWidth > 0) {
    const wide = findGutter(lines, pageWidth)
    const gutter = wide ?? findNarrowGutter(lines, pageWidth)
    if (gutter !== null) {
      const { left, right, spanning } = splitAtGutter(lines, gutter, pageWidth, wide === null)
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
// and the words around them come out wrong. Sound text never holds one.
// eslint-disable-next-line no-control-regex
const CONTROLS = /[\u0001-\u0008\u000b\u000c\u000e-\u001f]/g

function looksLikeBrokenHindi(text: string): boolean {
  const controls = countOf(text, CONTROLS)
  return controls >= 5 && controls * 50 >= countOf(text, DEVANAGARI) && countOf(text, DEVANAGARI) >= countOf(text, LATIN)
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
