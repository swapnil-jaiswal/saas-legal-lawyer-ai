// A mix of five pages keeps its count and its order in the built PDF, whatever colour each page takes.
import { deflateSync } from 'node:zlib'
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_OPTIONS, NO_EDITS } from '@arzi/core/scans/contract'
import type { ChosenPage, GreyPlane, ScanColour, ScanPage } from '@arzi/core/scans/contract'
import { buildScanPdf } from './buildScanPdf'

const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==', 'base64')
const W = 60
const H = 90
const order: string[] = []
const scanPage = (id: string, at: (x: number, y: number) => number): ScanPage => ({
  id, fileName: `invented-${id}.jpg`, pageNumber: 1, pagesInFile: 1, kind: 'photo', aspect: W / H, nativeLongSide: 900, hasText: false,
  render: vi.fn(async (): Promise<GreyPlane> => {
    order.push(id)
    const data = new Uint8Array(W * H)
    for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) data[y * W + x] = at(x, y)
    return { width: W, height: H, data }
  }),
})
const text = (ink: number) => (x: number, y: number): number => (x % 12 < 3 && y % 18 < 8 ? ink : 245)
const stamp = (x: number, y: number): number => (Math.hypot(x - W * 0.3, y - 40) <= 12 ? 230 : 245)
const quiet = { onPage: () => undefined, isCancelled: () => false }
const deps = { encodeJpeg: vi.fn(async () => new Uint8Array(JPEG)), deflate: async (bytes: Uint8Array) => new Uint8Array(deflateSync(bytes)) }

const filterOfPage = (doc: PDFDocument, index: number): string => {
  const page = doc.getPages()[index]!
  const xobjects = page.node.Resources()?.lookup(PDFName.of('XObject'), PDFRawStream) as unknown
  const dict = page.node.Resources()?.lookup(PDFName.of('XObject')) as { keys(): ReturnType<typeof PDFName.of>[]; lookup(name: ReturnType<typeof PDFName.of>): PDFRawStream } | undefined
  void xobjects
  const key = dict?.keys()[0]
  const stream = key === undefined ? undefined : dict?.lookup(key)
  return stream?.dict.get(PDFName.of('Filter'))?.toString() ?? ''
}

describe('a mix of five pages in the built PDF', () => {
  it('keeps the count and the page order, and each page keeps the colour it was given', async () => {
    order.length = 0
    const pages: ChosenPage[] = [
      { page: scanPage('p1', text(40)), edits: NO_EDITS, colour: 'grey' },
      { page: scanPage('p2', stamp), edits: NO_EDITS, colour: 'black_white' },
      { page: scanPage('p3', text(40)), edits: NO_EDITS, colour: 'grey' },
      { page: scanPage('p4', text(40)), edits: NO_EDITS, colour: 'black_white' },
      { page: scanPage('p5', stamp), edits: NO_EDITS, colour: 'grey' },
    ]
    const built = await buildScanPdf(pages, { ...DEFAULT_OPTIONS }, quiet, deps)
    if (!built.ok) throw new Error(built.reason)
    expect(built.facts.pages).toHaveLength(5)
    expect(order).toEqual(['p1', 'p2', 'p3', 'p4', 'p5'])
    const doc = await PDFDocument.load(built.bytes)
    expect(doc.getPages()).toHaveLength(5)
    // p2 holds a pale stamp, so the safe rule keeps it grey; p4 is plain text, so it goes black and white.
    expect(built.facts.pages.map((p) => p.colour)).toEqual<ScanColour[]>(['grey', 'grey', 'grey', 'black_white', 'grey'])
    expect([0, 1, 2, 3, 4].map((i) => filterOfPage(doc, i))).toEqual(['/DCTDecode', '/DCTDecode', '/DCTDecode', '/FlateDecode', '/DCTDecode'])
  })
})
