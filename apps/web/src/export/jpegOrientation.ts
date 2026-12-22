// The orientation mark a phone writes into a JPEG: an APP1 segment that starts with "Exif\0\0" and holds a TIFF
// block whose IFD0 has tag 0x0112 (Orientation). Values 1 to 8 are the eight ways a camera can store the picture.
// A mark that is missing, short, in an unknown byte order or broken in any other way reads as 1 (upright): a damaged
// mark never turns a page and never makes the picture damaged.

export type JpegOrientation = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8

const UPRIGHT: JpegOrientation = 1

const asOrientation = (value: number): JpegOrientation =>
  value >= 1 && value <= 8 ? (value as JpegOrientation) : UPRIGHT

const ORIENTATION_TAG = 0x0112
const TIFF_SHORT = 3

/** The orientation in a TIFF block that runs from start to end of the given bytes. */
const orientationInTiff = (bytes: Uint8Array, start: number, end: number): JpegOrientation => {
  if (end - start < 8) return UPRIGHT
  const view = new DataView(bytes.buffer, bytes.byteOffset + start, end - start)
  const first = view.getUint8(0)
  const second = view.getUint8(1)
  let little: boolean
  if (first === 0x49 && second === 0x49) little = true
  else if (first === 0x4d && second === 0x4d) little = false
  else return UPRIGHT
  if (view.getUint16(2, little) !== 42) return UPRIGHT
  const ifd = view.getUint32(4, little)
  if (ifd + 2 > view.byteLength) return UPRIGHT
  const count = view.getUint16(ifd, little)
  for (let index = 0; index < count; index += 1) {
    const at = ifd + 2 + index * 12
    if (at + 12 > view.byteLength) return UPRIGHT
    if (view.getUint16(at, little) !== ORIENTATION_TAG) continue
    const type = view.getUint16(at + 2, little)
    const values = view.getUint32(at + 4, little)
    if (type !== TIFF_SHORT || values < 1) return UPRIGHT
    return asOrientation(view.getUint16(at + 8, little))
  }
  return UPRIGHT
}

/**
 * The orientation mark of a JPEG, or 1 when there is none or it cannot be read. Only APP1 segments that start with
 * the Exif header are read; other APP1 segments (for example XMP) are stepped over.
 */
export const jpegOrientationOf = (bytes: Uint8Array): JpegOrientation => {
  try {
    if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return UPRIGHT
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    let at = 2
    while (at < bytes.length) {
      if (bytes[at] !== 0xff) return UPRIGHT
      while (at < bytes.length && bytes[at] === 0xff) at += 1
      if (at >= bytes.length) return UPRIGHT
      const marker = bytes[at]!
      at += 1
      // End of image and start of scan end the header; a restart marker carries no length.
      if (marker === 0xd9 || marker === 0xda) return UPRIGHT
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue
      if (at + 2 > bytes.length) return UPRIGHT
      const length = view.getUint16(at, false)
      if (length < 2 || at + length > bytes.length) return UPRIGHT
      const body = at + 2
      const bodyEnd = at + length
      if (marker === 0xe1 && bodyEnd - body >= 6
        && bytes[body] === 0x45 && bytes[body + 1] === 0x78 && bytes[body + 2] === 0x69
        && bytes[body + 3] === 0x66 && bytes[body + 4] === 0 && bytes[body + 5] === 0) {
        return orientationInTiff(bytes, body + 6, bodyEnd)
      }
      at = bodyEnd
    }
    return UPRIGHT
  } catch {
    return UPRIGHT
  }
}

/**
 * How far the page must be turned clockwise for the photo to stand upright: 0, 90, 180 or 270 degrees.
 * Mirrored marks (2, 4, 5, 7) are turned the right way but not mirrored, because the join turns the page and does
 * not redraw the picture: 2 and 4 need no turn, 5 is stored a quarter turn counter-clockwise from upright and 7 a
 * quarter turn clockwise from it.
 */
export const turnOfOrientation = (orientation: JpegOrientation): 0 | 90 | 180 | 270 => {
  switch (orientation) {
    case 3:
      return 180
    case 6:
    case 7:
      return 90
    case 5:
    case 8:
      return 270
    default:
      return 0
  }
}
