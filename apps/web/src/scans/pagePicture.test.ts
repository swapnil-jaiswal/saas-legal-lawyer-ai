import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NO_EDITS } from '@arzi/core/scans/contract'
import type { GreyPlane, ScanPage } from '@arzi/core/scans/contract'
import { applyEdits, toBlackWhite } from '@arzi/core/scans/pixels'
import { pagePicture } from './pagePicture'

// Stand-ins for the pixel sums: the edit adds 100 to each grey, and black and white cuts at 128, so their order shows.
vi.mock('@arzi/core/scans/pixels', () => ({
  applyEdits: vi.fn((plane: GreyPlane) => ({ ...plane, data: plane.data.map((v) => Math.min(255, v + 100)) })),
  toBlackWhite: vi.fn((plane: GreyPlane) => ({ ...plane, data: plane.data.map((v) => (v < 128 ? 0 : 255)) })),
}))

const plane: GreyPlane = { width: 2, height: 2, data: new Uint8Array([10, 100, 200, 250]) }
const page = (): ScanPage => ({
  id: 'a', fileName: 'invented.jpg', pageNumber: 1, pagesInFile: 1, kind: 'photo', aspect: 1, nativeLongSide: 2, hasText: false,
  render: vi.fn(async () => plane),
})

/** A stand-in for the canvas the picture is drawn on: what was put on it, and its size when it was. */
const standIn = () => {
  const drawn: { width: number; height: number; bytes: number[] }[] = []
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({
      createImageData: (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
      putImageData: (image: { data: Uint8ClampedArray }) => { drawn.push({ width: canvas.width, height: canvas.height, bytes: Array.from(image.data) }) },
    }),
    toDataURL: (type: string) => `data:${type};stand-in`,
  }
  return { canvas, drawn }
}

describe('the picture of a page', () => {
  beforeEach(() => {
    vi.mocked(applyEdits).mockClear()
    vi.mocked(toBlackWhite).mockClear()
  })
  it('draws the page at 480 pixels, edits first and then black and white, and frees the canvas', async () => {
    const { canvas, drawn } = standIn()
    const spy = vi.spyOn(document, 'createElement').mockReturnValue(canvas as unknown as HTMLCanvasElement)
    try {
      const target = page()
      const address = await pagePicture(target, { ...NO_EDITS, turn: 90 }, 'black_white')
      expect(target.render).toHaveBeenCalledExactlyOnceWith(480)
      expect(applyEdits).toHaveBeenCalledWith(plane, { ...NO_EDITS, turn: 90 })
      expect(vi.mocked(applyEdits).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(toBlackWhite).mock.invocationCallOrder[0]!)
      // Edited: 110, 200, 255, 255. Then cut at 128: 0, 255, 255, 255.
      expect(drawn).toEqual([{ width: 2, height: 2, bytes: [0, 0, 0, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255] }])
      expect(address).toBe('data:image/png;stand-in')
      expect(canvas.width).toBe(0)
      expect(canvas.height).toBe(0)
    } finally {
      spy.mockRestore()
    }
  })
  it('keeps the grey of a grey page, with the edits applied and no cut', async () => {
    const { canvas, drawn } = standIn()
    const spy = vi.spyOn(document, 'createElement').mockReturnValue(canvas as unknown as HTMLCanvasElement)
    try {
      const target = page()
      await pagePicture(target, NO_EDITS, 'grey')
      expect(toBlackWhite).not.toHaveBeenCalled()
      expect(drawn[0]!.bytes.filter((_, i) => i % 4 === 0)).toEqual([110, 200, 255, 255])
    } finally {
      spy.mockRestore()
    }
  })
})
