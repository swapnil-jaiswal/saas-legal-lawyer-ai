// A phone photo or an oversize scan makes a page far larger than the paper it is printed on. Printed to fit, the page
// shrinks and the marks shrink with it, so they are drawn larger by the same measure.
// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { PDFDocument, decodePDFRawStream, PDFArray, PDFRawStream } from 'pdf-lib'
import type { FilingSettings } from '@arzi/core/pdfJoinFormat'
import { joinPdfs } from './pdfJoin'

const SETTINGS: FilingSettings = {
  kind: 'arzi-pdf-filing', version: 1, order: [], oneFile: true, onePerApplication: false, bookmarks: false,
  pageNumbers: true, numberPlace: 'bottom_centre', numberStart: 1, labelAnnexures: true, checkPaper: true,
  sizeLimitMb: null,
}

const markSizes = async (size: [number, number]): Promise<number[]> => {
  const source = await PDFDocument.create()
  source.addPage(size)
  const [out] = await joinPdfs({
    parts: [{ key: 'a1', kind: 'annexure', label: 'Annexure P-1', pages: 1, bytes: await source.save() }],
    settings: SETTINGS,
    mainTitle: 'Petition',
  })
  const doc = await PDFDocument.load(out!.bytes)
  const contents = doc.getPages()[0]!.node.Contents()
  const streams = contents instanceof PDFArray
    ? contents.asArray().map((ref) => doc.context.lookup(ref)) : [contents]
  const text = streams.map((stream) => new TextDecoder('latin1')
    .decode(decodePDFRawStream(stream as PDFRawStream).decode())).join('\n')
  return [...text.matchAll(/ ([-\d.]+) Tf/g)].map((match) => Number(match[1]))
}

describe('joinPdfs, marks on a page larger than court paper', () => {
  it('stay readable when a phone photo sized page is printed to fit A4', async () => {
    const sizes = await markSizes([2250, 3000])
    expect(sizes).toHaveLength(2)
    // Printed on A4, the page shrinks to 595.28 / 2250 of itself.
    for (const size of sizes) expect((size * 595.28) / 2250).toBeGreaterThanOrEqual(7)
  })

  it('stay readable on a very wide page printed to fit A4', async () => {
    const sizes = await markSizes([3000, 1000])
    expect(sizes).toHaveLength(2)
    for (const size of sizes) expect((size * 595.28) / 3000).toBeGreaterThanOrEqual(5)
  })

  it('stay at ten points on A4, legal and landscape A4', async () => {
    for (const size of [[595.28, 841.89], [612, 1008], [841.89, 595.28]] as [number, number][]) {
      expect(await markSizes(size)).toEqual([10, 10])
    }
  })
})
