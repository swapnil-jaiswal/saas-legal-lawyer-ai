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
const WRITING_SHARE = 0.94
const WRITING_LEVELS = 6
/** The inside of a solid mark is darker than this share of the paper. A highlighter band is lighter. */
const SOLID_SHARE = 0.62
const BLOCK_DIVISOR = 200
const BLOCK_MIN = 4
/** Strokes this much darker than the patch they stand in, over this share of it, make the patch a shadow. */
const DARKER_SHARE = 0.8
const SHADOW_TEXT_SHARE = 0.02
/** Falling light is followed in cells of this many pixels of the ground, so the grain of a camera evens out. */
const CELL = 3
/** From one cell to the next but one, falling light loses less than this share. The edge of a solid mark loses more. */
const EDGE_SHARE = 0.22
/** The light side of such an edge is still lit paper: it keeps at least this share of the cell beside it. */
const LIT_SHARE = 0.85
/** In falling light the grain of a camera is strong beside the dark paper: writing stands out by this many times the grain. */
const GRAIN_TIMES = 4.5
/** A photo inside the page has rougher changes than a camera's grain, which stays under this many levels. */
const GRAIN_MOST = 8
/** A texture that repeats differs at its best distance by less than this share of its worst. */
const REPEAT_SHARE = 0.5
/** Too faint for writing, but darker than its ground by more than grain is. */
const FAINT_SHARE = 0.975
const FAINT_LEVELS = 5
/** In the softened picture of a grainy photo, a long stroke shows from this many levels on. */
const SOFT_LEVELS = 3
/** No paper anywhere on the page: an all-dark page stays dark. */
const PAPERLESS_BELOW = 100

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

interface Ground {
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

const readGround = (plane: GreyPlane): Ground => {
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

interface Shade {
  cols: number
  cells: Uint8Array
  /** Grain in falling light stays under this many levels, so anything darker by more is writing. */
  levels: number
  /** Null when the picture has no grain. A long faint stroke is found in the softened picture with it. */
  haze: Haze | null
}

/** The spread of the grain from the counted differences of pixels two apart. The middle one, so writing doesn't raise it. */
const middleGrain = (counts: Uint32Array, all: number): number => {
  let middle = 0
  for (let seen = counts[0]!; seen < all / 2; seen += counts[middle]!) middle += 1
  // Half the differences of two normal values are under 0.95 of their spread.
  return middle / 0.95
}

/** The mean of a pixel and the ones around it: the grain in it falls to about a third, and a stroke stays. */
const softAt = (data: Uint8Array, width: number, height: number, x: number, y: number): number => {
  const left = x > 0 ? 1 : 0
  const right = x < width - 1 ? 1 : 0
  const up = y > 0 ? width : 0
  const down = y < height - 1 ? width : 0
  const at = y * width + x
  return (data[at - up - left]! + data[at - up]! + data[at - up + right]! + data[at - left]! + data[at]! + data[at + right]!
    + data[at + down - left]! + data[at + down]! + data[at + down + right]!) / 9
}

/** What the grain leaves of the softened picture: how far it usually stands below its ground, and by how much it varies. */
interface Haze { below: number; least: number }
const hazeOf = (drops: number[]): Haze => {
  drops.sort((a, b) => a - b)
  const below = drops[drops.length >> 1] ?? 0
  const away = drops.map((v) => Math.abs(v - below)).sort((a, b) => a - b)
  // Half of the normal values lie within 0.67 of their spread.
  return { below, least: (GRAIN_TIMES * (away[away.length >> 1] ?? 0)) / 0.67 }
}

/** Joined places that stand out by this part of what a single one needs make a stroke, when they run on this far. */
const JOINED_SHARE = 0.5
const JOINED_REACH = 16
/** Sets each 1 in `marks` to 2 when it belongs to a joined run that is at least `reach` wide or high, else to 0. */
const keepLong = (marks: Uint8Array, width: number, reach: number): void => {
  for (let from = 0; from < marks.length; from += 1) {
    if (marks[from] !== 1) continue
    const run = [from]
    marks[from] = 3
    let left = width
    let right = 0
    let bottom = 0
    for (let next = 0; next < run.length; next += 1) {
      const at = run[next]!
      const x = at % width
      left = Math.min(left, x)
      right = Math.max(right, x)
      bottom = Math.max(bottom, (at / width) | 0)
      for (let dy = -width; dy <= width; dy += width) {
        for (let dx = x > 0 ? -1 : 0; dx <= (x < width - 1 ? 1 : 0); dx += 1) {
          const to = at + dy + dx
          if (to >= 0 && to < marks.length && marks[to] === 1) { marks[to] = 3; run.push(to) }
        }
      }
    }
    const long = Math.max(right - left, bottom - ((from / width) | 0)) + 1 >= reach
    for (const at of run) marks[at] = long ? 2 : 0
  }
}

/** The usual size of the grain in falling light. */
const grainOf = (plane: GreyPlane, ground: Ground, cols: number, cells: Uint8Array): number => {
  const counts = new Uint32Array(256)
  let all = 0
  for (let y = 0; y < plane.height; y += 3) {
    const cellRow = (((y / ground.scale) | 0) / CELL | 0) * cols
    for (let x = 0; x + 2 < plane.width; x += 3) {
      if (cells[cellRow + (((x / ground.scale) | 0) / CELL | 0)] !== 1) continue
      const at = y * plane.width + x
      counts[Math.abs(plane.data[at]! - plane.data[at + 2]!)]! += 1
      all += 1
    }
  }
  return middleGrain(counts, all)
}

/** The haze of the paper in falling light, from one pixel in 49. */
const shadeHaze = (plane: GreyPlane, ground: Ground, cols: number, cells: Uint8Array): Haze => {
  const drops: number[] = []
  for (let y = 0; y < plane.height; y += 7) {
    const sy = (y / ground.scale) | 0
    for (let x = 0; x < plane.width; x += 7) {
      const sx = (x / ground.scale) | 0
      if (cells[((sy / CELL) | 0) * cols + ((sx / CELL) | 0)] !== 1) continue
      drops.push(ground.under[sy * ground.width + sx]! - softAt(plane.data, plane.width, plane.height, x, y))
    }
  }
  return hazeOf(drops)
}

/**
 * The cells of dark paper in light that falls off towards an edge of the page, or null when there are none. The walk
 * starts on paper and never crosses the sharp edge of a mark. It counts only where it reaches an edge of the page, so a
 * seal that is unevenly inked or out of focus stays a mark.
 */
const fallingLight = (plane: GreyPlane, ground: Ground): Shade | null => {
  const { width, height, under, block, paper } = ground
  const cols = Math.ceil(width / CELL)
  const rows = Math.ceil(height / CELL)
  const tone = new Float32Array(cols * rows)
  // 1 is paper, 2 is darker than paper, 3 is dark enough to be taken for a solid mark.
  const kind = new Uint8Array(cols * rows)
  let anyDark = false
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      let sum = 0
      let n = 0
      for (let yy = y * CELL; yy < Math.min(height, (y + 1) * CELL); yy += 1) {
        for (let xx = x * CELL; xx < Math.min(width, (x + 1) * CELL); xx += 1) { sum += under[yy * width + xx]!; n += 1 }
      }
      const at = y * cols + x
      const mean = sum / n
      const sheet = paper[((y * CELL / block) | 0) * ground.cols + ((x * CELL / block) | 0)]!
      tone[at] = mean
      kind[at] = mean >= sheet * PALE_SHARE ? 1 : mean >= sheet * SOLID_SHARE ? 2 : 3
      if (kind[at] === 3) anyDark = true
    }
  }
  if (!anyDark) return null
  const besides = (at: number, look: (to: number) => void): void => {
    const x = at % cols
    if (x > 0) look(at - 1)
    if (x < cols - 1) look(at + 1)
    if (at >= cols) look(at - cols)
    if (at + cols < tone.length) look(at + cols)
  }
  const edge = new Uint8Array(cols * rows)
  const sharp = (a: number, b: number): boolean => Math.abs(tone[a]! - tone[b]!) > Math.max(tone[a]!, tone[b]!) * EDGE_SHARE
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      const at = y * cols + x
      if (sharp(x > 0 ? at - 1 : at, x < cols - 1 ? at + 1 : at) || sharp(y > 0 ? at - cols : at, y < rows - 1 ? at + cols : at)) edge[at] = 1
    }
  }
  const reached = new Uint8Array(cols * rows)
  const walk: number[] = []
  for (let at = 0; at < kind.length; at += 1) if (kind[at] === 1 && edge[at] === 0) { reached[at] = 1; walk.push(at) }
  for (let next = 0; next < walk.length; next += 1) {
    besides(walk[next]!, (to) => { if (reached[to] === 0 && edge[to] === 0) { reached[to] = 1; walk.push(to) } })
  }
  // Only darker paper that runs on to an edge of the page counts.
  const cells = new Uint8Array(cols * rows)
  let any = false
  for (const start of walk) {
    if (kind[start] === 1 || cells[start] !== 0) continue
    const members = [start]
    cells[start] = 2
    for (let next = 0; next < members.length; next += 1) {
      besides(members[next]!, (to) => { if (reached[to] === 1 && kind[to] !== 1 && cells[to] === 0) { cells[to] = 2; members.push(to) } })
    }
    const falls = members.some((at) => kind[at] === 3)
      && members.some((at) => at < cols || at >= cols * (rows - 1) || at % cols === 0 || at % cols === cols - 1)
    if (!falls) continue
    any = true
    for (const at of members) cells[at] = 1
  }
  if (!any) return null
  for (let at = 0; at < cells.length; at += 1) if (cells[at] === 2) cells[at] = 0
  // The lit side of a mark's edge, and a cell that grain alone made an edge, belong to the paper around them.
  for (let round = 0; round < 2; round += 1) {
    const lit: number[] = []
    for (let at = 0; at < cells.length; at += 1) {
      if (cells[at] !== 0 || kind[at] !== 3) continue
      let paperBeside = false
      besides(at, (to) => { if (cells[to] === 1 && tone[at]! >= tone[to]! * LIT_SHARE) paperBeside = true })
      if (paperBeside) lit.push(at)
    }
    for (const at of lit) cells[at] = 1
  }
  const grain = grainOf(plane, ground, cols, cells)
  return {
    cols, cells, levels: Math.max(WRITING_LEVELS, GRAIN_TIMES * grain),
    haze: grain === 0 ? null : shadeHaze(plane, ground, cols, cells),
  }
}

/** How the pixels of one block are visited: the value, its place and whether it is darker than its ground. */
type EachPixel = (at: number, see: (v: number, i: number, writing: boolean) => void) => void

/**
 * Whether the small changes in a dark patch are a regular texture, as in a printed photo. In grain, pixels some way apart
 * differ as much at one distance as at another. In a texture they agree again after each repeat.
 */
const isTexture = (plane: GreyPlane, members: readonly number[], eachPixel: EachPixel): boolean => {
  for (const step of [1, plane.width]) {
    let least = Infinity
    let most = 0
    for (let reach = 2; reach <= 12; reach += 1) {
      let sum = 0
      let n = 0
      for (const at of members) {
        eachPixel(at, (v, i) => {
          if (i % 7 !== 0) return
          const to = i + reach * step
          if (to >= plane.data.length || (step === 1 && i % plane.width + reach >= plane.width)) return
          // A cap, so the edge of a stroke or of the patch counts little.
          sum += Math.min(40, Math.abs(v - plane.data[to]!))
          n += 1
        })
      }
      if (n === 0) continue
      least = Math.min(least, sum / n)
      most = Math.max(most, sum / n)
    }
    if (least < most * REPEAT_SHARE) return true
  }
  return false
}

/**
 * The blocks whose dark patch is a shadow over writing: only the writing in them is kept. A solid seal over words and a
 * photo look the same in grey. A shadow falls in from an edge of the page, so a patch that touches none is counted in
 * `inside`, in pixels, for the report. Paper in falling light is no patch at all.
 */
const shadowBlocks = (plane: GreyPlane, ground: Ground, shade: Shade | null, counting = false): { shadow: Uint8Array; inside: number } => {
  const { cols, rows, paper, scale, under, width } = ground
  const size = ground.block * scale
  const shadow = new Uint8Array(cols * rows)
  const patch = new Uint8Array(cols * rows)
  const eachPixel: EachPixel = (at, see) => {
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
    const my = Math.min(ground.height - 1, by * ground.block + (ground.block >> 1))
    const mx = Math.min(width - 1, bx * ground.block + (ground.block >> 1))
    const lit = shade !== null && shade.cells[((my / CELL) | 0) * shade.cols + ((mx / CELL) | 0)] === 1
    if (under[my * width + mx]! < cut && !lit) { patch[at] = 1; any = true }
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
    // A fifth of a very dark tone is only a few levels, so the grain inside a dark seal would pass for writing. A clean
    // scan has no grain, and nothing changes for it.
    const counts = new Uint32Array(256)
    let pairs = 0
    for (const at of members) {
      eachPixel(at, (v, i) => {
        if (i % plane.width + 2 >= plane.width) return
        counts[Math.abs(v - plane.data[i + 2]!)]! += 1
        pairs += 1
      })
    }
    const toneOf = (at: number): number => under[Math.min(ground.height - 1, ((at / cols) | 0) * ground.block + (ground.block >> 1)) * width
      + Math.min(width - 1, (at % cols) * ground.block + (ground.block >> 1))]!
    const spread = Math.min(GRAIN_MOST, middleGrain(counts, pairs))
    const soft = (i: number): number => softAt(plane.data, plane.width, plane.height, i % plane.width, (i / plane.width) | 0)
    let haze: Haze | null = null
    if (spread > 0 && !isTexture(plane, members, eachPixel)) {
      const drops: number[] = []
      for (const at of members) { const tone = toneOf(at); eachPixel(at, (_v, i) => { if (i % 13 === 0) drops.push(tone - soft(i)) }) }
      haze = hazeOf(drops)
    }
    const grain = haze === null ? 0 : GRAIN_TIMES * spread
    const weak = haze === null || !counting ? null : new Uint8Array(plane.data.length)
    for (const at of members) {
      const tone = toneOf(at)
      eachPixel(at, (v, i, writing) => {
        all += 1
        if (writing && v < tone * DARKER_SHARE && tone - v >= grain) strokes += 1
        else if (haze !== null) {
          // Words only a little darker than a dark seal stand out once the grain is softened.
          const ink = tone - haze.below
          const v3 = soft(i)
          if (v3 < ink * DARKER_SHARE && ink - v3 >= haze.least) strokes += 1
          if (weak !== null && ink - v3 >= haze.least * JOINED_SHARE) weak[i] = 1
        }
      })
    }
    const atEdge = members.some((at) => at < cols || at >= cols * (rows - 1) || at % cols === 0 || at % cols === cols - 1)
    if (strokes / all < SHADOW_TEXT_SHARE) {
      // The patch prints solid. Words that the grain hides from the test above still run on, so they are counted as lost.
      if (weak === null || atEdge) continue
      keepLong(weak, plane.width, JOINED_REACH)
      let hidden = 0
      for (const mark of weak) if (mark === 2) hidden += 1
      if (hidden / all >= SHADOW_TEXT_SHARE) inside += hidden
      continue
    }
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

/** A pale mark is darker than the paper by this much, and lighter than the inside of a solid mark. */
const PALE_SHARE = 0.92
/** The pixels of flat, pale, round marks, such as a faded stamp. Bands and boxes fill their frame, so they stay out. */
const paleStamps = (ground: Ground): number => {
  const { cols, rows, means, paper, block, scale, width, height } = ground
  const marks = means.map((v, at) => (v < paper[at]! * PALE_SHARE && v >= paper[at]! * SOLID_SHARE ? 1 : 0))
  const longer = Math.max(width, height) / block
  let total = 0
  for (let start = 0; start < marks.length; start += 1) {
    if (marks[start] !== 1) continue
    const run = [start]
    marks[start] = 2
    let left = cols
    let right = 0
    let bottom = 0
    const top = (start / cols) | 0
    for (let next = 0; next < run.length; next += 1) {
      const at = run[next]!
      const x = at % cols
      left = Math.min(left, x)
      right = Math.max(right, x)
      bottom = Math.max(bottom, (at / cols) | 0)
      const look = (to: number, ok: boolean): void => { if (ok && marks[to] === 1) { marks[to] = 2; run.push(to) } }
      look(at - 1, x > 0)
      look(at + 1, x < cols - 1)
      look(at - cols, at >= cols)
      look(at + cols, at + cols < marks.length)
    }
    const w = right - left + 1
    const h = bottom - top + 1
    if (left === 0 || top === 0 || right === cols - 1 || bottom === rows - 1) continue
    if (Math.min(w, h) < longer / 40 || Math.max(w, h) > longer / 3 || Math.max(w, h) > 1.6 * Math.min(w, h)) continue
    const full = run.length / (w * h)
    if (full > 0.6 && full < 0.9) total += run.length * (block * scale) ** 2
  }
  return total
}

/** Only 0 and 255: writing on whatever it stands on, and the inside of solid marks. */
export const toBlackWhite = (plane: GreyPlane): GreyPlane => {
  const { width, height, data } = plane
  const out = new Uint8Array(width * height)
  const ground = readGround(plane)
  if (ground.brightest < PAPERLESS_BELOW) return { width, height, data: out }
  const shade = fallingLight(plane, ground)
  const { shadow } = shadowBlocks(plane, ground, shade)
  const { scale, block, cols, rows, paper, under } = ground
  const size = block * scale
  // The paper is smoothed between the middles of the blocks. In a shadow over writing nothing is a solid mark.
  const cutOf = new Float32Array(cols)
  const joined = shade !== null && shade.haze !== null ? new Uint8Array(width * height) : null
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
    const shadeRow = shade === null ? 0 : (((y / scale) | 0) / CELL | 0) * shade.cols
    for (let bx = 0; bx < cols; bx += 1) {
      const solid = shadow[here + bx] === 1 ? -1 : cutOf[bx]!
      const end = Math.min(width, (bx + 1) * size)
      for (let x = bx * size; x < end; x += 1) {
        const v = data[row + x]!
        const g = under[underRow + (scale === 2 ? x >> 1 : x)]!
        const lit = shade !== null && shade.cells[shadeRow + (((x / scale) | 0) / CELL | 0)] === 1
        const ink = (v < solid && !lit) || (v < g * WRITING_SHARE && g - v >= (lit ? shade.levels : WRITING_LEVELS))
        if (joined !== null && lit) {
          const paperTone = g - shade.haze!.below
          const drop = ink ? 0 : paperTone - softAt(data, width, height, x, y)
          if (ink || (drop > paperTone * (1 - FAINT_SHARE) && drop >= Math.max(FAINT_LEVELS, shade.haze!.least * JOINED_SHARE))) joined[row + x] = 1
        }
        out[row + x] = ink ? 0 : 255
      }
    }
  }
  if (joined !== null) {
    keepLong(joined, width, JOINED_REACH)
    for (let i = 0; i < joined.length; i += 1) if (joined[i] === 2) out[i] = 0
  }
  return { width, height, data: out }
}

/** The length of the stretch that a faint line is averaged over, in pixels of the ground. */
const LINE_STRETCH = 11
/** A stretch must stand out by this much more than one pixel does: there are far more stretches than strokes. */
const LINE_SHARE = 1.25
/** The shortest joined run of weak places that counts as a lost stroke, in pixels of the ground. */
const COUNTED_REACH = 20
/** Chance alone joins a streak of up to about 400 pixels on blank grainy paper, so less than this is not reported. */
const GRAINY_LOST_MIN = 500
/**
 * Marks the middle of each level or upright stretch that stands below its ground by more than grain can. A line too
 * faint to see in one place shows in the mean of a stretch. A stretch with ink in it is left out, or the gaps between
 * dark letters would count.
 */
const markFaintLines = (ground: Ground, inked: Uint8Array, lit: (i: number) => 0 | 1, marks: Uint8Array): void => {
  const { width, height, small, under } = ground
  const half = LINE_STRETCH >> 1
  for (const side of ['x', 'y'] as const) {
    const step = side === 'x' ? 1 : width
    const [length, lines] = side === 'x' ? [width, height] : [height, width]
    const means = new Float32Array(width * height).fill(NaN)
    for (let line = 0; line < lines; line += 1) {
      const start = side === 'x' ? line * width : line
      let sum = 0
      let ink = 0
      for (let n = 0; n < length; n += 1) {
        const at = start + n * step
        sum += under[at]! - small[at]!
        ink += inked[at]!
        if (n < LINE_STRETCH - 1) continue
        if (ink === 0) means[at - half * step] = sum / LINE_STRETCH
        const out = at - (LINE_STRETCH - 1) * step
        sum -= under[out]! - small[out]!
        ink -= inked[out]!
      }
    }
    const drops: [number[], number[]] = [[], []]
    for (let i = 0; i < means.length; i += 11) if (!Number.isNaN(means[i]!)) drops[lit(i)].push(means[i]!)
    const hazes = [hazeOf(drops[0]), hazeOf(drops[1])] as const
    for (let i = 0; i < means.length; i += 1) {
      const haze = hazes[lit(i)]
      const drop = means[i]! - haze.below
      if (drop >= Math.max(SOFT_LEVELS, haze.least * LINE_SHARE) && drop > under[i]! * (1 - FAINT_SHARE)) marks[i] = 1
    }
  }
}

/** A faint pattern over more of the page than this is the paper's own print, as on stamp paper. */
const PATTERN_SHARE = 0.2
const LOST_MIN_RUN = 32

/**
 * How many pixels of marks black and white had to leave white: strokes too faint to keep, a pale round stamp and light
 * lettering in one, and the ground of a photo or of a solid seal over words. 0 for grain, shadows from an edge,
 * highlighter bands, table shading and the pattern of stamp paper. `plane` is the
 * picture as it came in and `binary` what toBlackWhite returned.
 */
export const countLostInk = (plane: GreyPlane, binary: GreyPlane): number => {
  const ground = readGround(plane)
  if (ground.brightest < PAPERLESS_BELOW) return 0
  const shade = fallingLight(plane, ground)
  const { width, height, small, under, scale, block, cols, paper, stroke } = ground
  let hazes: readonly [Haze, Haze] | null = null
  if (shade !== null && shade.haze !== null) {
    // The bright part of the page and the part in falling light, each by itself.
    const drops: [number[], number[]] = [[], []]
    for (let i = 0; i < small.length; i += 11) {
      const x = i % width
      const y = (i / width) | 0
      drops[shade.cells[((y / CELL) | 0) * shade.cols + ((x / CELL) | 0)] === 1 ? 1 : 0].push(under[i]! - softAt(small, width, height, x, y))
    }
    hazes = [hazeOf(drops[0]), hazeOf(drops[1])]
  }
  const flipped = small.map((v) => 255 - v)
  const over = closing(flipped, width, height, stroke)
  const faint = new Uint8Array(width * height)
  const letters = new Uint8Array(width * height)
  let faintAll = 0
  // The light gaps in and between dark letters are no lettering, so lettering counts only a stroke away from any ink.
  const reach = 2 * stroke + 1
  const nearInk = new Uint8Array(width * height)
  const inked = new Uint8Array(hazes === null ? 0 : width * height)
  for (let y = 0; y < plane.height; y += 1) {
    const row = ((y / scale) | 0) * width
    for (let x = 0; x < plane.width; x += 1) if (binary.data[y * plane.width + x] === 0) nearInk[row + ((x / scale) | 0)] = 1
  }
  if (hazes !== null) inked.set(nearInk)
  spread(nearInk, width, height, reach, 'x')
  spread(nearInk, width, height, reach, 'y')
  const kept = (x: number, y: number): boolean => {
    for (let yy = Math.max(0, (y - 1) * scale); yy < Math.min(plane.height, (y + 2) * scale); yy += 1) {
      for (let xx = Math.max(0, (x - 1) * scale); xx < Math.min(plane.width, (x + 2) * scale); xx += 1) if (binary.data[yy * plane.width + xx] === 0) return true
    }
    return false
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x
      const v = small[i]!
      let isFaint = v < under[i]! * FAINT_SHARE && under[i]! - v >= FAINT_LEVELS
      if (hazes !== null) {
        // A grainy photo: only what stands out of the softened picture is a stroke.
        const haze = hazes[shade!.cells[((y / CELL) | 0) * shade!.cols + ((x / CELL) | 0)]!]!
        const sheetTone = under[i]! - haze.below
        const drop = sheetTone - softAt(small, width, height, x, y)
        isFaint = drop >= Math.max(SOFT_LEVELS, haze.least * JOINED_SHARE) && drop > sheetTone * (1 - FAINT_SHARE)
      }
      if (isFaint && !kept(x, y)) { faint[i] = 1; faintAll += 1 }
      const tone = 255 - over[i]!
      const sheet = paper[((y / block) | 0) * cols + ((x / block) | 0)]!
      if (tone > sheet * SOLID_SHARE && tone < sheet * PALE_SHARE && v * WRITING_SHARE > tone && hazes === null
        && nearInk[Math.max(0, y - stroke) * width + Math.max(0, x - stroke)] === 0) letters[i] = 1
    }
  }
  if (faintAll > PATTERN_SHARE * faint.length) faint.fill(0)
  if (hazes !== null) {
    // Grain leaves short pieces only, so a stroke is what runs on.
    keepLong(faint, width, COUNTED_REACH)
    for (let i = 0; i < faint.length; i += 1) if (faint[i] === 2) faint[i] = 1
    const lit = (i: number): 0 | 1 => (shade!.cells[(((i / width) | 0) / CELL | 0) * shade!.cols + ((i % width) / CELL | 0)] === 1 ? 1 : 0)
    markFaintLines(ground, inked, lit, faint)
  }
  // Joined pixels are counted from LOST_MIN_RUN on. Lettering is small: a long light line is a gap between two bands.
  const small20 = Math.max(width, height) / 20
  const joined = (marks: Uint8Array, letter: boolean): number => {
    let total = 0
    for (let from = 0; from < marks.length; from += 1) {
      if (marks[from] !== 1) continue
      const run = [from]
      marks[from] = 2
      let left = width
      let right = 0
      let bottom = 0
      const top = (from / width) | 0
      for (let next = 0; next < run.length; next += 1) {
        const at = run[next]!
        const x = at % width
        left = Math.min(left, x)
        right = Math.max(right, x)
        bottom = Math.max(bottom, (at / width) | 0)
        const look = (to: number, ok: boolean): void => { if (ok && marks[to] === 1) { marks[to] = 2; run.push(to) } }
        look(at - 1, x > 0)
        look(at + 1, x < width - 1)
        look(at - width, at >= width)
        look(at + width, at + width < marks.length)
      }
      if (run.length * scale * scale < LOST_MIN_RUN) continue
      if (letter && (right - left > small20 || bottom - top > small20)) continue
      total += run.length * scale * scale
    }
    return total
  }
  const lines = joined(faint, false)
  return (hazes !== null && lines < GRAINY_LOST_MIN ? 0 : lines) + joined(letters, true) + paleStamps(ground) + shadowBlocks(plane, ground, shade, true).inside
}
