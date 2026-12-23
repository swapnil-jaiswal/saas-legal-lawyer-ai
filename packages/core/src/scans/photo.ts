// Is this page a photo rather than a clean scan? Black and white is safe only on a clean scan: in the grain of a camera
// or in falling light, no rule tells faint writing from the picture itself. Such a page is kept in grey, and a page that
// is in doubt counts as a photo.
import type { GreyPlane } from './contract'
import { PAPERLESS_BELOW, readGround, SOLID_SHARE, WRITING_SHARE } from './pixels'
import type { Ground } from './pixels'

/** Grain is measured in this many parts along each side, because it can show in a shadow or a dark seal alone. */
const PARTS = 8
/** Grain is the difference between pixels so far apart: a phone smooths its grain into clumps, so neighbours are alike. */
const APARTS = [3, 9]
/** One row in so many is read, which leaves thousands of pixels in each part. */
const ROW_STEP = 7
/** A part is asked only when this share of it is neither writing nor burnt out to white, where no grain can show. */
const PART_SHARE = 0.1
const WHITE_FROM = 252
/** So many grainy parts make a photo: one or two can be a pasted picture or a patterned mark. */
const GRAINY_PARTS = 3
/** The grain from which a page is a photo, in levels. A flatbed scan stays near 1, and near 1.7 when it was pressed hard. */
export const GRAIN_FROM = 1.8

/** The grain between pixels `apart` from each other and darker than `below`, in levels: that of the third grainiest part. */
const grainUnder = (plane: GreyPlane, ground: Ground, apart: number, below: number): number => {
  const { width, height, data } = plane
  const { under, scale } = ground
  const counts = new Uint32Array(PARTS * PARTS * 256)
  const seen = new Uint32Array(PARTS * PARTS)
  const plain = (x: number, y: number): boolean => {
    const v = data[y * width + x]!
    return v < below && v >= under[((y / scale) | 0) * ground.width + ((x / scale) | 0)]! * WRITING_SHARE
  }
  for (let y = 0; y < height; y += ROW_STEP) {
    const row = Math.floor((y * PARTS) / height) * PARTS
    for (let x = apart; x + 2 * apart < width; x += 2) {
      if (!plain(x, y) || !plain(x + apart, y) || !plain(x - apart, y) || !plain(x + 2 * apart, y)) continue
      const part = row + Math.floor((x * PARTS) / width)
      const at = y * width + x
      counts[part * 256 + Math.abs(data[at]! - data[at + apart]!)]! += 1
      seen[part]! += 1
    }
  }
  const asked = ((width * height) / 2 / ROW_STEP / PARTS / PARTS) * PART_SHARE
  const grains: number[] = []
  for (let part = 0; part < seen.length; part += 1) {
    if (seen[part]! < asked) continue
    // The middle difference, between two whole levels, as the spread that such a middle belongs to.
    const half = seen[part]! / 2
    let sum = 0
    let level = 0
    while (sum + counts[part * 256 + level]! < half) { sum += counts[part * 256 + level]!; level += 1 }
    const middle = level === 0 ? 0 : level - 0.5 + (half - sum) / counts[part * 256 + level]!
    grains.push(middle / 0.954)
  }
  grains.sort((a, b) => b - a)
  return grains[GRAINY_PARTS - 1] ?? 0
}

/** The grain of the page. On burnt out paper half of it is cut off, and in a dark mark on such paper it is whole. */
export const grainOf = (plane: GreyPlane, ground: Ground): number =>
  Math.max(...APARTS.flatMap((apart) => [grainUnder(plane, ground, apart, 256), grainUnder(plane, ground, apart, WHITE_FROM)]))

/** Light is followed over these parts of the longer side: a shadow can fall off in a finger's breadth or over the page. */
const FALL_LENGTHS = [0.06, 0.18, 0.5]
/** Light falls when the ground gets darker by this share and so many levels... */
const FALL_SHARE = 0.95
const FALL_LEVELS = 8
/** ...little by little: a printed band, a seal or an edge does most of it in one step. */
const STEP_SHARE = 0.4
/** A step across the line smaller than this is the paper itself. */
const STEP_LEVELS = 5
/** So much of the page in falling light makes a photo. */
export const FALL_FROM = 0.03

/** The share of the page where the light falls off, along or down it. */
export const fallOf = (ground: Ground): number => {
  const { cols, rows, means } = ground
  const marks = new Uint8Array(cols * rows)
  const longer = Math.max(cols, rows)
  for (const side of ['x', 'y'] as const) {
    const [length, lines, step, next] = side === 'x' ? [cols, rows, 1, cols] : [rows, cols, cols, 1]
    const tones = new Float32Array(length)
    for (let line = 0; line < lines; line += 1) {
      const before = Math.max(0, line - 1) * next
      const after = Math.min(lines - 1, line + 1) * next
      for (let n = 0; n < length; n += 1) {
        // The middle of three, so a single block that writing dimmed is no fall.
        const at = line * next + n * step
        const a = means[n > 0 ? at - step : at]!
        const b = means[at]!
        const c = means[n < length - 1 ? at + step : at]!
        tones[n] = Math.max(Math.min(a, b), Math.min(Math.max(a, b), c))
      }
      for (const share of FALL_LENGTHS) {
        const reach = Math.round(share * longer)
        for (let n = 0; n + reach < length; n += 2) {
          const from = tones[n]!
          const to = tones[n + reach]!
          const drop = Math.abs(from - to)
          if (drop < FALL_LEVELS || Math.min(from, to) > Math.max(from, to) * FALL_SHARE) continue
          let steepest = 0
          for (let i = n; i + 2 <= n + reach; i += 1) steepest = Math.max(steepest, Math.abs(tones[i + 2]! - tones[i]!))
          if (steepest > drop * STEP_SHARE) continue
          // The edge of a band or of the paper on a page that lies a little tilted: little by little along it, one step across.
          const most = Math.max(STEP_LEVELS, drop * STEP_SHARE)
          let edge = false
          for (let i = n; i <= n + reach && !edge; i += 1) edge = Math.abs(means[before + i * step]! - means[after + i * step]!) > most
          if (edge) continue
          for (let i = n; i <= n + reach; i += 1) marks[line * next + i * step] = 1
        }
      }
    }
  }
  let falling = 0
  for (const mark of marks) falling += mark
  return falling / marks.length
}

/** A patch this much darker than the paper turns black, or half black where the grain crosses the cut. */
const DARK_SHARE = SOLID_SHARE + 0.05
/** Writing in a dark patch is darker than the patch by this share and so many levels. */
const DARK_WRITING_SHARE = 0.94
const DARK_WRITING_LEVELS = 6
/** So many joined pixels of the page are a stroke of it. One stroke is enough: it may be a signature. */
const DARK_STROKE = 24
/** A stroke stands on its patch: so much of the place around it has the tone it stands on, give or take a share of it. */
const DARK_GROUND = 0.3
const DARK_GROUND_TONE = 0.1

/** True when writing stands in a hard shadow, a dark seal or a picture: black and white can keep only one of the two. */
export const isWrittenInDark = (ground: Ground): boolean => {
  const { width, height, small, under, block, cols, paper, scale, stroke } = ground
  // 1 is a dark place, 2 a stroke in it, and 3 a stroke that was already counted.
  const marks = new Uint8Array(width * height)
  for (let y = 0; y < height; y += 1) {
    const row = ((y / block) | 0) * cols
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x
      if (under[i]! >= paper[row + ((x / block) | 0)]! * DARK_SHARE) continue
      marks[i] = small[i]! < under[i]! * DARK_WRITING_SHARE && under[i]! - small[i]! >= DARK_WRITING_LEVELS ? 2 : 1
    }
  }
  // In the round corners of thick letters, a QR code or a ring there is ink, but no patch of an even tone under it.
  const standsOnPatch = (run: readonly number[]): boolean => {
    let left = width
    let right = 0
    let tone = 0
    for (const at of run) {
      left = Math.min(left, at % width)
      right = Math.max(right, at % width)
      tone += under[at]! / run.length
    }
    const rows = run.reduce(([top, bottom], at) => [Math.min(top, (at / width) | 0), Math.max(bottom, (at / width) | 0)] as const, [height, 0] as const)
    let all = 0
    let even = 0
    for (let y = Math.max(0, rows[0] - away); y <= Math.min(height - 1, rows[1] + away); y += 1) {
      for (let x = Math.max(0, left - away); x <= Math.min(width - 1, right + away); x += 1) {
        all += 1
        if (Math.abs(small[y * width + x]! - tone) <= Math.max(DARK_WRITING_LEVELS, tone * DARK_GROUND_TONE)) even += 1
      }
    }
    return even >= all * DARK_GROUND
  }
  // The soft edge of a mark is darker inside than outside, all along it, so a stroke is asked only away from the edge.
  const away = Math.ceil(stroke / 2)
  const isInside = (x: number, y: number): boolean => {
    if (x < away || y < away || x + away >= width || y + away >= height) return false
    for (let dy = -away; dy <= away; dy += away) for (let dx = -away; dx <= away; dx += away) if (marks[(y + dy) * width + x + dx] === 0) return false
    return true
  }
  for (let start = 0; start < marks.length; start += 1) {
    if (marks[start] !== 2) continue
    const run = [start]
    marks[start] = 3
    let inside = 0
    for (let next = 0; next < run.length; next += 1) {
      const at = run[next]!
      const x = at % width
      const y = (at / width) | 0
      if (isInside(x, y)) inside += 1
      for (let yy = Math.max(0, y - 1); yy <= Math.min(height - 1, y + 1); yy += 1) {
        for (let xx = Math.max(0, x - 1); xx <= Math.min(width - 1, x + 1); xx += 1) {
          const to = yy * width + xx
          if (marks[to] === 2) { marks[to] = 3; run.push(to) }
        }
      }
    }
    if (inside * scale * scale >= DARK_STROKE && standsOnPatch(run)) return true
  }
  return false
}

/** True when the page is dark all over or has the grain of a camera, falling light or writing in the dark, so only grey keeps all of it. */
export const isPhoto = (plane: GreyPlane): boolean => {
  const ground = readGround(plane)
  // A page without any light paper would turn black as a whole.
  return ground.brightest < PAPERLESS_BELOW || grainOf(plane, ground) >= GRAIN_FROM || fallOf(ground) >= FALL_FROM || isWrittenInDark(ground)
}
