import type { GreyPlane, PageEdits, ScanColour, ScanPage, ScanPaper } from '@arzi/core/scans/contract'
import { fullPagePlane, releasePlane } from './pagePlane'
import { planeCanvas } from './planeCanvas'

/** The preview's longer side. */
const PREVIEW_LONG_SIDE = 480

/** The same picture made smaller by averaging the pixels each one covers, so nothing is smeared or dropped. */
const shrinkPlane = (plane: GreyPlane, longSide: number): GreyPlane => {
  const longer = Math.max(plane.width, plane.height)
  if (longer <= longSide) return plane
  const scale = longer / longSide
  const width = Math.max(1, Math.round(plane.width / scale))
  const height = Math.max(1, Math.round(plane.height / scale))
  const out = new Uint8Array(width * height)
  for (let y = 0; y < height; y += 1) {
    const y0 = Math.floor(y * scale)
    const y1 = Math.min(plane.height, Math.max(y0 + 1, Math.floor((y + 1) * scale)))
    for (let x = 0; x < width; x += 1) {
      const x0 = Math.floor(x * scale)
      const x1 = Math.min(plane.width, Math.max(x0 + 1, Math.floor((x + 1) * scale)))
      let sum = 0
      let n = 0
      for (let yy = y0; yy < y1; yy += 1) {
        for (let xx = x0; xx < x1; xx += 1) { sum += plane.data[yy * plane.width + xx]!; n += 1 }
      }
      out[y * width + x] = Math.round(sum / Math.max(1, n))
    }
  }
  return { width, height, data: out }
}

/**
 * A small picture of the page, so the advocate sees the edits before the PDF is made. It is the full-size result the
 * PDF uses, made with the chosen paper and made smaller, in grey or in black and white, so what shows here is what goes
 * into the PDF.
 */
export const pagePicture = async (
  page: ScanPage, edits: PageEdits, colour: ScanColour, paper: ScanPaper, kept?: { grey: boolean },
): Promise<string> => {
  const full = await fullPagePlane(page, edits, paper, colour, kept)
  const plane = shrinkPlane(full, PREVIEW_LONG_SIDE)
  if (plane !== full) releasePlane(full)
  const canvas = planeCanvas(plane)
  try {
    return canvas.toDataURL('image/png')
  } finally {
    releasePlane(plane)
    canvas.width = 0
    canvas.height = 0
  }
}
