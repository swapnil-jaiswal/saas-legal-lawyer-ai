import { describe, expect, it } from 'vitest'
import { NO_EDITS } from './contract'
import type { GreyPlane } from './contract'
import { applyEdits, cropPlane, greyFromRgba, straightenPlane, toBlackWhite, turnPlane } from './pixels'

const plane = (width: number, data: number[]): GreyPlane => ({ width, height: data.length / width, data: Uint8Array.from(data) })
const rows = (p: GreyPlane): number[][] => Array.from({ length: p.height }, (_, y) => [...p.data.slice(y * p.width, (y + 1) * p.width)])
const made = (width: number, height: number, at: (x: number, y: number) => number): GreyPlane => {
  const data = new Uint8Array(width * height)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) data[y * width + x] = Math.max(0, Math.min(255, Math.round(at(x, y))))
  }
  return { width, height, data }
}
/** The share of the pixels inside a shape that became black. */
const blackInside = (p: GreyPlane, inside: (x: number, y: number) => boolean): number => {
  let all = 0
  let black = 0
  for (let y = 0; y < p.height; y += 1) {
    for (let x = 0; x < p.width; x += 1) {
      if (!inside(x, y)) continue
      all += 1
      if (p.data[y * p.width + x] === 0) black += 1
    }
  }
  return black / all
}
const blackTotal = (p: GreyPlane): number => p.data.filter((v) => v === 0).length / p.data.length
const greyOf = (r: number, g: number, b: number): number => greyFromRgba(Uint8ClampedArray.from([r, g, b, 255]), 1, 1).data[0]!

describe('grey from a canvas', () => {
  it('keeps black and white, weighs green most and shows clear parts as white', () => {
    const grey = greyFromRgba(Uint8ClampedArray.from([0, 0, 0, 255, 255, 255, 255, 255, 0, 255, 0, 255, 0, 0, 255, 255, 0, 0, 0, 0]), 5, 1)
    expect([grey.width, grey.height]).toEqual([5, 1])
    expect(grey.data[0]).toBe(0)
    expect(grey.data[1]).toBe(255)
    expect(grey.data[2]!).toBeGreaterThan(grey.data[3]!)
    expect(grey.data[4]).toBe(255)
  })
})

describe('quarter turns, clockwise', () => {
  const p = plane(3, [1, 2, 3, 4, 5, 6])
  it('turns by 90, 180 and 270 degrees', () => {
    expect(rows(turnPlane(p, 90))).toEqual([[4, 1], [5, 2], [6, 3]])
    expect(rows(turnPlane(p, 180))).toEqual([[6, 5, 4], [3, 2, 1]])
    expect(rows(turnPlane(p, 270))).toEqual([[3, 6], [2, 5], [1, 4]])
    expect(rows(turnPlane(p, 0))).toEqual([[1, 2, 3], [4, 5, 6]])
  })
  it('leaves the picture it was given as it was', () => {
    turnPlane(p, 90)
    expect([...p.data]).toEqual([1, 2, 3, 4, 5, 6])
  })
})

describe('straighten', () => {
  const size = 101
  const line: GreyPlane = { width: size, height: size, data: new Uint8Array(size * size).fill(255) }
  for (let x = 0; x < size; x += 1) line.data[50 * size + x] = 0
  const darkRow = (p: GreyPlane, x: number): number => {
    let best = 0
    for (let y = 1; y < p.height; y += 1) if (p.data[y * p.width + x]! < p.data[best * p.width + x]!) best = y
    return best
  }
  it('turns clockwise about the middle, so a level line falls to the right', () => {
    const out = straightenPlane(line, 5)
    expect([out.width, out.height]).toEqual([size, size])
    expect(darkRow(out, 50)).toBe(50)
    expect(darkRow(out, 90)).toBeGreaterThanOrEqual(53)
    expect(darkRow(out, 10)).toBeLessThanOrEqual(47)
  })
  it('fills the corners it uncovers with white', () => {
    const out = straightenPlane({ width: size, height: size, data: new Uint8Array(size * size) }, 8)
    expect(out.data[0]).toBe(255)
    expect(out.data[50 * size + 50]).toBe(0)
  })
  it('fills the uncovered corners with the paper tone of a grainy page', () => {
    const out = straightenPlane(made(101, 101, (x, y) => 200 + ((x * 7919 + y * 104729) % 11)), 8)
    expect(out.data[0]).toBeGreaterThanOrEqual(200)
    expect(out.data[0]).toBeLessThanOrEqual(210)
  })
  it('fills each uncovered corner with the paper beside it on an unevenly lit page', () => {
    const out = straightenPlane(made(101, 101, (x) => 180 + Math.round((70 * x) / 100)), 8)
    expect(out.data[0]).toBeGreaterThanOrEqual(175)
    expect(out.data[0]).toBeLessThanOrEqual(190)
    expect(out.data[100]).toBeGreaterThanOrEqual(240)
    expect(out.data[100]).toBeLessThanOrEqual(250)
  })
  it('changes nothing at 0 degrees', () => { expect([...straightenPlane(line, 0).data]).toEqual([...line.data]) })
})

describe('crop', () => {
  it('cuts each edge by its own part', () => {
    const p = plane(4, Array.from({ length: 16 }, (_, i) => i))
    expect(rows(cropPlane(p, { top: 0.25, right: 0.25, bottom: 0, left: 0 }))).toEqual([[4, 5, 6], [8, 9, 10], [12, 13, 14]])
  })
  it('always leaves at least one pixel', () => {
    const out = cropPlane(plane(1, [7]), { top: 0.45, right: 0.45, bottom: 0.45, left: 0.45 })
    expect([out.width, out.height, out.data.length]).toEqual([1, 1, 1])
  })
})

describe('all edits together', () => {
  it('turns first and crops the turned page', () => {
    const out = applyEdits(plane(3, [1, 2, 3, 4, 5, 6]), { turn: 90, tilt: 0, crop: { ...NO_EDITS.crop, left: 0.45 } })
    expect(rows(out)).toEqual([[1], [2], [3]])
  })
})

describe('black and white', () => {
  it('gives only black and white', () => {
    const out = toBlackWhite(plane(4, [0, 90, 160, 255, 10, 100, 150, 250]))
    expect([...out.data].every((v) => v === 0 || v === 255)).toBe(true)
  })
  it('keeps writing readable under a shadow that falls across the page', () => {
    // Paper goes from 240 on the left to 90 on the right, darker than the ink on the left would need to be. Ink is 60 below.
    const width = 400
    const height = 200
    const paper = (x: number): number => Math.round(240 - (150 * x) / width)
    const isInk = (x: number, y: number): boolean => x % 20 < 3 && y % 40 < 24
    const p: GreyPlane = { width, height, data: new Uint8Array(width * height) }
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) p.data[y * width + x] = paper(x) - (isInk(x, y) ? 60 : 0)
    const out = toBlackWhite(p)
    let wrong = 0
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) if ((out.data[y * width + x] === 0) !== isInk(x, y)) wrong += 1
    expect(wrong / (width * height)).toBeLessThan(0.02)
  })
  it('leaves blank paper with a little grain white', () => {
    const p: GreyPlane = { width: 200, height: 200, data: Uint8Array.from({ length: 40000 }, (_, i) => 215 + ((i * 7919) % 13)) }
    const black = toBlackWhite(p).data.filter((v) => v === 0).length
    expect(black / 40000).toBeLessThan(0.001)
  })
  it.each([0, 90, 180, 270] as const)('keeps a page grey with a dark seal in or cut by any corner or edge at %i degrees, at three sizes', (deg) => {
    const W = 420
    const H = 600
    const places: ((x: number, y: number, r: number) => boolean)[] = [
      (x, y, r) => Math.hypot(x, y) <= r,
      (x, y, r) => Math.hypot(x - (W - 1), y) <= r,
      (x, y, r) => Math.hypot(x, y - (H - 1)) <= r,
      (x, y, r) => Math.hypot(x - (W - 1), y - (H - 1)) <= r,
      (x, y, r) => Math.hypot(x - (W >> 1), y) <= r,
      (x, y, r) => Math.hypot(x - (W - 1), y - (H >> 1)) <= r,
      (x, y, r) => Math.hypot(x - (W >> 1), y - (H - 1)) <= r,
      (x, y, r) => Math.hypot(x, y - (H >> 1)) <= r,
    ]
    for (const r of [40, 70, 100]) {
      for (const inside of places) {
        const p = made(W, H, (x, y) => (inside(x, y, r) ? 90 : 235))
        const turned = turnPlane(p, deg)
        const doubt = { unsure: false }
        toBlackWhite(turned, doubt)
        expect(doubt.unsure, `radius ${r}`).toBe(true)
      }
    }
  })
  it.each([115, 135])('keeps a page grey with a flat shadow of %i reaching in from any edge or corner', (tone) => {
    const W = 1275
    const H = 2100
    const D = 400
    const bands: [(x: number, y: number) => boolean, number, number][] = [
      [(x) => x < D, 200, 1050],
      [(x) => x >= W - D, W - 200, 1050],
      [(_x, y) => y < D, 637, 200],
      [(_x, y) => y >= H - D, 637, H - 200],
      [(x, y) => x < D && y < D, 200, 200],
      [(x, y) => x >= W - D && y < D, W - 200, 200],
      [(x, y) => x < D && y >= H - D, 200, H - 200],
      [(x, y) => x >= W - D && y >= H - D, W - 200, H - 200],
    ]
    for (const [inside, cx, cy] of bands) {
      const sign = (x: number, y: number): boolean => (Math.abs(y - cy) <= 1 && Math.abs(x - cx) <= 100)
        || (Math.abs(x - (cx + 90)) <= 1 && y >= cy - 40 && y <= cy + 40)
      const p = made(W, H, (x, y) => (inside(x, y) ? (sign(x, y) ? 40 : tone) : 235))
      const doubt = { unsure: false }
      toBlackWhite(p, doubt)
      expect(doubt.unsure, `centre ${cx},${cy}`).toBe(true)
    }
  })
  it('says when ink in a dark edge patch cannot be told from a solid mark, so the page can stay grey', () => {
    const W = 600
    const H = 900
    const p = made(W, H, (x, y) => (x < 200 ? (y >= 448 && y <= 452 && x >= 20 && x <= 180 ? 20 : 60) : 235))
    const doubt = { unsure: false }
    toBlackWhite(p, doubt)
    expect(doubt.unsure).toBe(true)
  })
  it('keeps the page grey when a seal at the page edge has a signature across it', () => {
    const W = 1275
    const H = 2100
    for (const tone of [110, 125, 140]) {
      const seal = (x: number, y: number): boolean => x < 200 && y >= 900 && y < 1100
      const sign = (x: number, y: number): boolean => Math.abs(y - 1000) <= 2 && x >= 20 && x < 190
      const doubt = { unsure: false }
      toBlackWhite(made(W, H, (x, y) => (seal(x, y) ? (sign(x, y) ? 30 : tone) : 235)), doubt)
      expect(doubt.unsure, `seal ${tone}`).toBe(true)
    }
  })
  it('keeps the page grey when words lie in the dark part of an uneven shadow', () => {
    const W = 1275
    const H = 2100
    for (const dark of [45, 55, 65]) {
      // A 900 px shadow, darkest at the left, rising to 130. Words run through it.
      const shade = (x: number): number => Math.round(dark + ((130 - dark) * x) / 900)
      const word = (x: number, y: number): boolean => x < 900 && y % 50 < 24 && x % 22 < 4
      const doubt = { unsure: false }
      toBlackWhite(made(W, H, (x, y) => (x < 900 ? shade(x) : 235) - (word(x, y) ? 40 : 0)), doubt)
      expect(doubt.unsure, `shadow ${dark}`).toBe(true)
    }
  })
  it('keeps the page grey when a pale stamp touches the page edge', () => {
    const W = 1275
    const H = 2100
    const stamp = (x: number, y: number): boolean => Math.hypot(x - 30, y - 1050) <= 120
    const doubt = { unsure: false }
    toBlackWhite(made(W, H, (x, y) => (stamp(x, y) ? 200 : 245)), doubt)
    expect(doubt.unsure).toBe(true)
  })
  it('keeps the page grey when a pale stamp cut by the page edge carries a signature at tone 225', () => {
    const W = 1275
    const H = 2100
    const stamp = (x: number, y: number): boolean => Math.hypot(x - 30, y - 1050) <= 120
    const sign = (x: number, y: number): boolean => Math.abs(y - 1050) <= 2 && x < 140
    const doubt = { unsure: false }
    toBlackWhite(made(W, H, (x, y) => (stamp(x, y) ? (sign(x, y) ? 40 : 225) : 245)), doubt)
    expect(doubt.unsure).toBe(true)
  })
  it('keeps the page grey when a pale stamp of tone 225, 230 or 235 touches any edge at three sizes', () => {
    for (const [W, H] of [[1275, 2100], [600, 900], [420, 600]] as const) {
      const places: ((x: number, y: number) => boolean)[] = [
        (x, y) => Math.hypot(x - 30, y - (H >> 1)) <= 120,
        (x, y) => Math.hypot(x - (W - 30), y - (H >> 1)) <= 120,
        (x, y) => Math.hypot(x - (W >> 1), y - 30) <= 120,
        (x, y) => Math.hypot(x - (W >> 1), y - (H - 30)) <= 120,
      ]
      for (const tone of [225, 230, 235]) {
        for (const inside of places) {
          const doubt = { unsure: false }
          toBlackWhite(made(W, H, (x, y) => (inside(x, y) ? tone : 245)), doubt)
          expect(doubt.unsure, `${W}x${H} tone ${tone}`).toBe(true)
        }
      }
    }
  })
  it('keeps the page grey when a pale stamp at the page edge carries a signature', () => {
    const W = 1275
    const H = 2100
    const stamp = (x: number, y: number): boolean => Math.hypot(x - 30, y - 1050) <= 120
    const sign = (x: number, y: number): boolean => Math.abs(y - 1050) <= 2 && x < 140
    const doubt = { unsure: false }
    toBlackWhite(made(W, H, (x, y) => (stamp(x, y) ? (sign(x, y) ? 40 : 200) : 245)), doubt)
    expect(doubt.unsure).toBe(true)
  })
  it.each([[95, 115], [110, 135]])('keeps the page grey when a faint signature of %i lies in a flat edge shadow of %i', (ink, shadow) => {
    const W = 1275
    const H = 2100
    const sign = (x: number, y: number): boolean => Math.abs(y - 1050) <= 2 && x >= 20 && x < 300
    const doubt = { unsure: false }
    toBlackWhite(made(W, H, (x, y) => (x < 400 ? (sign(x, y) ? ink : shadow) : 235)), doubt)
    expect(doubt.unsure).toBe(true)
  })
  it('keeps a scanner’s wide, grainy black border out of the large-area check, so the page goes black and white', () => {
    const W = 1275
    const H = 2100
    const border = 40
    const edge = (x: number, y: number): boolean => x < border || y < border || x >= W - border || y >= H - border
    const word = (x: number, y: number): boolean => !edge(x, y) && y % 50 < 24 && x % 22 < 4
    const grain = (x: number, y: number): number => ((x * 7919 + y * 104729) % 21) - 10
    const doubt = { unsure: false }
    const out = toBlackWhite(made(W, H, (x, y) => (edge(x, y) ? 25 + grain(x, y) : word(x, y) ? 40 : 235) + 0), doubt)
    expect(doubt.unsure).toBe(false)
    expect(blackInside(out, edge)).toBeGreaterThan(0.98)
    expect(blackInside(out, word)).toBeGreaterThan(0.95)
    expect(blackInside(out, (x, y) => !edge(x, y) && !word(x, y))).toBeLessThan(0.01)
  })
  it('keeps a clean page of words black and white', () => {
    const W = 1275
    const H = 2100
    const word = (x: number, y: number): boolean => y % 50 < 24 && x % 22 < 4
    const doubt = { unsure: false }
    const out = toBlackWhite(made(W, H, (x, y) => (word(x, y) ? 40 : 235)), doubt)
    expect(doubt.unsure).toBe(false)
    expect(blackInside(out, word)).toBeGreaterThan(0.95)
    expect(blackInside(out, (x, y) => !word(x, y))).toBeLessThan(0.005)
  })
  it('cleans a scanner’s thin black border to solid black and keeps the paper and print clean', () => {
    const W = 600
    const H = 900
    const border = 12
    const edge = (x: number, y: number): boolean => x < border || y < border || x >= W - border || y >= H - border
    const word = (x: number, y: number): boolean => !edge(x, y) && y % 40 < 12 && x % 24 < 4
    const out = toBlackWhite(made(W, H, (x, y) => (edge(x, y) ? 25 : word(x, y) ? 40 : 235)))
    expect(blackInside(out, edge)).toBeGreaterThan(0.99)
    expect(blackInside(out, word)).toBeGreaterThan(0.95)
    expect(blackInside(out, (x, y) => !edge(x, y) && !word(x, y))).toBeLessThan(0.01)
  })
  it('keeps the page grey with a solid black block, such as a seal or a thumb mark', () => {
    const p: GreyPlane = { width: 300, height: 300, data: new Uint8Array(90000).fill(230) }
    for (let y = 100; y < 200; y += 1) for (let x = 100; x < 200; x += 1) p.data[y * 300 + x] = 20
    const doubt = { unsure: false }
    toBlackWhite(p, doubt)
    expect(doubt.unsure).toBe(true)
  })
  it('works through a full legal page at 300 dpi in a few seconds', () => {
    const p: GreyPlane = { width: 2550, height: 4200, data: new Uint8Array(2550 * 4200).fill(220) }
    const start = performance.now()
    toBlackWhite(p)
    expect(performance.now() - start).toBeLessThan(5000)
  })

  it('keeps the page grey with a solid mark larger than a window', () => {
    const p = made(600, 840, (x, y) => (Math.hypot(x - 300, y - 420) <= 80 ? 82 : 250))
    const doubt = { unsure: false }
    toBlackWhite(p, doubt)
    expect(doubt.unsure).toBe(true)
  })

  it('keeps light ink of 185 when dense dark print fills a sixth of the page', () => {
    const p = made(600, 840, (x, y) => (x % 40 < 6 ? 0 : y % 20 < 2 ? 185 : 235))
    const out = toBlackWhite(p)
    expect(blackInside(out, (x, y) => x % 40 >= 6 && y % 20 < 2)).toBeGreaterThan(0.95)
    expect(blackInside(out, (x, _y) => x % 40 < 6)).toBeGreaterThan(0.98)
    expect(blackInside(out, (x, y) => x % 40 >= 6 && y % 20 >= 2)).toBeLessThan(0.005)
  })

  it('keeps faint ink of 232 on paper of 250 white paper beside it', () => {
    const p = made(600, 840, (x, y) => (y % 24 < 3 ? 232 : 250))
    const out = toBlackWhite(p)
    expect(blackInside(out, (x, y) => y % 24 < 3)).toBeGreaterThan(0.9)
    expect(blackInside(out, (x, y) => y % 24 >= 3)).toBeLessThan(0.002)
  })

  it.each([0, 90, 180, 270] as const)('keeps the page grey with a thin mid-dark band across it at %i degrees', (deg) => {
    const W = 600
    const H = 900
    const word = (x: number, y: number): boolean => y >= 402 && y < 408 && x % 30 < 8
    const p = made(W, H, (x, y) => (y >= 400 && y < 410 ? (word(x, y) ? 40 : 100) : 245))
    const doubt = { unsure: false }
    toBlackWhite(turnPlane(p, deg), doubt)
    expect(doubt.unsure, `turn ${deg}`).toBe(true)
  })

  it('keeps the page grey with a thin mid-dark band carrying dense Hindi print, turned', () => {
    const W = 600
    const H = 900
    const word = (x: number, y: number): boolean => y >= 402 && y < 408 && (x % 18 < 4 || (x % 18 > 8 && x % 18 < 12 && y >= 404))
    const p = made(W, H, (x, y) => (y >= 400 && y < 410 ? (word(x, y) ? 40 : 100) : 245))
    const doubt = { unsure: false }
    toBlackWhite(turnPlane(p, 90), doubt)
    expect(doubt.unsure).toBe(true)
  })

  it('keeps the page grey with a thin near-black band across the page', () => {
    const W = 600
    const H = 900
    const p = made(W, H, (x, y) => (y >= 400 && y < 410 ? 30 : 245))
    const doubt = { unsure: false }
    toBlackWhite(p, doubt)
    expect(doubt.unsure).toBe(true)
  })

  it('keeps the page grey with a thin mid-dark band over 40% of the page width', () => {
    const W = 600
    const H = 900
    const p = made(W, H, (x, y) => (y >= 400 && y < 410 && x >= 100 && x < 340 ? 100 : 245))
    const doubt = { unsure: false }
    toBlackWhite(p, doubt)
    expect(doubt.unsure).toBe(true)
  })

  it('turns a page with a pale paragraph highlighter block inside it black and white with no warning', () => {
    const W = 600
    const H = 900
    const block = (x: number, y: number): boolean => x >= 150 && x < 330 && y >= 400 && y < 500
    const doubt = { unsure: false }
    const out = toBlackWhite(made(W, H, (x, y) => (block(x, y) ? 200 : 245)), doubt)
    expect(doubt.unsure).toBe(false)
    expect(blackInside(out, block)).toBeLessThan(0.01)
  })

  it('keeps dense Hindi print black on a pale block with no warning', () => {
    const W = 600
    const H = 900
    const block = (x: number, y: number): boolean => x >= 150 && x < 330 && y >= 400 && y < 500
    const word = (x: number, y: number): boolean => {
      if (!block(x, y)) return false
      const lx = (x - 150) % 18
      const ly = (y - 400) % 28
      return (ly < 18 && lx < 4) || (ly < 12 && lx > 8 && lx < 14)
    }
    const doubt = { unsure: false }
    const out = toBlackWhite(made(W, H, (x, y) => (word(x, y) ? 40 : block(x, y) ? 200 : 245)), doubt)
    expect(doubt.unsure).toBe(false)
    expect(blackInside(out, word)).toBeGreaterThan(0.9)
    expect(blackInside(out, (x, y) => block(x, y) && !word(x, y))).toBeLessThan(0.05)
  })

  it('keeps the page grey with a pale rectangular date stamp of 2:1 or 3:1 inside the page', () => {
    const W = 600
    const H = 900
    for (const [x0, x1, y0, y1] of [[200, 320, 400, 460], [150, 330, 300, 360]] as const) {
      const stamp = (x: number, y: number): boolean => x >= x0 && x < x1 && y >= y0 && y < y1
      const doubt = { unsure: false }
      toBlackWhite(made(W, H, (x, y) => (stamp(x, y) ? 230 : 245)), doubt)
      expect(doubt.unsure, `${x0}..${x1}`).toBe(true)
    }
  })

  it('keeps the page grey with a pale hollow rectangular stamp inside the page', () => {
    const W = 600
    const H = 900
    const stamp = (x: number, y: number): boolean => x >= 200 && x < 340 && y >= 400 && y < 500 && !(x >= 212 && x < 328 && y >= 412 && y < 488)
    const doubt = { unsure: false }
    toBlackWhite(made(W, H, (x, y) => (stamp(x, y) ? 230 : 245)), doubt)
    expect(doubt.unsure).toBe(true)
  })

})

describe('black and white on real papers and marks', () => {
  it.each([150, 200, 300])('keeps the page grey with a solid seal in blue, red and purple at %i dpi', (dpi) => {
    const width = Math.round((210 / 25.4) * dpi)
    const height = Math.round((297 / 25.4) * dpi)
    const radius = Math.round((20 / 25.4) * dpi)
    const cx = width >> 1
    const cy = height >> 1
    const inside = (x: number, y: number): boolean => Math.hypot(x - cx, y - cy) <= radius
    for (const rgb of [
      [30, 90, 180],
      [200, 40, 40],
      [120, 40, 150],
    ] as const) {
      const ink = greyOf(rgb[0], rgb[1], rgb[2])
      const doubt = { unsure: false }
      toBlackWhite(made(width, height, (x, y) => (inside(x, y) ? ink : 248)), doubt)
      expect(doubt.unsure, `rgb ${rgb.join(',')}`).toBe(true)
    }
  })

  it('keeps the ridges of a thumb impression black and its valleys white', () => {
    const width = 620
    const height = 860
    const cx = 300
    const cy = 420
    const rx = 90
    const ry = 130
    const inThumb = (x: number, y: number): boolean => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1
    const ridge = (x: number, y: number): boolean => inThumb(x, y) && Math.sin((x + 0.3 * y) * 0.55) > 0.2
    const out = toBlackWhite(made(width, height, (x, y) => (inThumb(x, y) ? (ridge(x, y) ? 110 : 238) : 240)))
    expect(blackInside(out, ridge)).toBeGreaterThan(0.95)
    expect(blackInside(out, (x, y) => inThumb(x, y) && !ridge(x, y))).toBeLessThan(0.02)
  })

  it('keeps the page grey with dark stamp ink on tinted uneven stamp paper', () => {
    const width = 600
    const height = 840
    const at = (x: number, y: number): number => {
      if (Math.hypot(x - 300, y - 420) <= 70) return 95
      let base = 215 + Math.round(8 * Math.sin(x / 90) + 5 * Math.sin(y / 130))
      if (Math.sin((x + 6 * Math.sin(y / 14)) / 4.5) > 0.3) base -= 10
      return base
    }
    const doubt = { unsure: false }
    toBlackWhite(made(width, height, at), doubt)
    expect(doubt.unsure).toBe(true)
  })

  it('keeps writing readable under an uneven shadow from a phone photo', () => {
    const width = 320
    const height = 240
    const isInk = (x: number, y: number): boolean => x % 16 < 3 && y % 32 < 20
    const at = (x: number, y: number): number => {
      const paper = 225 - (110 * x) / width - (20 * y) / height + 8 * Math.sin(x / 40)
      const grain = ((x * 7919 + y * 104729) % 7) - 3
      return paper - (isInk(x, y) ? 60 : 0) + grain
    }
    const p = made(width, height, at)
    const out = toBlackWhite(p)
    let wrong = 0
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) if ((out.data[y * width + x] === 0) !== isInk(x, y)) wrong += 1
    }
    expect(wrong / (width * height)).toBeLessThan(0.03)
  })

  it('keeps faint pencil strokes', () => {
    const width = 600
    const height = 840
    const stroke = (x: number, y: number): boolean => (y > 100 && y < 760 && x > 60 && x < 540 && (y % 33) < 2)
    const p = made(width, height, (x, y) => (stroke(x, y) ? 230 : 248 - ((x * 13 + y * 7) % 5)))
    const out = toBlackWhite(p)
    expect(blackInside(out, stroke)).toBeGreaterThan(0.9)
    expect(blackInside(out, (x, y) => !stroke(x, y))).toBeLessThan(0.005)
  })

  it('keeps dense Hindi print black and its paper white', () => {
    const width = 620
    const height = 860
    const isInk = (x: number, y: number): boolean => {
      const lx = x % 18
      const ly = y % 28
      return (ly < 18 && lx < 4) || (ly < 12 && lx > 8) || (Math.abs(ly - 20) < 2 && lx < 12 && lx > 3)
    }
    const p = made(width, height, (x, y) => (isInk(x, y) ? 45 : 232))
    const out = toBlackWhite(p)
    expect(blackInside(out, isInk)).toBeGreaterThan(0.97)
    expect(blackInside(out, (x, y) => !isInk(x, y))).toBeLessThan(0.005)
  })

  it('leaves a blank page white, with no speckle', () => {
    const p = made(600, 840, (x, y) => 240 + (((x * 7919 + y * 104729) % 9) - 4))
    expect(blackTotal(toBlackWhite(p))).toBeLessThan(0.0005)
  })

  it('turns an all-dark page all black', () => {
    const p = made(300, 300, (x, y) => 35 + (((x * 7 + y * 13) % 5) - 2))
    expect(blackTotal(toBlackWhite(p))).toBe(1)
  })

  it.each([
    ['orange highlighter', [255, 180, 80]],
    ['green highlighter', [140, 230, 140]],
    ['pink highlighter', [255, 182, 193]],
    ['yellow highlighter', [255, 245, 160]],
  ] as const)('keeps only the words black in a 40 px band of %s', (_name, rgb) => {
    const width = 1275
    const height = 2100
    const tint = greyOf(rgb[0], rgb[1], rgb[2])
    const band = (y: number): boolean => y >= 1000 && y < 1040
    const text = (x: number, y: number): boolean => band(y) && y >= 1010 && y < 1030 && x % 30 < 6
    const p = made(width, height, (x, y) => (text(x, y) ? 40 : band(y) ? tint : 245))
    const out = toBlackWhite(p)
    expect(blackInside(out, (x, y) => band(y) && !text(x, y))).toBeLessThan(0.005)
    expect(blackInside(out, text)).toBeGreaterThan(0.95)
    expect(blackInside(out, (x, y) => !band(y) && !text(x, y))).toBeLessThan(0.002)
  })

  it.each([
    ['20% grey', 204],
    ['40% grey', 153],
  ])('keeps only the words black in %s table shading', (_name, shade) => {
    const width = 1275
    const height = 2100
    const inTable = (x: number, y: number): boolean => x >= 100 && x < 1175 && y >= 400 && y < 900
    const text = (x: number, y: number): boolean => inTable(x, y) && y % 30 < 4 && x % 24 < 5
    const p = made(width, height, (x, y) => (text(x, y) ? 40 : inTable(x, y) ? shade : 245))
    const out = toBlackWhite(p)
    expect(blackInside(out, (x, y) => inTable(x, y) && !text(x, y))).toBeLessThan(0.005)
    expect(blackInside(out, text)).toBeGreaterThan(0.95)
    expect(blackInside(out, (x, y) => !inTable(x, y))).toBeLessThan(0.002)
  })

  it('keeps only the words black over a pale stamp', () => {
    const width = 1275
    const height = 2100
    const stamp = (x: number, y: number): boolean => Math.hypot((x - 640) / 220, (y - 1050) / 160) <= 1
    const text = (x: number, y: number): boolean => stamp(x, y) && y % 26 < 4 && x % 22 < 4
    const p = made(width, height, (x, y) => (text(x, y) ? 40 : stamp(x, y) ? greyOf(205, 190, 225) : 245))
    const out = toBlackWhite(p)
    expect(blackInside(out, (x, y) => stamp(x, y) && !text(x, y))).toBeLessThan(0.005)
    expect(blackInside(out, text)).toBeGreaterThan(0.95)
    expect(blackInside(out, (x, y) => !stamp(x, y))).toBeLessThan(0.002)
  })

  it('leaves a flat pale seal white and keeps dark words on it', () => {
    const width = 1275
    const height = 2100
    const seal = (x: number, y: number): boolean => Math.hypot(x - 640, y - 1050) <= 120
    const word = (x: number, y: number): boolean => Math.abs(x - 640) < 70 && Math.abs(y - 1050) < 12 && x % 40 < 6
    for (const [tone, ink] of [[223, 40], [200, 245]] as const) {
      const p = made(width, height, (x, y) => (word(x, y) ? ink : seal(x, y) ? tone : 245))
      const out = toBlackWhite(p)
      expect(blackInside(out, (x, y) => !word(x, y))).toBeLessThan(0.001)
      if (ink === 40) expect(blackInside(out, word)).toBeGreaterThan(0.98)
    }
  })

  it('never turns the edge of a shadow into a black band over the words, or keeps the page grey', () => {
    const width = 1240
    const height = 1750
    const word = (x: number, y: number): boolean => y % 50 < 24 && x % 22 < 4
    // Four shadows: a ramp from the middle, a sharp half, a narrow dark band and a hand at the edge.
    const shades: ((x: number, y: number) => number)[] = [
      (x, y) => (x + y / 6 < 700 ? 1 : 1 - 0.45 * Math.min(1, (x + y / 6 - 700) / 700)),
      (x) => (x < 620 ? 1 : 0.55),
      (x) => (x > 500 && x < 700 ? 0.5 : 1),
      (x, y) => (Math.hypot(x - 1240, y - 900) < 300 ? 0.5 : 1),
    ]
    for (const shade of shades) {
      const doubt = { unsure: false }
      const out = toBlackWhite(made(width, height, (x, y) => (word(x, y) ? 40 : 243) * shade(x, y)), doubt)
      if (doubt.unsure) continue
      expect(blackInside(out, (x, y) => !word(x, y))).toBeLessThan(0.01)
      expect(blackInside(out, word)).toBeGreaterThan(0.95)
    }
  })

  it('keeps grey strokes of 165 beside a dark table edge, within 36 px of it and beyond', () => {
    const width = 1275
    const height = 2100
    const stroke = (x: number, y: number): boolean => x >= 64 && x % 20 < 3 && y % 40 < 24
    const p = made(width, height, (x, y) => (x < 60 ? 30 : stroke(x, y) ? 165 : 245))
    const out = toBlackWhite(p)
    expect(blackInside(out, (x, y) => stroke(x, y) && x < 100)).toBeGreaterThan(0.95)
    expect(blackInside(out, (x, y) => stroke(x, y) && x >= 100)).toBeGreaterThan(0.95)
    expect(blackInside(out, (x, _y) => x < 60)).toBeGreaterThan(0.98)
    expect(blackInside(out, (x, y) => x >= 64 && !stroke(x, y))).toBeLessThan(0.01)
  })

  it('runs an A4 page at 300 dpi within 1.5 times of the earlier window method', () => {
    const width = 2480
    const height = 3508
    const p = made(width, height, (x, y) => {
      const paper = 235 - Math.round((40 * x) / width)
      const ink = x % 25 < 3 && y % 60 < 40
      return paper - (ink ? 60 : 0) + (((x * 7919 + y * 13) % 7) - 3)
    })
    // The method as it was, kept only to measure the new one against it.
    const earlier = (src: GreyPlane): GreyPlane => {
      const { width: w, height: h, data } = src
      const side = Math.max(15, Math.round(Math.max(w, h) / 16))
      const r = Math.floor(side / 2)
      const stride = w + 1
      const sums = new Uint32Array(stride * (h + 1))
      for (let y = 0; y < h; y += 1) {
        let row = 0
        for (let x = 0; x < w; x += 1) {
          row += data[y * w + x]!
          sums[(y + 1) * stride + x + 1] = sums[y * stride + x + 1]! + row
        }
      }
      const out = new Uint8Array(w * h)
      for (let y = 0; y < h; y += 1) {
        const y0 = Math.max(0, y - r)
        const y1 = Math.min(h, y + r + 1)
        for (let x = 0; x < w; x += 1) {
          const x0 = Math.max(0, x - r)
          const x1 = Math.min(w, x + r + 1)
          const total = sums[y1 * stride + x1]! - sums[y0 * stride + x1]! - sums[y1 * stride + x0]! + sums[y0 * stride + x0]!
          const mean = total / ((x1 - x0) * (y1 - y0))
          const v = data[y * w + x]!
          out[y * w + x] = v <= 50 || v < 0.9 * mean ? 0 : 255
        }
      }
      return { width: w, height: h, data: out }
    }
    let before = Infinity
    let now = Infinity
    for (let run = 0; run < 3; run += 1) {
      let start = performance.now()
      earlier(p)
      before = Math.min(before, performance.now() - start)
      start = performance.now()
      toBlackWhite(p)
      now = Math.min(now, performance.now() - start)
    }
    expect(now).toBeLessThanOrEqual(before * 1.5)
  })
})
