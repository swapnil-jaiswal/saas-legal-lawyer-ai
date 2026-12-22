// The orientation mark a phone writes into a JPEG: an APP1 segment that starts with "Exif\0\0" and holds a TIFF
// block whose IFD0 has tag 0x0112 (Orientation). Values 1 to 8 are the eight ways a camera can store the picture.
// A mark that is missing, short, in an unknown byte order or broken in any other way reads as 1 (upright): a damaged
// mark never turns a page and never makes the picture damaged.

export type JpegOrientation = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8

const UPRIGHT: JpegOrientation = 1

const asOrientation = (value: number): JpegOrientation | null =>
  value >= 1 && value <= 8 ? (value as JpegOrientation) : null

const ORIENTATION_TAG = 0x0112
const TIFF_SHORT = 3

/**
 * The orientation in a TIFF block that runs from start to end of the given bytes, or null when the block holds no
 * readable orientation. Null lets the caller look at a later Exif block: the first readable mark wins.
 */
const orientationInTiff = (bytes: Uint8Array, start: number, end: number): JpegOrientation | null => {
  if (end - start < 8) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset + start, end - start)
  const first = view.getUint8(0)
  const second = view.getUint8(1)
  let little: boolean
  if (first === 0x49 && second === 0x49) little = true
  else if (first === 0x4d && second === 0x4d) little = false
  else return null
  if (view.getUint16(2, little) !== 42) return null
  const ifd = view.getUint32(4, little)
  if (ifd + 2 > view.byteLength) return null
  const count = view.getUint16(ifd, little)
  for (let index = 0; index < count; index += 1) {
    const at = ifd + 2 + index * 12
    if (at + 12 > view.byteLength) return null
    if (view.getUint16(at, little) !== ORIENTATION_TAG) continue
    const type = view.getUint16(at + 2, little)
    const values = view.getUint32(at + 4, little)
    if (type !== TIFF_SHORT || values < 1) return null
    // A SHORT is 2 bytes: up to 4 bytes of values sit in the entry itself, longer data is at the offset it holds.
    if (values * 2 <= 4) return asOrientation(view.getUint16(at + 8, little))
    const offset = view.getUint32(at + 8, little)
    if (offset + values * 2 > view.byteLength) return null
    return asOrientation(view.getUint16(offset, little))
  }
  return null
}

/**
 * The orientation mark of a JPEG, or 1 when there is none or it cannot be read. Only APP1 segments that start with
 * the Exif header are read; other APP1 segments (for example XMP) are stepped over. An Exif block that holds no
 * readable orientation is stepped over too, and the first later Exif block that does hold one is used.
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
        const found = orientationInTiff(bytes, body + 6, bodyEnd)
        if (found !== null) return found
      }
      at = bodyEnd
    }
    return UPRIGHT
  } catch {
    return UPRIGHT
  }
}

/** A drawing matrix [a b c d e f] as the PDF cm operator takes it. */
export type DrawingMatrix = readonly [number, number, number, number, number, number]

/** Where the stored picture goes on the upright page: the page's own width and height and the matrix that draws
 * the picture there. The matrix maps the picture's own square, whose corners are (0, 0), (1, 0), (1, 1) and (0, 1),
 * onto the page as the reader sees it: (x, y) lands at (a x + c y + e, b x + d y + f). */
export type UprightPlacement = {
  width: number
  height: number
  matrix: DrawingMatrix
}

/**
 * How a picture stored with the given orientation mark is drawn upright on its own page. Marks 1 to 4 keep the
 * picture's width and height; 5 to 8 swap them. The mirrored marks (2, 4, 5, 7) are mirrored back by the matrix, so
 * the reader sees the photo the way it was taken and the page itself is never turned. Every matrix maps the stored
 * picture exactly onto the page: no pixel is moved, copied or redrawn.
 */
export const uprightPlacementOf = (orientation: JpegOrientation, width: number, height: number): UprightPlacement => {
  switch (orientation) {
    // Mirror left to right: the right-hand side is drawn on the left.
    case 2:
      return { width, height, matrix: [-width, 0, 0, height, width, 0] }
    // Half turn: both sides are drawn the other way round.
    case 3:
      return { width, height, matrix: [-width, 0, 0, -height, width, height] }
    // Mirror top to bottom: the top is drawn at the foot.
    case 4:
      return { width, height, matrix: [width, 0, 0, -height, 0, height] }
    // Transpose: mirror across the diagonal from the top left to the foot right.
    case 5:
      return { width: height, height: width, matrix: [0, -width, -height, 0, height, width] }
    // Quarter turn to the right: the left side is drawn at the top.
    case 6:
      return { width: height, height: width, matrix: [0, -width, height, 0, 0, width] }
    // Transverse: mirror across the other diagonal.
    case 7:
      return { width: height, height: width, matrix: [0, width, height, 0, 0, 0] }
    // Quarter turn to the left: the right side is drawn at the top.
    case 8:
      return { width: height, height: width, matrix: [0, width, -height, 0, height, 0] }
    default:
      return { width, height, matrix: [width, 0, 0, height, 0, 0] }
  }
}
