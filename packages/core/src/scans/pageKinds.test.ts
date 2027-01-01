// One table over the kinds of page a court scan holds, each invented and drawn here at three sizes. A page chosen
// black and white keeps every word of it; nothing detects the page kind or keeps a page grey on its own.
import { describe, expect, it } from 'vitest'
import type { GreyPlane } from './contract'
import { toBlackWhite } from './pixels'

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
/** A page of typed glyphs of the given stroke width and height, laid out on margins clear of the page edge. */
const glyphs = (W: number, H: number, sw: number, sh: number): [(x: number, y: number) => boolean, GreyPlane] => {
  const mx = Math.round(W * 0.1)
  const my = Math.round(H * 0.1)
  const isInk = (x: number, y: number): boolean => x >= mx && x < W - mx && y >= my && y < H - my && x % (sw * 6 + 6) < sw && y % (sh * 4 + 6) < sh
  return [isInk, made(W, H, (x, y) => (isInk(x, y) ? INK : PAPER))]
}

describe('page kinds in black and white', () => {
  describe('clean typed text', () => {
    it.each([[1, 12], [2, 12], [2, 16], [3, 12]] as const)('keeps every glyph of %ix%i px at three sizes', (sw, sh) => {
      for (const [W, H] of SIZES) {
        const [isInk, p] = glyphs(W, H, sw, sh)
        const out = toBlackWhite(p)
        expect(blackInside(out, isInk), `${W}x${H} ${sw}x${sh}`).toBeGreaterThan(0.9)
        expect(blackInside(out, (x, y) => !isInk(x, y)), `${W}x${H} ${sw}x${sh}`).toBeLessThan(0.01)
      }
    })
  })

  describe('narrow light highlighter band', () => {
    it('keeps the band white and the words black for a 12 px band of tone 238 at three sizes', () => {
      for (const [W, H] of SIZES) {
        const top = Math.round(H / 2)
        const band = (y: number): boolean => y >= top && y < top + 12
        const text = (x: number, y: number): boolean => band(y) && y >= top + 2 && y < top + 10 && x % 30 < 6
        const out = toBlackWhite(made(W, H, (x, y) => (text(x, y) ? INK : band(y) ? 238 : PAPER)))
        const label = `${W}x${H}`
        expect(blackInside(out, (x, y) => band(y) && !text(x, y)), label).toBeLessThan(0.01)
        expect(blackInside(out, text), label).toBeGreaterThan(0.9)
      }
    })
  })
})
