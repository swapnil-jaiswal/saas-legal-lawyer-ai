// What a sample file should look like, written by make-samples and read by check-pdf. Pure: the page order is worked
// out from the document model, exactly as the writer writes it, and every length is in points (a point is 1/72 inch;
// Word writes twips, which are 1/20 of a point, so a millimetre value is turned into twips first and then into
// points: the number here is the number the file really carries, not a second rounding of the same millimetre).
//
// The first three pages are the pages this file describes. Their paragraph order is fixed by the sample itself: a
// page-break block is written wherever a page would otherwise be full (samples.ts), so which paragraph stands on
// which page does not depend on how Word breaks lines.
import type { CourtTemplateV1 } from '@arzi/core/courtFormat'
import type { CaseDocument, DocBlock, DocParagraph, DocTable } from '@arzi/core/document'
import type { PaperSize } from '@arzi/core/types'

/** How a line of one entry is expected to sit on the page. */
export type EntryAlign = 'left' | 'center' | 'right' | 'justify' | 'column'
export type EntryKind = 'heading' | 'paragraph' | 'table'

export interface ExpectEntry { text: string; align: EntryAlign; kind: EntryKind }

export interface ExpectPage { number: number; entries: ExpectEntry[] }

export interface ExpectMargins { topPt: number; bottomPt: number; leftPt: number; rightPt: number; headerPt: number; footerPt: number }

export interface ExpectBody { fontFamily: string; fontSizePt: number; alignment: string; firstLineIndentPt: number;
  lineSpacingMultiple: number; spaceAfterPt: number }

export interface ExpectPaper { size: PaperSize; widthPt: number; heightPt: number }

/** One sample file: what it is, how its page is set, and what stands on each of its first three pages. */
export interface ExpectDoc {
  file: string
  documentType: string
  pageSet: string
  language: 'en' | 'hi'
  paper: ExpectPaper
  margins: ExpectMargins
  body: ExpectBody
  /** Every font family the file's text is set in: the body font, and the complex-script font of a Hindi draft. */
  expectedFonts: readonly string[]
  /** The text of every heading in the whole file, so a heading left alone at the foot of a page is named. */
  headings: readonly string[]
  pages: readonly ExpectPage[]
}

export interface ExpectFile {
  kind: 'arzi-wordcheck-expect'
  version: 1
  generatedAt: string
  template: { id: string; revision: number }
  documents: readonly ExpectDoc[]
}

export const EXPECT_KIND = 'arzi-wordcheck-expect'
export const EXPECT_VERSION = 1
/** The pages this check looks at, and the least a sample must have. */
export const CHECKED_PAGES = 3

const MM_PER_INCH = 25.4
const TWIPS_PER_INCH = 1440
const TWIPS_PER_POINT = 20

/** The writer's own conversion (docxXml.ts): millimetres to whole twips. */
export const mmToTwips = (mm: number): number => Math.round((mm / MM_PER_INCH) * TWIPS_PER_INCH)
/** A millimetre value as the file carries it, in points. */
export const mmToPt = (mm: number): number => mmToTwips(mm) / TWIPS_PER_POINT
export const round1 = (n: number): number => Math.round(n * 10) / 10

const just = (align: string): EntryAlign => (align === 'justify' ? 'justify' : align === 'center' ? 'center'
  : align === 'right' ? 'right' : 'left')

/** The paper a file is set on: the document's size, else A4 for a document without a stored size, else the template
 * default, else its first option (docxXml.ts). */
export function paperFor(doc: CaseDocument, t: CourtTemplateV1): { size: PaperSize; widthPt: number; heightPt: number } | null {
  const options = t.paper.options
  const spec = options.find((option) => option.size === doc.paperSize)
    ?? options.find((option) => option.size === 'A4')
    ?? options.find((option) => option.size === t.paper.defaultSize)
    ?? options[0]
  return spec === undefined ? null : { size: spec.size, widthPt: mmToPt(spec.widthMm), heightPt: mmToPt(spec.heightMm) }
}

/** The text room across the page, in points: paper less the two side margins. */
export function textWidthPt(t: CourtTemplateV1, paper: { widthPt: number }): number {
  return paper.widthPt - mmToPt(t.margins.leftMm) - mmToPt(t.margins.rightMm)
}

/** The text room down the page, in points: paper less the top and the bottom margin. */
export function textHeightPt(t: CourtTemplateV1, paper: { heightPt: number }): number {
  return paper.heightPt - mmToPt(t.margins.topMm) - mmToPt(t.margins.bottomMm)
}

const entryFor = (block: DocParagraph | DocTable): ExpectEntry[] => {
  if (block.kind === 'table') {
    // One entry per cell of every row: a cell is what a column holds, and a long one may wrap without moving the
    // column's own edges, so the cell is the unit a page is compared against.
    return block.rows.flatMap((row) => row.cells.flatMap((cell) => ('text' in cell.value && cell.value.text.trim() !== ''
      ? [{ text: cell.value.text, align: 'column' as const, kind: 'table' as const }]
      : [])))
  }
  // The label is printed with a space after it when it has none of its own, exactly as the writer's labelText does,
  // so the text here is the text the page carries.
  const label = block.label ?? ''
  const lead = label === '' || /\s$/u.test(label) ? label : `${label} `
  const text = `${lead}${block.runs.map((run) => run.text).join('')}`.replace(/\s+/gu, ' ').trim()
  if (text === '') return []
  return [{ text, align: just(block.align), kind: block.kind === 'heading' ? 'heading' : 'paragraph' }]
}

/** Every heading text the file prints, in printing order. */
export function headingsOf(doc: CaseDocument): string[] {
  const out: string[] = []
  for (const section of doc.sections) {
    for (const block of section.blocks) {
      if (block.kind !== 'heading') continue
      const text = block.runs.map((run) => run.text).join('').replace(/\s+/gu, ' ').trim()
      if (text !== '') out.push(text)
    }
  }
  return out
}

// ---- how high a block stands, so a page break can be placed before the page is full ------------------------------
// A rough measure only, and deliberately a pessimistic one: it is used to leave room, never to prove that something
// fits. An average character of Times New Roman at size s is about 0.5 s wide, so a line holds
// width / (0.5 s) characters; a double spaced line of size s stands about 1.2 s × the line spacing.
const CHARS_PER_EM = 0.5
const LINE_HEIGHT_EM = 1.2

function linesOfText(text: string, widthPt: number, sizePt: number): number {
  const perLine = Math.max(8, Math.floor(widthPt / (CHARS_PER_EM * sizePt)))
  return Math.max(1, Math.ceil(text.length / perLine))
}

export function blockHeightPt(block: DocBlock, t: CourtTemplateV1, widthPt: number): number {
  const size = t.body.fontSizePt
  const line = size * LINE_HEIGHT_EM * t.body.lineSpacingMultiple
  if (block.kind === 'pageBreak') return 0
  if (block.kind === 'table') {
    // A cell is set at single spacing (the writer's cell style), so a row stands about one line of its own text.
    const rowLine = size * LINE_HEIGHT_EM
    return block.rows.reduce((sum, row) => sum + Math.max(1, ...row.cells.map((cell) => ('text' in cell.value
      ? linesOfText(cell.value.text, widthPt / Math.max(1, block.columns.length), size) : 1))) * rowLine, 0)
  }
  const text = [block.label ?? '', ...block.runs.map((run) => run.text)].join('')
  const heading = block.kind === 'heading'
  const sizeHere = heading ? t.headings.fontSizePt : size
  const lineHere = heading ? sizeHere * LINE_HEIGHT_EM * t.body.lineSpacingMultiple : line
  return linesOfText(text, widthPt, sizeHere) * lineHere + t.body.spaceAfterPt
}

// ---- the pages the sample is cut into ---------------------------------------------------------------------------

const pageBlocks = (section: CaseDocument['sections'][number], at: number): boolean =>
  at > 0 && section.startOnNewPage && section.blocks[0]?.kind !== 'pageBreak'

/**
 * The document with a page-break block before every block that would arrive on a page already more than `fraction`
 * of the text height full. A break is never written where the writer is about to break anyway: at the first block of
 * a section that starts a page, or after a page-break block. A break is also never written directly after a heading:
 * a heading carries keep-with-next, so Word would move it to the next page and the plan would be wrong. Identity,
 * wording and order of every other block are untouched.
 */
export function withPageBreaks(doc: CaseDocument, t: CourtTemplateV1, fraction = 0.45): CaseDocument {
  const paper = paperFor(doc, t)
  if (paper === null) return doc
  const width = textWidthPt(t, paper)
  const budget = textHeightPt(t, paper) * fraction
  let nextId = 0
  const sections = doc.sections.map((section, at) => {
    let used = pageBlocks(section, at) ? 0 : Number.NaN
    const blocks: DocBlock[] = []
    // A section that starts a page will be broken before by the writer itself, so a break written at the end of the
    // section before it would stand a page on its own.
    const next = doc.sections[at + 1]
    const nextStartsPage = next !== undefined && pageBlocks(next, at + 1)
    section.blocks.forEach((block, index) => {
      if (Number.isNaN(used)) used = 0
      if (block.kind === 'pageBreak') {
        blocks.push(block)
        used = 0
        return
      }
      const height = blockHeightPt(block, t, width)
      const lastOfSection = index === section.blocks.length - 1
      // A break is needed only when this block would not fit and nothing has broken the page already. A heading just
      // before it stays with its text, so the break goes before the heading. Where the page holds nothing but that
      // heading, no break is written at all: the heading and its text then stand together, a little lower than planned.
      const last = blocks[blocks.length - 1]
      const mayBreak = last !== undefined && last.kind !== 'pageBreak' && !(lastOfSection && nextStartsPage)
      if (used + height > budget && mayBreak) {
        if (last.kind !== 'heading') {
          blocks.push({ kind: 'pageBreak', id: `break-${String(nextId)}` })
          nextId += 1
          used = 0
        } else {
          const before = blocks[blocks.length - 2]
          if (before !== undefined && before.kind !== 'pageBreak') {
            blocks.pop()
            blocks.push({ kind: 'pageBreak', id: `break-${String(nextId)}` })
            nextId += 1
            blocks.push(last)
            used = blockHeightPt(last, t, width)
          }
        }
      }
      blocks.push(block)
      used += height
    })
    return { ...section, blocks }
  })
  return { ...doc, sections }
}

/** Which entry stands on which page, for the first pages this check reads. */
export function pagePlan(doc: CaseDocument, pages = CHECKED_PAGES): ExpectPage[] {
  const out: ExpectPage[] = []
  let entries: ExpectEntry[] = []
  const close = (): void => { out.push({ number: out.length + 1, entries }); entries = [] }
  doc.sections.forEach((section, at) => {
    if (pageBlocks(section, at) && entries.length > 0) close()
    for (const block of section.blocks) {
      if (block.kind === 'pageBreak') {
        if (entries.length > 0) close()
        continue
      }
      entries.push(...entryFor(block))
    }
  })
  if (entries.length > 0) close()
  const kept = out.slice(0, pages)
  // A sample always has at least the pages this check reads: samples.ts keeps every page short enough that the first
  // three are full of planned text.
  return kept
}

/** One sample's expectations, from the document just built and the template it was built on. */
export function expectFor(doc: CaseDocument, t: CourtTemplateV1, i: {
  file: string; documentType: string; pageSet: string; language: 'en' | 'hi'; extraFonts: readonly string[]
}): ExpectDoc {
  const paper = paperFor(doc, t)
  const size = doc.paperSize
  return {
    file: i.file,
    documentType: i.documentType,
    pageSet: i.pageSet,
    language: i.language,
    paper: paper === null
      ? { size, widthPt: 0, heightPt: 0 }
      : { size: paper.size, widthPt: round1(paper.widthPt), heightPt: round1(paper.heightPt) },
    margins: {
      topPt: round1(mmToPt(t.margins.topMm)), bottomPt: round1(mmToPt(t.margins.bottomMm)),
      leftPt: round1(mmToPt(t.margins.leftMm)), rightPt: round1(mmToPt(t.margins.rightMm)),
      headerPt: round1(mmToPt(t.margins.headerMm)), footerPt: round1(mmToPt(t.margins.footerMm)),
    },
    body: {
      fontFamily: t.body.fontFamily, fontSizePt: t.body.fontSizePt, alignment: t.body.alignment,
      firstLineIndentPt: round1(mmToPt(t.body.firstLineIndentMm)),
      lineSpacingMultiple: t.body.lineSpacingMultiple, spaceAfterPt: t.body.spaceAfterPt,
    },
    expectedFonts: [t.body.fontFamily, ...i.extraFonts],
    headings: headingsOf(doc),
    pages: pagePlan(doc),
  }
}

// ---- reading what an older run wrote ----------------------------------------------------------------------------

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isNum = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const isStr = (value: unknown): value is string => typeof value === 'string'

const ALIGNS: readonly EntryAlign[] = ['left', 'center', 'right', 'justify', 'column']
const KIND_OF: readonly EntryKind[] = ['heading', 'paragraph', 'table']

function readEntry(raw: unknown): ExpectEntry | null {
  if (!isObject(raw) || !isStr(raw.text) || raw.text === '') return null
  const align = ALIGNS.includes(raw.align as EntryAlign) ? raw.align as EntryAlign : 'left'
  const kind = KIND_OF.includes(raw.kind as EntryKind) ? raw.kind as EntryKind : 'paragraph'
  return { text: raw.text, align, kind }
}

function readPage(raw: unknown, number: number): ExpectPage | null {
  if (!isObject(raw) || !Array.isArray(raw.entries)) return null
  const entries = raw.entries.map(readEntry).filter((entry): entry is ExpectEntry => entry !== null)
  return entries.length === 0 ? null : { number, entries }
}

function numbers(raw: unknown, keys: readonly string[]): Record<string, number> | null {
  if (!isObject(raw)) return null
  const out: Record<string, number> = {}
  for (const key of keys) {
    const value = raw[key]
    if (!isNum(value)) return null
    out[key] = value
  }
  return out
}

/** One document's expectations, or null when the stored record cannot be read: a damaged record is dropped. */
export function readExpectDoc(raw: unknown): ExpectDoc | null {
  if (!isObject(raw) || !isStr(raw.file) || raw.file === '') return null
  const paper = numbers(raw.paper, ['widthPt', 'heightPt'])
  const margins = numbers(raw.margins, ['topPt', 'bottomPt', 'leftPt', 'rightPt'])
  if (paper === null || margins === null) return null
  const bodyRaw = raw.body
  if (!isObject(bodyRaw) || !isStr(bodyRaw.fontFamily)) return null
  const bodySize = isNum(bodyRaw.fontSizePt) ? bodyRaw.fontSizePt : 0
  const indent = isNum(bodyRaw.firstLineIndentPt) ? bodyRaw.firstLineIndentPt : 0
  if (!Array.isArray(raw.pages)) return null
  const pages = raw.pages.map((page, at) => readPage(page, at + 1))
    .filter((page): page is ExpectPage => page !== null)
  if (pages.length === 0) return null
  const fonts = Array.isArray(raw.expectedFonts) ? raw.expectedFonts.filter(isStr) : [bodyRaw.fontFamily]
  const headings = Array.isArray(raw.headings) ? raw.headings.filter(isStr) : []
  const paperRaw = isObject(raw.paper) ? raw.paper : {}
  const size = paperRaw.size === 'legal' ? 'legal' : 'A4'
  return {
    file: raw.file,
    documentType: isStr(raw.documentType) ? raw.documentType : '',
    pageSet: isStr(raw.pageSet) ? raw.pageSet : '',
    language: raw.language === 'hi' ? 'hi' : 'en',
    paper: { size, widthPt: paper.widthPt ?? 0, heightPt: paper.heightPt ?? 0 },
    margins: { topPt: margins.topPt ?? 0, bottomPt: margins.bottomPt ?? 0,
      leftPt: margins.leftPt ?? 0, rightPt: margins.rightPt ?? 0,
      headerPt: 0, footerPt: 0 },
    body: { fontFamily: bodyRaw.fontFamily, fontSizePt: bodySize,
      alignment: isStr(bodyRaw.alignment) ? bodyRaw.alignment : 'justify',
      firstLineIndentPt: indent,
      lineSpacingMultiple: isNum(bodyRaw.lineSpacingMultiple) ? bodyRaw.lineSpacingMultiple : 2,
      spaceAfterPt: isNum(bodyRaw.spaceAfterPt) ? bodyRaw.spaceAfterPt : 0 },
    expectedFonts: fonts.length === 0 ? [bodyRaw.fontFamily] : fonts,
    headings,
    pages,
  }
}

/** The whole stored file, or null when it is not one. */
export function readExpectFile(raw: unknown): ExpectFile | null {
  if (!isObject(raw) || raw.kind !== EXPECT_KIND || raw.version !== EXPECT_VERSION) return null
  if (!Array.isArray(raw.documents)) return null
  const documents = raw.documents.map(readExpectDoc).filter((doc): doc is ExpectDoc => doc !== null)
  if (documents.length === 0) return null
  const template = isObject(raw.template) ? raw.template : {}
  return {
    kind: EXPECT_KIND, version: EXPECT_VERSION,
    generatedAt: isStr(raw.generatedAt) ? raw.generatedAt : '',
    template: { id: isStr(template.id) ? template.id : '', revision: isNum(template.revision) ? template.revision : 0 },
    documents,
  }
}
