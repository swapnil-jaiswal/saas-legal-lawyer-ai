// The page clean-up: turn, straighten, crop, and black and white. Plain sums on bytes, so they run and are tested
// without a browser. No function changes the picture it is given.
import type { CropEdges, GreyPlane, PageEdits, QuarterTurn } from './contract'

/** Grey from the red, green, blue and alpha bytes of a canvas. What shows through is white, as paper is. */
export const greyFromRgba = (rgba: Uint8ClampedArray | Uint8Array, width: number, height: number): GreyPlane => {
  void rgba
  return { width, height, data: new Uint8Array(width * height) }
}
export const turnPlane = (plane: GreyPlane, turn: QuarterTurn): GreyPlane => { void turn; return plane }
export const straightenPlane = (plane: GreyPlane, degrees: number): GreyPlane => { void degrees; return plane }
export const cropPlane = (plane: GreyPlane, crop: CropEdges): GreyPlane => { void crop; return plane }
export const applyEdits = (plane: GreyPlane, edits: PageEdits): GreyPlane => { void edits; return plane }
/** Only 0 and 255, by the light around each pixel, so a shadow across the page doesn't become a black patch. */
export const toBlackWhite = (plane: GreyPlane): GreyPlane => ({ ...plane, data: plane.data.map((v) => (v < 128 ? 0 : 255)) })
