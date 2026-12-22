// Phone photos carry their turn in the JPEG orientation mark (EXIF APP1, tag 0x0112), while the bytes stay sideways.
// The reader must say the page is turned and the join must turn it, for every mark the camera can write, in both byte
// orders. A missing, short or broken mark reads as 1 (upright), never as a refusal or a wild turn.
// Every JPEG is written byte by byte here: no picture of anyone's is committed.
// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import type { FilingSettings, JoinPart } from '@arzi/core/pdfJoinFormat'
import { joinPdfs } from './pdfJoin'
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

/** A baseline 8 by 8 JPEG with an optional APP1 payload inserted after the JFIF segment. */
const buildJpeg = (app1Payload: readonly number[] | null): Uint8Array => {
  const counts = (one: boolean): number[] => Array.from({ length: 16 }, (_, index) => (index === 0 && one ? 1 : 0))
  const jfif = [0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]
  const app1 = app1Payload === null ? [] : segment(0xe1, app1Payload)
  const quantisation = [0, 0, ...Array.from({ length: 64 }, () => 16)]
  const frame = [8, 0, 8, 0, 8, 1, 1, 0x11, 0]
  const dc = [0x00, ...counts(true), 0x00]
  const ac = [0x10, ...counts(true), 0x00]
  const scan = [1, 1, 0, 0, 0x3f, 0x00]
  const bytes = [0xff, 0xd8, ...segment(0xe0, jfif), ...app1, ...segment(0xdb, quantisation),
    ...segment(0xc0, frame), ...segment(0xc4, dc), ...segment(0xc4, ac), ...segment(0xda, scan), 0x3f, 0xff, 0xd9]
  return new Uint8Array(bytes)
}

const exifPayload = (tiff: readonly number[]): number[] => [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff]

const jpegWith = (orientation: number, endian: 'II' | 'MM' = 'II'): Uint8Array =>
  buildJpeg(exifPayload(tiffWithOrientation(orientation, endian)))

const imagePart = (bytes: Uint8Array): JoinPart => ({
  key: 'a1', kind: 'annexure', label: 'Annexure A-1', pages: 1, bytes,
})

const joinedRotation = async (bytes: Uint8Array): Promise<number> => {
  const out = await joinPdfs({ parts: [imagePart(bytes)], settings: SETTINGS, mainTitle: 'Petition, Zorvan' })
  const doc = await PDFDocument.load(out[0]!.bytes)
  const angle = doc.getPage(0).getRotation().angle
  return ((angle % 360) + 360) % 360
}

describe('a phone photo and its orientation mark', () => {
  it('turns the joined page for the marks that turn and leaves the upright ones alone (little endian)', async () => {
    // 1 upright, 2 mirror horizontal, 3 half turn, 4 mirror vertical, 5 transpose, 6 quarter turn right,
    // 7 transverse, 8 quarter turn left. Mirrors are turned the right way but not mirrored.
    const expected: Record<number, number> = { 1: 0, 2: 0, 3: 180, 4: 0, 5: 270, 6: 90, 7: 90, 8: 270 }
    for (let orientation = 1; orientation <= 8; orientation += 1) {
      expect(await joinedRotation(jpegWith(orientation, 'II'))).toBe(expected[orientation])
    }
  })

  it('reads the mark in big endian too', async () => {
    expect(await joinedRotation(jpegWith(6, 'MM'))).toBe(90)
    expect(await joinedRotation(jpegWith(8, 'MM'))).toBe(270)
    expect(await joinedRotation(jpegWith(1, 'MM'))).toBe(0)
  })

  it('tells the reader which photo pages are turned, and never calls a sideways photo unturned', async () => {
    const turned = [3, 5, 6, 7, 8]
    for (let orientation = 1; orientation <= 8; orientation += 1) {
      const facts = await readSource('a1', 'scan.jpg', 'image/jpeg', jpegWith(orientation))
      expect(facts.damaged).toBe(false)
      expect(facts.pages).toBe(1)
      expect(facts.rotated).toEqual(turned.includes(orientation) ? [1] : [])
    }
  })

  it('reads a big-endian mark in the reader as well', async () => {
    const facts = await readSource('a1', 'scan.jpg', 'image/jpeg', jpegWith(6, 'MM'))
    expect(facts.rotated).toEqual([1])
    expect(facts.damaged).toBe(false)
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
      expect(await joinedRotation(bytes)).toBe(0)
      const facts = await readSource('a1', 'scan.jpg', 'image/jpeg', bytes)
      expect(facts.damaged).toBe(false)
      expect(facts.rotated).toEqual([])
    }
  })
})
