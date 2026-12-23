import { describe, expect, it } from 'vitest'
import { NO_EDITS } from './contract'
import type { GreyPlane } from './contract'
import { applyEdits, cropPlane, greyFromRgba, straightenPlane, toBlackWhite, turnPlane } from './pixels'

const plane = (width: number, data: number[]): GreyPlane => ({ width, height: data.length / width, data: Uint8Array.from(data) })
const rows = (p: GreyPlane): number[][] => Array.from({ length: p.height }, (_, y) => [...p.data.slice(y * p.width, (y + 1) * p.width)])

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
  it('keeps a solid black block, such as a seal or a thumb mark, black inside', () => {
    const p: GreyPlane = { width: 300, height: 300, data: new Uint8Array(90000).fill(230) }
    for (let y = 100; y < 200; y += 1) for (let x = 100; x < 200; x += 1) p.data[y * 300 + x] = 20
    const out = toBlackWhite(p)
    expect(out.data[150 * 300 + 150]).toBe(0)
    expect(out.data[110 * 300 + 110]).toBe(0)
    expect(out.data[50 * 300 + 50]).toBe(255)
  })
  it('works through a full legal page at 300 dpi in a few seconds', () => {
    const p: GreyPlane = { width: 2550, height: 4200, data: new Uint8Array(2550 * 4200).fill(220) }
    const start = performance.now()
    toBlackWhite(p)
    expect(performance.now() - start).toBeLessThan(5000)
  })
})
