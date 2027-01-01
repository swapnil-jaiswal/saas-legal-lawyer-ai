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

/** Clockwise about the middle, bilinear. The corners the turn uncovers take the paper beside them, as paper is. */
export const straightenPlane = (plane: GreyPlane, degrees: number): GreyPlane => {
  const angle = clamp(degrees, -TILT_MAX, TILT_MAX)
  if (angle === 0) return plane
  const { width, height, data } = plane
  const rad = (angle * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const cx = (width - 1) / 2
  const cy = (height - 1) / 2
  let brightest = 0
  for (let i = 0; i < data.length; i += 1) if (data[i]! > brightest) brightest = data[i]!
  const out = new Uint8Array(width * height)
  if (brightest === 0) out.fill(255)
  for (let y = 0; y < height; y += 1) {
    const dy = y - cy
    for (let x = 0; x < width; x += 1) {
      const dx = x - cx
      // Where this pixel came from: the turn backwards, about the middle.
      let sx = cx + dx * cos + dy * sin
      let sy = cy - dx * sin + dy * cos
      if (sx < 0 || sy < 0 || sx > width - 1 || sy > height - 1) {
        if (brightest === 0) continue
        sx = Math.min(width - 1, Math.max(0, sx))
        sy = Math.min(height - 1, Math.max(0, sy))
      }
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

// Black and white. Two questions are asked of each pixel, and either yes makes it black:
//  - Is it writing? Writing is thin: thinner than STROKE. The page with everything thin and dark filled in (a
//    "closing") is what lies around and under the writing: paper, a highlighter band, table shading or a pale
//    stamp. A pixel clearly darker than that is writing, whatever it stands on.
//  - Is it the inside of a solid mark? Then it is much darker than the paper of its part of the page.
// Black and white is never clever: a page goes to black and white only when it is clean. If the ground holds any
// dark or mid-tone area larger than a letter-sized stroke (a stamp, seal, shadow, photo or border), the page stays
// grey. The one exception is a scanner's border that runs along a whole edge of the page and is evenly black: it is
// cut off as before. A flat pale mark looks in grey exactly like a highlighter band, so it becomes white: words on
// it are never risked. The one exception is a pale mark touching the page edge: it cannot be told from a faded stamp
// or shadow cut by the margin, so the page stays grey.

/** The thickest stroke of writing, as a part of the longer side: about 2.2 mm on a legal page. */
const STROKE_DIVISOR = 160
const STROKE_MIN = 13
/** From this size on, what lies under the writing is worked out on a picture of half the size. */
const HALF_FROM = 1200
/** Writing is at least this share, and this many levels, darker than what it stands on. Paper grain stays above. */
export const WRITING_SHARE = 0.94
const WRITING_LEVELS = 6
/** The inside of a solid mark is darker than this share of the paper. A highlighter band is lighter. */
export const SOLID_SHARE = 0.62
/** A mark at the page edge cannot be told from a faded stamp or a shadow cut by the margin, so any area touching an
 * edge that is darker than its paper by more than grain (3%) keeps the page grey, however pale the mark is. */
const EDGE_SHARE = 0.97
/** A mark inside the page that is this share of its paper or lighter is a pale stamp; a darker flat area is a shaded
 * table row or a highlighted paragraph and becomes white. */
const PALE_MARK_SHARE = 0.88
const BLOCK_DIVISOR = 200
const BLOCK_MIN = 4
/** A border along a whole edge is evenly black: every block of it is at most this share of the paper, and its blocks
 * range by no more than BORDER_SPREAD levels. Anything else that is dark over a stroke keeps the page grey. */
const BORDER_SHARE = 0.2
const BORDER_SPREAD = 24
/** No paper anywhere on the page: an all-dark page stays dark. */
export const PAPERLESS_BELOW = 100

type Side = 'x' | 'y'

/** The largest value of the n from each place on, along one side, in place. Each round doubles the reach. */
const spread = (data: Uint8Array, w: number, h: number, n: number, side: Side): void => {
  for (let reach = 1; reach < n; ) {
    const step = Math.min(reach, n - reach)
    const jump = side === 'x' ? step : step * w
    for (let y = 0; y < (side === 'x' ? h : h - step); y += 1) {
      const from = y * w
      const to = from + (side === 'x' ? w - step : w)
      for (let i = from; i < to; i += 1) if (data[i + jump]! > data[i]!) data[i] = data[i + jump]!
    }
    reach += step
  }
}
/** The smallest value of the n up to each place, along one side, in place. */
const shrink = (data: Uint8Array, w: number, h: number, n: number, side: Side): void => {
  for (let reach = 1; reach < n; ) {
    const step = Math.min(reach, n - reach)
    const jump = side === 'x' ? step : step * w
    for (let y = h - 1; y >= (side === 'x' ? 0 : step); y -= 1) {
      const to = y * w + (side === 'x' ? step : 0)
      for (let i = y * w + w - 1; i >= to; i -= 1) if (data[i - jump]! < data[i]!) data[i] = data[i - jump]!
    }
    reach += step
  }
}
/** The picture with every dark thing that an n by n square doesn't fit into filled with what is around it. */
const closing = (source: Uint8Array, w: number, h: number, n: number): Uint8Array => {
  const data = source.slice()
  const nx = Math.min(n, w)
  const ny = Math.min(n, h)
  spread(data, w, h, nx, 'x')
  spread(data, w, h, ny, 'y')
  // A square that would stick out of the picture is not asked, or a mark at the edge would count as filled by it.
  for (let y = 0; y < h; y += 1) data.fill(255, y * w + (y > h - ny ? 0 : w - nx + 1), (y + 1) * w)
  shrink(data, w, h, nx, 'x')
  shrink(data, w, h, ny, 'y')
  return data
}

export interface Ground {
  /** What lies under the writing, on a picture `scale` times smaller. */
  scale: number
  width: number
  height: number
  small: Uint8Array
  under: Uint8Array
  stroke: number
  /** The paper of each part of the page, in blocks. */
  block: number
  cols: number
  rows: number
  means: Uint8Array
  paper: Uint8Array
  brightest: number
}

export const readGround = (plane: GreyPlane): Ground => {
  const longer = Math.max(plane.width, plane.height)
  const scale = longer >= HALF_FROM ? 2 : 1
  const width = Math.ceil(plane.width / scale)
  const height = Math.ceil(plane.height / scale)
  let small = plane.data
  if (scale === 2) {
    small = new Uint8Array(width * height)
    for (let y = 0; y < height; y += 1) {
      const a = 2 * y * plane.width
      const b = Math.min(2 * y + 1, plane.height - 1) * plane.width
      for (let x = 0; x < width; x += 1) {
        const x0 = 2 * x
        const x1 = Math.min(x0 + 1, plane.width - 1)
        small[y * width + x] = (plane.data[a + x0]! + plane.data[a + x1]! + plane.data[b + x0]! + plane.data[b + x1]! + 2) >> 2
      }
    }
  }
  const stroke = Math.round(Math.max(STROKE_MIN, longer / STROKE_DIVISOR) / scale)
  const under = closing(small, width, height, stroke)
  // The half-size pixels on the edge of a band hold some of the paper beside it, so each takes its darkest neighbour.
  if (scale === 2) {
    for (const side of ['x', 'y'] as const) {
      shrink(under, width, height, 2, side)
      const jump = side === 'x' ? 1 : width
      for (let i = 0; i + jump < under.length; i += 1) if (under[i + jump]! < under[i]!) under[i] = under[i + jump]!
    }
  }
  const block = Math.max(BLOCK_MIN, Math.round(longer / BLOCK_DIVISOR / scale))
  const cols = Math.ceil(width / block)
  const rows = Math.ceil(height / block)
  const means = new Uint8Array(cols * rows)
  for (let by = 0; by < rows; by += 1) {
    for (let bx = 0; bx < cols; bx += 1) {
      let sum = 0
      let n = 0
      for (let y = by * block; y < Math.min(height, (by + 1) * block); y += 1) {
        for (let x = bx * block; x < Math.min(width, (bx + 1) * block); x += 1) { sum += under[y * width + x]!; n += 1 }
      }
      means[by * cols + bx] = Math.round(sum / n)
    }
  }
  const paper = closing(means, cols, rows, Math.max(3, Math.round((0.4 * longer) / scale / block)))
  return { scale, width, height, small, under, stroke, block, cols, rows, means, paper, brightest: paper.reduce((most, v) => Math.max(most, v), 0) }
}

/**
 * Whether the page holds a connected dark or mid-tone area larger than a letter-sized stroke: a stamp, seal, shadow,
 * photo or the like. The ground `under` has already closed every stroke, so a block of it darker than SOLID_SHARE of
 * its paper belongs to such an area. A paler area belongs to one too when it touches the page edge (EDGE_SHARE). Any
 * such area keeps the page grey. A scanner's border is the one exception: a
 * connected area that runs along a whole edge of the page and is evenly black is cut off as before. Different areas
 * are joined when they touch in the ground, so a seal in a shadow is one area.
 */
const largeAreas = (ground: Ground): boolean => {
  const { cols, rows, paper, under, width, height, block, small, stroke } = ground
  // A thin band or stripe across the page, darker than SOLID_SHARE of its paper, is a mark on the page and not
  // writing: the closing erases it because it is thinner than a stroke. Keep the page grey. An evenly black band
  // along a whole page edge is a scanner's border and is cut off as before, so it is skipped.
  const stripe = (acrossX: boolean): boolean => {
    const across = acrossX ? width : height
    const along = acrossX ? height : width
    const marks = new Uint8Array(along)
    const black = new Uint8Array(along)
    for (let line = 0; line < along; line += 1) {
      let run = 0
      let mid = 0
      for (let step = 0; step < across; step += 1) {
        const x = acrossX ? step : line
        const y = acrossX ? line : step
        const bx = Math.min(cols - 1, (x / block) | 0)
        const by = Math.min(rows - 1, (y / block) | 0)
        const p = paper[by * cols + bx]!
        const v = small[y * width + x]!
        if (v < p * SOLID_SHARE) {
          run += 1
          if (v >= p * BORDER_SHARE) mid = 1
          if (run * 5 >= across * 2) marks[line] = 1
        } else {
          run = 0
          mid = 0
        }
      }
      black[line] = marks[line] === 1 && mid === 0 ? 1 : 0
    }
    for (let line = 0; line < along; line += 1) {
      if (marks[line] !== 1) continue
      let end = line
      while (end + 1 < along && marks[end + 1] === 1) end += 1
      if (line === 0 || end === along - 1) {
        let dark = 0
        for (let i = line; i <= end; i += 1) if (black[i] === 1) dark += 1
        if (dark * 2 >= end - line + 1) {
          line = end
          continue
        }
      }
      return true
    }
    return false
  }
  if (stripe(true) || stripe(false)) return true
  // A pale stamp drawn as an outline is thinner than a stroke, so the closing erases it from the ground. Read its
  // shape from the page itself: a compact pale mark larger than a stroke, solid or hollow, keeps the page grey.
  const paleMask = new Uint8Array(cols * rows)
  let hasPale = false
  for (let at = 0; at < paleMask.length; at += 1) {
    const bx = at % cols
    const by = (at / cols) | 0
    const v = small[Math.min(height - 1, by * block + (block >> 1)) * width + Math.min(width - 1, bx * block + (block >> 1))]!
    const p = paper[at]!
    if (v < p * EDGE_SHARE && v >= p * PALE_MARK_SHARE) {
      paleMask[at] = 1
      hasPale = true
    }
  }
  if (hasPale) {
    for (let start = 0; start < paleMask.length; start += 1) {
      if (paleMask[start] !== 1) continue
      const members = [start]
      paleMask[start] = 2
      for (let next = 0; next < members.length; next += 1) {
        const at = members[next]!
        const x = at % cols
        const look = (to: number, ok: boolean): void => { if (ok && paleMask[to] === 1) { paleMask[to] = 2; members.push(to) } }
        look(at - 1, x > 0)
        look(at + 1, x < cols - 1)
        look(at - cols, at >= cols)
        look(at + cols, at < cols * (rows - 1))
      }
      let minX = cols
      let maxX = -1
      let minY = rows
      let maxY = -1
      for (const at of members) {
        const x = at % cols
        const y = (at / cols) | 0
        minX = Math.min(minX, x)
        maxX = Math.max(maxX, x)
        minY = Math.min(minY, y)
        maxY = Math.max(maxY, y)
      }
      const spanX = maxX - minX + 1
      const spanY = maxY - minY + 1
      const longer = Math.max(spanX, spanY) * block
      if (longer >= stroke * 2 && members.length >= 0.25 * spanX * spanY && Math.max(spanX, spanY) <= 3.5 * Math.min(spanX, spanY)) return true
    }
  }
  const patch = new Uint8Array(cols * rows)
  const mid = new Uint8Array(cols * rows)
  for (let at = 0; at < patch.length; at += 1) {
    const bx = at % cols
    const by = (at / cols) | 0
    const middle = under[Math.min(height - 1, by * block + (block >> 1)) * width + Math.min(width - 1, bx * block + (block >> 1))]!
    mid[at] = middle
    if (middle < paper[at]! * EDGE_SHARE) patch[at] = 1
  }
  for (let start = 0; start < patch.length; start += 1) {
    if (patch[start] !== 1) continue
    const members = [start]
    patch[start] = 2
    for (let next = 0; next < members.length; next += 1) {
      const at = members[next]!
      const x = at % cols
      const look = (to: number, ok: boolean): void => { if (ok && patch[to] === 1) { patch[to] = 2; members.push(to) } }
      look(at - 1, x > 0)
      look(at + 1, x < cols - 1)
      look(at - cols, at >= cols)
      look(at + cols, at < cols * (rows - 1))
    }
    let top = 0
    let bottom = 0
    let left = 0
    let right = 0
    let low = 255
    let high = 0
    let black = true
    let solid = false
    let pale = true
    let minX = cols
    let maxX = -1
    let minY = rows
    let maxY = -1
    for (const at of members) {
      const x = at % cols
      const y = (at / cols) | 0
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y)
      if (y === 0) top += 1
      if (y === rows - 1) bottom += 1
      if (x === 0) left += 1
      if (x === cols - 1) right += 1
      const tone = mid[at]!
      low = Math.min(low, tone)
      high = Math.max(high, tone)
      if (tone > paper[at]! * BORDER_SHARE) black = false
      if (tone < paper[at]! * SOLID_SHARE) solid = true
      if (tone < paper[at]! * PALE_MARK_SHARE) pale = false
    }
    const wholeEdge = top === cols || bottom === cols || left === rows || right === rows
    const border = wholeEdge && black && high - low <= BORDER_SPREAD
    if (border) continue
    // A solid mark anywhere keeps the page grey; a pale one does too when it touches the page edge. A pale flat mark
    // that is compact, solid or just its outline, like the round or rectangular stamp it is, also keeps it grey: it is
    // a stamp, not a band or a wide shaded table row.
    const spanX = maxX - minX + 1
    const spanY = maxY - minY + 1
    const compact = pale && members.length >= 0.25 * spanX * spanY && Math.max(spanX, spanY) <= 3.5 * Math.min(spanX, spanY)
    if (solid || compact || top > 0 || bottom > 0 || left > 0 || right > 0) return true
  }
  return false
}

/** Only 0 and 255: writing on whatever it stands on. When `doubt` is given and the page holds a connected dark or
 * mid-tone area larger than a stroke that is not a scanner's border, its `unsure` is set: the page then stays grey. */
export const toBlackWhite = (plane: GreyPlane, doubt?: { unsure: boolean }): GreyPlane => {
  const { width, height, data } = plane
  const out = new Uint8Array(width * height)
  const ground = readGround(plane)
  if (ground.brightest < PAPERLESS_BELOW) return { width, height, data: out }
  if (doubt !== undefined && largeAreas(ground)) doubt.unsure = true
  const { scale, block, cols, rows, paper, under } = ground
  const size = block * scale
  // The paper is smoothed between the middles of the blocks.
  const cutOf = new Float32Array(cols)
  for (let y = 0; y < height; y += 1) {
    const place = Math.max(0, Math.min(rows - 1, (y + 0.5) / size - 0.5))
    const top = Math.floor(place)
    const share = place - top
    const low = Math.min(rows - 1, top + 1)
    for (let bx = 0; bx < cols; bx += 1) {
      cutOf[bx] = (paper[top * cols + bx]! * (1 - share) + paper[low * cols + bx]! * share) * SOLID_SHARE
    }
    const underRow = ((y / scale) | 0) * ground.width
    const row = y * width
    for (let bx = 0; bx < cols; bx += 1) {
      const solid = cutOf[bx]!
      const end = Math.min(width, (bx + 1) * size)
      for (let x = bx * size; x < end; x += 1) {
        const v = data[row + x]!
        const g = under[underRow + (scale === 2 ? x >> 1 : x)]!
        out[row + x] = v < solid || (v < g * WRITING_SHARE && g - v >= WRITING_LEVELS) ? 0 : 255
      }
    }
  }
  return { width, height, data: out }
}


