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

// A page is read in small square blocks. A block's paper is its light pixels, not its mean, so dense dark print
// covering a share of a block does not pull the paper down with it. A block inside a solid mark has only ink for
// light pixels; such a block is lifted to the paper of the paper blocks around it, so a seal larger than any window
// stays black inside. The paper is then smoothed between block centres.
//
// The block is about an eightieth of the longer side, and never under 12 pixels, so a line of print sits inside it.
const BLOCK_DIVISOR = 80
const BLOCK_MIN = 12
// Ink is 6 in 100 darker than the paper around it. Paper grain is about 3 in 100, so it stays white, and faint pencil
// at 232 on 250 (about 7 in 100) stays black.
const PAPER_SHARE = 0.94
// Paper this much darker than its light neighbours is not paper but the inside of a solid mark.
const SOLID_BELOW_SHARE = 0.85
// A block is lifted only to neighbours at least this much lighter, so a smooth shadow is left as it is.
const LIFT_RATIO = 1.22
const LIFT_RADIUS = 2
// No paper anywhere on the page: an all-dark page stays dark rather than turning white.
const PAPERLESS_BELOW = 100
// A pixel must be this many grey levels darker than its paper at least, so grain in a deep shadow stays white.
const MIN_CONTRAST = 6
// A white pixel this much darker than its paper, in a run of stroke size or more, is ink-like and was not kept.
const LOST_SHARE = 0.975
const LOST_MIN_RUN = 16

interface PaperBlocks {
  block: number
  cols: number
  rows: number
  paper: Float32Array
  globalPaper: number
}

const paperBlocks = (plane: GreyPlane): PaperBlocks => {
  const { width, height, data } = plane
  const block = Math.max(BLOCK_MIN, Math.round(Math.max(width, height) / BLOCK_DIVISOR))
  const cols = Math.ceil(width / block)
  const rows = Math.ceil(height / block)
  const count = cols * rows
  const paper = new Float32Array(count)
  const hist = new Uint32Array(256)
  for (let by = 0; by < rows; by += 1) {
    const y0 = by * block
    const y1 = Math.min(height, y0 + block)
    for (let bx = 0; bx < cols; bx += 1) {
      const x0 = bx * block
      const x1 = Math.min(width, x0 + block)
      hist.fill(0)
      let n = 0
      for (let y = y0; y < y1; y += 1) {
        const rb = y * width
        for (let x = x0; x < x1; x += 1) {
          hist[data[rb + x]!]! += 1
          n += 1
        }
      }
      // The 90th and 75th percentiles, counting down from white. The paper is the light tail: a quartile and
      // three-quarters of the way up. 2*q75 - q90 takes off the little that grain leans the tail upwards.
      const top10 = Math.max(1, Math.ceil(0.1 * n))
      const top25 = Math.max(1, Math.ceil(0.25 * n))
      let cum = 0
      let q90 = 0
      let q75 = 0
      let have90 = false
      for (let v = 255; v >= 0; v -= 1) {
        cum += hist[v]!
        if (!have90 && cum >= top10) {
          q90 = v
          have90 = true
        }
        if (cum >= top25) {
          q75 = v
          break
        }
      }
      let p = 2 * q75 - q90
      // If even the top quarter is mostly ink, the top tenth is the safest paper there is.
      if (p < 0.85 * q90) p = q90
      if (p < q75) p = q75
      if (p > 255) p = 255
      if (p < 0) p = 0
      paper[by * cols + bx] = p
    }
  }
  // Paper of the page: the bright tenth of the blocks.
  const tally = new Uint32Array(256)
  for (let i = 0; i < count; i += 1) tally[Math.round(paper[i]!)]! += 1
  let globalPaper = 0
  let seen = 0
  const need = Math.max(1, Math.ceil(0.1 * count))
  for (let v = 255; v >= 0; v -= 1) {
    seen += tally[v]!
    if (seen >= need) {
      globalPaper = v
      break
    }
  }
  if (globalPaper < PAPERLESS_BELOW) return { block, cols, rows, paper, globalPaper }
  // Blocks plainly darker than paper may be the inside of a solid mark. Lift them from the paper blocks around
  // them, one ring of blocks at a time, until no more lift.
  const dark = new Uint8Array(count)
  const lifted = new Uint8Array(count)
  const darkBelow = globalPaper * SOLID_BELOW_SHARE
  for (let i = 0; i < count; i += 1) if (paper[i]! < darkBelow) dark[i] = 1
  let changed = true
  while (changed) {
    changed = false
    for (let i = 0; i < count; i += 1) {
      if (dark[i] !== 1 || lifted[i] === 1) continue
      const x = i % cols
      const y = (i / cols) | 0
      const floor = paper[i]! * LIFT_RATIO
      let sum = 0
      let found = 0
      for (let yy = Math.max(0, y - LIFT_RADIUS); yy <= Math.min(rows - 1, y + LIFT_RADIUS); yy += 1) {
        for (let xx = Math.max(0, x - LIFT_RADIUS); xx <= Math.min(cols - 1, x + LIFT_RADIUS); xx += 1) {
          if (xx === x && yy === y) continue
          const j = yy * cols + xx
          // Only paper blocks (or blocks already lifted to paper) can lend their paper.
          if ((dark[j] === 1 && lifted[j] !== 1) || paper[j]! <= floor) continue
          sum += paper[j]!
          found += 1
        }
      }
      if (found > 0) {
        paper[i] = sum / found
        lifted[i] = 1
        changed = true
      }
    }
  }
  return { block, cols, rows, paper, globalPaper }
}

/** Only 0 and 255, by the paper around each pixel, so a shadow across the page doesn't become a black patch. */
export const toBlackWhite = (plane: GreyPlane): GreyPlane => {
  const { width, height, data } = plane
  const { block, cols, rows, paper, globalPaper } = paperBlocks(plane)
  const out = new Uint8Array(width * height)
  if (globalPaper < PAPERLESS_BELOW) return { width, height, data: out }
  // Where each column falls between block centres: the nearer block and the share of the farther one.
  const leftBlock = new Int32Array(width)
  const leftShare = new Float32Array(width)
  for (let x = 0; x < width; x += 1) {
    const at = x / block - 0.5
    let i0 = Math.floor(at)
    let share = at - i0
    if (i0 < 0) {
      i0 = 0
      share = 0
    } else if (i0 >= cols - 1) {
      i0 = cols === 1 ? 0 : cols - 2
      share = cols === 1 ? 0 : 1
    }
    leftBlock[x] = i0
    leftShare[x] = share
  }
  const rowPaper = new Float32Array(cols)
  const rowCut = new Float32Array(width)
  for (let y = 0; y < height; y += 1) {
    const at = y / block - 0.5
    let y0 = Math.floor(at)
    let share = at - y0
    if (y0 < 0) {
      y0 = 0
      share = 0
    } else if (y0 >= rows - 1) {
      y0 = rows === 1 ? 0 : rows - 2
      share = rows === 1 ? 0 : 1
    }
    const r0 = y0 * cols
    const r1 = (rows === 1 ? 0 : Math.min(rows - 1, y0 + 1)) * cols
    for (let bx = 0; bx < cols; bx += 1) {
      rowPaper[bx] = paper[r0 + bx]! * (1 - share) + paper[r1 + bx]! * share
    }
    for (let x = 0; x < width; x += 1) {
      const b0 = leftBlock[x]!
      const p = cols === 1 ? rowPaper[0]! : rowPaper[b0]! * (1 - leftShare[x]!) + rowPaper[Math.min(cols - 1, b0 + 1)]! * leftShare[x]!
      rowCut[x] = p - Math.max(MIN_CONTRAST, p * (1 - PAPER_SHARE))
    }
    const rb = y * width
    for (let x = 0; x < width; x += 1) out[rb + x] = data[rb + x]! < rowCut[x]! ? 0 : 255
  }
  return { width, height, data: out }
}

/**
 * How many pixels of ink-like strokes black and white had to leave white. `plane` is the picture as it came in and
 * `binary` what toBlackWhite returned. A pixel counts when it is white, at least 2.5 in 100 darker than its paper,
 * not next to kept ink, and part of a run of 16 pixels or more (so paper grain is not counted). The report can say
 * so when this is not 0.
 */
export const countLostInk = (plane: GreyPlane, binary: GreyPlane): number => {
  const { width, height, data } = plane
  const { block, cols, rows, paper, globalPaper } = paperBlocks(plane)
  if (globalPaper < PAPERLESS_BELOW) return 0
  const kept = binary.data
  const cand = new Uint8Array(width * height)
  for (let y = 0; y < height; y += 1) {
    const by = Math.min(rows - 1, (y / block) | 0)
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x
      if (kept[i] === 0) continue
      const p = paper[by * cols + Math.min(cols - 1, (x / block) | 0)]!
      if (data[i]! >= p * LOST_SHARE) continue
      let besideInk = false
      for (let dy = -1; dy <= 1 && !besideInk; dy += 1) {
        const yy = y + dy
        if (yy < 0 || yy >= height) continue
        for (let dx = -1; dx <= 1; dx += 1) {
          const xx = x + dx
          if (xx < 0 || xx >= width) continue
          if (kept[yy * width + xx] === 0) besideInk = true
        }
      }
      if (!besideInk) cand[i] = 1
    }
  }
  const stack = new Int32Array(width * height)
  let lost = 0
  for (let i = 0; i < cand.length; i += 1) {
    if (cand[i] !== 1) continue
    let top = 0
    let run = 0
    stack[top] = i
    top += 1
    cand[i] = 2
    while (top > 0) {
      top -= 1
      const j = stack[top]!
      run += 1
      const x = j % width
      const y = (j / width) | 0
      if (x > 0 && cand[j - 1] === 1) { cand[j - 1] = 2; stack[top] = j - 1; top += 1 }
      if (x < width - 1 && cand[j + 1] === 1) { cand[j + 1] = 2; stack[top] = j + 1; top += 1 }
      if (y > 0 && cand[j - width] === 1) { cand[j - width] = 2; stack[top] = j - width; top += 1 }
      if (y < height - 1 && cand[j + width] === 1) { cand[j + width] = 2; stack[top] = j + width; top += 1 }
    }
    if (run >= LOST_MIN_RUN) lost += run
  }
  return lost
}
