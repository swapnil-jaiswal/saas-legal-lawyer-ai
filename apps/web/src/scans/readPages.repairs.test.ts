import { describe, expect, it, vi } from 'vitest'
import type { ScanPage } from '@arzi/core/scans/contract'
import type { ReadPagesDeps, RgbaPicture } from './contractScans'
import { openScanFile } from './readPages'
import type { ScanPageAnnotations } from './readPages'

// The operators of pdfjs (OPS in pdf.worker.mjs), with the numbers the reader gives them.
const OPS = {
  setGState: 9, save: 10, restore: 11, transform: 12, fill: 22, endPath: 28, setTextRenderingMode: 38, showText: 44, showSpacedText: 45,
  nextLineShowText: 46, nextLineSetSpacingShowText: 47, shadingFill: 62, paintFormXObjectBegin: 74, paintFormXObjectEnd: 75,
  beginGroup: 76, endGroup: 77, beginAnnotation: 80, paintImageMaskXObject: 83, paintImageMaskXObjectGroup: 84,
  paintImageXObject: 85, paintInlineImageXObject: 86, paintInlineImageXObjectGroup: 87, paintImageXObjectRepeat: 88,
  paintImageMaskXObjectRepeat: 89, paintSolidColorImageMask: 90, constructPath: 91, rawFillPath: 94,
}

type Step = [number, unknown]
type Matrix6 = [number, number, number, number, number, number]
/** A page of 612 by 1008 points, drawn with its unit square over the whole of it. */
const PAGE: Matrix6 = [612, 0, 0, 1008, 0, 0]
/** A picture of these pixels, drawn in its place as pdfjs paints it: saved, placed, painted and restored. */
const picture = (id: string, pixels: [number, number], drawn: Matrix6 = PAGE): Step[] => [
  [OPS.save, null], [OPS.transform, drawn], [OPS.paintImageXObject, [id, ...pixels]], [OPS.restore, null],
]
/** A picture with an /SMask or /Mask: pdfjs paints it between save and setGState (SMask false) and restore. */
const maskedPicture = (id: string, pixels: [number, number], drawn: Matrix6 = PAGE): Step[] => [
  [OPS.save, null], [OPS.transform, drawn], [OPS.save, null], [OPS.setGState, [[['SMask', false]]]],
  [OPS.paintImageXObject, [id, ...pixels]], [OPS.restore, null], [OPS.restore, null],
]
/** A form XObject with its matrix (or null), as pdfjs gives the start of its drawing. */
const form = (matrix: unknown, inner: Step[]): Step[] => [
  [OPS.paintFormXObjectBegin, [matrix, [0, 0, 2550, 4200]]], ...inner, [OPS.paintFormXObjectEnd, []],
]

const file = (bytes: Uint8Array, name = 'invented.bin', type = '') => ({ name, type, bytes })
const black = (width: number, height: number): RgbaPicture => {
  const rgba = new Uint8ClampedArray(width * height * 4)
  for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255
  return { width, height, rgba }
}
const PDF = Uint8Array.from(Buffer.from('%PDF-1.7 invented'))

// pdfjs is stood in for: the real one draws only in a browser and e2e/courtScans.spec.ts proves it there.
interface FakePage {
  size?: [number, number]
  steps?: Step[]
  /** The steps of the draw itself when they differ from the listing, as the real reader's ids do. */
  renderedSteps?: Step[]
  text?: string
  fails?: boolean
  /** Picture ids the reader holds as null: it could not decode them. */
  nulls?: string[]
  /** Picture ids the reader does not hold at all. */
  absent?: string[]
  /** The size of a held picture object: the larger of the picture and its mask, as the reader holds it. */
  sizes?: Record<string, [number, number]>
  /** The page's annotations, as getAnnotations gives them. */
  annots?: unknown[]
}
/** The store of one page: ids that start with g_ are in the shared store, all others in the page's own. */
const holds = (page: FakePage, shared: boolean) => {
  const dataOf = (id: string): unknown => {
    if ((page.nulls ?? []).includes(id)) return null
    const size = page.sizes?.[id]
    return size === undefined ? {} : { width: size[0], height: size[1] }
  }
  return {
    has: (id: string) => id.startsWith('g_') === shared && !(page.absent ?? []).includes(id),
    get: (id: string, callback?: (data: unknown) => void) => {
      const data = dataOf(id)
      if (typeof callback === 'function') { callback(data); return null }
      return data
    },
  }
}
const pdfDeps = (pages: FakePage[]) => {
  const canvases: { width: number; height: number; released: boolean }[] = []
  const destroy = vi.fn(async () => undefined)
  const getDocument = vi.fn((_params: Record<string, unknown>) => ({
    promise: Promise.resolve({
      numPages: pages.length,
      getPage: async (n: number) => {
        const one = pages[n - 1]!
        const [w, h] = one.size ?? [612, 1008]
        const steps = one.steps ?? []
        const listed = { fnArray: steps.map(([fn]) => fn), argsArray: steps.map(([, args]) => args) }
        return {
          getViewport: ({ scale }: { scale: number }) => ({ width: w * scale, height: h * scale, scale }),
          getTextContent: async () => ({ items: one.text === undefined ? [] : [{ str: one.text }] }),
          getAnnotations: async () => one.annots ?? [],
          getOperatorList: async () => listed,
          render: (params: { operationsFilter?: (i: number, list: { fnArray: readonly number[]; argsArray: readonly unknown[] }) => boolean } = {}) => {
            const drawn = one.renderedSteps ?? steps
            const own = { fnArray: drawn.map(([fn]) => fn), argsArray: drawn.map(([, args]) => args) }
            if (params.operationsFilter !== undefined) for (let i = 0; i < own.fnArray.length; i += 1) params.operationsFilter(i, own)
            return { promise: one.fails === true ? Promise.reject(new Error('bad page')) : Promise.resolve() }
          },
          objs: holds(one, false),
          commonObjs: holds(one, true),
          cleanup: () => true,
        }
      },
      destroy,
    }),
    destroy,
  }))
  const deps: ReadPagesDeps = {
    loadPdfjs: async () => ({ getDocument, OPS, GlobalWorkerOptions: {} }),
    newCanvas: (width, height) => {
      const made = { width, height, released: false }
      canvases.push(made)
      return { canvas: {}, context: {}, read: () => black(width, height), release: () => { made.released = true } }
    },
  }
  return { deps, canvases, destroy, getDocument }
}
const openPages = async (pages: FakePage[]) => {
  const made = pdfDeps(pages)
  const opened = await openScanFile(file(PDF, 'bundle.pdf'), 300, made.deps)
  if (!opened.ok) throw new Error(opened.reason)
  return { ...made, opened }
}
/** The nativeLongSide of a one-page file with these steps. */
const longSideOf = async (steps: Step[], size?: [number, number]) => (await openPages([{ steps, size }])).opened.pages[0]!.nativeLongSide

describe('a page is a plain scan only when nothing but its pictures is painted', () => {
  it('a scan stored in two strips counts as one scan at its own dpi', async () => {
    const steps = [...picture('top', [2550, 2100], [612, 0, 0, 504, 0, 504]), ...picture('bottom', [2550, 2100], [612, 0, 0, 504, 0, 0])]
    expect(await longSideOf(steps)).toBe(4200)
  })
  it('a 75 dpi background under a 300 dpi mask is not a scan', async () => {
    const steps = [...picture('background', [638, 1050]), ...picture('mask', [2550, 4200])]
    expect(await longSideOf(steps)).toBeNull()
  })
  it('pictures of different detail are not a scan', async () => {
    const steps = [...picture('top', [2550, 2100], [612, 0, 0, 504, 0, 504]), ...picture('bottom', [1275, 1050], [612, 0, 0, 504, 0, 0])]
    expect(await longSideOf(steps)).toBeNull()
  })
  it('pictures within ten percent of each other in dpi are one scan at their average', async () => {
    // 300 dpi and 324 dpi: the average of 312 dpi gives 4368 on the longer side.
    const steps = [...picture('top', [2550, 2100], [612, 0, 0, 504, 0, 504]), ...picture('bottom', [2754, 2268], [612, 0, 0, 504, 0, 0])]
    expect(await longSideOf(steps)).toBe(4368)
  })
  it('pictures more than ten percent apart in dpi are not a scan', async () => {
    // 300 dpi and 336 dpi.
    const steps = [...picture('top', [2550, 2100], [612, 0, 0, 504, 0, 504]), ...picture('bottom', [2856, 2352], [612, 0, 0, 504, 0, 0])]
    expect(await longSideOf(steps)).toBeNull()
  })
  it('a picture covering exactly half of the page counts', async () => {
    expect(await longSideOf(picture('half', [2550, 2100], [612, 0, 0, 504, 0, 0]))).toBe(4200)
  })
  it('a picture covering less than half of the page is not a scan', async () => {
    // 300 dpi, but 49 per cent of the page.
    expect(await longSideOf(picture('part', [2500, 2100], [600, 0, 0, 504, 0, 0]))).toBeNull()
  })
  it('typed words over a scan make it not a scan', async () => {
    expect(await longSideOf([...picture('scan', [2550, 4200]), [OPS.showText, ['Typed words']]])).toBeNull()
  })
  it.each([3, 7])('words drawn in text rendering mode %i are not seen, so the scan stays a scan', async (mode) => {
    expect(await longSideOf([[OPS.setTextRenderingMode, [mode]], [OPS.showText, ['Hidden words']], ...picture('scan', [2550, 4200])])).toBe(4200)
  })
  it('a visible text mode is back to 0 after a restore, so the words count', async () => {
    const steps: Step[] = [[OPS.save, null], [OPS.setTextRenderingMode, [3]], [OPS.restore, null], [OPS.showText, ['Words']], ...picture('scan', [2550, 4200])]
    expect(await longSideOf(steps)).toBeNull()
  })
  it('every kind of text that is shown makes it not a scan', async () => {
    for (const fn of [OPS.showSpacedText, OPS.nextLineShowText, OPS.nextLineSetSpacingShowText]) {
      expect(await longSideOf([[fn, []], ...picture('scan', [2550, 4200])])).toBeNull()
    }
  })
  it('painting a path makes it not a scan', async () => {
    expect(await longSideOf([[OPS.constructPath, [OPS.fill, []]], ...picture('scan', [2550, 4200])])).toBeNull()
  })
  it('a clip is not painted, so it leaves the scan a scan', async () => {
    expect(await longSideOf([[OPS.constructPath, [OPS.endPath, []]], ...picture('scan', [2550, 4200])])).toBe(4200)
  })
  it.each([
    ['rawFillPath', OPS.rawFillPath], ['shadingFill', OPS.shadingFill], ['paintSolidColorImageMask', OPS.paintSolidColorImageMask],
    ['beginAnnotation', OPS.beginAnnotation], ['paintImageMaskXObjectGroup', OPS.paintImageMaskXObjectGroup],
    ['paintImageMaskXObjectRepeat', OPS.paintImageMaskXObjectRepeat], ['paintInlineImageXObjectGroup', OPS.paintInlineImageXObjectGroup],
    ['paintImageXObjectRepeat', OPS.paintImageXObjectRepeat],
  ])('%s makes it not a scan', async (_name, fn) => {
    expect(await longSideOf([[fn, null], ...picture('scan', [2550, 4200])])).toBeNull()
  })
  it('a page with no picture has no number', async () => {
    expect(await longSideOf([])).toBeNull()
  })
})

describe('form XObjects and groups', () => {
  // A picture 2550 by 4200 points in form space: with the form's matrix of 0.24 it is 612 by 1008 points, a full page at 150 dpi.
  const scale = [0.24, 0, 0, 0.24, 0, 0]
  const inForm = picture('formScan', [1275, 2100], [2550, 0, 0, 4200, 0, 0])
  it("a scan inside a form is measured at the form's matrix", async () => {
    expect(await longSideOf(form(scale, inForm))).toBe(2100)
  })
  it('a matrix given as a typed array counts as a matrix', async () => {
    expect(await longSideOf(form(Float32Array.from(scale), inForm))).toBe(2100)
  })
  it('a form with no matrix draws as it stands', async () => {
    expect(await longSideOf(form(null, picture('scan', [2550, 4200])))).toBe(4200)
  })
  it("the form's matrix ends with the form", async () => {
    expect(await longSideOf([...form(scale, []), ...picture('scan', [2550, 4200])])).toBe(4200)
  })
  it("a group's matrix is applied once, with the form that follows it", async () => {
    const steps: Step[] = [[OPS.beginGroup, [{}]], ...form(scale, inForm), [OPS.endGroup, [{}]]]
    expect(await longSideOf(steps)).toBe(2100)
  })
})

describe('a picture the reader could not read', () => {
  it('makes the draw fail and gives the memory back', async () => {
    const { canvases, opened } = await openPages([{ steps: picture('img_1', [2550, 4200]), nulls: ['img_1'] }])
    await expect(opened.pages[0]!.render(100)).rejects.toThrow()
    expect(canvases[0]!.released).toBe(true)
  })
  it('makes the draw fail when the reader does not hold it at all', async () => {
    const { opened } = await openPages([{ steps: picture('img_2', [2550, 4200]), absent: ['img_2'] }])
    await expect(opened.pages[0]!.render(100)).rejects.toThrow()
  })
  it('makes the draw fail when a shared picture is one the reader could not read', async () => {
    const { opened } = await openPages([{ steps: picture('g_5', [2550, 4200]), nulls: ['g_5'] }])
    await expect(opened.pages[0]!.render(100)).rejects.toThrow()
  })
  it('finds a shared picture in the shared store, not the page store', async () => {
    const { opened } = await openPages([{ steps: picture('g_6', [2550, 4200]) }])
    const plane = await opened.pages[0]!.render(4200)
    expect([plane.width, plane.height]).toEqual([2550, 4200])
  })
  it('makes the draw fail for a mask, by the id in its data', async () => {
    const steps: Step[] = [[OPS.save, null], [OPS.transform, PAGE], [OPS.paintImageMaskXObject, [{ data: 'mask_2', width: 2550, height: 4200 }]], [OPS.restore, null]]
    const { opened } = await openPages([{ steps, nulls: ['mask_2'] }])
    await expect(opened.pages[0]!.render(100)).rejects.toThrow()
  })
  it('lets a sound page draw', async () => {
    const { opened } = await openPages([{ steps: picture('img_3', [2550, 4200]) }])
    const plane = await opened.pages[0]!.render(4200)
    expect([plane.width, plane.height]).toEqual([2550, 4200])
  })
})

describe('a picture whose mask or soft mask holds more detail', () => {
  it('takes the largest of the picture and its mask as the scan detail', async () => {
    // The paint call names the 850 x 1400 ink layer; the reader holds the 2550 x 4200 mask as the drawn object.
    const { opened } = await openPages([{ steps: maskedPicture('ink', [850, 1400]), sizes: { ink: [2550, 4200] } }])
    expect(opened.pages[0]!.nativeLongSide).toBe(4200)
  })
  it('does not call a masked page a plain scan when its sharpest layer cannot be read', async () => {
    const { opened } = await openPages([{ steps: maskedPicture('ink', [850, 1400]), nulls: ['ink'] }])
    expect(opened.pages[0]!.nativeLongSide).toBeNull()
  })
  it('draws a page with an unmeasurable mask at the size asked for, never at the base layer alone', async () => {
    // The reader holds the picture but its size is not known, so the page is not called a scan and is drawn whole.
    const { opened, canvases } = await openPages([{ steps: maskedPicture('ink', [850, 1400]) }])
    expect(opened.pages[0]!.nativeLongSide).toBeNull()
    const plane = await opened.pages[0]!.render(4200)
    expect([plane.width, plane.height]).toEqual([2550, 4200])
    expect(canvases.map((one) => [one.width, one.height])).toEqual([[2550, 4200]])
  })
})

describe('the two directions of a page', () => {
  it('a fax page keeps the dpi of its sharper direction, not their average', async () => {
    // 1728 x 1146 fax on legal points: 203 dpi across and 82 dpi down, so the page is 203 dpi, 2846 pixels long.
    expect(await longSideOf(picture('fax', [1728, 1146]))).toBe(2846)
  })
})

describe('what a page says beside its pictures', () => {
  const flagged = async (annots: unknown[]) => {
    const { opened } = await openPages([{ annots }])
    return opened.pages[0]! as ScanPage & ScanPageAnnotations
  }
  it('names a sticky note that will not be drawn', async () => {
    const page = await flagged([{ subtype: 'Text', contents: 'see here', hasAppearance: false }])
    expect(page.undrawnNote).toBe(true)
    expect(page.undrawnField).toBe(false)
    expect(page.hasText).toBe(false)
  })
  it('does not name a sticky note that has an appearance and will be drawn', async () => {
    const page = await flagged([{ subtype: 'Text', contents: 'drawn', hasAppearance: true }])
    expect(page.undrawnNote).toBe(false)
  })
  it('names a filled form field with no stored appearance', async () => {
    const page = await flagged([{ subtype: 'Widget', fieldType: 'Tx', fieldValue: 'Asha', hasAppearance: false }])
    expect(page.undrawnField).toBe(true)
    expect(page.hasText).toBe(false)
  })
  it('reports a filled text field that is drawn as typed text', async () => {
    const page = await flagged([{ subtype: 'Widget', fieldType: 'Tx', fieldValue: 'Asha', hasAppearance: true }])
    expect(page.hasText).toBe(true)
    expect(page.undrawnField).toBe(false)
  })
  it('leaves empty fields and untouched boxes alone', async () => {
    const page = await flagged([
      { subtype: 'Widget', fieldType: 'Tx', fieldValue: '   ', hasAppearance: true },
      { subtype: 'Widget', fieldType: 'Btn', fieldValue: 'Off', hasAppearance: false },
      { subtype: 'Widget', fieldType: 'Btn', fieldValue: 'Yes', hasAppearance: true },
    ])
    expect(page.hasText).toBe(false)
    expect(page.undrawnField).toBe(false)
    expect(page.undrawnNote).toBe(false)
  })
})

describe('the picture ids the draw itself uses', () => {
  it('checks the ids of the draw, not the ids of a separate listing that never arrives', async () => {
    // The reader numbers each run afresh: the listing says img_op, the draw paints img_draw, and only img_draw is held.
    const { opened } = await openPages([{ steps: picture('img_op', [2550, 4200]), renderedSteps: picture('img_draw', [2550, 4200]), absent: ['img_op'] }])
    const plane = await opened.pages[0]!.render(4200)
    expect([plane.width, plane.height]).toEqual([2550, 4200])
  })
})

describe('the reader package', () => {
  const refusedWith = async (loadPdfjs: () => Promise<unknown>) => {
    const { deps } = pdfDeps([{}])
    return openScanFile(file(PDF), 300, { ...deps, loadPdfjs })
  }
  it('that cannot be loaded is no_reader, not damaged', async () => {
    expect(await refusedWith(async () => null)).toEqual({ ok: false, reason: 'no_reader' })
  })
  it('that is not the reader is no_reader, not damaged', async () => {
    expect(await refusedWith(async () => ({ notPdfjs: true }))).toEqual({ ok: false, reason: 'no_reader' })
  })
})

describe('two draws of one file at the same moment', () => {
  it('take turns, so the clean-up after one never takes the pictures from the other, and a failed one holds up nothing', async () => {
    const { opened, canvases } = await openPages([{}, { fails: true }, {}])
    const held = () => canvases.filter((one) => !one.released).length
    let most = 0
    const watch = async (n: number, size: number) => { try { return await opened.pages[n]!.render(size) } finally { most = Math.max(most, held()) } }
    const results = await Promise.allSettled([watch(0, 480), watch(1, 480), watch(0, 2000), watch(2, 2000)])
    expect(results.map((one) => one.status)).toEqual(['fulfilled', 'rejected', 'fulfilled', 'fulfilled'])
    expect(canvases.map((one) => one.height)).toEqual([480, 480, 2000, 2000])
    expect(most).toBe(0)
  })
  it('a draw that was waiting when the file was closed is refused', async () => {
    const { opened, canvases } = await openPages([{}, {}])
    const first = opened.pages[0]!.render(480)
    const second = opened.pages[1]!.render(480)
    opened.close()
    await expect(second).rejects.toThrow('file closed')
    await first.catch(() => undefined)
    expect(canvases.length).toBeLessThanOrEqual(1)
  })
})
