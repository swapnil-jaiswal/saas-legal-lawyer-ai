import { describe, expect, it } from 'vitest'
import type { GreyPlane } from './contract'
import { countLostInk, toBlackWhite } from './pixels'
import { isPhoto } from './photo'

const [W, H] = [850, 1400]
type Tone = (x: number, y: number) => number
/** An even random number, the same in every run. */
const dice = (seed: number) => (): number => {
  let q = (seed = (seed + 0x6d2b79f5) | 0)
  q = Math.imul(q ^ (q >>> 15), 1 | q)
  q = (q + Math.imul(q ^ (q >>> 7), 61 | q)) ^ q
  return ((q ^ (q >>> 14)) >>> 0) / 4294967296
}
/** A page with grain of so many levels. A clumped grain is what a phone's smoothing leaves: neighbours are alike. */
const made = (tone: Tone, spread = 0, clumped = false, seed = 7): GreyPlane => {
  const roll = dice(seed)
  const noise = new Float32Array(W * H)
  for (let i = 0; i < noise.length; i += 1) noise[i] = (roll() + roll() + roll() + roll() - 2) * 1.732 * spread
  const data = new Uint8Array(W * H)
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      let grain = noise[y * W + x]!
      if (clumped) {
        grain = 0
        for (let dy = 0; dy < 4; dy += 1) for (let dx = 0; dx < 4; dx += 1) grain += noise[Math.min(H - 1, y + dy) * W + Math.min(W - 1, x + dx)]! / 4
      }
      data[y * W + x] = Math.max(0, Math.min(255, Math.round(tone(x, y) + grain)))
    }
  }
  return { width: W, height: H, data }
}
const isText = (x: number, y: number): boolean => x > 80 && x < 770 && y > 100 && y < 1270 && y % 34 < 14 && x % 12 < 3
const page = (paper: number, ink = 35): Tone => (x, y) => (isText(x, y) ? ink : paper)
const inSeal = (x: number, y: number, cx = 430, cy = 660): boolean => Math.hypot(x - cx, y - cy) < 130
/** Paper and ink under the same light. */
const lit = (light: Tone, ink = 0.2): Tone => (x, y) => light(x, y) * (isText(x, y) ? ink : 1)

const CLEAN: [string, Tone][] = [
  ['typed text', page(245)],
  ['typed text on pure white', page(255, 0)],
  ['a blank page', () => 245],
  ['yellowed paper', page(200, 60)],
  ['a ruled table with shaded rows', (x, y) => (x % 140 < 3 || y % 100 < 3 ? 50 : y > 200 && y < 900 && Math.floor(y / 100) % 2 === 0 ? page(215)(x, y) : page(245)(x, y))],
  ['a highlighter band', (x, y) => page(y > 400 && y < 510 ? 200 : 245)(x, y)],
  ['a solid seal', (x, y) => (inSeal(x, y) ? 70 : page(245)(x, y))],
  ['a pale stamp', (x, y) => (inSeal(x, y) ? 190 : page(245)(x, y))],
  ['a black scanner border', (x, y) => (x < 40 || y < 40 ? 12 : page(245)(x, y))],
]
describe('a clean scan is no photo', () => {
  it.each(CLEAN)('%s, without grain and with the grain of a scanner', (_name, tone) => {
    expect(isPhoto(made(tone))).toBe(false)
    expect(isPhoto(made(tone, 1))).toBe(false)
  })
})

describe('the grain of a camera makes a photo', () => {
  it.each(CLEAN.filter(([name]) => name !== 'typed text on pure white'))('%s', (_name, tone) => {
    for (const spread of [2.5, 4, 7]) expect(isPhoto(made(tone, spread)), `grain ${spread}`).toBe(true)
  })
  it('in an evenly lit blank or printed photo, whatever the grain falls like', () => {
    for (let seed = 1; seed <= 6; seed += 1) {
      for (const tone of [() => 215, page(215)]) expect(isPhoto(made(tone, 3 + seed, false, seed))).toBe(true)
    }
  })
  it('also when the phone has smoothed it into clumps', () => {
    for (const tone of [() => 215, page(215)]) for (const spread of [2, 3, 5]) expect(isPhoto(made(tone, spread, true))).toBe(true)
  })
  it('also on paper burnt out to white, where half of it is cut off', () => {
    expect(isPhoto(made(page(255, 0), 5))).toBe(true)
  })
})

describe('falling light makes a photo, even without grain', () => {
  it.each<[string, Tone]>([
    ['from 238 to 90 across the page', (x) => 238 - (148 * x) / W],
    ['a mild fall of an eighth across the page', (x) => 245 - (30 * x) / W],
    ['a fall down the page', (_x, y) => 245 - (45 * y) / H],
    ['a shadow in one corner', (x, y) => 245 - 60 * Math.max(0, 1 - Math.hypot(x - W, y - H) / 340)],
    ['the shadow of a hand', (x) => (x > 600 ? 150 : x > 540 ? 245 - (95 * (x - 540)) / 60 : 245)],
    ['the dark fold of a book', (x) => (x < 90 ? 115 + (130 * x) / 90 : 245)],
  ])('%s, blank and written', (_name, light) => {
    expect(isPhoto(made(light))).toBe(true)
    expect(isPhoto(made(lit(light)))).toBe(true)
    // Handwriting that is only a little darker than its paper is why such a page must stay grey.
    expect(isPhoto(made(lit(light, 0.93), 3))).toBe(true)
  })
})

describe('writing in the dark keeps its page grey', () => {
  it.each<[string, Tone]>([
    ['words across a dark seal', (x, y) => (inSeal(x, y) ? (isText(x, y) ? 30 : 40) : page(245)(x, y))],
    ['words across a dark seal at the edge of the page', (x, y) => (inSeal(x, y, 30, 600) ? (isText(x, y) ? 30 : 40) : page(245)(x, y))],
    ['a hard shadow over words', (x, y) => (x > 470 ? 0.55 : 1) * page(240, 40)(x, y)],
    ['a dark photo with a fine texture', (x, y) => (x >= 200 && x < 470 && y >= 400 && y < 670 ? (((x >> 1) + (y >> 1)) % 2) * 16 : page(245)(x, y))],
  ])('%s', (_name, tone) => {
    for (const spread of [0, 1, 4]) expect(isPhoto(made(tone, spread)), `grain ${spread}`).toBe(true)
  })
})

/** A signature: one thin joined line, a very small part of the patch it stands in. */
const isSigned = (x: number, y: number): boolean => x > 520 && x < 640 && Math.abs(y - 1200 - 18 * Math.sin(x / 9)) < 2.5
describe('one line of writing in a flat dark patch is enough', () => {
  const patch: Tone = (x, y) => (x > 400 && x < 800 && y > 1050 && y < 1330 ? 1 : 0)
  it.each([60, 100, 130, 150, 155])('in a band of tone %s, and in a corner shadow of it', (tone) => {
    for (const spread of [0, 1.2]) {
      const band = (x: number, y: number): number => (isSigned(x, y) ? 25 : patch(x, y) === 1 ? tone : page(240)(x, y))
      expect(isPhoto(made(band, spread)), `band, grain ${spread}`).toBe(true)
      const corner = (x: number, y: number): number => (isSigned(x, y) ? 25 : x + y > 1500 ? tone : page(240)(x, y))
      expect(isPhoto(made(corner, spread)), `corner, grain ${spread}`).toBe(true)
    }
  })
  it('also when it is only 7% darker than a hard shadow, and on a page that is dark all over', () => {
    const line: Tone = (x, y) => (x > 320 && x < 580 && y > 420 && y < 880 && y % 40 < 5 ? 0.93 : 1)
    const pencil: Tone = (x, y) => (x > 300 && x < 600 && y > 400 && y < 900 ? 132 * line(x, y) : 240)
    for (const spread of [0, 1]) expect(isPhoto(made(pencil, spread)), `pencil, grain ${spread}`).toBe(true)
    expect(isPhoto(made(page(90, 30)))).toBe(true)
  })
  it('but thick letters, the squares of a QR code and a ring are ink, not writing in the dark', () => {
    // The share of a pixel that is ink, taken on nine points, so that an edge between two pixels is grey as in a scan.
    const soft = (ink: (x: number, y: number) => boolean): Tone => (x, y) => {
      let dark = 0
      for (const dy of [0, 0.33, 0.67]) for (const dx of [0, 0.33, 0.67]) if (ink(x + dx, y + dy)) dark += 1
      return 245 - (215 * dark) / 9
    }
    const roll = dice(5)
    const cells = Array.from({ length: 900 }, () => roll() < 0.5)
    const code = (cell: number): Tone => soft((x, y) => x >= 200 && x < 200 + 30 * cell && y >= 300 && y < 300 + 30 * cell && cells[Math.floor((y - 300) / cell) * 30 + Math.floor((x - 200) / cell)]!)
    const ring = soft((x, y) => { const r = Math.hypot(x - 430, y - 660); return r > 90 && r < 125 })
    const heading = soft((x, y) => y > 200 && y < 260 && Math.hypot((x % 70) - 35, y - 230) > 10 && Math.hypot((x % 70) - 35, y - 230) < 29)
    for (const [name, tone] of [['code of 9.4', code(9.4)], ['code of 12.6', code(12.6)], ['ring', ring], ['heading', heading]] as const) {
      for (const spread of [0, 1]) expect.soft(isPhoto(made(tone, spread)), `${name}, grain ${spread}`).toBe(false)
    }
  })
  it('but the same patch without writing is no photo', () => {
    for (const tone of [60, 100, 130]) expect(isPhoto(made((x, y) => (patch(x, y) === 1 ? tone : page(240)(x, y)), 1))).toBe(false)
  })
})

describe('a clean scan that lies a little tilted is no photo', () => {
  /** The page as it lies on the glass, turned by so many degrees about its middle. */
  const tilted = (tone: Tone, around: number, degrees: number): Tone => {
    const [cos, sin] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)]
    return (x, y) => {
      const from = [(x - W / 2) * cos + (y - H / 2) * sin + W / 2, (y - H / 2) * cos - (x - W / 2) * sin + H / 2] as const
      return from[0] < 25 || from[1] < 25 || from[0] > W - 25 || from[1] > H - 25 ? around : tone(from[0], from[1])
    }
  }
  const shaded: Tone = (x, y) => (y > 200 && y < 1000 && Math.floor(y / 70) % 2 === 0 ? page(210)(x, y) : page(245)(x, y))
  it.each<[string, Tone, number]>([
    ['on a black ground', page(245), 12],
    ['on a grey ground', page(245), 120],
    ['a table with shaded rows', shaded, 245],
    ['green paper with white corners', page(210), 255],
  ])('%s', (_name, tone, around) => {
    for (const degrees of [0.5, 1, 2, -1.5]) expect(isPhoto(made(tilted(tone, around, degrees), 1)), `${degrees} degrees`).toBe(false)
  })
})

describe('no page loses faint writing without a word: it is a photo, or the loss is counted, or the writing is kept', () => {
  // Strokes as long as a pencil line: a speck of a few dots is below what is counted.
  const isStroke = (x: number, y: number): boolean => x > 80 && x < 770 && y > 100 && y < 1270 && y % 34 < 5
  const lights: [string, Tone][] = [['on white paper', () => 245], ['on dull paper', () => 215], ['in a shadow', (x) => 238 - (148 * x) / W], ['in a mild shadow', (x) => 245 - (30 * x) / W]]
  it.each(lights.flatMap(([name, light]) => [0, 1, 3, 5].map((spread) => [name, spread, light] as const)))('%s, with grain %s', (_name, spread, light) => {
    for (const ink of [0.97, 0.955, 0.93, 0.88]) {
      const plane = made((x, y) => light(x, y) * (isStroke(x, y) ? ink : 1), spread)
      if (isPhoto(plane)) continue
      const out = toBlackWhite(plane)
      let all = 0
      let black = 0
      for (let i = 0; i < out.data.length; i += 1) if (isStroke(i % W, Math.floor(i / W))) { all += 1; if (out.data[i] === 0) black += 1 }
      expect(black / all > 0.9 || countLostInk(plane, out) > 0, `ink ${ink}: ${black / all}`).toBe(true)
    }
  })
})
