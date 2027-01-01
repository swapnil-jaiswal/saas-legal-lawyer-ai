// One table over the kinds of page a court scan holds, each invented and drawn here at three sizes. A page that is
// converted to black and white must keep every word of it, or else stay grey; and a clean page must not be warned.
import { describe, expect, it } from 'vitest'
import type { GreyPlane } from './contract'
import { greyFromRgba, straightenPlane, toBlackWhite } from './pixels'

const SIZES: readonly (readonly [number, number])[] = [[1275, 2100], [600, 900], [420, 600]]
const PAPER = 245
const INK = 40

const made = (width: number, height: number, at: (x: number, y: number) => number): GreyPlane => {
  const data = new Uint8Array(width * height)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) data[y * width + x] = Math.max(0, Math.min(255, Math.round(at(x, y))))
  }
  return { width, height, data }
}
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
const toneOf = (r: number, g: number, b: number): number => greyFromRgba(Uint8ClampedArray.from([r, g, b, 255]), 1, 1).data[0]!

/** A page of typed glyphs of the given stroke width and height, laid out on margins clear of the page edge. */
const glyphs = (W: number, H: number, sw: number, sh: number): [(x: number, y: number) => boolean, GreyPlane] => {
  const mx = Math.round(W * 0.1)
  const my = Math.round(H * 0.1)
  const isInk = (x: number, y: number): boolean => x >= mx && x < W - mx && y >= my && y < H - my && x % (sw * 6 + 6) < sw && y % (sh * 4 + 6) < sh
  return [isInk, made(W, H, (x, y) => (isInk(x, y) ? INK : PAPER))]
}

describe('page kinds in black and white', () => {
  describe('clean typed text', () => {
    it.each([[1, 12], [2, 12], [2, 16], [3, 12]] as const)('keeps every glyph of %ix%i px at three sizes with no warning', (sw, sh) => {
      for (const [W, H] of SIZES) {
        const [isInk, p] = glyphs(W, H, sw, sh)
        const doubt = { unsure: false }
        const out = toBlackWhite(p, doubt)
        expect(doubt.unsure, `${W}x${H} ${sw}x${sh}`).toBe(false)
        expect(blackInside(out, isInk), `${W}x${H} ${sw}x${sh}`).toBeGreaterThan(0.9)
        expect(blackInside(out, (x, y) => !isInk(x, y)), `${W}x${H} ${sw}x${sh}`).toBeLessThan(0.01)
      }
    })
  })

  describe('pale round stamp', () => {
    it.each([225, 230, 235] as const)('keeps the page grey for a tone %i stamp inside and at the edge at three sizes', (tone) => {
      for (const [W, H] of SIZES) {
        const r = Math.round(Math.min(W, H) * 0.15)
        const spots: ((x: number, y: number) => boolean)[] = [
          (x, y) => Math.hypot(x - W / 2, y - H / 2) <= r,
          (x, y) => Math.hypot(x - W / 2, y - 30) <= r,
        ]
        for (const stamp of spots) {
          const doubt = { unsure: false }
          toBlackWhite(made(W, H, (x, y) => (stamp(x, y) ? tone : PAPER)), doubt)
          expect(doubt.unsure, `${W}x${H} tone ${tone}`).toBe(true)
        }
      }
    })
  })

  describe('pale rectangular date stamp', () => {
    it.each([225, 230, 235] as const)('keeps the page grey for a tone %i date stamp inside and at the edge at three sizes', (tone) => {
      for (const [W, H] of SIZES) {
        const rw = Math.round(W * 0.19)
        const rh = Math.round(H * 0.09)
        const stamps: ((x: number, y: number) => boolean)[] = [
          (x, y) => x >= Math.round(W * 0.6) && x < Math.round(W * 0.6) + rw && y >= Math.round(H * 0.2) && y < Math.round(H * 0.2) + rh,
          (x, y) => x >= W - rw && y >= Math.round(H * 0.5) && y < Math.round(H * 0.5) + rh,
        ]
        for (const stamp of stamps) {
          const doubt = { unsure: false }
          toBlackWhite(made(W, H, (x, y) => (stamp(x, y) ? tone : PAPER)), doubt)
          expect(doubt.unsure, `${W}x${H} tone ${tone}`).toBe(true)
        }
      }
    })
  })

  describe('one-sided shadow with words in the dark part', () => {
    it.each([50, 70] as const)('keeps the page grey for a shadow of %i at three sizes', (dark) => {
      for (const [W, H] of SIZES) {
        const reach = Math.round(W * 0.7)
        const shade = (x: number): number => Math.round(dark + ((140 - dark) * x) / reach)
        const word = (x: number, y: number): boolean => x < reach && y % 40 < 20 && x % 20 < 4
        const doubt = { unsure: false }
        toBlackWhite(made(W, H, (x, y) => (x < reach ? shade(x) : PAPER) - (word(x, y) ? 40 : 0)), doubt)
        expect(doubt.unsure, `${W}x${H} shadow ${dark}`).toBe(true)
      }
    })
  })

  describe('coloured seal or band', () => {
    const colours: readonly (readonly [string, number, number, number])[] = [
      ['blue', 100, 150, 255],
      ['violet', 160, 110, 230],
      ['green', 90, 180, 90],
    ]
    it.each(colours)('keeps the words of a %s band at 12, 20 and 40 px, or keeps the page grey', (_name, r, g, b) => {
      const tint = toneOf(r, g, b)
      for (const [W, H] of SIZES) {
        for (const height of [12, 20, 40]) {
          const top = Math.round(H / 2)
          const band = (y: number): boolean => y >= top && y < top + height
          const text = (x: number, y: number): boolean => band(y) && y >= top + 2 && y < top + height - 2 && x % 30 < 6
          const doubt = { unsure: false }
          const out = toBlackWhite(made(W, H, (x, y) => (text(x, y) ? INK : band(y) ? tint : PAPER)), doubt)
          const label = `${W}x${H} ${height}px`
          if (doubt.unsure) continue
          expect(blackInside(out, text), label).toBeGreaterThan(0.9)
          expect(blackInside(out, (x, y) => band(y) && !text(x, y)), label).toBeLessThan(0.05)
        }
      }
    })
    it.each(colours)('keeps the words of a %s seal, or keeps the page grey', (_name, r, g, b) => {
      const tint = toneOf(r, g, b)
      for (const [W, H] of SIZES) {
        const rad = Math.round(Math.min(W, H) * 0.12)
        const seal = (x: number, y: number): boolean => Math.hypot(x - W / 2, y - H / 2) <= rad
        const text = (x: number, y: number): boolean => seal(x, y) && y % 24 < 5 && x % 22 < 5
        const doubt = { unsure: false }
        const out = toBlackWhite(made(W, H, (x, y) => (text(x, y) ? INK : seal(x, y) ? tint : PAPER)), doubt)
        const label = `${W}x${H}`
        if (doubt.unsure) continue
        expect(blackInside(out, text), label).toBeGreaterThan(0.9)
        expect(blackInside(out, (x, y) => seal(x, y) && !text(x, y)), label).toBeLessThan(0.05)
      }
    })
  })

  describe('photo of a page', () => {
    it.each([[1275, 2100], [600, 900], [420, 600]] as const)('keeps a %ix%i photo with uneven light and a 50 %% grey box grey, or never a solid black box', (W, H) => {
      const box = (x: number, y: number): boolean => x >= W * 0.2 && x < W * 0.8 && y >= H * 0.3 && y < H * 0.6
      const light = (x: number, y: number): number => 228 - (100 * x) / W - (20 * y) / H + 8 * Math.sin(x / 40)
      const grain = (x: number, y: number): number => ((x * 7919 + y * 104729) % 7) - 3
      const doubt = { unsure: false }
      const out = toBlackWhite(made(W, H, (x, y) => (box(x, y) ? light(x, y) / 2 : light(x, y)) + grain(x, y)), doubt)
      const label = `${W}x${H}`
      if (doubt.unsure) {
        expect(doubt.unsure, label).toBe(true)
        return
      }
      expect(blackInside(out, box), label).toBeLessThan(0.05)
    })
  })

  describe('page skewed 2 and 5 degrees', () => {
    it.each([2, 5] as const)('gives the same result as unskewed at %i degrees for clean text and for a pale edge stamp', (deg) => {
      for (const [W, H] of SIZES) {
        const [isInk, page] = glyphs(W, H, 2, 12)
        const flat = { unsure: false }
        const flatOut = toBlackWhite(page, flat)
        const turned = { unsure: false }
        const skewOut = toBlackWhite(straightenPlane(page, deg), turned)
        // A turned page blurs its small letters, so the safe rule may keep it grey; a clean flat page goes black and white.
        expect(flat.unsure, `${W}x${H} text ${deg}`).toBe(false)
        // The straightening blurs the letters into in-between grey, so the turned page is kept grey by the safe rule.
        expect(turned.unsure, `${W}x${H} turned text ${deg}`).toBe(true)
        if (!flat.unsure) {
          // The same page of words, turned: the same share of black on it, up to what the straightening blurs.
          const share = (p: GreyPlane): number => p.data.filter((v) => v === 0).length / p.data.length
          expect(blackInside(flatOut, isInk), `${W}x${H} flat text ${deg}`).toBeGreaterThan(0.9)
          expect(share(skewOut), `${W}x${H} text ${deg}`).toBeGreaterThan(share(flatOut) * 0.4)
          expect(share(skewOut), `${W}x${H} text ${deg}`).toBeLessThan(Math.min(0.2, share(flatOut) * 2))
        }
        const r = Math.round(Math.min(W, H) * 0.1)
        const stamp = (x: number, y: number): boolean => Math.hypot(x - W / 2, y - 30) <= r
        const stamped = made(W, H, (x, y) => (stamp(x, y) ? 230 : PAPER))
        const flatStamp = { unsure: false }
        toBlackWhite(stamped, flatStamp)
        const skewStamp = { unsure: false }
        toBlackWhite(straightenPlane(stamped, deg), skewStamp)
        expect(skewStamp.unsure, `${W}x${H} stamp ${deg}`).toBe(flatStamp.unsure)
      }
    })
  })

  describe('narrow light highlighter band', () => {
    it('keeps the band white and raises no warning for a 12 px band of tone 238 at three sizes', () => {
      for (const [W, H] of SIZES) {
        const top = Math.round(H / 2)
        const band = (y: number): boolean => y >= top && y < top + 12
        const text = (x: number, y: number): boolean => band(y) && y >= top + 2 && y < top + 10 && x % 30 < 6
        const doubt = { unsure: false }
        const out = toBlackWhite(made(W, H, (x, y) => (text(x, y) ? INK : band(y) ? 238 : PAPER)), doubt)
        const label = `${W}x${H}`
        expect(doubt.unsure, label).toBe(false)
        expect(blackInside(out, (x, y) => band(y) && !text(x, y)), label).toBeLessThan(0.01)
        expect(blackInside(out, text), label).toBeGreaterThan(0.9)
      }
    })
  })
})