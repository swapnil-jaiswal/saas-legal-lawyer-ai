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

// Black and white. Two questions are asked of each pixel, and either yes makes it black:
//  - Is it writing? Writing is thin: thinner than STROKE. The page with everything thin and dark filled in (a
//    "closing") is what lies around and under the writing: paper, a shadow, a highlighter band, table shading or a
//    pale stamp. A pixel clearly darker than that is writing, whatever it stands on.
//  - Is it the inside of a solid mark, such as a seal? Then it is much darker than the paper of its part of the page.
//    That paper is a second, very wide closing, which looks past any mark smaller than two fifths of the page and
//    still follows a shadow. A dark patch with darker strokes in it is a shadow over writing, not a mark, so only its
//    strokes are kept: a dark patch never swallows words.
// A flat pale mark looks in grey exactly like a highlighter band, so it becomes white: words on it are never risked.
// countLostInk reports a round one.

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
const BLOCK_DIVISOR = 200
const BLOCK_MIN = 4
/** Strokes this much darker than the patch they stand in, over this share of it, make the patch a shadow. */
const DARKER_SHARE = 0.8
const SHADOW_TEXT_SHARE = 0.02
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
const closing = (source: Uint8Array, w: number, h: number, n: number, open = false): Uint8Array => {
  const data = source.slice()
  const nx = Math.min(n, w)
  const ny = Math.min(n, h)
  spread(data, w, h, nx, 'x')
  spread(data, w, h, ny, 'y')
  // A square that would stick out of the picture is not asked, or a mark at the edge would count as filled by it.
  if (!open) for (let y = 0; y < h; y += 1) data.fill(255, y * w + (y > h - ny ? 0 : w - nx + 1), (y + 1) * w)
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
  const paper = closing(means, cols, rows, Math.max(3, Math.round((0.4 * longer) / scale / block)), true)
  return { scale, width, height, small, under, stroke, block, cols, rows, means, paper, brightest: paper.reduce((most, v) => Math.max(most, v), 0) }
}

/**
 * The blocks whose dark patch is a shadow over writing: only the writing in them is kept. A solid seal over words and a
 * photo look the same in grey. A shadow falls in from an edge of the page, so a patch that touches none is counted in
 * `inside`, in pixels, for the report.
 */
const shadowBlocks = (plane: GreyPlane, ground: Ground): { shadow: Uint8Array; inside: number } => {
  const { cols, rows, paper, scale, under, width } = ground
  const size = ground.block * scale
  const shadow = new Uint8Array(cols * rows)
  const patch = new Uint8Array(cols * rows)
  const eachPixel = (at: number, see: (v: number, i: number, writing: boolean) => void): void => {
    const bx = at % cols
    const by = (at / cols) | 0
    for (let y = by * size; y < Math.min(plane.height, (by + 1) * size); y += 1) {
      for (let x = bx * size; x < Math.min(plane.width, (bx + 1) * size); x += 1) {
        const v = plane.data[y * plane.width + x]!
        const ground0 = under[((y / scale) | 0) * width + ((x / scale) | 0)]!
        see(v, y * plane.width + x, v < ground0 * WRITING_SHARE)
      }
    }
  }
  let any = false
  let inside = 0
  for (let at = 0; at < patch.length; at += 1) {
    const cut = paper[at]! * SOLID_SHARE
    const bx = at % cols
    const by = (at / cols) | 0
    // A quick look at the ground first: under writing alone it is paper, so most blocks end here.
    const middle = under[Math.min(ground.height - 1, by * ground.block + (ground.block >> 1)) * width + Math.min(width - 1, bx * ground.block + (ground.block >> 1))]!
    if (middle < cut) { patch[at] = 1; any = true }
  }
  if (!any) return { shadow, inside }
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
    let all = 0
    let strokes = 0
    for (const at of members) {
      const by = (at / cols) | 0
      const tone = under[Math.min(ground.height - 1, by * ground.block + (ground.block >> 1)) * width + Math.min(width - 1, (at % cols) * ground.block + (ground.block >> 1))]!
      eachPixel(at, (v, _i, writing) => { all += 1; if (writing && v < tone * DARKER_SHARE) strokes += 1 })
    }
    if (strokes / all < SHADOW_TEXT_SHARE) continue
    const atEdge = members.some((at) => at < cols || at >= cols * (rows - 1) || at % cols === 0 || at % cols === cols - 1)
    if (!atEdge) inside += all - strokes
    for (const at of members) {
      const x = at % cols
      const y = (at / cols) | 0
      for (let yy = Math.max(0, y - 1); yy <= Math.min(rows - 1, y + 1); yy += 1) {
        for (let xx = Math.max(0, x - 1); xx <= Math.min(cols - 1, x + 1); xx += 1) shadow[yy * cols + xx] = 1
      }
    }
  }
  return { shadow, inside }
}

/** Only 0 and 255: writing on whatever it stands on, and the inside of solid marks. */
export const toBlackWhite = (plane: GreyPlane): GreyPlane => {
  const { width, height, data } = plane
  const out = new Uint8Array(width * height)
  const ground = readGround(plane)
  if (ground.brightest < PAPERLESS_BELOW) return { width, height, data: out }
  const { shadow } = shadowBlocks(plane, ground)
  const { scale, block, cols, rows, paper, under } = ground
  const size = block * scale
  // The paper is smoothed between the middles of the blocks. In a shadow over writing nothing is a solid mark.
  const cutOf = new Float32Array(cols)
  for (let y = 0; y < height; y += 1) {
    const place = Math.max(0, Math.min(rows - 1, (y + 0.5) / size - 0.5))
    const top = Math.floor(place)
    const share = place - top
    const low = Math.min(rows - 1, top + 1)
    const here = Math.min(rows - 1, (y / size) | 0) * cols
    for (let bx = 0; bx < cols; bx += 1) {
      cutOf[bx] = (paper[top * cols + bx]! * (1 - share) + paper[low * cols + bx]! * share) * SOLID_SHARE
    }
    const underRow = ((y / scale) | 0) * ground.width
    const row = y * width
    for (let bx = 0; bx < cols; bx += 1) {
      const solid = shadow[here + bx] === 1 ? -1 : cutOf[bx]!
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

/** A flat paper's own wobble, such as light JPEG blocks, stays within these levels. */
const PAPER_MARGIN = 6
/** Paper noise is counted in whole levels up to this many times its middle step. */
const NOISE_FACTOR = 4.5
/** A pixel at or below this tone is already black in the page. */
const BLACK_MAX = 60
/** Joined pixels that make an area, rather than paper noise. */
const MIN_AREA = 24
/** The paper around a mark is followed this far along the longer side: past a band or letterhead, within half a page. */
const SHEET_REACH = 0.25

/** Paper noise in levels: the middle step between pixels some way apart, so clumped grain and printed patterns show. */
const paperNoise = (plane: GreyPlane, sheet: Uint8Array, cols: number, size: number): number => {
  const { width, height, data } = plane
  let most = 0
  for (const apart of [3, 9]) {
    const counts = new Uint32Array(64)
    let seen = 0
    for (let y = 1; y < height - 1; y += 5) {
      const row = y * width
      const sheetRow = ((y / size) | 0) * cols
      for (let x = 1; x + apart < width - 1; x += 3) {
        const here = sheet[sheetRow + ((x / size) | 0)]!
        const a = data[row + x]!
        const b = data[row + x + apart]!
        if (Math.abs(a - here) > 20 || Math.abs(b - here) > 20) continue
        counts[Math.min(63, Math.abs(a - b))]! += 1
        seen += 1
      }
    }
    if (seen === 0) continue
    const half = seen / 2
    let sum = 0
    let level = 0
    while (sum + counts[level]! < half) { sum += counts[level]!; level += 1 }
    most = Math.max(most, level / 0.9539)
  }
  return most
}

/**
 * How many pixels of the page its black-and-white copy gets wrong, counted on the full picture against the paper of
 * that part of the page: a mark left white (faint writing, a pale stamp, a highlighter band, shading), or a joined
 * area that is not black in the page turned solid black (a blue signature, dark grey shading, a photo). 0 for clean
 * typing, plain paper, paper grain, light JPEG blocks and a soft shadow, which the paper tone follows.
 */
export const countLostInk = (plane: GreyPlane, binary: GreyPlane): number => {
  const { width, height, data } = plane
  const ground = readGround(plane)
  if (ground.brightest < PAPERLESS_BELOW) return 0
  const { means, cols, rows, block, scale } = ground
  const size = block * scale
  const longer = Math.max(plane.width, plane.height)
  const paper = closing(means, cols, rows, Math.max(3, Math.round((SHEET_REACH * longer) / size)), true)
  const margin = Math.max(PAPER_MARGIN, Math.ceil(NOISE_FACTOR * paperNoise(plane, paper, cols, size)))
  // 1: a mark the copy left white. 2: black in the copy where the page is not black. 0: agreed.
  const kind = new Uint8Array(width * height)
  let any = false
  const sheetAt = (gx: number, gy: number): number => paper[gy * cols + gx]!
  const paperTone = (v: number, gx: number, gy: number): number => {
    const own = sheetAt(gx, gy)
    if (Math.abs(v - own) <= margin) return own
    // The paper steps at a sharp shadow; the block on the step holds both tones, so look at the blocks beside it.
    const around = [gx > 0 ? sheetAt(gx - 1, gy) : own, gx < cols - 1 ? sheetAt(gx + 1, gy) : own,
      gy > 0 ? sheetAt(gx, gy - 1) : own, gy < rows - 1 ? sheetAt(gx, gy + 1) : own]
    for (const one of around) if (Math.abs(v - one) <= margin) return one
    return own
  }
  // A dark mark that is not near black becomes solid black: a flat dark shading, a blue signature (already well
  // under half the paper's tone), a dark photo. Light ink that black and white keeps as writing is not counted.
  const BLUE_SHARE = 0.5
  for (let y = 0; y < height; y += 1) {
    const row = y * width
    const gy = Math.min(rows - 1, (y / size) | 0)
    const underRow = ((y / scale) | 0) * ground.width
    for (let x = 0; x < width; x += 1) {
      const v = data[row + x]!
      const gx = Math.min(cols - 1, (x / size) | 0)
      const sheet = paperTone(v, gx, gy)
      if (binary.data[row + x] === 0) {
        if (v <= BLACK_MAX) continue
        const g = ground.under[underRow + (scale === 2 ? x >> 1 : x)]!
        const asWriting = v < g * WRITING_SHARE && g - v >= WRITING_LEVELS
        if (!asWriting || v <= sheet * BLUE_SHARE) { kind[row + x] = 2; any = true }
      } else if (Math.abs(v - sheet) > margin) { kind[row + x] = 1; any = true }
    }
  }
  if (!any) return 0
  let total = 0
  const stack: number[] = []
  for (let start = 0; start < kind.length; start += 1) {
    const mark = kind[start]!
    if (mark === 0) continue
    kind[start] = 0
    stack.length = 0
    stack.push(start)
    let count = 0
    for (let next = 0; next < stack.length; next += 1) {
      const at = stack[next]!
      count += 1
      const x = at % width
      const y = (at / width) | 0
      for (let dy = -1; dy <= 1; dy += 1) {
        const yy = y + dy
        if (yy < 0 || yy >= height) continue
        const base = yy * width
        for (let dx = -1; dx <= 1; dx += 1) {
          const xx = x + dx
          if (xx < 0 || xx >= width) continue
          const to = base + xx
          if (kind[to] === mark) { kind[to] = 0; stack.push(to) }
        }
      }
    }
    if (count >= MIN_AREA) total += count
  }
  return total
}
