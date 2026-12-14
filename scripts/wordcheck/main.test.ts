import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { afterAll, describe, expect, it } from 'vitest'
import { checkMain } from './main'
import { EXPECT_KIND, EXPECT_VERSION } from './expect'
import type { ExpectDoc } from './expect'

// The whole step as it is run by hand: a folder with expect.json and pdfs/, one line per file, report.json and the
// exit code. Nothing here is pretended: the PDFs are drawn in the test and read back by pdfjs.

const folder = mkdtempSync(join(tmpdir(), 'arzi-wordcheck-main-'))
afterAll(() => { rmSync(folder, { recursive: true, force: true }) })

const PAGE = { widthPt: 595.3, heightPt: 841.9 }
const MARGIN = { topPt: 108, bottomPt: 72, leftPt: 126, rightPt: 36 }
const INDENT_PT = 36
const MID_PT = (MARGIN.leftPt + (PAGE.widthPt - MARGIN.rightPt)) / 2

const expectation = (): ExpectDoc => ({
  file: 'petition-standard-en.docx', documentType: 'petition', pageSet: 'standard', language: 'en',
  paper: { size: 'A4', widthPt: PAGE.widthPt, heightPt: PAGE.heightPt },
  margins: { ...MARGIN, headerPt: 36, footerPt: 36 },
  body: { fontFamily: 'Helvetica', fontSizePt: 14, alignment: 'justify', firstLineIndentPt: INDENT_PT,
    lineSpacingMultiple: 2, spaceAfterPt: 0 },
  expectedFonts: ['Helvetica'],
  headings: ['INDEX'],
  pages: [
    { number: 1, entries: [{ text: 'INDEX', align: 'center', kind: 'heading' },
      { text: 'A made-up line of the file.', align: 'left', kind: 'paragraph' }] },
    { number: 2, entries: [{ text: 'FACTS', align: 'center', kind: 'heading' },
      { text: 'Another made-up line of the file.', align: 'left', kind: 'paragraph' }] },
    { number: 3, entries: [{ text: 'PRAYER', align: 'center', kind: 'heading' },
      { text: 'A third made-up line of the file.', align: 'left', kind: 'paragraph' }] },
  ],
})

const HEADINGS = ['INDEX', 'FACTS', 'PRAYER']
const LINES = ['A made-up line of the file.', 'Another made-up line of the file.',
  'A third made-up line of the file.']

async function drawPdf(centreMm = 0): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  for (let at = 0; at < 3; at += 1) {
    const page = doc.addPage([PAGE.widthPt, PAGE.heightPt])
    const heading = HEADINGS[at] ?? 'INDEX'
    page.drawText(heading, { x: MID_PT - font.widthOfTextAtSize(heading, 14) / 2 + (centreMm * 72) / 25.4,
      y: PAGE.heightPt - 108 - 12, size: 14, font })
    const line = LINES[at] ?? ''
    page.drawText(line, { x: MARGIN.leftPt + INDENT_PT, y: PAGE.heightPt - 108 - 40, size: 14, font })
  }
  return new Uint8Array(await doc.save())
}

function prepare(): string {
  const dir = mkdtempSync(join(folder, 'run-'))
  writeFileSync(join(dir, 'expect.json'), `${JSON.stringify({
    kind: EXPECT_KIND, version: EXPECT_VERSION, generatedAt: '2099-01-02T10:00:00.000Z',
    template: { id: 'made-up', revision: 1 }, documents: [expectation()],
  }, null, 1)}\n`)
  mkdirSync(join(dir, 'pdfs'), { recursive: true })
  return dir
}

interface Report { passed: number; failed: number; documents: { file: string; status: string }[];
  missing: string[]; unexpected: string[] }

describe('check-pdf, the whole step', () => {
  it('passes a folder of right PDFs and writes report.json', async () => {
    const dir = prepare()
    writeFileSync(join(dir, 'pdfs', 'petition-standard-en.pdf'), await drawPdf())
    const code = await checkMain([dir])
    expect(code).toBe(0)
    const report = JSON.parse(readFileSync(join(dir, 'report.json'), 'utf8')) as Report
    expect(report.passed).toBe(1)
    expect(report.failed).toBe(0)
    expect(report.documents[0]?.status).toBe('PASS')
  })

  it('fails with exit code 1 for a PDF whose centred line is 6 mm to the right', async () => {
    const dir = prepare()
    writeFileSync(join(dir, 'pdfs', 'petition-standard-en.pdf'), await drawPdf(6))
    const code = await checkMain([dir])
    expect(code).toBe(1)
    const report = JSON.parse(readFileSync(join(dir, 'report.json'), 'utf8')) as Report
    expect(report.failed).toBe(1)
    expect(report.documents[0]?.status).toBe('FAIL')
  })

  it('fails when a sample has no PDF, and when a PDF has no sample', async () => {
    const dir = prepare()
    writeFileSync(join(dir, 'pdfs', 'a-stranger.pdf'), await drawPdf())
    const code = await checkMain([dir])
    expect(code).toBe(1)
    const report = JSON.parse(readFileSync(join(dir, 'report.json'), 'utf8')) as Report
    expect(report.missing).toEqual(['petition-standard-en.docx'])
    expect(report.unexpected).toEqual(['a-stranger'])
  })

  it('stops with exit code 2 when there is nothing to check against', async () => {
    const dir = mkdtempSync(join(folder, 'empty-'))
    expect(await checkMain([dir])).toBe(2)
  })
})
