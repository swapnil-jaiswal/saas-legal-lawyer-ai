import { inflateSync, deflateSync } from 'node:zlib'
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_OPTIONS, NO_EDITS } from '@arzi/core/scans/contract'
import type { ChosenPage, GreyPlane, ScanOptions, ScanPage } from '@arzi/core/scans/contract'
import { buildScanPdf } from './buildScanPdf'

// A real one-pixel grey JPEG with bytes added after its end: pdf-lib reads its header, and the size can be chosen.
const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==', 'base64')
const jpegOf = (size: number): Uint8Array => { const out = new Uint8Array(Math.max(size, JPEG.length)); out.set(JPEG); return out }

const LEGAL = 8.5 / 14
const scanPage = (over: Partial<ScanPage> = {}): ScanPage => ({
  id: 'a', fileName: 'invented.jpg', pageNumber: 1, pagesInFile: 1, kind: 'photo', aspect: LEGAL, nativeLongSide: 4200, hasText: false,
  // Small pictures of the right shape: the size asked for is what the tests look at.
  render: vi.fn(async (longSide: number): Promise<GreyPlane> => {
    const height = Math.min(longSide, over.nativeLongSide ?? 4200)
    const width = Math.round(height * (over.aspect ?? LEGAL))
    return { width, height, data: new Uint8Array(width * height).fill(255) }
  }),
  ...over,
})
const chosen = (over: Partial<ScanPage> = {}, edits = NO_EDITS): ChosenPage => ({ page: scanPage(over), edits })
const quiet = { onPage: () => undefined, isCancelled: () => false }
const deps = {
  encodeJpeg: vi.fn(async (_plane: GreyPlane, quality: number) => jpegOf(Math.round(quality * 100_000))),
  deflate: async (bytes: Uint8Array) => new Uint8Array(deflateSync(bytes)),
}
const options = (over: Partial<ScanOptions> = {}): ScanOptions => ({ ...DEFAULT_OPTIONS, ...over })
const made = async (pages: ChosenPage[], over: Partial<ScanOptions> = {}) => {
  const result = await buildScanPdf(pages, options(over), quiet, deps)
  if (!result.ok) throw new Error(result.reason)
  return result
}
const imagesOf = (doc: PDFDocument): PDFRawStream[] => doc.context.enumerateIndirectObjects().map(([, object]) => object)
  .filter((object): object is PDFRawStream => object instanceof PDFRawStream && object.dict.get(PDFName.of('Subtype')) === PDFName.of('Image'))

describe('the finished PDF', () => {
  it('has one page for each picture, on the chosen paper, in the given order', async () => {
    const { bytes, facts } = await made([chosen(), chosen({ aspect: 1 / LEGAL })])
    const doc = await PDFDocument.load(bytes)
    expect(doc.getPages().map((p) => [Math.round(p.getWidth()), Math.round(p.getHeight())])).toEqual([[612, 1008], [1008, 612]])
    expect(facts.bytes).toBe(bytes.length)
    expect(facts.options).toEqual(options())
  })
  it('keeps a black and white page as one bit a pixel, readable back dot for dot', async () => {
    const width = 16
    const data = new Uint8Array(width * 26).fill(255)
    data[0] = 0
    const page = chosen({ aspect: 16 / 26, nativeLongSide: 26, render: async () => ({ width, height: 26, data }) })
    const doc = await PDFDocument.load((await made([page], { colour: 'black_white' })).bytes)
    const [image] = imagesOf(doc)
    expect(image!.dict.get(PDFName.of('BitsPerComponent'))?.toString()).toBe('1')
    expect(image!.dict.get(PDFName.of('ColorSpace'))?.toString()).toBe('/DeviceGray')
    expect(image!.dict.get(PDFName.of('Filter'))?.toString()).toBe('/FlateDecode')
    const bits = inflateSync(image!.contents)
    expect(bits.length).toBe(2 * 26)
    expect(bits[0]).toBe(0b01111111)
    expect(bits[1]).toBe(255)
  })
  it('writes no name of a file, no title and no maker of the advocate’s into the PDF', async () => {
    const { bytes } = await made([chosen({ fileName: 'secret-client.jpg' })])
    const doc = await PDFDocument.load(bytes, { updateMetadata: false })
    expect(Buffer.from(bytes).toString('latin1')).not.toContain('secret-client')
    expect(doc.getTitle()).toBeUndefined()
    expect(doc.getAuthor()).toBeUndefined()
  })
  it('draws each picture once on its page', async () => {
    const doc = await PDFDocument.load((await made([chosen(), chosen()])).bytes)
    for (const page of doc.getPages()) {
      const found = page.node.Resources()!.lookup(PDFName.of('XObject'), PDFDict)
      expect(found.keys()).toHaveLength(1)
      expect(page.node.Contents() instanceof PDFArray || page.node.Contents() !== undefined).toBe(true)
    }
  })
})

describe('the resolution', () => {
  it('asks for 300 dpi and reports it', async () => {
    const one = chosen()
    const { facts } = await made([one])
    expect(one.page.render).toHaveBeenCalledExactlyOnceWith(4200)
    expect(facts.pages[0]!.dpi).toBeCloseTo(300, 0)
  })
  it('reports a small picture as it is and never as 300', async () => {
    expect((await made([chosen({ nativeLongSide: 2100 })])).facts.pages[0]!.dpi).toBeCloseTo(150, 0)
  })
  it('counts only the dots left after a cut', async () => {
    // Half of the width and half of the height are gone, so the same shape stands on the same paper with half the dots.
    const crop = { top: 0.25, right: 0.25, bottom: 0.25, left: 0.25 }
    expect((await made([chosen({}, { ...NO_EDITS, crop })])).facts.pages[0]!.dpi).toBeCloseTo(150, 0)
  })
  it('says nothing about the dpi of a page that doesn’t tell it, and remembers its typed text', async () => {
    const { facts } = await made([chosen({ kind: 'pdf', nativeLongSide: null, hasText: true })])
    expect(facts.pages).toEqual([{ dpi: null, hadText: true, colour: 'grey' }])
  })
})

describe('the size limit with grey pages', () => {
  it('uses the best quality when there is no limit', async () => {
    const { bytes } = await made([chosen(), chosen()], { colour: 'grey' })
    expect(bytes.length).toBeGreaterThan(160_000)
  })
  it('presses harder until the file is under the limit, and no harder than needed', async () => {
    const pages = Array.from({ length: 20 }, () => chosen())
    const { bytes } = await made(pages, { colour: 'grey', sizeLimitMb: 1.5 })
    expect(bytes.length).toBeLessThanOrEqual(1_500_000)
    expect(bytes.length).toBeGreaterThan(1_150_000)
  })
  it('still gives the file, with its true size, when the last step is over the limit', async () => {
    const pages = Array.from({ length: 30 }, () => chosen())
    const { bytes, facts } = await made(pages, { colour: 'grey', sizeLimitMb: 1 })
    expect(bytes.length).toBeGreaterThan(1_000_000)
    expect(bytes.length).toBeLessThan(1_300_000)
    expect(facts.bytes).toBe(bytes.length)
  })
  it('makes only the best quality when the file already fits the limit', async () => {
    const pages = Array.from({ length: 4 }, () => chosen())
    const qualities: number[] = []
    const encodeJpeg = vi.fn(async (_plane: GreyPlane, quality: number) => { qualities.push(quality); return jpegOf(Math.round(quality * 100_000)) })
    const result = await buildScanPdf(pages, options({ colour: 'grey', sizeLimitMb: 20 }), quiet, { ...deps, encodeJpeg })
    expect(result.ok).toBe(true)
    expect(qualities).toEqual(Array(4).fill(0.8))
    for (const page of pages) expect(page.page.render).toHaveBeenCalledTimes(1)
  })
  it('presses a lower quality only after the quality above it did not fit', async () => {
    const pages = Array.from({ length: 20 }, () => chosen())
    const qualities: number[] = []
    const encodeJpeg = async (_plane: GreyPlane, quality: number) => { qualities.push(quality); return jpegOf(Math.round(quality * 100_000)) }
    const result = await buildScanPdf(pages, options({ colour: 'grey', sizeLimitMb: 1.5 }), quiet, { ...deps, encodeJpeg })
    expect(result.ok).toBe(true)
    expect(qualities).toEqual([...Array(20).fill(0.8), ...Array(20).fill(0.6)])
  })
  it('never lowers the resolution for the limit and draws each page only once', async () => {
    const one = chosen()
    const { facts } = await made([one], { colour: 'grey', sizeLimitMb: 1 })
    expect(facts.pages[0]!.dpi).toBeCloseTo(300, 0)
    expect(one.page.render).toHaveBeenCalledTimes(1)
  })
})

describe('stopping and failing', () => {
  it('tells the place of each page and stops before the next one', async () => {
    const places: number[] = []
    const pages = [chosen(), chosen(), chosen()]
    const result = await buildScanPdf(pages, options(), { onPage: (n) => { places.push(n) }, isCancelled: () => places.length >= 2 }, deps)
    expect(result).toEqual({ ok: false, reason: 'cancelled' })
    expect(places).toEqual([1, 2])
    expect(pages[2]!.page.render).not.toHaveBeenCalled()
  })
  it('stops when the stop came during the last page', async () => {
    let stop = false
    const last = chosen({ render: async () => { stop = true; return { width: 8, height: 8, data: new Uint8Array(64) } } })
    expect(await buildScanPdf([last], options(), { onPage: () => undefined, isCancelled: () => stop }, deps)).toEqual({ ok: false, reason: 'cancelled' })
  })
  it('names the page that failed', async () => {
    const bad = chosen({ render: async () => { throw new Error('no memory') } })
    expect(await buildScanPdf([chosen(), bad], options(), quiet, deps)).toEqual({ ok: false, reason: 'page_failed', page: 2 })
  })
})

describe('every page grey unless the advocate chooses black and white', () => {
  const jpeg = (doc: PDFDocument) => imagesOf(doc).map((image) => image.dict.get(PDFName.of('Filter'))?.toString())
  it('makes a page grey by default, whatever is on it', async () => {
    const { facts, bytes } = await made([chosen()])
    expect(facts.pages[0]!.colour).toBe('grey')
    expect(jpeg(await PDFDocument.load(bytes))).toEqual(['/DCTDecode'])
  })
  it('makes a page black and white only when that page is chosen so, and keeps the order', async () => {
    const pages = [{ ...chosen(), colour: 'black_white' as const }, chosen()]
    const { facts, bytes } = await made(pages)
    expect(facts.pages.map((one) => one.colour)).toEqual(['black_white', 'grey'])
    expect(jpeg(await PDFDocument.load(bytes))).toEqual(['/FlateDecode', '/DCTDecode'])
  })
  it('leaves a page grey when the size limit cannot be met, and never forces black and white', async () => {
    const { facts, bytes } = await made([chosen({ nativeLongSide: 4200 })], { sizeLimitMb: 0.01 })
    expect(facts.pages[0]!.colour).toBe('grey')
    expect('lostInk' in facts.pages[0]!).toBe(false)
    expect(bytes.length).toBeGreaterThan(10_000)
  })
  it('makes a page black and white when it is chosen so, whatever is on it, with no kept-grey fact', async () => {
    const width = 200
    const height = 300
    const data = new Uint8Array(width * height)
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) data[y * width + x] = x < 80 ? (y >= 148 && y <= 152 && x >= 10 && x <= 70 ? 20 : 60) : 235
    }
    const page = chosen({ aspect: width / height, nativeLongSide: height, render: async () => ({ width, height, data }) }, NO_EDITS)
    const { facts, bytes } = await made([{ ...page, colour: 'black_white' }])
    expect(facts.pages[0]!.colour).toBe('black_white')
    expect('keptGrey' in facts.pages[0]!).toBe(false)
    expect(jpeg(await PDFDocument.load(bytes))).toEqual(['/FlateDecode'])
  })
  it('lets go of the full-size page as soon as it is pressed, in either colour', async () => {
    for (const colour of ['grey', 'black_white'] as const) {
      const plane: GreyPlane = { width: 16, height: 16, data: new Uint8Array(256).fill(255) }
      const page = chosen({ aspect: 1, nativeLongSide: 16, render: async () => plane }, NO_EDITS)
      await made([{ ...page, colour }])
      expect(plane.data.length, colour).toBe(0)
    }
  })
})

describe('after the join of the fixes', () => {
  it('carries a note and a form value that are not drawn into the facts of their page', async () => {
    const { facts } = await made([chosen({ undrawnNote: true }), chosen({ undrawnField: true }), chosen()])
    expect(facts.pages.map((p) => [p.undrawnNote === true, p.undrawnField === true])).toEqual([[true, false], [false, true], [false, false]])
  })

  it('a cancel is asked before each page of a lower quality too', async () => {
    let presses = 0
    const slow = { ...deps, encodeJpeg: async (_plane: GreyPlane, quality: number) => { presses += 1; return jpegOf(Math.round(quality * 1_000_000)) } }
    const result = await buildScanPdf([chosen(), chosen()], options({ colour: 'grey', sizeLimitMb: 0.5 }), { onPage: () => undefined, isCancelled: () => presses >= 3 }, slow)
    expect(result).toEqual({ ok: false, reason: 'cancelled' })
    expect(presses).toBe(3)
  })

  it('stops with no file when Stop is pressed while the PDF is put together', async () => {
    let checks = 0;
    const result = await buildScanPdf([chosen()], options(),
      { onPage: () => undefined, isCancelled: () => { checks += 1; return checks > 3; } }, deps);
    expect(result).toEqual({ ok: false, reason: 'cancelled' });
  });

  it('stops with no file when Stop is pressed while the lowered PDF is put together', async () => {
    let checks = 0;
    const result = await buildScanPdf([chosen(), chosen()], options({ colour: 'grey', sizeLimitMb: 0.15 }),
      { onPage: () => undefined, isCancelled: () => { checks += 1; return checks > 10; } }, deps);
    expect(result).toEqual({ ok: false, reason: 'cancelled' });
  });

  it('marks in the facts the pages whose grey picture the size limit made lower in quality', async () => {
    const pages = Array.from({ length: 20 }, () => chosen())
    const lowered = await made(pages, { colour: 'grey', sizeLimitMb: 1.5 })
    expect(lowered.facts.pages.every((one) => one.loweredQuality === true)).toBe(true)
    const fits = await made([chosen()], { colour: 'grey', sizeLimitMb: 20 })
    expect(fits.facts.pages.some((one) => one.loweredQuality === true)).toBe(false)
  })
  it('stops when Stop is pressed during the last page of a lower quality pass, and reports that pass', async () => {
    const places: number[] = []
    let presses = 0
    let stop = false
    const slow = { ...deps, encodeJpeg: async (_plane: GreyPlane, quality: number) => {
      presses += 1
      if (presses === 4) stop = true
      return jpegOf(Math.round(quality * 1_000_000))
    } }
    const result = await buildScanPdf([chosen(), chosen()], options({ colour: 'grey', sizeLimitMb: 0.5 }),
      { onPage: (n) => { places.push(n) }, isCancelled: () => stop }, slow)
    expect(result).toEqual({ ok: false, reason: 'cancelled' })
    expect(presses).toBe(4)
    expect(places).toEqual([1, 2, 1, 2])
  })
})


