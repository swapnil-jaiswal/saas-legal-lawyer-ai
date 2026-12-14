// FX1 finding 3: a file whose page text pdfjs could not read. Such a page is not a page "without text": the text
// question was never answered about it, so the file says so (textChecked false) and the checks name the pages as
// unknown, never as a page with no text. The PDF here is built with pdf-lib and read by the real readSource; the
// third-party reader is stood in for, because a real PDF cannot be made to fail on exactly one page on purpose.
// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { PDFDocument, StandardFonts } from 'pdf-lib'

// The text reader: page 1 holds text, page 2 cannot be read, page 3 holds text. Nothing of pdfjs itself is used.
vi.mock('pdfjs-dist/legacy/build/pdf.mjs', () => ({
  GlobalWorkerOptions: { workerSrc: 'stand-in' },
  getDocument: () => {
    const doc = {
      numPages: 3,
      getPage: async (page: number) => {
        if (page === 2) throw new Error('this page cannot be read')
        return {
          getTextContent: async () => ({ items: [{ str: 'alpha' }, { str: '' }, {}] }),
          cleanup: () => {},
        }
      },
    }
    return { promise: Promise.resolve(doc), destroy: async () => {} }
  },
}))

const { readSource } = await import('./pdfRead')

const buildPdf = async (): Promise<Uint8Array> => {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  for (let at = 0; at < 3; at += 1) {
    const page = doc.addPage([595.28, 841.89])
    page.drawText('alpha', { x: 50, y: 700, size: 12, font })
  }
  return doc.save()
}

describe('readSource, a page whose text could not be read', () => {
  it('says the text question has no answer for the file, and never that a page has no text', async () => {
    const facts = await readSource('main', 'matter.pdf', 'application/pdf', await buildPdf())
    // pdf-lib still read every page, so the page count and the paper are known: the file is not damaged.
    expect(facts.pages).toBe(3)
    expect(facts.damaged).toBe(false)
    expect(facts.pageSizes).toHaveLength(3)
    // The one page that could not be read leaves the whole text question unanswered, so no page is named as a page
    // without text, and the pages the reader did read hold no claim of their own either.
    expect(facts.textChecked).toBe(false)
    expect(facts.textPages).not.toContain(2)
  })
})
