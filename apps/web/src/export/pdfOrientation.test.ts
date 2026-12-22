// Phone photos carry their turn and their mirror in the JPEG orientation mark (EXIF APP1, tag 0x0112), while the
// bytes stay as the camera stored them. The join draws every photo upright with the right drawing matrix, for all
// eight marks, so the joined page shows the picture the photo was meant to show and its page is not turned. The
// reader and the join agree: a photo is never reported as a turned page. A missing, short or broken mark reads as 1
// (upright), never as a refusal or a wild placement.
// Every JPEG is written byte by byte here or is an invented 4 by 2 picture of four solid colours: no picture of
// anyone's is committed.
// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { PDFArray, PDFDocument, decodePDFRawStream } from 'pdf-lib'
import type { FilingSettings, JoinPart } from '@arzi/core/pdfJoinFormat'
import { joinPdfs } from './pdfJoin'
import { jpegOrientationOf } from './jpegOrientation'
import { readSource } from './pdfRead'

const SETTINGS: FilingSettings = {
  kind: 'arzi-pdf-filing', version: 1, order: [], oneFile: true, onePerApplication: false, bookmarks: true,
  pageNumbers: true, numberPlace: 'bottom_centre', numberStart: 1, labelAnnexures: true, checkPaper: true,
  sizeLimitMb: null,
}

const segment = (marker: number, data: readonly number[]): number[] => [0xff, marker, (data.length + 2) >> 8,
  (data.length + 2) & 0xff, ...data]

/** A TIFF block holding only the orientation tag, in the chosen byte order. */
const tiffWithOrientation = (orientation: number, endian: 'II' | 'MM'): number[] => {
  const little = endian === 'II'
  const bytes = new Uint8Array(26)
  const view = new DataView(bytes.buffer)
  bytes[0] = endian === 'II' ? 0x49 : 0x4d
  bytes[1] = endian === 'II' ? 0x49 : 0x4d
  view.setUint16(2, 42, little)
  view.setUint32(4, 8, little)
  view.setUint16(8, 1, little)            // one IFD entry
  view.setUint16(10, 0x0112, little)      // Orientation
  view.setUint16(12, 3, little)           // SHORT
  view.setUint32(14, 1, little)           // one value
  view.setUint16(18, orientation, little)
  view.setUint32(22, 0, little)           // no next IFD
  return Array.from(bytes)
}

/** A baseline JPEG whose frame declares the given width and height, with an optional APP1 payload. */
const buildSizedJpeg = (width: number, height: number, app1Payload: readonly number[] | null): Uint8Array => {
  const counts = (one: boolean): number[] => Array.from({ length: 16 }, (_, index) => (index === 0 && one ? 1 : 0))
  const jfif = [0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]
  const app1 = app1Payload === null ? [] : segment(0xe1, app1Payload)
  const quantisation = [0, 0, ...Array.from({ length: 64 }, () => 16)]
  const frame = [8, (height >> 8) & 0xff, height & 0xff, (width >> 8) & 0xff, width & 0xff, 1, 1, 0x11, 0]
  const dc = [0x00, ...counts(true), 0x00]
  const ac = [0x10, ...counts(true), 0x00]
  const scan = [1, 1, 0, 0, 0x3f, 0x00]
  const bytes = [0xff, 0xd8, ...segment(0xe0, jfif), ...app1, ...segment(0xdb, quantisation),
    ...segment(0xc0, frame), ...segment(0xc4, dc), ...segment(0xc4, ac), ...segment(0xda, scan), 0x3f, 0xff, 0xd9]
  return new Uint8Array(bytes)
}

/** A baseline 8 by 8 JPEG with an optional APP1 payload inserted after the JFIF segment. */
const buildJpeg = (app1Payload: readonly number[] | null): Uint8Array => buildSizedJpeg(8, 8, app1Payload)

const exifPayload = (tiff: readonly number[]): number[] => [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff]

const jpegWith = (orientation: number, endian: 'II' | 'MM' = 'II'): Uint8Array =>
  buildJpeg(exifPayload(tiffWithOrientation(orientation, endian)))

// An invented 4 by 2 JPEG with four different corners: top row red then green, bottom row blue then yellow.
const CORNER_PHOTO = Buffer.from(
  '/9j/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/2wBDAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAARCAACAAQDAREAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EACAQAAICAQMFAAAAAAAAAAAAAAQGAwUUAggJBxITFRf/xAAVAQEBAAAAAAAAAAAAAAAAAAAFCv/EACERAAICAgEEAwAAAAAAAAAAAAUHBAYDFRMCCBQWCQoY/9oADAMBAAIRAxEAPwBWeC1ARHfiv2uM7olKTcy2f232TCzrdNf3lhhbi+rteHnW1qEWeXiACCgjZBEngDGHGi7IYY9GmfP7JMKGoPmm7zl0pYkVXL6vfnb1+irqPipNOB7btQRZwrp6xWugYEGbM2TJGCHhQcHmlSE4hJ5JcvPmyMjFasn3BwNh6LqiOhp2vl9pZbZqNfYzAsuizZK0E39yuA8xYzGnrgcQAFbElJ14UUNFROGDBi4MX//Z',
  'base64',
)

/** The same invented photo with an orientation mark put right after its start marker. */
const cornerPhotoWith = (orientation: number): Uint8Array => {
  const app1 = segment(0xe1, exifPayload(tiffWithOrientation(orientation, 'II')))
  return new Uint8Array([0xff, 0xd8, ...app1, ...CORNER_PHOTO.subarray(2)])
}

const imagePart = (bytes: Uint8Array): JoinPart => ({
  key: 'a1', kind: 'annexure', label: 'Annexure A-1', pages: 1, bytes,
})

type Corner = 'TL' | 'TR' | 'BL' | 'BR'
const CORNERS: readonly Corner[] = ['TL', 'TR', 'BL', 'BR']
/** The picture corner a stored corner must show on the upright page, for each orientation mark. */
const UPRIGHT_CORNER: Record<number, Record<Corner, Corner>> = {
  1: { TL: 'TL', TR: 'TR', BL: 'BL', BR: 'BR' },
  2: { TL: 'TR', TR: 'TL', BL: 'BR', BR: 'BL' },
  3: { TL: 'BR', TR: 'BL', BL: 'TR', BR: 'TL' },
  4: { TL: 'BL', TR: 'BR', BL: 'TL', BR: 'TR' },
  5: { TL: 'TL', TR: 'BL', BL: 'TR', BR: 'BR' },
  6: { TL: 'TR', TR: 'BR', BL: 'TL', BR: 'BL' },
  7: { TL: 'BR', TR: 'TR', BL: 'BL', BR: 'TL' },
  8: { TL: 'BL', TR: 'TL', BL: 'BR', BR: 'TR' },
}
const CORNER_COLOUR: Record<Corner, [number, number]> = { TL: [0, 1], TR: [1, 1], BL: [0, 0], BR: [1, 0] }

/** The decoded content streams of one page. */
const pageStreamText = (doc: PDFDocument, page: import('pdf-lib').PDFPage): string => {
  const contents = page.node.Contents()
  if (contents === undefined) return ''
  const looked = doc.context.lookup(contents)
  const out: string[] = []
  const readOne = (value: import('pdf-lib').PDFObject | import('pdf-lib').PDFRef | undefined) => {
    if (value === undefined) return
    const stream = doc.context.lookup(value)
    if (stream !== null && typeof stream === 'object' && 'contents' in stream) {
      const raw = decodePDFRawStream(stream as import('pdf-lib').PDFRawStream).decode()
      out.push(new TextDecoder('latin1').decode(raw))
    }
  }
  if (looked instanceof PDFArray) {
    for (let index = 0; index < looked.size(); index += 1) readOne(looked.get(index))
  } else {
    readOne(looked)
  }
  return out.join('\n')
}

type Matrix = [number, number, number, number, number, number]
const multiply = (left: Matrix, right: Matrix): Matrix => {
  const [a, b, c, d, e, f] = left
  const [g, h, i, j, k, l] = right
  return [
    a * g + c * h, b * g + d * h,
    a * i + c * j, b * i + d * j,
    a * k + c * l + e, b * k + d * l + f,
  ]
}
const apply = (m: Matrix, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]

/** Where each corner of the picture lands on the joined page, read from the drawing matrix the page uses. */
const joinedCorners = async (bytes: Uint8Array): Promise<{
  pageWidth: number
  pageHeight: number
  rotation: number
  corners: Record<Corner, [number, number]>
}> => {
  const out = await joinPdfs({ parts: [imagePart(bytes)], settings: { ...SETTINGS, pageNumbers: false,
    labelAnnexures: false }, mainTitle: 'Petition, Zorvan' })
  const doc = await PDFDocument.load(out[0]!.bytes)
  const page = doc.getPage(0)
  const { width, height } = page.getSize()
  const angle = ((page.getRotation().angle % 360) + 360) % 360
  // Walk the page's drawing operators as a reader does: q saves the matrix, cm multiplies it and Do draws the
  // picture with the matrix in force. The picture's own square is mapped through that matrix to page points.
  const text = pageStreamText(doc, page)
  const stack: Matrix[] = []
  let ctm: Matrix = [1, 0, 0, 1, 0, 0]
  let drawn: Matrix | null = null
  const pattern = /(q|Q|cm|Do)\b|((?:[-+]?\d*\.?\d+)(?:\s+[-+]?\d*\.?\d+){5})\s+cm\b/g
  for (const match of text.matchAll(pattern)) {
    if (match[1] === 'q') { stack.push(ctm); continue }
    if (match[1] === 'Q') { ctm = stack.pop() ?? ctm; continue }
    if (match[1] === 'Do') { drawn = ctm; continue }
    if (match[2] !== undefined) {
      const numbers = match[2].trim().split(/\s+/).map(Number) as Matrix
      ctm = multiply(numbers, ctm)
    }
  }
  expect(drawn).not.toBeNull()
  const corners = {} as Record<Corner, [number, number]>
  for (const corner of CORNERS) {
    const [ux, uy] = CORNER_COLOUR[corner]
    const [px, py] = apply(drawn!, ux, uy)
    corners[corner] = [Math.round(px / width), Math.round(py / height)]
  }
  return { pageWidth: width, pageHeight: height, rotation: angle, corners }
}

/** The fraction of the upright page a corner sits at. */
const expectedAt = (corner: Corner): [number, number] => CORNER_COLOUR[corner]

describe('a phone photo and its orientation mark', () => {
  it('draws every mark the right way round on an upright page with its pixels unmoved (little endian)', async () => {
    for (let orientation = 1; orientation <= 8; orientation += 1) {
      const joined = await joinedCorners(cornerPhotoWith(orientation))
      const expectsTurnedPage = orientation >= 5
      // The photo is 4 by 2 pixels at 96 dpi: 3 by 1.5 points upright, 1.5 by 3 when the marks swap the sides.
      expect(joined.pageWidth).toBeCloseTo(expectsTurnedPage ? 1.5 : 3, 6)
      expect(joined.pageHeight).toBeCloseTo(expectsTurnedPage ? 3 : 1.5, 6)
      // The join draws the photo upright and never turns the page: every mark is placed by the drawing matrix.
      expect(joined.rotation).toBe(0)
      // Each of the four different corner colours lands where the photo meant it to be seen.
      for (const corner of CORNERS) {
        expect(joined.corners[corner]).toEqual(expectedAt(UPRIGHT_CORNER[orientation]![corner]))
      }
    }
  })

  it('shows the four different corners of the invented photo the colour the photo was meant to show', async () => {
    // The invented photo is red and green on its top row, blue and yellow on its bottom row. The colour at a place
    // on the joined page is the colour of the stored corner whose drawing matrix lands there.
    const colourAt: Record<Corner, string> = { TL: 'red', TR: 'green', BL: 'blue', BR: 'yellow' }
    const wantedTopLeft: Record<number, string> = {
      1: 'red', 2: 'green', 3: 'yellow', 4: 'blue', 5: 'red', 6: 'blue', 7: 'yellow', 8: 'green',
    }
    for (let orientation = 1; orientation <= 8; orientation += 1) {
      const joined = await joinedCorners(cornerPhotoWith(orientation))
      const stored = CORNERS.find((corner) => joined.corners[corner]![0] === 0 && joined.corners[corner]![1] === 1)
      expect(stored).toBeDefined()
      expect(colourAt[stored!]).toBe(wantedTopLeft[orientation])
    }
  })

  it('reads the mark in big endian too', async () => {
    for (const orientation of [6, 8, 1, 7]) {
      const joined = await joinedCorners(jpegWith(orientation, 'MM'))
      expect(joined.rotation).toBe(0)
      for (const corner of CORNERS) {
        expect(joined.corners[corner]).toEqual(expectedAt(UPRIGHT_CORNER[orientation]![corner]))
      }
    }
  })

  it('places an unmarked or broken mark as upright, never as a refusal or a turn', async () => {
    const noMark = buildJpeg(null)
    const shortMark = buildJpeg(exifPayload([0x49, 0x49]))
    const wrongMagic = buildJpeg(exifPayload([0x49, 0x49, 0x00, 0x01, 0x08, 0x00, 0x00, 0x00]))
    const badOffset = buildJpeg(exifPayload([0x49, 0x49, 0x2a, 0x00, 0xff, 0xff, 0xff, 0x7f]))
    const zero = buildJpeg(exifPayload(tiffWithOrientation(0, 'II')))
    const tooHigh = buildJpeg(exifPayload(tiffWithOrientation(9, 'II')))
    const notExif = buildJpeg([0x68, 0x74, 0x74, 0x70, 0x00, 0x00, ...tiffWithOrientation(6, 'II')])
    const badByteOrder = buildJpeg(exifPayload([0x58, 0x58, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08]))
    for (const bytes of [noMark, shortMark, wrongMagic, badOffset, zero, tooHigh, notExif, badByteOrder]) {
      const joined = await joinedCorners(bytes)
      expect(joined.rotation).toBe(0)
      expect(joined.pageWidth).toBe(6)
      expect(joined.pageHeight).toBe(6)
      for (const corner of CORNERS) expect(joined.corners[corner]).toEqual(expectedAt(corner))
    }
  })

  it('reports a photo page as not turned, because the join draws it upright before it is numbered', async () => {
    // Decision: the join places every photo upright with the drawing matrix, so no photo becomes a turned page and
    // the reader no longer warns the advocate about one.
    for (let orientation = 1; orientation <= 8; orientation += 1) {
      const facts = await readSource('a1', 'scan.jpg', 'image/jpeg', jpegWith(orientation))
      expect(facts.damaged).toBe(false)
      expect(facts.pages).toBe(1)
      expect(facts.rotated).toEqual([])
    }
  })

  it('reads a big-endian mark in the reader as well', async () => {
    const facts = await readSource('a1', 'scan.jpg', 'image/jpeg', jpegWith(6, 'MM'))
    expect(facts.rotated).toEqual([])
    expect(facts.damaged).toBe(false)
  })

  it('keeps the annexure label and the page number upright on a mirrored photo page', async () => {
    // A larger photo of 600 by 400 pixels is 450 by 300 points at 96 dots to the inch. Its label and number are
    // placed in the crop box of the upright page, so they read upright and are never mirrored with the photo.
    for (const orientation of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const bytes = buildSizedJpeg(600, 400, exifPayload(tiffWithOrientation(orientation, 'II')))
      const out = await joinPdfs({ parts: [imagePart(bytes)], settings: SETTINGS, mainTitle: 'Petition, Zorvan' })
      const doc = await PDFDocument.load(out[0]!.bytes)
      const page = doc.getPage(0)
      const { width, height } = page.getSize()
      expect([width, height]).toEqual(orientation >= 5 ? [300, 450] : [450, 300])
      expect(page.getRotation().angle).toBe(0)
      const draws = [...pageStreamText(doc, page).matchAll(
        /([-\d.eE]+) ([-\d.eE]+) ([-\d.eE]+) ([-\d.eE]+) ([-\d.eE]+) ([-\d.eE]+) Tm\s*<([0-9A-Fa-f]*)> Tj/g)]
      expect(draws).toHaveLength(2)
      for (const draw of draws) {
        const [a, b, c, d, e, f] = draw.slice(1, 7).map(Number) as [number, number, number, number, number, number]
        expect([a, b, c, d]).toEqual([1, 0, 0, 1])
        expect(e).toBeGreaterThanOrEqual(0)
        expect(e).toBeLessThan(width)
        expect(f).toBeGreaterThanOrEqual(0)
        expect(f).toBeLessThan(height)
      }
      const drawnText = draws.map((draw) => Buffer.from(draw[7] ?? '', 'hex').toString('latin1'))
      expect(drawnText).toContain('Annexure A-1')
      expect(drawnText).toContain('1')
    }
  })

  it('treats no mark, a short mark and a damaged block as upright, never as damaged', async () => {
    const noMark = buildJpeg(null)
    const shortMark = buildJpeg(exifPayload([0x49, 0x49]))
    const wrongMagic = buildJpeg(exifPayload([0x49, 0x49, 0x00, 0x01, 0x08, 0x00, 0x00, 0x00]))
    const badOffset = buildJpeg(exifPayload([0x49, 0x49, 0x2a, 0x00, 0xff, 0xff, 0xff, 0x7f]))
    const zero = buildJpeg(exifPayload(tiffWithOrientation(0, 'II')))
    const tooHigh = buildJpeg(exifPayload(tiffWithOrientation(9, 'II')))
    const notExif = buildJpeg([0x68, 0x74, 0x74, 0x70, 0x00, 0x00, ...tiffWithOrientation(6, 'II')])
    const badByteOrder = buildJpeg(exifPayload([0x58, 0x58, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08]))
    for (const bytes of [noMark, shortMark, wrongMagic, badOffset, zero, tooHigh, notExif, badByteOrder]) {
      const facts = await readSource('a1', 'scan.jpg', 'image/jpeg', bytes)
      expect(facts.damaged).toBe(false)
      expect(facts.rotated).toEqual([])
    }
  })
})

/** A baseline 8 by 8 JPEG with the given APP1 payloads, in the order they are written into the file. */
const buildJpegWithBlocks = (payloads: readonly (readonly number[])[]): Uint8Array => {
  const base = buildJpeg(null)
  const blocks = payloads.flatMap((payload) => segment(0xe1, payload))
  return new Uint8Array([0xff, 0xd8, ...blocks, ...base.subarray(2)])
}

const XMP_BLOCK = [0x68, 0x74, 0x74, 0x70, 0x3a, 0x2f, 0x2f, 0x6e, 0x73, 0x2e, 0x61, 0x64, 0x6f, 0x62, 0x65, 0x00]

describe('a photo with more than one APP1 block', () => {
  it('reads the orientation from a later Exif block when the first holds no readable one', () => {
    const emptyTiff = exifPayload([])
    const cutTiff = exifPayload([0x49, 0x49, 0x2a, 0x00])
    for (const first of [emptyTiff, cutTiff]) {
      expect(jpegOrientationOf(buildJpegWithBlocks([first, exifPayload(tiffWithOrientation(6, 'II'))]))).toBe(6)
      // The same bytes show on the joined page as a quarter-turned photo: the page swaps its sides.
    }
    const noTag = exifPayload([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00])
    expect(jpegOrientationOf(buildJpegWithBlocks([noTag, exifPayload(tiffWithOrientation(8, 'MM'))]))).toBe(8)
  })

  it('keeps the first readable orientation and ignores a later one', () => {
    expect(jpegOrientationOf(buildJpegWithBlocks([
      exifPayload(tiffWithOrientation(3, 'II')),
      exifPayload(tiffWithOrientation(6, 'II')),
    ]))).toBe(3)
  })

  it('steps over an XMP block before the Exif block and still reads the orientation', () => {
    expect(jpegOrientationOf(buildJpegWithBlocks([XMP_BLOCK, exifPayload(tiffWithOrientation(6, 'II'))]))).toBe(6)
  })

  it('ends on an APP1 block whose length is zero or reaches past the end of the file', () => {
    const zeroLength = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x00, ...exifPayload(tiffWithOrientation(6, 'II'))])
    expect(jpegOrientationOf(zeroLength)).toBe(1)
    const pastEnd = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x7f, 0xff, ...exifPayload(tiffWithOrientation(6, 'II'))])
    expect(jpegOrientationOf(pastEnd)).toBe(1)
  })

  it('draws a photo whose first Exif block is unreadable upright by a later block', async () => {
    const bytes = buildSizedJpeg(600, 400, null)
    const withBlocks = new Uint8Array([0xff, 0xd8,
      ...segment(0xe1, exifPayload([])),
      ...segment(0xe1, exifPayload(tiffWithOrientation(6, 'II'))),
      ...bytes.subarray(2)])
    const joined = await joinedCorners(withBlocks)
    // Mark 6 swaps the sides: a 600 by 400 pixel photo becomes a 300 by 450 point page.
    expect(joined.pageWidth).toBe(300)
    expect(joined.pageHeight).toBe(450)
    expect(joined.rotation).toBe(0)
  })
})
