import { describe, expect, it } from 'vitest'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { checkDocument } from './check'
import { readPdfBytes } from './pdf'
import type { ExpectDoc, ExpectEntry, ExpectPage } from './expect'

// The proof the brief asks for, made without Word and without a browser: a small PDF is drawn here, page by page, in
// the same place a court file stands, and checked against an expectation written here. The right PDF passes; a PDF
// whose centred line stands 6 mm too far right fails, and the report says by how much.
//
// Every number is a point: 1/72 inch. A4 is 595.3 by 841.9 points, the standard margins are 126 points from the left
// (44.45 mm) and 36 from the right (12.7 mm), and the first line indent is 36 points (12.7 mm).

const PAGE = { widthPt: 595.3, heightPt: 841.9 }
const MARGIN = { topPt: 108, bottomPt: 72, leftPt: 126, rightPt: 36, headerPt: 36, footerPt: 36 }
const INDENT_PT = 36
const MID_PT = (MARGIN.leftPt + (PAGE.widthPt - MARGIN.rightPt)) / 2
const RIGHT_PT = PAGE.widthPt - MARGIN.rightPt
const MM_PER_PT = 25.4 / 72

interface Line { text: string; kind: 'heading' | 'paragraph'; align: 'center' | 'left' | 'right'; indent: boolean }

// What stands on each page: a centred heading, a paragraph whose first line is indented, and a right aligned line.
const PAGES: readonly (readonly Line[])[] = [
  [
    { text: 'INDEX', kind: 'heading', align: 'center', indent: false },
    { text: 'A made-up order was passed on 2 May 2099.', kind: 'paragraph', align: 'left', indent: true },
    { text: 'and the made-up shop stopped on the same day.', kind: 'paragraph', align: 'left', indent: false },
    { text: 'Made-up Advocate', kind: 'paragraph', align: 'right', indent: false },
  ],
  [
    { text: 'FACTS', kind: 'heading', align: 'center', indent: false },
    { text: 'Zorvan Quillfeather holds a made-up licence of 2098.', kind: 'paragraph', align: 'left', indent: true },
    { text: 'Mirel Tandakar signed the made-up inspection note.', kind: 'paragraph', align: 'left', indent: false },
    { text: 'Made-up enrolment 41', kind: 'paragraph', align: 'right', indent: false },
  ],
  [
    { text: 'PRAYER', kind: 'heading', align: 'center', indent: false },
    { text: 'Set aside the made-up order of 2 May 2099.', kind: 'paragraph', align: 'left', indent: true },
    { text: 'Rovan Selk is a made-up licensing officer.', kind: 'paragraph', align: 'left', indent: false },
    { text: 'Made-up city', kind: 'paragraph', align: 'right', indent: false },
  ],
]

const pages = (): ExpectPage[] => PAGES.map((lines, at) => ({
  number: at + 1,
  entries: lines.map((line): ExpectEntry => ({ text: line.text, align: line.align, kind: line.kind })),
}))

const expectation = (): ExpectDoc => ({
  file: 'proof.pdf', documentType: 'petition', pageSet: 'standard', language: 'en',
  paper: { size: 'A4', widthPt: PAGE.widthPt, heightPt: PAGE.heightPt },
  margins: MARGIN,
  body: { fontFamily: 'Helvetica', fontSizePt: 14, alignment: 'justify', firstLineIndentPt: INDENT_PT,
    lineSpacingMultiple: 2, spaceAfterPt: 0 },
  expectedFonts: ['Helvetica'],
  headings: ['INDEX', 'FACTS', 'PRAYER'],
  pages: pages(),
})

interface Shift { centreMm?: number; leftMm?: number; headingAtFoot?: boolean; dropFont?: boolean }

/** The PDF itself, drawn where the expectation says each line stands, with one fault put in when a shift is asked. */
async function drawPdf(shift: Shift = {}): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const size = 14
  PAGES.forEach((lines, at) => {
    const page = doc.addPage([PAGE.widthPt, PAGE.heightPt])
    let baseline = PAGE.heightPt - MARGIN.topPt - 12
    lines.forEach((line, index) => {
      // The heading of the last page can be moved to the foot of the page before it, which is the fault under test.
      const foot = shift.headingAtFoot === true && at === 0 && index === 0
      const y = foot ? MARGIN.bottomPt + 40 : baseline
      const width = font.widthOfTextAtSize(line.text, size)
      let x = MARGIN.leftPt + (line.indent ? INDENT_PT : 0)
      if (line.align === 'center') x = MID_PT - width / 2
      if (line.align === 'right') x = RIGHT_PT - width
      if (shift.centreMm !== undefined && line.align === 'center') x += shift.centreMm / MM_PER_PT
      if (shift.leftMm !== undefined && line.align === 'left') x += shift.leftMm / MM_PER_PT
      page.drawText(line.text, { x, y, size, font })
      if (!foot) baseline -= 28
    })
  })
  const bytes = await doc.save()
  return new Uint8Array(bytes)
}

const checkOf = async (bytes: Uint8Array, doc = expectation()) => {
  const read = await readPdfBytes(bytes)
  if (!read.ok) throw new Error(`the test PDF was not read: ${read.reason}`)
  return checkDocument(read.pdf, doc)
}

describe('check-pdf', () => {
  it('passes a PDF that stands where the expectation says it does', async () => {
    const result = await checkOf(await drawPdf())
    expect(result.findings).toEqual([])
    expect(result.status).toBe('PASS')
    expect(result.pages).toBe(3)
  })

  it('fails a PDF whose centred line stands 6 mm too far right, and says 6 mm', async () => {
    const result = await checkOf(await drawPdf({ centreMm: 6 }))
    expect(result.status).toBe('FAIL')
    const fault = result.findings.find((finding) => finding.code === 'align_center')
    expect(fault).toBeDefined()
    expect(fault?.page).toBe(1)
    expect(fault?.text).toBe('INDEX')
    expect(fault?.distanceMm).toBeCloseTo(6, 1)
    expect(fault?.message).toContain('right of the middle')
    // The three centred headings are all at fault, and nothing else is.
    expect(result.findings.every((finding) => finding.code === 'align_center')).toBe(true)
    expect(result.findings).toHaveLength(3)
  })

  it('passes again once the same line is put back in the middle', async () => {
    const moved = await checkOf(await drawPdf({ centreMm: 6 }))
    expect(moved.status).toBe('FAIL')
    const back = await checkOf(await drawPdf({ centreMm: 0 }))
    expect(back.status).toBe('PASS')
  })

  it('allows the 3 point slack at the middle and no more', async () => {
    const inside = await checkOf(await drawPdf({ centreMm: 0.5 }))
    expect(inside.status).toBe('PASS')
    const outside = await checkOf(await drawPdf({ centreMm: 1.5 }))
    expect(outside.status).toBe('FAIL')
  })

  it('fails a left line that starts 5 mm right of the margin or of the indent', async () => {
    const result = await checkOf(await drawPdf({ leftMm: 5 }))
    const fault = result.findings.find((finding) => finding.code === 'align_left')
    expect(fault?.distanceMm).toBeCloseTo(5, 1)
    expect(result.status).toBe('FAIL')
  })

  it('fails when a heading is left alone at the foot of a page', async () => {
    const doc = expectation()
    // The heading is on the page the expectation says, but its text stands at the foot of the page.
    const bytes = await drawPdf({ headingAtFoot: true })
    const result = await checkOf(bytes, doc)
    expect(result.status).toBe('FAIL')
    expect(result.findings.some((finding) => finding.code === 'heading_at_foot')).toBe(true)
  })

  it('fails when a line of the file is not on the page the expectation names', async () => {
    const doc = expectation()
    const without = { ...doc, pages: doc.pages.map((page) => (page.number === 2
      ? { ...page, entries: [...page.entries, { text: 'A line that is not in the file', align: 'left', kind: 'paragraph' }] as ExpectEntry[] }
      : page)) }
    const result = await checkOf(await drawPdf(), without)
    expect(result.status).toBe('FAIL')
    expect(result.findings.some((finding) => finding.code === 'text_missing' && finding.page === 2)).toBe(true)
  })

  it('fails when the page is not the size the expectation names', async () => {
    const doc = expectation()
    const legal = { ...doc, paper: { size: 'legal' as const, widthPt: 612, heightPt: 1008 } }
    const result = await checkOf(await drawPdf(), legal)
    expect(result.findings.some((finding) => finding.code === 'page_height')).toBe(true)
  })

  it('fails when no text is set in the font the expectation names', async () => {
    const doc = { ...expectation(), expectedFonts: ['Times New Roman'] }
    const result = await checkOf(await drawPdf(), doc)
    expect(result.status).toBe('FAIL')
    const fault = result.findings.find((finding) => finding.code === 'font')
    expect(fault?.text).toBe('Times New Roman')
  })

  it('fails when a page in the middle prints nothing', async () => {
    const pdf = await PDFDocument.create()
    const font = await pdf.embedFont(StandardFonts.Helvetica)
    const blank = [1, 2, 3].map(() => pdf.addPage([PAGE.widthPt, PAGE.heightPt]))
    const first = blank[0]
    const last = blank[2]
    if (first !== undefined) first.drawText('INDEX', { x: MID_PT - 30, y: 700, size: 14, font })
    if (last !== undefined) last.drawText('INDEX', { x: MID_PT - 30, y: 700, size: 14, font })
    const read = await readPdfBytes(new Uint8Array(await pdf.save()))
    if (!read.ok) throw new Error('the test PDF was not read')
    const result = checkDocument(read.pdf, expectation())
    expect(result.findings.some((finding) => finding.code === 'empty_page' && finding.page === 2)).toBe(true)
  })

  it('never passes a file that is not a PDF at all', async () => {
    const read = await readPdfBytes(new Uint8Array([1, 2, 3, 4]))
    expect(read.ok).toBe(false)
  })
})
