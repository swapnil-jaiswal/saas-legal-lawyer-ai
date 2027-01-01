// The preview of a page chosen black and white says when the safe rule kept the page grey, so the card can show the
// warning line. A small pale stamp (the rule's doubt) keeps its page grey; plain text is turned black and white.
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
  it('says it was kept grey when a small pale stamp breaks the plain-text rule, and draws the grey page', async () => {
    const { canvas, drawn } = standIn()
    const spy = vi.spyOn(document, 'createElement').mockReturnValue(canvas as unknown as HTMLCanvasElement)
    try {
      const stamp = (x: number, y: number): boolean => x >= 200 && x < 240 && y >= 400 && y < 440
      const plane = made(600, 900, (x, y) => (stamp(x, y) ? 232 : PAPER))
      const kept = { grey: false }
      await pagePicture(pageOf(plane), NO_EDITS, 'black_white', 'legal', kept)
      expect(kept.grey).toBe(true)
      // The picture drawn is the grey page, not only 0 and 255.
      const red = (drawn[0] ?? []).filter((_, i) => i % 4 === 0)
      expect(red.some((v) => v !== 0 && v !== 255)).toBe(true)
    } finally {
      spy.mockRestore()
    }
  })

  it('does not say it was kept grey when a plain text page is turned black and white', async () => {
    const { canvas } = standIn()
    const spy = vi.spyOn(document, 'createElement').mockReturnValue(canvas as unknown as HTMLCanvasElement)
    try {
      const isInk = (x: number, y: number): boolean => x >= 60 && x < 540 && y >= 90 && y < 810 && x % 18 < 3 && y % 54 < 14
      const plane = made(600, 900, (x, y) => (isInk(x, y) ? INK : PAPER))
      const kept = { grey: false }
      await pagePicture(pageOf(plane), NO_EDITS, 'black_white', 'legal', kept)
      expect(kept.grey).toBe(false)
    } finally {
      spy.mockRestore()
    }
  })
})
