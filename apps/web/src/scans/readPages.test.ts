import { describe, expect, it, vi } from 'vitest'
import type { ReadPagesDeps, RgbaPicture } from './contractScans'
import { openScanFile } from './readPages'

/** The start of a JPEG: an optional orientation mark and the size. No picture follows, and none is needed to read it. */
const jpegHead = (width: number, height: number, orientation?: number): Uint8Array => {
  const app1 = orientation === undefined ? [] : [0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1,
    0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0]
  return Uint8Array.from([0xff, 0xd8, ...app1, 0xff, 0xc2, 0, 11, 8, height >> 8, height & 255, width >> 8, width & 255, 1, 1, 0x11, 0, 0xff, 0xd9])
}
const pngHead = (width: number, height: number): Uint8Array => {
  const out = new Uint8Array(33)
  out.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52])
  new DataView(out.buffer).setUint32(16, width)
  new DataView(out.buffer).setUint32(20, height)
  return out
}
const file = (bytes: Uint8Array, name = 'invented.bin', type = '') => ({ name, type, bytes })
const black = (width: number, height: number): RgbaPicture => {
  const rgba = new Uint8ClampedArray(width * height * 4)
  for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255
  return { width, height, rgba }
}
const photoDeps = () => ({ decodePhoto: vi.fn(async (_b: Uint8Array, _t: string, w: number, h: number) => black(w, h)) }) satisfies ReadPagesDeps

describe('photos', () => {
  it('reads the size of a JPEG and of a PNG without drawing them', async () => {
    const deps = photoDeps()
    const jpeg = await openScanFile(file(jpegHead(3000, 4000), 'one.jpg'), 300, deps)
    const png = await openScanFile(file(pngHead(1000, 500), 'two.png'), 300, deps)
    if (!jpeg.ok || !png.ok) throw new Error('refused')
    expect(jpeg.pages).toHaveLength(1)
    expect(jpeg.pages[0]).toMatchObject({ fileName: 'one.jpg', kind: 'photo', aspect: 0.75, nativeLongSide: 4000, hasText: false, pageNumber: 1, pagesInFile: 1 })
    expect(png.pages[0]).toMatchObject({ aspect: 2, nativeLongSide: 1000 })
    expect(deps.decodePhoto).not.toHaveBeenCalled()
  })
  it('turns the size of a photo the phone stored on its side', async () => {
    const opened = await openScanFile(file(jpegHead(4000, 3000, 6)), 300, photoDeps())
    if (!opened.ok) throw new Error('refused')
    expect(opened.pages[0]!.aspect).toBe(0.75)
  })
  it('draws at the size asked for, in the shape of the photo, and never larger than the photo', async () => {
    const deps = photoDeps()
    const opened = await openScanFile(file(jpegHead(3000, 4000)), 300, deps)
    if (!opened.ok) throw new Error('refused')
    const plane = await opened.pages[0]!.render(400)
    expect([plane.width, plane.height, plane.data.length]).toEqual([300, 400, 120000])
    expect(deps.decodePhoto.mock.calls[0]!.slice(1)).toEqual(['image/jpeg', 300, 400])
    expect((await opened.pages[0]!.render(9000)).height).toBe(4000)
  })
  it('gives every page its own id', async () => {
    const both = await Promise.all([openScanFile(file(jpegHead(30, 40)), 300, photoDeps()), openScanFile(file(jpegHead(30, 40)), 300, photoDeps())])
    const ids = both.flatMap((one) => (one.ok ? one.pages.map((p) => p.id) : []))
    expect(new Set(ids).size).toBe(2)
  })
})

describe('what is refused', () => {
  const heic = Uint8Array.from([0, 0, 0, 24, ...Buffer.from('ftypheic'), 0, 0, 0, 0])
  it.each([
    ['an iPhone photo', heic, 'heic'],
    ['words', Uint8Array.from(Buffer.from('hello')), 'unsupported'],
    ['nothing', new Uint8Array(0), 'damaged'],
    ['a JPEG without a size', Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]), 'damaged'],
    ['a PNG of no width', pngHead(0, 10), 'damaged'],
    ['a broken PDF', Uint8Array.from(Buffer.from('%PDF-1.7 and nothing else')), 'damaged'],
  ])('refuses %s', async (_what, bytes, reason) => {
    expect(await openScanFile(file(bytes), 300, photoDeps())).toEqual({ ok: false, reason })
  })
  it('refuses a photo when there is no room for a page', async () => {
    expect(await openScanFile(file(jpegHead(30, 40)), 0, photoDeps())).toEqual({ ok: false, reason: 'too_many_pages' })
  })
})

// pdfjs is stood in for: the real one draws only in a browser, and e2e/courtScans.spec.ts proves it there.
interface FakePage { size?: [number, number]; image?: [number, number]; text?: string; fails?: boolean }
const pdfDeps = (pages: FakePage[], opening?: Error) => {
  const canvases: { width: number; height: number; released: boolean }[] = []
  const destroy = vi.fn(async () => undefined)
  const getDocument = vi.fn((_params: Record<string, unknown>) => ({
    promise: opening === undefined ? Promise.resolve({
      numPages: pages.length,
      getPage: async (n: number) => {
        const one = pages[n - 1]!
        const [w, h] = one.size ?? [612, 1008]
        return {
          getViewport: ({ scale }: { scale: number }) => ({ width: w * scale, height: h * scale, scale }),
          getTextContent: async () => ({ items: one.text === undefined ? [] : [{ str: one.text }] }),
          getOperatorList: async () => (one.image === undefined ? { fnArray: [], argsArray: [] }
            : { fnArray: [10, 12, 85, 11], argsArray: [null, [w, 0, 0, h, 0, 0], ['img', ...one.image], null] }),
          render: () => ({ promise: one.fails === true ? Promise.reject(new Error('bad page')) : Promise.resolve() }),
          objs: { has: (id: string) => !id.startsWith('g_'), get: () => ({}) },
          commonObjs: { has: (id: string) => id.startsWith('g_'), get: () => ({}) },
          cleanup: () => true,
        }
      },
      destroy,
    }) : Promise.reject(opening),
    destroy,
  }))
  const deps: ReadPagesDeps = {
    loadPdfjs: async () => ({ getDocument, OPS: { save: 10, restore: 11, transform: 12, paintImageXObject: 85 }, GlobalWorkerOptions: {} }),
    newCanvas: (width, height) => {
      const made = { width, height, released: false }
      canvases.push(made)
      return { canvas: {}, context: {}, read: () => black(width, height), release: () => { made.released = true } }
    },
  }
  return { deps, canvases, destroy, getDocument }
}
const PDF = Uint8Array.from(Buffer.from('%PDF-1.7 invented'))

describe('PDF pages', () => {
  it('lists every page and draws none', async () => {
    const { deps, canvases } = pdfDeps([{ image: [2550, 4200] }, { size: [1008, 612], image: [2100, 1275] }, { text: 'Typed words' }])
    const opened = await openScanFile(file(PDF, 'bundle.pdf'), 300, deps)
    if (!opened.ok) throw new Error(opened.reason)
    expect(opened.pages.map((p) => [p.pageNumber, p.pagesInFile, p.kind, p.nativeLongSide, p.hasText])).toEqual([
      [1, 3, 'pdf', 4200, false], [2, 3, 'pdf', 2100, false], [3, 3, 'pdf', null, true]])
    expect(opened.pages[1]!.aspect).toBeCloseTo(1008 / 612, 6)
    expect(canvases).toEqual([])
  })
  it('draws a page no larger than its picture, then gives the memory back', async () => {
    const { deps, canvases } = pdfDeps([{ image: [1275, 2100] }])
    const opened = await openScanFile(file(PDF), 300, deps)
    if (!opened.ok) throw new Error(opened.reason)
    const plane = await opened.pages[0]!.render(4200)
    expect([plane.width, plane.height]).toEqual([1275, 2100])
    expect(canvases).toEqual([{ width: 1275, height: 2100, released: true }])
  })
  it('gives the memory back when the draw fails', async () => {
    const { deps, canvases } = pdfDeps([{ fails: true }])
    const opened = await openScanFile(file(PDF), 300, deps)
    if (!opened.ok) throw new Error(opened.reason)
    await expect(opened.pages[0]!.render(100)).rejects.toThrow()
    expect(canvases[0]!.released).toBe(true)
  })
  it('counts the dots of a picture that fills only part of the page over the whole page', async () => {
    const { deps } = pdfDeps([{ image: [1000, 1000] }])
    const setup = await deps.loadPdfjs!() as { getDocument: () => { promise: Promise<{ getPage(n: number): Promise<{ getOperatorList(): Promise<unknown> }> }> } }
    const doc = await setup.getDocument().promise
    const page = await doc.getPage(1)
    // The picture covers half the page, which is the least a scan may cover: 2550 dots over 612 points is 300 dpi.
    page.getOperatorList = async () => ({ fnArray: [12, 85], argsArray: [[612, 0, 0, 504, 0, 0], ['img', 2550, 2100]] })
    const opened = await openScanFile(file(PDF), 300, { ...deps, loadPdfjs: async () => ({ ...setup, getDocument: () => ({ promise: Promise.resolve({ ...doc, numPages: 1, getPage: async () => page }), destroy: async () => undefined }) }) })
    if (!opened.ok) throw new Error(opened.reason)
    // 2100 dots over 504 points is 300 dpi, so the whole page of 1008 points would be 4200.
    expect(opened.pages[0]!.nativeLongSide).toBe(4200)
  })
  it('refuses the whole file when it has more pages than there is room for, and closes it', async () => {
    const { deps, destroy } = pdfDeps([{}, {}, {}])
    expect(await openScanFile(file(PDF), 2, deps)).toEqual({ ok: false, reason: 'too_many_pages' })
    expect(destroy).toHaveBeenCalled()
  })
  it('says that a locked file has a password', async () => {
    const { deps } = pdfDeps([], Object.assign(new Error('x'), { name: 'PasswordException' }))
    expect(await openScanFile(file(PDF), 300, deps)).toEqual({ ok: false, reason: 'password' })
  })
  it('runs no script or form of the file and works on a copy of its bytes', async () => {
    const { deps, getDocument } = pdfDeps([{}])
    const bytes = PDF.slice()
    await openScanFile(file(bytes), 300, deps)
    const params = getDocument.mock.calls[0]![0]
    expect(params).toMatchObject({ enableXfa: false, isEvalSupported: false })
    expect((params.data as Uint8Array).buffer).not.toBe(bytes.buffer)
  })
  it('closes the file once when asked', async () => {
    const { deps, destroy } = pdfDeps([{}])
    const opened = await openScanFile(file(PDF), 300, deps)
    if (!opened.ok) throw new Error(opened.reason)
    opened.close()
    opened.close()
    expect(destroy).toHaveBeenCalledTimes(1)
  })
  it('reads a broken PDF through the real package as damaged', async () => {
    expect(await openScanFile(file(Uint8Array.from(Buffer.from('%PDF-1.7'))), 300)).toEqual({ ok: false, reason: 'damaged' })
  })
})
