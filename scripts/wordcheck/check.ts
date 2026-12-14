// Compare what a PDF holds with what expect.json says the file should look like. Pure: a PDF read by pdf.ts and one
// expectation in, findings out. No clock, no file, nothing written.
//
// A page is compared line by line. A line is a run of text on one baseline; its edges are the left of its first run and
// the right of its last, and those edges are what the margins, the middle and the indent are measured against, in
// points. A finding names the page, the text of the line and how far it stands from where it belongs, in millimetres.
import type { ExpectDoc, ExpectEntry } from './expect'
import type { PdfFile, PdfPage, PdfTextItem } from './pdf'

/** A point is 1/72 inch, ten millimetres are 2.54 centimetres. */
export const PT_PER_MM = 72 / 25.4
export const toMm = (pt: number): number => pt / PT_PER_MM
export const round1 = (n: number): number => Math.round(n * 10) / 10

/** How far a line may stand from its place: 2 points for an edge, 3 points for the middle. */
export const MARGIN_TOLERANCE_PT = 2
export const CENTRE_TOLERANCE_PT = 3
/** Two runs within this many points of one baseline stand on one line. */
export const LINE_TOLERANCE_PT = 2.5
/** A word gap wider than this share of the font size is a real space between runs. */
const SPACE_GAP_EM = 0.15
/** How far past the cursor a line of one entry may stand before it is called missing. */
const LOOKAHEAD_LINES = 16

export interface TextLine {
  text: string
  leftPt: number
  rightPt: number
  centrePt: number
  baselinePt: number
  /** The baseline's distance below the top edge of the page. */
  fromTopPt: number
  sizePt: number
}

const normal = (text: string): string => text.replace(/\s+/gu, ' ').trim()

function lineOf(runs: readonly PdfTextItem[], pageHeightPt: number): TextLine | null {
  const ordered = [...runs].sort((a, b) => a.x - b.x)
  const first = ordered[0]
  if (first === undefined) return null
  let text = ''
  let right = first.x
  let longest = 0
  for (const run of ordered) {
    if (text !== '' && !text.endsWith(' ') && !run.str.startsWith(' ')) {
      const gap = run.x - right
      if (gap > SPACE_GAP_EM * run.height) text += ' '
    }
    text += run.str
    right = Math.max(right, run.x + run.width)
    longest = Math.max(longest, run.height)
  }
  const left = first.x
  const baseline = Math.max(...ordered.map((run) => run.y))
  return {
    text: text.replace(/\s+/gu, ' ').trim(),
    leftPt: left,
    rightPt: right,
    centrePt: (left + right) / 2,
    baselinePt: baseline,
    fromTopPt: pageHeightPt - baseline,
    sizePt: longest,
  }
}

/** The runs of a page, grouped by the baseline they stand on, top to bottom. */
function clustersOf(items: readonly PdfTextItem[]): PdfTextItem[][] {
  const byBaseline = [...items].sort((a, b) => b.y - a.y || a.x - b.x)
  const clusters: PdfTextItem[][] = []
  for (const item of byBaseline) {
    const current = clusters[clusters.length - 1]
    const reference = current?.[0]?.y
    if (current !== undefined && reference !== undefined && Math.abs(reference - item.y) <= LINE_TOLERANCE_PT) {
      current.push(item)
    } else {
      clusters.push([item])
    }
  }
  return clusters
}

/** The lines of one page, top to bottom. Runs on one baseline are one line, however many the printer wrote. */
export function groupLines(items: readonly PdfTextItem[], pageHeightPt: number): TextLine[] {
  return clustersOf(items)
    .map((cluster) => lineOf(cluster, pageHeightPt))
    .filter((line): line is TextLine => line !== null && line.text !== '')
}

/** One cell of a printed line: the words it holds and its edges, in points from the edge of the page. */
export interface LineCell { text: string; leftPt: number; rightPt: number }

/** One page line and the cells it prints, left to right. A table row prints several cells on one line. */
export interface PrintedLine { line: TextLine; cells: readonly LineCell[] }

/**
 * The cells of one line, left to right. A cell is one run the page draws, and the spaces between words are not cells:
 * that is what lets a row of a table be read as the cells it holds instead of as one lump of text. Word draws one run
 * per cell, so a wrapped cell is one run on the line below, exactly where its column put it.
 */
function cellsOf(cluster: readonly PdfTextItem[]): LineCell[] {
  const cells: LineCell[] = []
  for (const run of [...cluster].sort((a, b) => a.x - b.x)) {
    if (run.str.trim() === '') continue
    cells.push({ text: run.str.replace(/\s+/gu, ' ').trim(), leftPt: run.x, rightPt: run.x + run.width })
  }
  return cells
}

/** The lines of one page with their cells, top to bottom: what a table row and a paragraph are read from. */
export function printedLines(items: readonly PdfTextItem[], pageHeightPt: number): PrintedLine[] {
  const out: PrintedLine[] = []
  for (const cluster of clustersOf(items)) {
    const line = lineOf(cluster, pageHeightPt)
    const cells = cellsOf(cluster)
    if (line !== null && line.text !== '' && cells.length > 0) out.push({ line, cells })
  }
  return out
}

// A note is neither a pass nor a fault: it says what this Windows did instead of what the file asks for, and
// the document still passes. The one use is a font Word does not have here.
export type FindingLevel = 'pass' | 'fail' | 'note'

export interface Finding {
  level: FindingLevel
  code: string
  page: number | null
  /** The text of the line or the entry the finding is about, as plain as it can be read aloud. */
  text: string
  /** How far the line stands from where it belongs, in millimetres; null when the finding is not a distance. */
  distanceMm: number | null
  message: string
}

export interface DocCheck {
  file: string
  status: 'PASS' | 'FAIL'
  pages: number
  failed: number
  findings: readonly Finding[]
}

const isPageNumber = (line: TextLine): boolean => /^[0-9]+$/u.test(line.text)

/** True when the line stands in the bottom margin, where a page number lives. */
const inBottomMargin = (line: TextLine, page: PdfPage, doc: ExpectDoc): boolean =>
  line.fromTopPt > page.heightPt - doc.margins.bottomPt + MARGIN_TOLERANCE_PT

const near = (a: number, b: number, tolerance: number): boolean => Math.abs(a - b) <= tolerance

interface Matched { entry: ExpectEntry; line: TextLine }

/**
 * True when a line of the page holds this text. A very short text (a serial number, a single letter) counts only where
 * it stands on its own at the start of the line, or is the whole line: otherwise "1" would be found inside "2 January
 * 2099" and prove nothing.
 */
const hostsText = (want: string, seen: string): boolean => {
  if (seen === '' || want === '') return false
  if (want.length <= 2) return seen === want || seen.startsWith(`${want} `)
  return seen.includes(want) || want.includes(seen)
}

/** A line of the page that no entry explains, and the words on it that nothing names. */
export interface Unexplained { line: TextLine; text: string }

/** The digits a page number is printed with, in the two scripts this app sets: Latin and Devanagari. */
const PAGE_DIGITS = /^[0-9\u0966-\u096F]+$/u

/**
 * True when a piece of a table is the index's page column: a bare page number in a cell of its own. The build writes a
 * reference there and not a word, so expect.json names no text for it and Word's own answer is what the page prints.
 * It is a number on the page and not an entry, so it never stands for a cell the table lost: a serial that went
 * missing is caught by the cell that is not found, not here.
 */
const isPageField = (text: string): boolean => PAGE_DIGITS.test(text.trim())

/**
 * The page column of a table: the place its page numbers stand, and null when the table prints none. A number in one
 * row proves nothing (a cell may end in one, and a cell that wraps may put the next piece on a line of its own), so
 * the column is where a number stands in more than one row of the same table.
 */
function pageColumnOf(region: readonly PrintedLine[]): number | null {
  const rows = new Map<number, number>()
  for (const row of region) {
    // The first cell of a row is the serial column of the table, never its page column, whatever it holds.
    const numbers = row.cells.slice(1).filter((cell) => PAGE_DIGITS.test(cell.text))
    for (const x of new Set(numbers.map((cell) => Math.round(cell.leftPt)))) {
      rows.set(x, (rows.get(x) ?? 0) + 1)
    }
  }
  // The page column stands at the right of the table: the rightmost place a page number stands in more than one row.
  const shared = [...rows].filter(([, count]) => count > 1).sort((a, b) => b[0] - a[0])
  return shared[0]?.[0] ?? null
}

/**
 * The text of one row: its cells in column order. A cell that wraps goes on with the cells of the line under it, and
 * the page column's own printed number is left out: it is Word's answer, never a word of the row.
 */
const rowTextOf = (row: PrintedLine, pageColumn: number | null): string =>
  row.cells
    .filter((cell) => !(pageColumn !== null && PAGE_DIGITS.test(cell.text)
      && Math.abs(Math.round(cell.leftPt) - pageColumn) <= 2))
    .map((cell) => cell.text)
    .join(' ')

/**
 * Line up the expected entries with the page's lines, in order. A paragraph belongs to the line that holds it, and
 * goes on over the lines its own text covers. A table is compared CELL BY CELL: the page prints a whole row on one
 * line, so the row is read as the cells it holds, the cells of the row are found in the order the table gives them,
 * and the pieces of a row that no cell names are what is left over. Every entry that finds nothing is missing; every
 * piece of the page that no entry explains is unexpected.
 */
export function matchEntries(entries: readonly ExpectEntry[], printed: readonly PrintedLine[]): {
  matched: Matched[]; missing: ExpectEntry[]; explained: boolean[]; unexplained: Unexplained[]
} {
  const lines = printed.map((one) => one.line)
  const explained = lines.map(() => false)
  const matched: Matched[] = []
  const missing: ExpectEntry[] = []
  const unexplained: Unexplained[] = []
  let cursor = 0
  let at = 0
  while (at < entries.length) {
    const entry = entries[at]
    if (entry === undefined) break
    if (entry.align === 'column') {
      // A table: this entry and every cell after it that stands in a column belong to the same printed table.
      let end = at
      while (end < entries.length && entries[end]?.align === 'column') end += 1
      const cells = entries.slice(at, end)
      // Where the table stops on the page: the line where the entry after it stands, or the foot of the text.
      const after = entries[end]
      let stop = printed.length
      if (after !== undefined) {
        for (let index = cursor; index < printed.length; index += 1) {
          if (hostsText(normal(after.text), normal(lines[index]?.text ?? ''))) { stop = index; break }
        }
      }
      const region = printed.slice(cursor, stop)
      const pageColumn = pageColumnOf(region)
      const rows = region.map((row) => rowTextOf(row, pageColumn))
      const full = rows.join(' ')
      // Where each row starts in the table's text, so a finding can name the line it stands on.
      const starts: number[] = []
      let offset = 0
      for (const row of rows) {
        starts.push(offset)
        offset += row.length + 1
      }
      const lineAt = (position: number): TextLine | undefined => {
        let found: TextLine | undefined
        for (let index = 0; index < region.length; index += 1) {
          if ((starts[index] ?? 0) <= position) found = region[index]?.line
        }
        return found
      }
      for (let index = 0; index < region.length; index += 1) explained[cursor + index] = true
      const spans: Array<readonly [number, number]> = []
      let from = 0
      for (const cell of cells) {
        const want = normal(cell.text)
        const found = want === '' ? -1 : full.indexOf(want, from)
        if (found < 0) {
          missing.push(cell)
          continue
        }
        spans.push([found, found + want.length])
        from = found + want.length
        const line = lineAt(found)
        if (line !== undefined) matched.push({ entry: cell, line })
      }
      // What the table prints and no cell of it names, read as one piece per row.
      let cut = 0
      const without = [...spans].sort((a, b) => a[0] - b[0])
      const left: Array<{ at: number; text: string }> = []
      for (const [from2, to2] of without) {
        if (from2 > cut) left.push({ at: cut, text: full.slice(cut, from2) })
        cut = Math.max(cut, to2)
      }
      if (cut < full.length) left.push({ at: cut, text: full.slice(cut) })
      const words = left.map((one) => ({ ...one, text: one.text.replace(/\s+/gu, ' ').trim() }))
        .filter((one) => one.text !== '' && !isPageField(one.text))
      if (words.length > 0) {
        const line = lineAt(words[0]?.at ?? 0)
        if (line !== undefined) {
          unexplained.push({ line, text: words.map((one) => one.text).join(' ') })
        }
      }
      cursor = stop
      at = end
      continue
    }
    // A paragraph or a heading: the line that holds it, and the lines its own text goes on over.
    const want = normal(entry.text)
    let found = -1
    for (let index = cursor; index < Math.min(lines.length, cursor + LOOKAHEAD_LINES); index += 1) {
      const seen = normal(lines[index]?.text ?? '')
      if (seen === '') continue
      if (hostsText(want, seen)) { found = index; break }
    }
    if (found < 0 || want === '') { missing.push(entry); at += 1; continue }
    const got = [found]
    explained[found] = true
    for (let index = found + 1; index < lines.length; index += 1) {
      const seen = normal(lines[index]?.text ?? '')
      if (seen === '' || !want.includes(seen)) break
      got.push(index)
      explained[index] = true
    }
    cursor = (got[got.length - 1] ?? found) + 1
    const line = lines[found]
    if (line !== undefined) matched.push({ entry, line })
    at += 1
  }
  return { matched, missing, explained, unexplained }
}
interface Edge { ok: boolean; distancePt: number; phrase: string }

function edgeOfLine(line: TextLine, entry: ExpectEntry, doc: ExpectDoc, page: PdfPage): Edge {
  const mid = (doc.margins.leftPt + (page.widthPt - doc.margins.rightPt)) / 2
  const mm = (pt: number): string => String(round1(toMm(pt)))
  switch (entry.align) {
    case 'center': {
      const distancePt = Math.abs(line.centrePt - mid)
      return { ok: distancePt <= CENTRE_TOLERANCE_PT, distancePt,
        phrase: `stands ${mm(distancePt)} mm ${line.centrePt > mid ? 'right' : 'left'} of the middle` }
    }
    case 'right': {
      const want = page.widthPt - doc.margins.rightPt
      const distancePt = Math.abs(line.rightPt - want)
      return { ok: distancePt <= MARGIN_TOLERANCE_PT, distancePt,
        phrase: `ends ${mm(distancePt)} mm ${line.rightPt > want ? 'past' : 'short of'} the right margin` }
    }
    case 'column': {
      const left = doc.margins.leftPt - line.leftPt
      const right = line.rightPt - (page.widthPt - doc.margins.rightPt)
      const past = Math.max(left, right)
      return { ok: past <= MARGIN_TOLERANCE_PT, distancePt: Math.max(0, past),
        phrase: `stands ${mm(Math.max(0, past))} mm ${left >= right ? 'left of the left margin' : 'past the right margin'}` }
    }
    default: {
      // A left or a justified line starts at the margin, or at the margin plus the first line indent. A line that
      // starts anywhere else has moved, whichever of the two it was meant to be.
      const plain = Math.abs(line.leftPt - doc.margins.leftPt)
      const indented = Math.abs(line.leftPt - (doc.margins.leftPt + doc.body.firstLineIndentPt))
      const best = plain <= indented ? plain : indented
      return { ok: best <= MARGIN_TOLERANCE_PT, distancePt: best,
        phrase: `starts ${mm(best)} mm ${line.leftPt >= doc.margins.leftPt ? 'right' : 'left'} of the margin` }
    }
  }
}

/** The face Word takes when the one the file asks for is not installed on this Windows, by the PDF's own name. */
const WORD_SUBSTITUTES: Readonly<Record<string, readonly string[]>> = { mangal: ['nirmalaui'] }

/** How those faces are written, for the sentence a note prints. */
const FONT_NAMES: Readonly<Record<string, string>> = { nirmalaui: 'Nirmala UI' }

/** The check of one PDF against one expectation. */
export function checkDocument(pdf: PdfFile, doc: ExpectDoc): DocCheck {
  const findings: Finding[] = []
  const fail = (code: string, page: number | null, text: string, distanceMm: number | null, message: string): void => {
    findings.push({ level: 'fail', code, page, text, distanceMm, message })
  }
  const pages = pdf.pages
  const wanted = Math.min(doc.pages.length, 3)

  // ---- the page itself ---------------------------------------------------------------------------------------------
  for (const page of pages.slice(0, wanted)) {
    if (doc.paper.widthPt > 0 && !near(page.widthPt, doc.paper.widthPt, 1.5)) {
      fail('page_width', page.number, '', round1(toMm(Math.abs(page.widthPt - doc.paper.widthPt))),
        `the page is ${String(round1(page.widthPt))} points wide where ${String(round1(doc.paper.widthPt))} was expected`)
    }
    if (doc.paper.heightPt > 0 && !near(page.heightPt, doc.paper.heightPt, 1.5)) {
      fail('page_height', page.number, '', round1(toMm(Math.abs(page.heightPt - doc.paper.heightPt))),
        `the page is ${String(round1(page.heightPt))} points high where ${String(round1(doc.paper.heightPt))} was expected`)
    }
  }
  if (pages.length < wanted) {
    const many = (count: number): string => `${String(count)} page${count === 1 ? '' : 's'}`
    fail('pages_missing', null, '', null,
      `the file holds ${many(pages.length)} where ${many(wanted)} ${wanted === 1 ? 'was' : 'were'} expected`)
  }

  // ---- every line of the first three pages -------------------------------------------------------------------------
  for (const expected of doc.pages.slice(0, wanted)) {
    const page = pages[expected.number - 1]
    if (page === undefined) continue
    const all = printedLines(page.items, page.heightPt)
    const body = all.filter((one) => !(inBottomMargin(one.line, page, doc) && isPageNumber(one.line)))
    for (const one of body) {
      const line = one.line
      if (inBottomMargin(line, page, doc)) {
        fail('outside_margins', page.number, line.text,
          round1(toMm(line.fromTopPt - (page.heightPt - doc.margins.bottomPt))), 'this line stands in the bottom margin')
      } else if (line.fromTopPt < doc.margins.topPt - MARGIN_TOLERANCE_PT) {
        fail('outside_margins', page.number, line.text,
          round1(toMm(doc.margins.topPt - line.fromTopPt)), 'this line stands in the top margin')
      }
    }
    const checkable = body.filter((one) => !inBottomMargin(one.line, page, doc))
    const { matched, missing, explained, unexplained } = matchEntries(expected.entries, checkable)
    for (const entry of missing) {
      fail('text_missing', page.number, entry.text, null,
        entry.align === 'column' ? 'this cell is not on the page' : 'this line is not on the page')
    }
    for (const one of matched) {
      const edge = edgeOfLine(one.line, one.entry, doc, page)
      if (!edge.ok) {
        fail(`align_${one.entry.align}`, page.number, one.line.text, round1(toMm(edge.distancePt)), edge.phrase)
      }
    }
    checkable.forEach((one, index) => {
      if (explained[index] === true || isPageNumber(one.line)) return
      fail('text_unexpected', page.number, one.line.text, null, 'this text is on the page and expect.json does not name it')
    })
    // A row of a table prints several cells on one line, so what a row holds and no cell names is its own finding.
    for (const one of unexplained) {
      fail('text_unexpected', page.number, one.text, null, 'this text is on the page and expect.json does not name it')
    }
  }

  // ---- a page in the middle that prints nothing --------------------------------------------------------------------
  for (const page of pages.slice(1, Math.max(1, pages.length - 1))) {
    const body = groupLines(page.items, page.heightPt).filter((line) => !isPageNumber(line))
    if (body.length === 0) fail('empty_page', page.number, '', null, 'this page prints no text')
  }

  // ---- a heading never left alone at the foot of a page ------------------------------------------------------------
  const headings = doc.headings.map(normal).filter((text) => text !== '')
  const isHeadingLine = (line: TextLine): boolean => {
    const seen = normal(line.text)
    return headings.some((heading) => heading === seen || heading.startsWith(seen))
  }
  for (let index = 0; index < pages.length - 1; index += 1) {
    const page = pages[index]
    const next = pages[index + 1]
    if (page === undefined || next === undefined) continue
    const body = groupLines(page.items, page.heightPt)
      .filter((line) => !(inBottomMargin(line, page, doc) && isPageNumber(line)))
    const last = body[body.length - 1]
    if (last === undefined || !isHeadingLine(last)) continue
    const nextBody = groupLines(next.items, next.heightPt).filter((line) => !isPageNumber(line))
    if (nextBody.length > 0) {
      fail('heading_at_foot', page.number, last.text, null,
        'this heading stands alone at the foot of the page and its text follows on the next page')
    }
  }

  // ---- the fonts ---------------------------------------------------------------------------------------------------
  const fonts = pdf.fonts.map((name) => name.replace(/\s+/gu, '').toLowerCase())
  for (const family of doc.expectedFonts) {
    const wantedName = family.replace(/\s+/gu, '').toLowerCase()
    if (wantedName === '') continue
    if (fonts.some((name) => name.includes(wantedName))) continue
    // Mangal is the Devanagari face the file asks for, and a Windows that does not carry it gives Word a substitute of
    // its own. The words are still set and still readable, so this is a note about this Windows and not a fault of the
    // file: it says what Word took instead, and the document still passes.
    const taken = WORD_SUBSTITUTES[wantedName]?.find((name) => fonts.some((font) => font.includes(name)))
    if (taken !== undefined) {
      findings.push({ level: 'note', code: 'font_substituted', page: null, text: family, distanceMm: null,
        message: `${family} is not on this Windows, so Word set the text in ${FONT_NAMES[taken] ?? taken}; the words are there and this is a note, not a fault` })
      continue
    }
    fail('font', null, family, null,
      `no text is set in ${family}: the file carries ${fonts.length === 0 ? 'no readable font' : fonts.join(', ')}`)
  }

  const failed = findings.filter((finding) => finding.level === 'fail').length
  return { file: doc.file, status: failed === 0 ? 'PASS' : 'FAIL', pages: pages.length, failed, findings }
}

/**
 * One line of the report for a check, as plain as it can be read: the file, PASS or FAIL, and for a failure the page,
 * the text of the line and how far it stands from where it belongs, in millimetres.
 */
export const describe = (check: DocCheck): string => {
  if (check.status === 'PASS') return `PASS ${check.file} (${String(check.pages)} pages)`
  const first = check.findings.find((finding) => finding.level === 'fail')
  const head = `FAIL ${check.file}: ${String(check.failed)} of ${String(check.findings.length)} findings`
  if (first === undefined) return head
  const page = first.page === null ? '' : `page ${String(first.page)} `
  const text = first.text === '' ? '' : `"${first.text}" `
  return `${head}, ${page}${text}${first.message}`
}