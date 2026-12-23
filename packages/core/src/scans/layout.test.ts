import { describe, expect, it } from 'vitest'
import { MAX_DRAW_PIXELS, NO_EDITS } from './contract'
import { dpiOf, drawLongSide, editedAspect, packBits, placePicture } from './layout'

describe('where a scanned page stands on the paper', () => {
  it('fills legal paper from edge to edge with a page of the same shape', () => {
    const at = placePicture(8.5 / 14, 'legal')
    expect([at.paperWidth, at.paperHeight]).toEqual([612, 1008])
    for (const [is, wanted] of [[at.x, 0], [at.y, 0], [at.width, 612], [at.height, 1008]] as const) expect(is).toBeCloseTo(wanted, 6)
  })
  it('puts an A4 page in the middle of legal paper without changing its shape', () => {
    const at = placePicture(210 / 297, 'legal')
    expect(at.width).toBe(612)
    expect(at.width / at.height).toBeCloseTo(210 / 297, 6)
    expect(at.y).toBeCloseTo((1008 - at.height) / 2, 6)
  })
  it('turns the paper on its side for a wide page', () => {
    const at = placePicture(2, 'a4')
    expect(at.paperWidth).toBeGreaterThan(at.paperHeight)
    expect(at.width).toBeLessThanOrEqual(at.paperWidth)
    expect(at.height).toBeLessThanOrEqual(at.paperHeight)
  })
  it('counts dots an inch', () => { expect(dpiOf(2550, 612)).toBe(300) })
})

describe('how large a page is drawn', () => {
  it('asks for 300 dpi on the paper', () => { expect(drawLongSide(8.5 / 14, NO_EDITS, 'legal')).toBe(4200) })
  it('asks for more when part of the page is cut away', () => {
    const crop = { top: 0.25, right: 0.25, bottom: 0.25, left: 0.25 }
    // Twice as large would pass the safe number of pixels, so the draw stops there.
    const longSide = drawLongSide(8.5 / 14, { ...NO_EDITS, crop }, 'legal')
    expect(longSide).toBeGreaterThan(4200)
    expect(longSide * longSide * (8.5 / 14)).toBeLessThanOrEqual(MAX_DRAW_PIXELS)
  })
  it('follows a quarter turn', () => {
    expect(editedAspect(2, { ...NO_EDITS, turn: 90 })).toBe(0.5)
    expect(drawLongSide(14 / 8.5, { ...NO_EDITS, turn: 90 }, 'legal')).toBe(4200)
  })
})

describe('one bit a pixel', () => {
  it('puts the first pixel in the highest bit and starts each row on a new byte', () => {
    const plane = { width: 9, height: 2, data: Uint8Array.from([255, 0, 255, 0, 0, 0, 0, 0, 255, 0, 0, 0, 0, 0, 0, 0, 255, 0]) }
    expect([...packBits(plane)]).toEqual([0b10100000, 0b10000000, 0b00000001, 0])
  })
})
