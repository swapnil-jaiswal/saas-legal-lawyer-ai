// The visible box of a page, read by the source read and by the join alike: the crop box clipped to the media box,
// or the media box when the crop box is missing, unreadable, outside the media box or of no size. The pages are
// built here with pdf-lib, and every box is an invented number, so there is no binary fixture.
// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { PDFDocument, PDFName, PDFNumber, degrees } from 'pdf-lib'
import { visibleBox } from './visibleBox'

/** A page whose media box is the given rectangle, with an optional crop box given the same way. */
const pageWith = async (media: number[], crop: number[] | null) => {
  const doc = await PDFDocument.create()
  const page = doc.addPage([Math.abs(media[2]!), Math.abs(media[3]!)])
  page.setMediaBox(media[0]!, media[1]!, media[2]!, media[3]!)
  if (crop !== null) page.setCropBox(crop[0]!, crop[1]!, crop[2]!, crop[3]!)
  return page
}

describe('visibleBox, the part of a page a reader sees', () => {
  it('is the crop box when it lies inside the media box', async () => {
    const page = await pageWith([0, 0, 300, 400], [20, 30, 200, 250])
    expect(visibleBox(page)).toEqual({ x: 20, y: 30, width: 200, height: 250 })
  })

  it('is clipped to the media box when the crop box reaches past it', async () => {
    const page = await pageWith([0, 0, 300, 400], [100, 100, 500, 500])
    expect(visibleBox(page)).toEqual({ x: 100, y: 100, width: 200, height: 300 })
  })

  it('is the media box when the crop box lies entirely outside it', async () => {
    const page = await pageWith([0, 0, 300, 400], [1000, 1000, 100, 100])
    expect(visibleBox(page)).toEqual({ x: 0, y: 0, width: 300, height: 400 })
  })

  it('is the media box when the crop box only touches its edge', async () => {
    const page = await pageWith([0, 0, 300, 400], [300, 0, 100, 400])
    expect(visibleBox(page)).toEqual({ x: 0, y: 0, width: 300, height: 400 })
  })

  it('reads a crop box whose corners are reversed as the same box', async () => {
    const page = await pageWith([0, 0, 300, 400], [220, 280, -200, -250])
    expect(visibleBox(page)).toEqual({ x: 20, y: 30, width: 200, height: 250 })
  })

  it('reads a media box whose corners are reversed as the same box', async () => {
    const page = await pageWith([300, 400, -300, -400], [20, 30, 200, 250])
    expect(visibleBox(page)).toEqual({ x: 20, y: 30, width: 200, height: 250 })
  })

  it('is the media box when the crop box has no size', async () => {
    const page = await pageWith([0, 0, 300, 400], [10, 10, 0, 50])
    expect(visibleBox(page)).toEqual({ x: 0, y: 0, width: 300, height: 400 })
  })

  it('is the media box when the crop box is missing', async () => {
    const page = await pageWith([0, 0, 300, 400], null)
    expect(visibleBox(page)).toEqual({ x: 0, y: 0, width: 300, height: 400 })
  })

  it('is the media box when the crop box is not an array of numbers', async () => {
    const page = await pageWith([0, 0, 300, 400], null)
    page.node.set(PDFName.of('CropBox'), PDFNumber.of(5))
    expect(visibleBox(page)).toEqual({ x: 0, y: 0, width: 300, height: 400 })
  })

  it('keeps the media box origin when the media box does not start at zero', async () => {
    const page = await pageWith([-50, 10, 300, 400], [0, 0, 200, 200])
    expect(visibleBox(page)).toEqual({ x: 0, y: 10, width: 200, height: 190 })
  })

  it('does not turn the box for a page that is turned', async () => {
    const page = await pageWith([0, 0, 300, 400], [20, 30, 200, 250])
    page.setRotation(degrees(90))
    expect(visibleBox(page)).toEqual({ x: 20, y: 30, width: 200, height: 250 })
  })

  it('throws for a missing media box, so the caller can refuse the file', async () => {
    const page = await pageWith([0, 0, 300, 400], null)
    page.node.delete(PDFName.of('MediaBox'))
    expect(() => visibleBox(page)).toThrow()
  })
})
