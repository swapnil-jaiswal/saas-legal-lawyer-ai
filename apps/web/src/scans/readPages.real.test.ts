// @vitest-environment node
// The real pdfjs build in Node, not a stand-in: two pages that each hold one picture, opened and drawn twenty times.
// A stand-in context stands where a browser canvas would, since Node has no canvas of its own.
import { describe, expect, it } from 'vitest'
import { deflateSync } from 'node:zlib'
import { PDFDocument, concatTransformationMatrix, drawObject, popGraphicsState, pushGraphicsState } from 'pdf-lib'
import type { RgbaPicture, ReadPagesDeps } from './contractScans'
import { openScanFile } from './readPages'

const crcTable = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()
const crc32 = (bytes: Uint8Array): number => {
  let c = 0xffffffff
  for (const byte of bytes) c = crcTable[(c ^ byte) & 255]! ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
const chunk = (type: string, data: Uint8Array): Uint8Array => {
  const out = new Uint8Array(12 + data.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, data.length)
  out.set(Buffer.from(type), 4)
  out.set(data, 8)
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)))
  return out
}
/** A small grey PNG, written byte by byte so no binary fixture is committed. */
const greyPng = (width: number, height: number, level: number): Uint8Array => {
  const header = new Uint8Array(13)
  const view = new DataView(header.buffer)
  view.setUint32(0, width)
  view.setUint32(4, height)
  header[8] = 8
  const raw = new Uint8Array(height * (1 + width))
  raw.fill(level)
  for (let y = 0; y < height; y += 1) raw[y * (1 + width)] = 0
  return Uint8Array.from([
    ...Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ...chunk('IHDR', header),
    ...chunk('IDAT', deflateSync(Buffer.from(raw))), ...chunk('IEND', new Uint8Array()),
  ])
}

const twoPagePdf = async (): Promise<Uint8Array> => {
  const doc = await PDFDocument.create()
  const first = await doc.embedPng(greyPng(120, 160, 230))
  const second = await doc.embedPng(greyPng(120, 160, 200))
  for (const image of [first, second]) {
    const page = doc.addPage([612, 816])
    page.drawImage(image, { x: 0, y: 0, width: 612, height: 816 })
  }
  return doc.save()
}

/** The parts of a 2d context pdfjs touches while drawing one picture, held in memory. */
interface FakeContext {
  canvas: { width: number; height: number }
  [key: string]: unknown
}
const fakeContext = (canvas: { width: number; height: number }): FakeContext => {
  const current = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }
  const matrix = () => ({
    ...current,
    invertSelf: () => {
      const det = current.a * current.d - current.b * current.c
      return {
        a: current.d / det, b: -current.b / det, c: -current.c / det, d: current.a / det,
        e: (current.c * current.f - current.d * current.e) / det, f: (current.b * current.e - current.a * current.f) / det,
      }
    },
  })
  const noop = () => undefined
  return {
    canvas,
    filter: 'none',
    getTransform: matrix,
    setTransform: (a: number, b: number, c: number, d: number, e: number, f: number) => {
      Object.assign(current, { a, b, c, d, e, f })
    },
    transform: (a: number, b: number, c: number, d: number, e: number, f: number) => {
      const next = {
        a: current.a * a + current.c * b, b: current.b * a + current.d * b,
        c: current.a * c + current.c * d, d: current.b * c + current.d * d,
        e: current.a * e + current.c * f + current.e, f: current.b * e + current.d * f + current.f,
      }
      Object.assign(current, next)
    },
    scale: (x: number, y: number) => { current.a *= x; current.d *= y },
    createImageData: (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
    getImageData: (x: number, y: number, width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
    putImageData: noop, drawImage: noop, fillRect: noop, save: noop, restore: noop, translate: noop, rotate: noop,
    setLineDash: noop, getLineDash: () => [], clip: noop, beginPath: noop, moveTo: noop, lineTo: noop, closePath: noop,
    fill: noop, stroke: noop, rect: noop, measureText: () => ({ width: 10 }), fillText: noop, strokeText: noop,
    createLinearGradient: () => ({ addColorStop: noop }),
  }
}
const fakeCanvas = (width: number, height: number): { width: number; height: number; getContext(): FakeContext } => {
  const canvas = { width, height, getContext: () => fakeContext(canvas) }
  return canvas
}
/** A canvas factory for pdfjs' own scratch canvases, as the browser would give it. */
class FakeCanvasFactory {
  create(width: number, height: number): { canvas: ReturnType<typeof fakeCanvas>; context: FakeContext } {
    const canvas = fakeCanvas(width, height)
    return { canvas, context: canvas.getContext() }
  }
  reset(entry: { canvas: { width: number; height: number } }, width: number, height: number): void {
    entry.canvas.width = width
    entry.canvas.height = height
  }
  getNoAlphaContext(canvas: ReturnType<typeof fakeCanvas>): FakeContext {
    return canvas.getContext()
  }
  destroy(entry: { canvas: { width: number; height: number } }): void {
    entry.canvas.width = 0
    entry.canvas.height = 0
  }
}

const black = (width: number, height: number): RgbaPicture => {
  const rgba = new Uint8ClampedArray(width * height * 4)
  for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255
  return { width, height, rgba }
}
const realDeps = (): ReadPagesDeps => ({
  loadPdfjs: async () => {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
    const OPS = pdfjs.OPS as unknown as Record<string, number>
    return {
      OPS,
      getDocument: (params: Record<string, unknown>) => pdfjs.getDocument({
        ...(params as Parameters<typeof pdfjs.getDocument>[0]), verbosity: 0, CanvasFactory: FakeCanvasFactory as never,
      }),
    }
  },
  newCanvas: (width, height) => {
    const canvas = fakeCanvas(width, height)
    return {
      canvas, context: canvas.getContext(), read: () => black(width, height),
      release: () => { canvas.width = 0; canvas.height = 0 },
    }
  },
})



/** A one-page PDF whose only picture has a soft mask larger than the ink layer, written with pdf-lib's own objects. */
const maskedPdf = async (): Promise<Uint8Array> => {
  const doc = await PDFDocument.create()
  const page = doc.addPage([612, 1008])
  const imageDict = (width: number, height: number) => ({
    Type: 'XObject', Subtype: 'Image', Width: width, Height: height,
    ColorSpace: 'DeviceGray', BitsPerComponent: 8,
  })
  const ink = Uint8Array.from({ length: 85 * 140 }, () => 240)
  const mask = Uint8Array.from({ length: 255 * 420 }, () => 255)
  const maskRef = doc.context.register(doc.context.stream(mask, imageDict(255, 420)))
  const inkRef = doc.context.register(doc.context.stream(ink, { ...imageDict(85, 140), SMask: maskRef }))
  const label = page.node.newXObject('Scan', inkRef)
  page.pushOperators(
    pushGraphicsState(), concatTransformationMatrix(612, 0, 0, 1008, 0, 0), drawObject(label), popGraphicsState(),
  )
  return doc.save()
}

describe('the real pdfjs reader in Node', () => {
  it('draws both pages of a two-page picture file twenty times, every time', async () => {
    const bytes = await twoPagePdf()
    const outcomes: string[] = []
    for (let round = 0; round < 20; round += 1) {
      const opened = await openScanFile({ name: 'invented.pdf', type: 'application/pdf', bytes: bytes.slice() }, 300, realDeps())
      if (!opened.ok) throw new Error(opened.reason)
      try {
        expect(opened.pages.map((one) => one.nativeLongSide)).toEqual([160, 160])
        expect(opened.pages.map((one) => one.hasText)).toEqual([false, false])
        const small = await Promise.all(opened.pages.map((one) => one.render(100)))
        const large = await Promise.all(opened.pages.map((one) => one.render(1260)))
        outcomes.push([...small, ...large].map((one) => `${one.width}x${one.height}`).join(' '))
      } finally {
        opened.close()
      }
    }
    expect(outcomes).toHaveLength(20)
    expect(outcomes.every((one) => one === '75x100 75x100 120x160 120x160')).toBe(true)
  }, 60000)
  it('measures a real picture with a larger soft mask at the mask layer, not the ink layer', async () => {
    const opened = await openScanFile({ name: 'invented.pdf', type: 'application/pdf', bytes: await maskedPdf() }, 300, realDeps())
    if (!opened.ok) throw new Error(opened.reason)
    try {
      // The ink layer is 10 dpi; the 255 x 420 mask is 30 dpi, which makes the page 420 pixels long.
      expect(opened.pages[0]!.nativeLongSide).toBe(420)
    } finally {
      opened.close()
    }
  }, 30000)
})
