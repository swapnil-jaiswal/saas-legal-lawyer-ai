// A page chosen black and white by hand is turned black and white for every kind of page, with no rule keeping it
// grey by itself and no kept-grey fact.
import { describe, expect, it, vi } from 'vitest'
import { NO_EDITS } from '@arzi/core/scans/contract'
import type { GreyPlane, ScanPage } from '@arzi/core/scans/contract'
import { pagePicture } from './pagePicture'

const PAPER = 245
const INK = 40
const made = (width: number, height: number, at: (x: number, y: number) => number): GreyPlane => {
  const data = new Uint8Array(width * height)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) data[y * width + x] = at(x, y)
  }
  return { width, height, data }
}
const pageOf = (plane: GreyPlane): ScanPage => ({
  id: 'a', fileName: 'invented.jpg', pageNumber: 1, pagesInFile: 1, kind: 'photo', aspect: 0.6, nativeLongSide: 900,
  hasText: false, render: async () => ({ width: plane.width, height: plane.height, data: plane.data.slice() }),
})
const standIn = () => {
  const drawn: number[][] = []
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({
      createImageData: (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
      putImageData: (image: { data: Uint8ClampedArray }) => { drawn.push(Array.from(image.data)) },
    }),
    toDataURL: (type: string) => `data:${type};stand-in`,
  }
  return { canvas, drawn }
}

describe('a page chosen black and white by hand', () => {
  it('turns a small pale stamp black and white too, with no kept-grey fact', async () => {
    const { canvas, drawn } = standIn()
    const spy = vi.spyOn(document, 'createElement').mockReturnValue(canvas as unknown as HTMLCanvasElement)
    try {
      const stamp = (x: number, y: number): boolean => x >= 70 && x < 90 && y >= 130 && y < 150
      const plane = made(200, 300, (x, y) => (stamp(x, y) ? 232 : PAPER))
      await pagePicture(pageOf(plane), NO_EDITS, 'black_white', 'legal')
      const red = (drawn[0] ?? []).filter((_, i) => i % 4 === 0)
      expect(red.every((v) => v === 0 || v === 255)).toBe(true)
    } finally {
      spy.mockRestore()
    }
  })

  it('turns plain text black and white, with no kept-grey fact', async () => {
    const { canvas, drawn } = standIn()
    const spy = vi.spyOn(document, 'createElement').mockReturnValue(canvas as unknown as HTMLCanvasElement)
    try {
      const isInk = (x: number, y: number): boolean => x >= 20 && x < 180 && y >= 30 && y < 270 && x % 18 < 3 && y % 54 < 14
      const plane = made(200, 300, (x, y) => (isInk(x, y) ? INK : PAPER))
      await pagePicture(pageOf(plane), NO_EDITS, 'black_white', 'legal')
      const red = (drawn[0] ?? []).filter((_, i) => i % 4 === 0)
      expect(red.some((v) => v === 0)).toBe(true)
      expect(red.every((v) => v === 0 || v === 255)).toBe(true)
    } finally {
      spy.mockRestore()
    }
  })
})
