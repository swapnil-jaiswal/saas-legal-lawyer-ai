// The orientation mark is an Exif entry of type SHORT. Up to 4 bytes of values sit inside the entry; longer data is
// at the offset the entry holds, counted from the start of the TIFF block. A bad offset, or data that runs past the
// block, reads as 1 (upright), and nothing outside the APP1 segment is ever read for it.
// Every JPEG is written byte by byte here with invented values: no picture of anyone's is committed.
// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { jpegOrientationOf } from './jpegOrientation'

/** The bytes of a number as a SHORT (2) or a LONG (4) in the chosen byte order. */
const bytesOf = (value: number, size: 2 | 4, little: boolean): number[] => {
  const bytes = new Uint8Array(size)
  const view = new DataView(bytes.buffer)
  if (size === 2) view.setUint16(0, value, little)
  else view.setUint32(0, value, little)
  return Array.from(bytes)
}

/**
 * A TIFF block with one IFD entry for the orientation, of type SHORT and the given count. The entry's four value
 * bytes are given as written, and the data follows the IFD at byte 26 of the block.
 */
const tiffEntry = (endian: 'II' | 'MM', count: number, valueBytes: number[], data: number[]): number[] => {
  const little = endian === 'II'
  return [
    ...(little ? [0x49, 0x49] : [0x4d, 0x4d]), ...bytesOf(42, 2, little), ...bytesOf(8, 4, little),
    ...bytesOf(1, 2, little), ...bytesOf(0x0112, 2, little), ...bytesOf(3, 2, little), ...bytesOf(count, 4, little),
    ...valueBytes, ...bytesOf(0, 4, little), ...data,
  ]
}

/** A JPEG that starts with an Exif APP1 segment holding the given TIFF block, then the given trailing bytes. */
const jpegWithTiff = (tiff: number[], trailing: number[] = []): Uint8Array => {
  const body = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff]
  const length = body.length + 2
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, length >> 8, length & 0xff, ...body, ...trailing, 0xff, 0xd9])
}

describe('jpegOrientationOf, an orientation entry with more than one value', () => {
  it('reads the value at the offset when three shorts are too long for the entry (little-endian)', () => {
    // Three shorts are 6 bytes, so the entry holds the offset 26 and the data is there: 6, 1, 1.
    const jpeg = jpegWithTiff(tiffEntry('II', 3, bytesOf(26, 4, true), [6, 0, 1, 0, 1, 0]))
    expect(jpegOrientationOf(jpeg)).toBe(6)
  })

  it('reads the value at the offset when four shorts are too long for the entry (big-endian)', () => {
    // Four shorts are 8 bytes: the first is 3, a half turn.
    const jpeg = jpegWithTiff(tiffEntry('MM', 4, bytesOf(26, 4, false), [0, 3, 0, 1, 0, 1, 0, 1]))
    expect(jpegOrientationOf(jpeg)).toBe(3)
  })

  it('reads the value inside the entry when two shorts fit in its four bytes', () => {
    // Two shorts are 4 bytes, so the first short sits in the entry itself, and the value 8 is read there.
    const jpeg = jpegWithTiff(tiffEntry('II', 2, [8, 0, 1, 0], []))
    expect(jpegOrientationOf(jpeg)).toBe(8)
  })

  it('reads 1 when the offset is past the end of the TIFF block', () => {
    const jpeg = jpegWithTiff(tiffEntry('II', 3, bytesOf(40, 4, true), [6, 0, 1, 0, 1, 0]))
    expect(jpegOrientationOf(jpeg)).toBe(1)
  })

  it('reads 1 when the offset is the largest number the entry can hold', () => {
    const jpeg = jpegWithTiff(tiffEntry('MM', 3, bytesOf(0xfffffff0, 4, false), [0, 6, 0, 1, 0, 1]))
    expect(jpegOrientationOf(jpeg)).toBe(1)
  })

  it('reads 1 when the data runs one byte past the end of the TIFF block', () => {
    // Three shorts from offset 26 need 32 bytes, but the block holds only 31.
    const jpeg = jpegWithTiff(tiffEntry('II', 3, bytesOf(26, 4, true), [6, 0, 1, 0, 1]))
    expect(jpegOrientationOf(jpeg)).toBe(1)
  })

  it('never reads the bytes after the APP1 segment, even when the offset would reach them', () => {
    // The block ends after the data area, so the six bytes after the segment must not be read as the mark.
    const jpeg = jpegWithTiff(tiffEntry('II', 3, bytesOf(26, 4, true), []), [6, 0, 1, 0, 1, 0])
    expect(jpegOrientationOf(jpeg)).toBe(1)
  })

  it('reads 1 when the first value at the offset is not an orientation', () => {
    const jpeg = jpegWithTiff(tiffEntry('II', 3, bytesOf(26, 4, true), [9, 0, 1, 0, 1, 0]))
    expect(jpegOrientationOf(jpeg)).toBe(1)
  })

  it('reads 1 when the count is 0', () => {
    const jpeg = jpegWithTiff(tiffEntry('II', 0, bytesOf(26, 4, true), [6, 0]))
    expect(jpegOrientationOf(jpeg)).toBe(1)
  })
})
