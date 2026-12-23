// The page clean-up: turn, straighten, crop, and black and white. Plain sums on bytes, so they run and are tested
// without a browser. No function changes the picture it is given.
import { CROP_MAX, TILT_MAX } from './contract'
import type { CropEdges, GreyPlane, PageEdits, QuarterTurn } from './contract'

/** Grey from the red, green, blue and alpha bytes of a canvas. What shows through is white, as paper is. */
export const greyFromRgba = (rgba: Uint8ClampedArray | Uint8Array, width: number, height: number): GreyPlane => {
  const data = new Uint8Array(width * height)
  for (let i = 0; i < data.length; i += 1) {
    // Green counts most, as the eye sees it. A see-through pixel is paper, so it is mixed with white.
    const at = i * 4
    const clear = 1 - rgba[at + 3]! / 255
    const luma = 0.299 * rgba[at]! + 0.587 * rgba[at + 1]! + 0.114 * rgba[at + 2]!
    data[i] = Math.round(luma * (1 - clear) + 255 * clear)
  }
  return { width, height, data }
}
const clamp = (value: number, low: number, high: number): number => (Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : 0)

/** Clockwise, so a quarter turn swaps the sides. Each new pixel is copied from the old place it came from. */
export const turnPlane = (plane: GreyPlane, turn: QuarterTurn): GreyPlane => {
  if (turn === 0) return plane
  const { width: w, height: h, data } = plane
  const swap = turn === 90 || turn === 270
  const width = swap ? h : w
  const height = swap ? w : h
  const out = new Uint8Array(width * height)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = turn === 90 ? (h - 1 - x) * w + y : turn === 180 ? (h - 1 - y) * w + (w - 1 - x) : x * w + (w - 1 - y)
      out[y * width + x] = data[at]!
    }
  }
  return { width, height, data: out }
}

/** Clockwise about the middle, bilinear. The corners the turn uncovers are white, as paper is. */
export const straightenPlane = (plane: GreyPlane, degrees: number): GreyPlane => {
  const angle = clamp(degrees, -TILT_MAX, TILT_MAX)
  if (angle === 0) return plane
  const { width, height, data } = plane
  const rad = (angle * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const cx = (width - 1) / 2
  const cy = (height - 1) / 2
  const out = new Uint8Array(width * height).fill(255)
  for (let y = 0; y < height; y += 1) {
    const dy = y - cy
    for (let x = 0; x < width; x += 1) {
      const dx = x - cx
      // Where this pixel came from: the turn backwards, about the middle.
      const sx = cx + dx * cos + dy * sin
      const sy = cy - dx * sin + dy * cos
      if (sx < 0 || sy < 0 || sx > width - 1 || sy > height - 1) continue
      const x0 = Math.floor(sx)
      const y0 = Math.floor(sy)
      const x1 = Math.min(x0 + 1, width - 1)
      const y1 = Math.min(y0 + 1, height - 1)
      const fx = sx - x0
      const fy = sy - y0
      const top = data[y0 * width + x0]! * (1 - fx) + data[y0 * width + x1]! * fx
      const bottom = data[y1 * width + x0]! * (1 - fx) + data[y1 * width + x1]! * fx
      out[y * width + x] = Math.round(top * (1 - fy) + bottom * fy)
    }
  }
  return { width, height, data: out }
}

/** Each cut is a share of the side it is on, rounded to whole pixels. A cut never takes the last pixel. */
export const cropPlane = (plane: GreyPlane, crop: CropEdges): GreyPlane => {
  const { width, height, data } = plane
  const cut = (share: number, side: number): number => Math.round(clamp(share, 0, CROP_MAX) * side)
  const left = Math.min(cut(crop.left, width), width - 1)
  const right = Math.min(cut(crop.right, width), width - 1 - left)
  const top = Math.min(cut(crop.top, height), height - 1)
  const bottom = Math.min(cut(crop.bottom, height), height - 1 - top)
  const outWidth = width - left - right
  const outHeight = height - top - bottom
  const out = new Uint8Array(outWidth * outHeight)
  for (let y = 0; y < outHeight; y += 1) {
    const from = (y + top) * width + left
    out.set(data.subarray(from, from + outWidth), y * outWidth)
  }
  return { width: outWidth, height: outHeight, data: out }
}

/** The turn first, then the straightening, then the crop. A step that does nothing is skipped. */
export const applyEdits = (plane: GreyPlane, edits: PageEdits): GreyPlane => {
  let out = turnPlane(plane, edits.turn)
  if (edits.tilt !== 0) out = straightenPlane(out, edits.tilt)
  const { crop } = edits
  if (crop.top || crop.right || crop.bottom || crop.left) out = cropPlane(out, crop)
  return out
}

// A pixel this dark is ink whatever the paper around it is. So a black seal or thumb mark larger than the window stays
// black inside. White paper is about 215 to 255, so this is well under a fifth of it.
const INK_BELOW = 50
// Ink is 15 in 100 darker than the mean of its window. Grain on blank paper is about 3 in 100, so it stays white.
const INK_SHARE = 0.85
// The window is a sixteenth of the longer side, so a line of print fits in it. It is never under 15 pixels on a small page.
const WINDOW_DIVISOR = 16
const WINDOW_MIN = 15

/** Only 0 and 255, by the light around each pixel, so a shadow across the page doesn't become a black patch. */
export const toBlackWhite = (plane: GreyPlane): GreyPlane => {
  const { width, height, data } = plane
  const side = Math.max(WINDOW_MIN, Math.round(Math.max(width, height) / WINDOW_DIVISOR))
  const radius = Math.floor(side / 2)
  // sums[y * stride + x] is the total of every pixel above and to the left of the corner (x, y). A Uint32 holds it:
  // 255 times 16 million pixels, the most MAX_DRAW_PIXELS allows, is under 2^32.
  const stride = width + 1
  const sums = new Uint32Array(stride * (height + 1))
  for (let y = 0; y < height; y += 1) {
    let row = 0
    for (let x = 0; x < width; x += 1) {
      row += data[y * width + x]!
      sums[(y + 1) * stride + x + 1] = sums[y * stride + x + 1]! + row
    }
  }
  const out = new Uint8Array(width * height)
  for (let y = 0; y < height; y += 1) {
    const y0 = Math.max(0, y - radius)
    const y1 = Math.min(height, y + radius + 1)
    for (let x = 0; x < width; x += 1) {
      const x0 = Math.max(0, x - radius)
      const x1 = Math.min(width, x + radius + 1)
      const total = sums[y1 * stride + x1]! - sums[y0 * stride + x1]! - sums[y1 * stride + x0]! + sums[y0 * stride + x0]!
      const mean = total / ((x1 - x0) * (y1 - y0))
      const v = data[y * width + x]!
      out[y * width + x] = v <= INK_BELOW || v < INK_SHARE * mean ? 0 : 255
    }
  }
  return { width, height, data: out }
}
