// Expects export { readSource } from './pdfRead' (apps/web/src/export/pdfRead.ts). PDFs are built here with pdf-lib, so
// there is no binary fixture. Runs in node rather than jsdom: pdf-lib and the pdfjs legacy build both read bytes and
// need no browser, and the browser path of this same code is exercised by e2e/pdfJoin.spec.ts in a real Chromium.
// Every fact is asserted exactly: a page that holds text, a page that does not, a page that is turned, a paper size.
// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { PDFDocument, StandardFonts, degrees } from 'pdf-lib'
import { readSource } from './pdfRead'

/** A4 in points, which is what pdf-lib writes and pdfjs reports: 595.28 x 841.89. */
const A4 = [595.28, 841.89]
const LEGAL = [612, 1008]

const near = (value: number, target: number) => Math.abs(value - target) < 1

const buildPdf = async (): Promise<Uint8Array> => {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const first = doc.addPage([A4[0]!, A4[1]!])
  first.drawText('alpha', { x: 50, y: 700, size: 12, font })
  doc.addPage([A4[0]!, A4[1]!])                                    // a page with no text at all
  const turned = doc.addPage([LEGAL[0]!, LEGAL[1]!])
  turned.setRotation(degrees(90))
  turned.drawText('beta', { x: 50, y: 700, size: 12, font })
  return doc.save()
}

describe('readSource, a PDF', () => {
  it('reports the pages, the paper of each page and the pages that are turned', async () => {
    const bytes = await buildPdf()
    const facts = await readSource('main', 'matter.pdf', 'application/pdf', bytes)
    expect(facts.key).toBe('main')
    expect(facts.kind).toBe('pdf')
    expect(facts.pages).toBe(3)
    expect(facts.bytes).toBe(bytes.length)
    expect(facts.pageSizes).toHaveLength(3)
    expect(near(facts.pageSizes[0]!.widthMm, 210)).toBe(true)
    expect(near(facts.pageSizes[0]!.heightMm, 297)).toBe(true)
    // The paper of a turned page is the page as it will be seen after rotation (pdfJoinFormat paperOf): a legal page
    // of 612 x 1008 pt turned a quarter reads 1008 x 612 pt, which is 356 x 216 mm. The stored box is not reported.
    expect(near(facts.pageSizes[2]!.widthMm, 356)).toBe(true)
    expect(near(facts.pageSizes[2]!.heightMm, 216)).toBe(true)
    expect(facts.rotated).toEqual([3])
  })

  it('reports the paper of a cropped page from its crop box, before and after a turn', async () => {
    const doc = await PDFDocument.create()
    const plain = doc.addPage([600, 800])
    plain.setCropBox(80, 40, 320, 460)
    const turned = doc.addPage([600, 800])
    turned.setCropBox(80, 40, 320, 460)
    turned.setRotation(degrees(90))
    const facts = await readSource('a1', 'annex.pdf', 'application/pdf', await doc.save())
    expect(near(facts.pageSizes[0]!.widthMm, 112.9)).toBe(true)
    expect(near(facts.pageSizes[0]!.heightMm, 162.3)).toBe(true)
    expect(near(facts.pageSizes[1]!.widthMm, 162.3)).toBe(true)
    expect(near(facts.pageSizes[1]!.heightMm, 112.9)).toBe(true)
    expect(facts.rotated).toEqual([2])
  })

  it('reports the paper of a cropped page from the part of its crop box that lies on the page', async () => {
    // MediaBox [0, 0, 600, 800]. The crop box reaches x 900 and y 1100; a viewer shows only the overlap with the
    // media box: [500, 700] to [600, 800], 100 by 100 points, which is 35.3 by 35.3 mm.
    const doc = await PDFDocument.create()
    const plain = doc.addPage([600, 800])
    plain.setCropBox(500, 700, 400, 400)
    const turned = doc.addPage([600, 800])
    turned.setCropBox(500, 700, 400, 400)
    turned.setRotation(degrees(90))
    const facts = await readSource('a1', 'annex.pdf', 'application/pdf', await doc.save())
    expect(facts.pageSizes[0]).toEqual({ widthMm: 35.3, heightMm: 35.3 })
    expect(facts.pageSizes[1]).toEqual({ widthMm: 35.3, heightMm: 35.3 })
    expect(facts.rotated).toEqual([2])
  })

  it('reports the paper of a crop box that meets the page in a rectangle and turns it', async () => {
    const doc = await PDFDocument.create()
    const plain = doc.addPage([600, 800])
    plain.setCropBox(500, 600, 400, 400)      // overlap [500, 600] to [600, 800]: 100 by 200 points
    const turned = doc.addPage([600, 800])
    turned.setCropBox(500, 600, 400, 400)
    turned.setRotation(degrees(90))
    const facts = await readSource('a1', 'annex.pdf', 'application/pdf', await doc.save())
    expect(facts.pageSizes[0]).toEqual({ widthMm: 35.3, heightMm: 70.6 })
    expect(facts.pageSizes[1]).toEqual({ widthMm: 70.6, heightMm: 35.3 })
  })

  it('reports the whole page when the crop box lies wholly outside it', async () => {
    const doc = await PDFDocument.create()
    const plain = doc.addPage([600, 800])
    plain.setCropBox(700, 900, 100, 100)
    const facts = await readSource('a1', 'annex.pdf', 'application/pdf', await doc.save())
    expect(facts.pageSizes[0]).toEqual({ widthMm: 211.7, heightMm: 282.2 })
  })

  it('names the pages that hold searchable text and leaves out the page that holds none', async () => {
    const facts = await readSource('a1', 'annex.pdf', 'application/pdf', await buildPdf())
    expect(facts.textChecked).toBe(true)
    expect(facts.textPages).toEqual([1, 3])
  })

  it('says the file is not encrypted, not signed and not damaged', async () => {
    const facts = await readSource('a2', 'annex.pdf', 'application/pdf', await buildPdf())
    expect(facts.encrypted).toBe(false)
    expect(facts.signed).toBe(false)
    expect(facts.damaged).toBe(false)
  })

  it('keeps the key it was given and never the file name, so nothing of the advocate’s reaches a later step', async () => {
    const facts = await readSource('a1', 'client-name.pdf', 'application/pdf', await buildPdf())
    expect(JSON.stringify(facts)).not.toContain('client-name')
  })
})

describe('readSource, a file that cannot be read', () => {
  it('reports a truncated file as damaged and claims no page at all', async () => {
    const whole = await buildPdf()
    const facts = await readSource('main', 'matter.pdf', 'application/pdf', whole.slice(0, 200))
    expect(facts.damaged).toBe(true)
    expect(facts.pages).toBe(0)
    expect(facts.textPages).toEqual([])
    expect(facts.textChecked).toBe(false)
    expect(facts.pageSizes).toEqual([])
  })

  it('reports a file that is not a PDF at all as damaged, and never throws', async () => {
    const notPdf = new TextEncoder().encode('this is not a pdf')
    for (const type of ['application/pdf', 'image/png', '']) {
      const facts = await readSource('a1', 'file', type, notPdf)
      expect(facts.damaged).toBe(true)
      expect(facts.pages).toBe(0)
    }
  })

  it('reports an empty file as damaged and calls no page searchable', async () => {
    const facts = await readSource('a1', 'empty.pdf', 'application/pdf', new Uint8Array(0))
    expect(facts.damaged).toBe(true)
    expect(facts.textChecked).toBe(false)
  })
})

describe('readSource: a locked PDF read by the real pdf-lib', () => {
  // Two one-page blank PDFs, AES-128: one that asks for a password to open, one that opens freely but is locked
  // against changes. pdf-lib's own error keeps neither its class nor its name, so only its words tell it apart.
  const LOCKED = {
    openLock: 'JVBERi0xLjMKJeLjz9MKMSAwIG9iago8PAovUHJvZHVjZXIgPGE2ZGVkNjcyMjI0NjdmOWE1NjBlMDdjM2RhOWI2YjVjN2E1YzJmMjMzMWU4YjI0NmE3NGVjZjViZGUxYWJkZWE+Cj4+CmVuZG9iagoyIDAgb2JqCjw8Ci9UeXBlIC9QYWdlcwovQ291bnQgMQovS2lkcyBbIDQgMCBSIF0KPj4KZW5kb2JqCjMgMCBvYmoKPDwKL1R5cGUgL0NhdGFsb2cKL1BhZ2VzIDIgMCBSCj4+CmVuZG9iago0IDAgb2JqCjw8Ci9UeXBlIC9QYWdlCi9SZXNvdXJjZXMgPDwKPj4KL01lZGlhQm94IFsgMC4wIDAuMCA1OTUgODQyIF0KL1BhcmVudCAyIDAgUgo+PgplbmRvYmoKNSAwIG9iago8PAovViA0Ci9SIDQKL0xlbmd0aCAxMjgKL1AgNDI5NDk2NzI5MgovRmlsdGVyIC9TdGFuZGFyZAovTyA8YjlhNDcwODFhM2U4Y2I0ZTkwMjkwZTliMGYwNWIwZjlmY2ViYmUwNmJjZjU5ZTZhYmRmNWJiZTdjOGFhZmM1MT4KL1UgPDM1MTNjNzc1MzE0ODMyMGJhNTQ1NTY3NDM3NmE2MGRhMjhiZjRlNWU0ZTc1OGE0MTY0MDA0ZTU2ZmZmYTAxMDg+Ci9DRiA8PAovU3RkQ0YgPDwKL0F1dGhFdmVudCAvRG9jT3BlbgovQ0ZNIC9BRVNWMgovTGVuZ3RoIDE2Cj4+Cj4+Ci9TdG1GIC9TdGRDRgovU3RyRiAvU3RkQ0YKPj4KZW5kb2JqCnhyZWYKMCA2CjAwMDAwMDAwMDAgNjU1MzUgZiAKMDAwMDAwMDAxNSAwMDAwMCBuIAowMDAwMDAwMTEzIDAwMDAwIG4gCjAwMDAwMDAxNzIgMDAwMDAgbiAKMDAwMDAwMDIyMSAwMDAwMCBuIAowMDAwMDAwMzE1IDAwMDAwIG4gCnRyYWlsZXIKPDwKL1NpemUgNgovUm9vdCAzIDAgUgovSW5mbyAxIDAgUgovSUQgWyA8MzQzMTM3MzMzMDMwNjUzMzYxMzIzMzYyNjY2NjMzMzk2MjY2NjQzNDY0Mzc2MTM5MzQzMTM0MzgzOTMxNjMzND4gPDM0MzEzNzMzMzAzMDY1MzM2MTMyMzM2MjY2NjYzMzM5NjI2NjY0MzQ2NDM3NjEzOTM0MzEzNDM4MzkzMTYzMzQ+IF0KL0VuY3J5cHQgNSAwIFIKPj4Kc3RhcnR4cmVmCjYyMgolJUVPRgo=',
    editLock: 'JVBERi0xLjMKJeLjz9MKMSAwIG9iago8PAovUHJvZHVjZXIgPGYxODJmNjNkZmNiYWYzNTZkMmFlOGNkN2JkZmYwNGE2OTY5MGMyYTUyNDVkMGRkYTY0NmY0YTFjOTU5Mzk0ZDg+Cj4+CmVuZG9iagoyIDAgb2JqCjw8Ci9UeXBlIC9QYWdlcwovQ291bnQgMQovS2lkcyBbIDQgMCBSIF0KPj4KZW5kb2JqCjMgMCBvYmoKPDwKL1R5cGUgL0NhdGFsb2cKL1BhZ2VzIDIgMCBSCj4+CmVuZG9iago0IDAgb2JqCjw8Ci9UeXBlIC9QYWdlCi9SZXNvdXJjZXMgPDwKPj4KL01lZGlhQm94IFsgMC4wIDAuMCA1OTUgODQyIF0KL1BhcmVudCAyIDAgUgo+PgplbmRvYmoKNSAwIG9iago8PAovViA0Ci9SIDQKL0xlbmd0aCAxMjgKL1AgNDI5NDk2NzI5MgovRmlsdGVyIC9TdGFuZGFyZAovTyA8ZTI3ZTVkYWQ4OGU5NjliMGJhNzcwZWI4N2FiZWQ1ZjE5YzkzNDE0YTZkOTU4ZWM0OTI0ZmMyNzE5Mjc5YmEyNz4KL1UgPGJmYzU0MDEwYWFjZDIwOTljOWY1YTMxNDdhZWU3MTZjMjhiZjRlNWU0ZTc1OGE0MTY0MDA0ZTU2ZmZmYTAxMDg+Ci9DRiA8PAovU3RkQ0YgPDwKL0F1dGhFdmVudCAvRG9jT3BlbgovQ0ZNIC9BRVNWMgovTGVuZ3RoIDE2Cj4+Cj4+Ci9TdG1GIC9TdGRDRgovU3RyRiAvU3RkQ0YKPj4KZW5kb2JqCnhyZWYKMCA2CjAwMDAwMDAwMDAgNjU1MzUgZiAKMDAwMDAwMDAxNSAwMDAwMCBuIAowMDAwMDAwMTEzIDAwMDAwIG4gCjAwMDAwMDAxNzIgMDAwMDAgbiAKMDAwMDAwMDIyMSAwMDAwMCBuIAowMDAwMDAwMzE1IDAwMDAwIG4gCnRyYWlsZXIKPDwKL1NpemUgNgovUm9vdCAzIDAgUgovSW5mbyAxIDAgUgovSUQgWyA8MzQzMTM3MzMzMDMwNjUzMzYxMzIzMzYyNjY2NjMzMzk2MjY2NjQzNDY0Mzc2MTM5MzQzMTM0MzgzOTMxNjMzND4gPDM0MzEzNzMzMzAzMDY1MzM2MTMyMzM2MjY2NjYzMzM5NjI2NjY0MzQ2NDM3NjEzOTM0MzEzNDM4MzkzMTYzMzQ+IF0KL0VuY3J5cHQgNSAwIFIKPj4Kc3RhcnR4cmVmCjYyMgolJUVPRgo=',
  };
  it.each(Object.entries(LOCKED))('calls a file with an %s encrypted, never damaged', async (_what, base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const facts = await readSource('k', 'order.pdf', 'application/pdf', bytes);
    expect(facts.encrypted).toBe(true);
    expect(facts.damaged).toBe(false);
  });
});
