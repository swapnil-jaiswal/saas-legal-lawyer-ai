// The part of a PDF page a reader sees, shared by the read of a source file and the join. Both measure the paper
// from this one rule, so a page is never sized one way when it is read and another way when it is joined.
import type { PDFPage } from 'pdf-lib'

/** A box as its lower left corner and its size. */
export type VisibleBox = { x: number; y: number; width: number; height: number }

/** A box as two corners: x and y are the lower left corner and width and height are never negative. */
const cornersOf = (box: VisibleBox): VisibleBox => ({
  x: box.width >= 0 ? box.x : box.x + box.width,
  y: box.height >= 0 ? box.y : box.y + box.height,
  width: Math.abs(box.width),
  height: Math.abs(box.height),
})

/**
 * The part of the page a reader sees: its crop box where that lies on the media box, or the whole media box when
 * there is no crop box or the two do not meet at all. A crop box that reaches past the media box is clipped, because
 * a reader shows only what lies on the page and a label or a number must never be drawn in the hidden part. The page's
 * turn is not applied here: the caller turns the box when it needs the paper as the reader holds it.
 */
export const visibleBox = (page: PDFPage): VisibleBox => {
  const media = cornersOf(page.getMediaBox())
  let crop: VisibleBox
  try {
    crop = cornersOf(page.getCropBox())
  } catch {
    // No readable crop box: the whole media box is seen.
    return media
  }
  const left = Math.max(crop.x, media.x)
  const right = Math.min(crop.x + crop.width, media.x + media.width)
  const bottom = Math.max(crop.y, media.y)
  const top = Math.min(crop.y + crop.height, media.y + media.height)
  // The test is written so that a value that is not a number (NaN) also falls back to the media box.
  if (!(right > left && top > bottom)) return media
  return { x: left, y: bottom, width: right - left, height: top - bottom }
}
