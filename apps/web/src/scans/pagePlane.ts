// The one place a full-size page is made: drawn at the size the PDF uses, edited, and, when chosen, turned black and
// white on that full-size picture. The preview of a black-and-white page is this very result made smaller.
import type { GreyPlane, PageEdits, ScanColour, ScanPage, ScanPaper } from '@arzi/core/scans/contract'
import { drawLongSide } from '@arzi/core/scans/layout'
import { cropPlane, straightenPlane, toBlackWhite, turnPlane } from '@arzi/core/scans/pixels'
import { oneAtATime } from './decodeOne'

/** Lets go of a full-size plane at once: the page is never held twice while the next step is made. */
export const releasePlane = (plane: GreyPlane): void => {
  plane.data = new Uint8Array(0)
}

/** The full-size page, drawn once (one page at a time), edited, and in black and white when chosen. */
export const fullPagePlane = (
  page: ScanPage, edits: PageEdits, paper: ScanPaper, colour: ScanColour, kept?: { grey: boolean },
): Promise<GreyPlane> => oneAtATime(() => makeFullPage(page, edits, paper, colour, kept))

/**
 * The same page, made without asking for the one-at-a-time queue. Only work already inside that queue uses this:
 * the making of a PDF holds the queue from the draw to the saved JPEG or bits, so no preview draws meanwhile.
 */
export const makeFullPage = async (
  page: ScanPage, edits: PageEdits, paper: ScanPaper, colour: ScanColour, kept?: { grey: boolean },
): Promise<GreyPlane> => {
  const source = await page.render(drawLongSide(page.aspect, edits, paper))
  let out = source
  if (edits.turn !== 0) {
    const next = turnPlane(out, edits.turn)
    releasePlane(out)
    out = next
  }
  if (edits.tilt !== 0) {
    const next = straightenPlane(out, edits.tilt)
    releasePlane(out)
    out = next
  }
  const { crop } = edits
  if (crop.top || crop.right || crop.bottom || crop.left) {
    const next = cropPlane(out, crop)
    releasePlane(out)
    out = next
  }
  if (colour === 'black_white') {
    // Only a page that is clearly plain text is turned black and white; any doubt keeps its grey picture and the caller says so.
    const doubt = { unsure: false };
    const binary = toBlackWhite(out, doubt);
    if (doubt.unsure) {
      if (kept !== undefined) kept.grey = true;
      return out;
    }
    releasePlane(out);
    return binary;
  }
  return out;
}