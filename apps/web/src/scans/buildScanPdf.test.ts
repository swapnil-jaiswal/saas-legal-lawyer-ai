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
    const doc = await PDFDocument.load((await made([page])).bytes)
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
    expect(facts.pages).toEqual([{ dpi: null, hadText: true }])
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

describe('the pages whose black and white copy would lose something', () => {
  const width = 600
  const height = 840
  const palePlane = (): GreyPlane => {
    const data = new Uint8Array(width * height)
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) data[y * width + x] = y % 24 < 3 ? 242 : 250
    return { width, height, data }
  }
  const darkPlane = (): GreyPlane => {
    const data = new Uint8Array(width * height).fill(245)
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) if (y % 40 < 4 && x % 30 < 6) data[y * width + x] = 40
    return { width, height, data }
  }
  const picture = (render: () => GreyPlane) => chosen({ aspect: width / height, nativeLongSide: 840, render: async () => render() })

  it('keeps the page grey when its copy loses pale writing, and leaves a clean page black and white', async () => {
    const { facts } = await made([picture(palePlane), picture(darkPlane)])
    expect(facts.pages.map((p) => p.keptGrey === true)).toEqual([true, false])
    expect(facts.pages.map((p) => p.lostInk === true)).toEqual([false, false])
  })

  it('never names a page the advocate chose grey', async () => {
    const { facts } = await made([picture(palePlane)], { colour: 'grey' })
    expect(facts.pages[0]!.keptGrey).toBeUndefined()
    expect(facts.pages[0]!.lostInk).toBeUndefined()
  })

  it('forces black and white when the size limit leaves no room, and reports what that may have lost', async () => {
    const { bytes, facts } = await made([picture(palePlane)], { sizeLimitMb: 0.01 })
    expect(facts.pages[0]!.keptGrey).toBeUndefined()
    expect(facts.pages[0]!.lostInk).toBe(true)
    expect(bytes.length).toBeLessThanOrEqual(10_000)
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

describe('a page that loses something among black and white ones', () => {
  const [width, height] = [510, 840]
  const drawn = (tone: (x: number, y: number) => number) => (): GreyPlane => {
    const data = new Uint8Array(width * height)
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) data[y * width + x] = y % 40 < 4 && x % 30 < 6 ? tone(x, y) * 0.2 : tone(x, y)
    return { width, height, data }
  }
  const paleStamp = (): GreyPlane => {
    const data = new Uint8Array(width * height).fill(245)
    for (let y = 150; y < 400; y += 1) for (let x = 100; x < 300; x += 1) data[y * width + x] = 195
    return { width, height, data }
  }
  const page = (render: () => GreyPlane, edits = NO_EDITS) => chosen({ aspect: width / height, nativeLongSide: height, render: async () => render() }, edits)
  const clean = drawn(() => 245)
  const shaded = drawn((x) => 238 - (148 * x) / width)
  const bits = (doc: PDFDocument) => doc.getPages().map((one) => one.node.Resources()!.lookup(PDFName.of('XObject'), PDFDict))
    .map((found) => (doc.context.lookup(found.get(found.keys()[0]!)) as PDFRawStream).dict.get(PDFName.of('BitsPerComponent'))?.toString())

  it('keeps a pale stamp grey and named, while a soft shadow over half the page stays black and white', async () => {
    const { bytes, facts } = await made([page(clean), page(shaded), page(paleStamp)])
    expect(facts.pages.map((one) => one.keptGrey === true)).toEqual([false, false, true])
    expect(facts.pages[2]!.lostInk).toBeUndefined()
    expect(bits(await PDFDocument.load(bytes))).toEqual(['1', '1', '8'])
  })
  it('is judged before it is straightened, and a clean page that is straightened stays black and white', async () => {
    const tilted = { ...NO_EDITS, tilt: 3 }
    const { facts } = await made([page(drawn(() => 200), tilted), page(paleStamp, tilted)])
    expect(facts.pages.map((one) => one.keptGrey === true)).toEqual([false, true])
  })
  it('is not named when the advocate chose grey', async () => {
    expect((await made([page(paleStamp)], { colour: 'grey' })).facts.pages[0]!.keptGrey).toBeUndefined()
  })
  it('is pressed harder to meet the size limit, and the black and white pages are drawn only once', async () => {
    const plain = page(clean)
    const drawing = vi.spyOn(plain.page, 'render')
    const { bytes } = await made([plain, ...Array.from({ length: 10 }, () => page(paleStamp))], { sizeLimitMb: 0.75 })
    expect(bytes.length).toBeLessThanOrEqual(750_000)
    expect(drawing).toHaveBeenCalledTimes(1)
  })
})
