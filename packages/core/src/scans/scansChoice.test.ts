// No detection at all: every page stays grey unless the advocate chooses black and white. When chosen, black and
// white is made for every kind of page with no rule deciding on its own, and the same warning line is named in
// English and Hindi. Each row is an invented page drawn here.
import { describe, expect, it } from 'vitest'
import { scansWords } from '../i18n-areas/scans'
import { DEFAULT_OPTIONS } from './contract'
import type { GreyPlane } from './contract'
import * as pixels from './pixels'
import { toBlackWhite } from './pixels'

const PAPER = 245
const INK = 40
const W = 600
const H = 900
const made = (at: (x: number, y: number) => number): GreyPlane => {
  const data = new Uint8Array(W * H)
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) data[y * W + x] = Math.max(0, Math.min(255, Math.round(at(x, y))))
  return { width: W, height: H, data }
}
const plain = made((x, y) => (x >= 60 && x < W - 60 && y >= 90 && y < H - 90 && x % 18 < 3 && y % 54 < 14 ? INK : PAPER))
const faint = made((x, y) => (x >= 60 && x < W - 60 && y >= 90 && y < H - 90 && x % 18 < 3 && y % 54 < 14 ? 190 : PAPER))
const highlighter = made((x, y) => {
  const band = y >= 400 && y < 430
  const word = band && y >= 402 && y < 428 && x % 30 < 6
  return word ? INK : band ? 150 : PAPER
})
const paleStampInside = made((x, y) => (Math.hypot(x - W / 2, y - H / 2) <= 90 ? 230 : PAPER))
const paleStampEdge = made((x, y) => (Math.hypot(x - W / 2, y - 30) <= 90 ? 230 : PAPER))
const shadedFill = made((x, y) => (x >= W * 0.2 && x < W * 0.8 && y >= H * 0.3 && y < H * 0.6 ? 180 : PAPER))
const shadow = made((x) => (x < 420 ? Math.round(80 + (110 * x) / 420) : PAPER))
const photo = made((x, y) => 228 - (100 * x) / W - (20 * y) / H + 8 * Math.sin(x / 40))
const empty = made(() => 255)

const kinds: readonly (readonly [string, GreyPlane])[] = [
  ['plain text', plain], ['faint print', faint], ['highlighter', highlighter],
  ['pale stamp inside', paleStampInside], ['pale stamp at the edge', paleStampEdge],
  ['shaded fill', shadedFill], ['shadow', shadow], ['photo', photo], ['empty page', empty],
]

const flat = (p: GreyPlane): string => {
  const out = toBlackWhite(p)
  return `${out.width}x${out.height}:${Array.from(out.data).join(',')}`
}

describe('no detection: grey by default, black and white only by choice', () => {
  it('defaults every page to grey', () => {
    expect(DEFAULT_OPTIONS.colour).toBe('grey')
  })

  it('has no plain-text rule, thresholds or automatic choice left', () => {
    expect('isPlainText' in pixels).toBe(false)
    expect('NEAR_BLACK' in pixels).toBe(false)
    expect('NEAR_WHITE' in pixels).toBe(false)
    expect('PLAIN_TEXT_SHARE' in pixels).toBe(false)
  })

  it.each(kinds)('%s -> when chosen, black and white only, never kept grey by a rule', (_name, p) => {
    const doubt = { unsure: false }
    const out = (toBlackWhite as unknown as (plane: GreyPlane, d: { unsure: boolean }) => GreyPlane)(p, doubt)
    expect(doubt.unsure).toBe(false)
    expect([...out.data].every((v) => v === 0 || v === 255)).toBe(true)
  })

  it('the same choice made twice -> the same picture', () => {
    for (const [, p] of kinds) expect(flat(p)).toBe(flat(p))
  })

  it('reopened draft -> a fresh copy of the page gives the same picture', () => {
    for (const [, p] of kinds) {
      const again: GreyPlane = { width: p.width, height: p.height, data: p.data.slice() }
      expect(flat(again)).toBe(flat(p))
    }
  })

  it('names the one warning line in English and Hindi', () => {
    expect(scansWords['scans.kept_grey_warning']?.en).toBe('Check faint print, stamps and signatures before you use black and white')
    expect(scansWords['scans.kept_grey_warning']?.hi).toBe('ब्लैक एंड व्हाइट चुनने से पहले हल्की छपाई, मुहर और हस्ताक्षर जाँच लें')
  })
})
