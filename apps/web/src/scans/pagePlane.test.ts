import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_OPTIONS, NO_EDITS } from '@arzi/core/scans/contract'
import type { GreyPlane, ScanPage } from '@arzi/core/scans/contract'
import { buildScanPdf } from './buildScanPdf'

const { events } = vi.hoisted(() => ({ events: [] as string[] }))

vi.mock('@arzi/core/scans/pixels', async (original) => {
  const real = await original<typeof import('@arzi/core/scans/pixels')>()
  return {
    ...real,
    toBlackWhite: (plane: GreyPlane) => { events.push('black-white'); return real.toBlackWhite(plane) },
  }
})

import { fullPagePlane } from './pagePlane'

// A real one-pixel grey JPEG, so pdf-lib can read the header when the PDF is assembled.
const JPEG = Uint8Array.from(Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==', 'base64'))

const page = (id: string): ScanPage => ({
  id, fileName: `invented-${id}.jpg`, pageNumber: 1, pagesInFile: 1, kind: 'photo', aspect: 1, nativeLongSide: 2, hasText: false,
  render: async () => { events.push(`render-${id}`); return { width: 2, height: 2, data: new Uint8Array([10, 10, 250, 250]) } },
})

describe('one full-size page at a time', () => {
  it('finishes the first page, black and white included, before the next page is drawn', async () => {
    events.length = 0
    await Promise.all([
      fullPagePlane(page('a'), NO_EDITS, 'legal', 'black_white'),
      fullPagePlane(page('b'), NO_EDITS, 'legal', 'grey'),
    ])
    expect(events).toEqual(['render-a', 'black-white', 'render-b'])
  })
  it('holds the queue while a page’s JPEG is made, so no preview draw starts meanwhile', async () => {
    events.length = 0
    let started: () => void = () => undefined
    const begun = new Promise<void>((done) => { started = done })
    let release: () => void = () => undefined
    const held = new Promise<void>((done) => { release = done })
    const build = buildScanPdf(
      [{ page: page('a'), edits: NO_EDITS, colour: 'grey' }],
      { ...DEFAULT_OPTIONS, paper: 'legal', colour: 'grey' },
      { onPage: () => undefined, isCancelled: () => false },
      { encodeJpeg: async () => { events.push('encode-start'); started(); await held; events.push('encode-end'); return JPEG } },
    )
    await begun
    const preview = fullPagePlane(page('b'), NO_EDITS, 'legal', 'grey')
    await new Promise((done) => setTimeout(done, 10))
    expect(events).not.toContain('render-b')
    release()
    const [built] = await Promise.all([build, preview])
    expect(built.ok).toBe(true)
    expect(events).toEqual(['render-a', 'encode-start', 'encode-end', 'render-b'])
  })
})
