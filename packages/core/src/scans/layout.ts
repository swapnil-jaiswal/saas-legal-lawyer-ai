// Where a scanned page stands on the paper, how many dots an inch that gives and how large it must be drawn.
import { MAX_DRAW_PIXELS, SCAN_DPI } from './contract'
import type { GreyPlane, PageEdits, ScanPaper } from './contract'

const PT_PER_INCH = 72
const PAPER_PT: Readonly<Record<ScanPaper, { short: number; long: number }>> = {
  legal: { short: 8.5 * PT_PER_INCH, long: 14 * PT_PER_INCH },
  a4: { short: (210 / 25.4) * PT_PER_INCH, long: (297 / 25.4) * PT_PER_INCH },
}

export interface PlacedPage { paperWidth: number; paperHeight: number; x: number; y: number; width: number; height: number }

/** The whole picture on the paper, as large as it goes, in the middle. A wide picture turns the paper on its side. */
export const placePicture = (aspect: number, paper: ScanPaper): PlacedPage => {
  const { short, long } = PAPER_PT[paper]
  const paperWidth = aspect > 1 ? long : short
  const paperHeight = aspect > 1 ? short : long
  const width = Math.min(paperWidth, paperHeight * aspect)
  const height = width / aspect
  return { paperWidth, paperHeight, x: (paperWidth - width) / 2, y: (paperHeight - height) / 2, width, height }
}

const kept = (edits: PageEdits): { width: number; height: number } => ({
  width: 1 - edits.crop.left - edits.crop.right,
  height: 1 - edits.crop.top - edits.crop.bottom,
})

/** The shape of the page once it is turned and cropped. */
export const editedAspect = (aspect: number, edits: PageEdits): number => {
  const turned = edits.turn === 90 || edits.turn === 270 ? 1 / aspect : aspect
  const part = kept(edits)
  return (turned * part.width) / part.height
}

/** The dots an inch of a picture this many pixels wide, on a place this many points wide. */
export const dpiOf = (widthPx: number, widthPt: number): number => (widthPx * PT_PER_INCH) / widthPt

/**
 * The longer side to draw the whole page with, so that what is left after the crop has SCAN_DPI on the paper. The
 * number of pixels never passes MAX_DRAW_PIXELS.
 */
export const drawLongSide = (aspect: number, edits: PageEdits, paper: ScanPaper): number => {
  const place = placePicture(editedAspect(aspect, edits), paper)
  const turned = edits.turn === 90 || edits.turn === 270 ? 1 / aspect : aspect
  const fullWidth = ((place.width / PT_PER_INCH) * SCAN_DPI) / kept(edits).width
  const longSide = turned >= 1 ? fullWidth : fullWidth / turned
  const shape = Math.max(aspect, 1 / aspect)
  // A sum a hair over a whole number is that number.
  return Math.ceil(Math.min(longSide, Math.sqrt(MAX_DRAW_PIXELS * shape) - 1) - 1e-6)
}

/** One bit a pixel for the PDF: 1 white and 0 black, the first pixel in the highest bit, each row on a new byte. */
export const packBits = (plane: GreyPlane): Uint8Array => {
  const rowBytes = Math.ceil(plane.width / 8)
  const out = new Uint8Array(rowBytes * plane.height)
  for (let y = 0; y < plane.height; y += 1) {
    for (let x = 0; x < plane.width; x += 1) {
      if (plane.data[y * plane.width + x]! >= 128) {
        const at = y * rowBytes + (x >> 3)
        out[at] = out[at]! | (0x80 >> (x & 7))
      }
    }
  }
  return out
}
