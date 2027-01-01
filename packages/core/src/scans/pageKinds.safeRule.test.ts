// The one safe rule: a page is turned black and white on its own only when it is clearly plain text (almost every
// pixel near-white or near-black, hardly anything in between). Every doubt stays grey. Each row is an invented page
// drawn here.
import { describe, expect, it } from 'vitest'
import { scansWords } from '../i18n-areas/scans'
import type { GreyPlane } from './contract'
import { NEAR_BLACK, NEAR_WHITE, PLAIN_TEXT_SHARE, toBlackWhite } from './pixels'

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
const textPage = (W: number, H: number, ink = INK, paper = PAPER): [((x: number, y: number) => boolean), GreyPlane] => {
  const mx = Math.round(W * 0.1)
  const my = Math.round(H * 0.1)
  const isInk = (x: number, y: number): boolean => x >= mx && x < W - mx && y >= my && y < H - my && x % 18 < 3 && y % 54 < 14
  return [isInk, made(W, H, (x, y) => (isInk(x, y) ? ink : paper))]
}
/** What the rule decides, as the screen sees it: true when the page stays grey. */
const staysGrey = (p: GreyPlane): boolean => {
  const doubt = { unsure: false }
  toBlackWhite(p, doubt)
  return doubt.unsure
}
const flat = (p: GreyPlane): string => {
  const doubt = { unsure: false }
  const out = toBlackWhite(p, doubt)
  return `${doubt.unsure}:${out.width}x${out.height}:${Array.from(out.data).join(',')}`
}

describe('one safe rule for plain text', () => {
  it('names the two thresholds and the share as constants', () => {
    expect(NEAR_BLACK).toBeLessThan(NEAR_WHITE)
    // The share is zero: any in-between pixel (a pale stamp, a thin hollow outline) keeps the page grey.
    expect(PLAIN_TEXT_SHARE).toBe(0)
  })

  it('plain black text page -> black and white at three sizes', () => {
    for (const [W, H] of SIZES) {
      const [isInk, p] = textPage(W, H)
      const doubt = { unsure: false }
      const out = toBlackWhite(p, doubt)
      expect(doubt.unsure, `${W}x${H}`).toBe(false)
      expect(blackInside(out, isInk), `${W}x${H}`).toBeGreaterThan(0.9)
    }
  })

  it.each([150, 170, 190] as const)('faint small print of tone %i -> grey at three sizes', (tone) => {
    for (const [W, H] of SIZES) {
      const [, p] = textPage(W, H, tone)
      expect(staysGrey(p), `${W}x${H} tone ${tone}`).toBe(true)
    }
  })

  it('narrow dark highlighter band over words -> grey at three sizes', () => {
    for (const [W, H] of SIZES) {
      const top = Math.round(H / 2)
      const band = (y: number): boolean => y >= top && y < top + Math.round(H * 0.03)
      const word = (x: number, y: number): boolean => band(y) && y >= top + 2 && y < top + Math.round(H * 0.03) - 2 && x % 30 < 6
      const p = made(W, H, (x, y) => (word(x, y) ? INK : band(y) ? 150 : PAPER))
      expect(staysGrey(p), `${W}x${H}`).toBe(true)
    }
  })

  it('a pale stamp touching the page edge -> grey at three sizes', () => {
    for (const [W, H] of SIZES) {
      const r = Math.round(Math.min(W, H) * 0.15)
      const stamp = (x: number, y: number): boolean => Math.hypot(x - W / 2, y - 30) <= r
      expect(staysGrey(made(W, H, (x, y) => (stamp(x, y) ? 230 : PAPER))), `${W}x${H}`).toBe(true)
    }
  })

  it('a pale stamp inside the page -> grey at three sizes', () => {
    for (const [W, H] of SIZES) {
      const r = Math.round(Math.min(W, H) * 0.15)
      const stamp = (x: number, y: number): boolean => Math.hypot(x - W / 2, y - H / 2) <= r
      expect(staysGrey(made(W, H, (x, y) => (stamp(x, y) ? 230 : PAPER))), `${W}x${H}`).toBe(true)
    }
  })

  it('a small pale stamp inside the page -> grey at three sizes', () => {
    for (const [W, H] of SIZES) {
      const stamp = (x: number, y: number): boolean => x >= 200 && x < 240 && y >= 400 && y < 440
      expect(staysGrey(made(W, H, (x, y) => (stamp(x, y) ? 232 : PAPER))), `${W}x${H}`).toBe(true)
    }
  })

  it('a small pale stamp touching the page edge -> grey at three sizes', () => {
    for (const [W, H] of SIZES) {
      const stamp = (x: number, y: number): boolean => x >= 0 && x < 40 && y >= 400 && y < 440
      expect(staysGrey(made(W, H, (x, y) => (stamp(x, y) ? 232 : PAPER))), `${W}x${H}`).toBe(true)
    }
  })

  it('a thin hollow pale stamp outline -> grey at a legal page size', () => {
    const W = 1275
    const H = 2100
    const ring = (x: number, y: number): boolean => {
      const d = Math.max(Math.abs(x - 600), Math.abs(y - 900))
      return d >= 58 && d <= 59
    }
    expect(staysGrey(made(W, H, (x, y) => (ring(x, y) ? 232 : PAPER)))).toBe(true)
  })

  it('a 30x30 pale stamp inside -> grey at a legal page size', () => {
    const W = 1275
    const H = 2100
    const stamp = (x: number, y: number): boolean => x >= 200 && x < 230 && y >= 400 && y < 430
    expect(staysGrey(made(W, H, (x, y) => (stamp(x, y) ? 232 : PAPER)))).toBe(true)
  })

  it('a grey shaded fill -> grey at three sizes', () => {
    for (const [W, H] of SIZES) {
      const fill = (x: number, y: number): boolean => x >= W * 0.2 && x < W * 0.8 && y >= H * 0.3 && y < H * 0.6
      expect(staysGrey(made(W, H, (x, y) => (fill(x, y) ? 180 : PAPER))), `${W}x${H}`).toBe(true)
    }
  })

  it('a page shadow at one side -> grey at three sizes', () => {
    for (const [W, H] of SIZES) {
      const reach = Math.round(W * 0.7)
      const shade = (x: number): number => Math.round(80 + (110 * Math.min(x, reach)) / reach)
      expect(staysGrey(made(W, H, (x) => (x < reach ? shade(x) : PAPER))), `${W}x${H}`).toBe(true)
    }
  })

  it('a photo -> grey at three sizes', () => {
    for (const [W, H] of SIZES) {
      const light = (x: number, y: number): number => 228 - (100 * x) / W - (20 * y) / H + 8 * Math.sin(x / 40)
      expect(staysGrey(made(W, H, light)), `${W}x${H}`).toBe(true)
    }
  })

  it('an empty white page -> its own current result: black and white and all white', () => {
    for (const [W, H] of SIZES) {
      const doubt = { unsure: false }
      const out = toBlackWhite(made(W, H, () => 255), doubt)
      expect(doubt.unsure, `${W}x${H}`).toBe(false)
      expect(out.data.every((v) => v === 255), `${W}x${H}`).toBe(true)
    }
  })

  it('a page chosen black and white by hand while kept grey -> the repeated warning words and the grey picture', () => {
    const r = 60
    const stamp = (x: number, y: number): boolean => Math.hypot(x - 300, y - 450) <= r
    const p = made(600, 900, (x, y) => (stamp(x, y) ? 230 : PAPER))
    expect(staysGrey(p)).toBe(true)
    // The words the card shows beside the grey picture.
    expect(scansWords['scans.kept_grey_warning']?.en).toBe('Faint print or a stamp may be lost')
    expect(scansWords['scans.kept_grey_warning']?.hi).toBe('हल्की छपाई या मुहर मिट सकती है')
  })

  it('same page chosen twice -> same result', () => {
    for (const [W, H] of SIZES) {
      const [, p] = textPage(W, H)
      expect(flat(p), `${W}x${H}`).toBe(flat(textPage(W, H)[1]))
      const stamp = (x: number, y: number): boolean => Math.hypot(x - W / 2, y - H / 2) <= Math.round(Math.min(W, H) * 0.1)
      const stamped = made(W, H, (x, y) => (stamp(x, y) ? 230 : PAPER))
      expect(staysGrey(stamped)).toBe(staysGrey(made(W, H, (x, y) => (stamp(x, y) ? 230 : PAPER))))
    }
  })

  it('reopened draft -> same result: a fresh copy of the page gives the same verdict', () => {
    for (const [W, H] of SIZES) {
      const [, once] = textPage(W, H)
      const again = made(W, H, (x, y) => (once.data[y * W + x] === INK ? INK : PAPER))
      expect(staysGrey(again), `${W}x${H}`).toBe(false)
      expect(flat(again), `${W}x${H}`).toBe(flat(once))
    }
  })
})