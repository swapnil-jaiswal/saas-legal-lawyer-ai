// No detection at all: every page stays grey unless the advocate chooses black and white. When chosen, black and
// white is made for every kind of page with no rule deciding on its own, and the same warning line is named in
// English and Hindi. Each row is an invented page drawn here.
import { deflateSync } from 'node:zlib'
import { PDFDict, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { scansWords } from '../i18n-areas/scans'
import { DEFAULT_OPTIONS, NO_EDITS } from './contract'
import type { BuiltScan, ChosenPage, GreyPlane, ScanColour, ScanOptions, ScanPage } from './contract'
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

// The same choice table as above, taken through the built PDF: every invented page kind stays grey by default, turns
// black and white only where the advocate chooses it, and a mix of five pages keeps its count and order.
const JPEG = Uint8Array.from(atob('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q=='), (c) => c.charCodeAt(0))
type BuilderDeps = {
  encodeJpeg?(plane: GreyPlane, quality: number): Promise<Uint8Array>
  deflate?(bytes: Uint8Array): Promise<Uint8Array>
}
type Builder = (
  pages: readonly ChosenPage[], options: ScanOptions,
  progress: { onPage(place: number): void; isCancelled(): boolean }, deps?: BuilderDeps,
) => Promise<BuiltScan>
let loaded: Promise<Builder> | undefined
const scanBuilder = (): Promise<Builder> => {
  loaded ??= import(new URL('../../../../apps/web/src/scans/buildScanPdf.ts', import.meta.url).href)
    .then((mod) => (mod as { buildScanPdf: Builder }).buildScanPdf)
  return loaded
}
const pageOf = (id: string, p: GreyPlane, order: string[]): ScanPage => ({
  id, fileName: `invented-${id}.jpg`, pageNumber: 1, pagesInFile: 1, kind: 'photo', aspect: p.width / p.height,
  nativeLongSide: Math.max(p.width, p.height), hasText: false,
  render: async () => {
    order.push(id)
    return { width: p.width, height: p.height, data: p.data.slice() }
  },
})
const filterOf = (doc: PDFDocument, index: number): string => {
  const xobjects = doc.getPages()[index]!.node.Resources()?.lookup(PDFName.of('XObject'))
  if (!(xobjects instanceof PDFDict)) return ''
  const key = xobjects.keys()[0]
  const stream = key === undefined ? undefined : xobjects.lookup(key)
  if (!(stream instanceof PDFRawStream)) return ''
  return stream.dict.get(PDFName.of('Filter'))?.toString() ?? ''
}
interface Item { id: string; plane: GreyPlane; colour?: ScanColour }
const built = async (items: readonly Item[], over: Partial<ScanOptions> = {}) => {
  const order: string[] = []
  const greyPlanes: Uint8Array[] = []
  const pages: ChosenPage[] = items.map((one) => ({
    page: pageOf(one.id, one.plane, order), edits: NO_EDITS,
    ...(one.colour === undefined ? {} : { colour: one.colour }),
  }))
  const deps: BuilderDeps = {
    encodeJpeg: async (plane) => { greyPlanes.push(plane.data.slice()); return new Uint8Array(JPEG) },
    deflate: async (bytes) => new Uint8Array(deflateSync(bytes)),
  }
  const build = await scanBuilder()
  const result = await build(pages, { ...DEFAULT_OPTIONS, ...over }, { onPage: () => undefined, isCancelled: () => false }, deps)
  if (!result.ok) throw new Error(result.reason)
  const doc = await PDFDocument.load(result.bytes)
  return { result, doc, order, greyPlanes, filters: doc.getPages().map((_, i) => filterOf(doc, i)) }
}

describe('the choice table for every kind of page in the built PDF', () => {
  it.each(kinds)('%s -> grey by default, black and white only when chosen, twice the same, back to grey the original', async (_name, p) => {
    const original = p.data.slice()
    const first = await built([{ id: 'p1', plane: p }])
    expect(first.result.facts.pages[0]!.colour).toBe('grey')
    expect(first.filters).toEqual(['/DCTDecode'])
    expect(first.greyPlanes[0]).toEqual(original)
    const chosen = await built([{ id: 'p1', plane: p, colour: 'black_white' }])
    expect(chosen.result.facts.pages[0]!.colour).toBe('black_white')
    expect(chosen.filters).toEqual(['/FlateDecode'])
    const out = toBlackWhite(p)
    expect([...out.data].every((v) => v === 0 || v === 255)).toBe(true)
    expect(flat(p)).toBe(flat(p))
    const copy: GreyPlane = { width: p.width, height: p.height, data: p.data.slice() }
    expect(flat(copy)).toBe(flat(p))
    const back = await built([{ id: 'p1', plane: p }])
    expect(back.filters).toEqual(['/DCTDecode'])
    expect(back.greyPlanes[0]).toEqual(original)
    expect(p.data).toEqual(original)
  })

  it('choose black and white for one page -> only that page is black and white, the order is kept', async () => {
    const items: Item[] = [
      { id: 'p1', plane: plain, colour: 'grey' }, { id: 'p2', plane: faint, colour: 'black_white' },
      { id: 'p3', plane: highlighter, colour: 'grey' }, { id: 'p4', plane: paleStampInside, colour: 'grey' },
      { id: 'p5', plane: shadow, colour: 'grey' },
    ]
    const one = await built(items)
    expect(one.result.facts.pages.map((page) => page.colour)).toEqual(['grey', 'black_white', 'grey', 'grey', 'grey'])
    expect(one.filters).toEqual(['/DCTDecode', '/FlateDecode', '/DCTDecode', '/DCTDecode', '/DCTDecode'])
    expect(one.order).toEqual(['p1', 'p2', 'p3', 'p4', 'p5'])
  })

  it('choose black and white for all -> every page is black and white in the same order', async () => {
    const items: Item[] = [
      { id: 'p1', plane: plain }, { id: 'p2', plane: faint }, { id: 'p3', plane: highlighter },
      { id: 'p4', plane: paleStampEdge }, { id: 'p5', plane: photo },
    ].map((one) => ({ ...one, colour: 'black_white' as const }))
    const all = await built(items)
    expect(all.doc.getPages()).toHaveLength(5)
    expect(all.result.facts.pages.map((page) => page.colour)).toEqual(['black_white', 'black_white', 'black_white', 'black_white', 'black_white'])
    expect(all.filters).toEqual(['/FlateDecode', '/FlateDecode', '/FlateDecode', '/FlateDecode', '/FlateDecode'])
    expect(all.order).toEqual(['p1', 'p2', 'p3', 'p4', 'p5'])
  })

  it('back to grey with one press -> the original grey picture is the same for every kind', async () => {
    for (const [, p] of kinds) {
      const original = p.data.slice()
      const chosen = await built([{ id: 'p1', plane: p, colour: 'black_white' }])
      expect(chosen.filters).toEqual(['/FlateDecode'])
      const back = await built([{ id: 'p1', plane: p, colour: 'grey' }])
      expect(back.filters).toEqual(['/DCTDecode'])
      expect(back.greyPlanes[0]).toEqual(original)
    }
  })

  it('reopened draft keeps the choices -> the same pages and colours give the same result', async () => {
    const items: Item[] = [
      { id: 'p1', plane: plain, colour: 'grey' }, { id: 'p2', plane: paleStampInside, colour: 'black_white' },
      { id: 'p3', plane: shadow, colour: 'grey' }, { id: 'p4', plane: photo, colour: 'black_white' },
      { id: 'p5', plane: empty, colour: 'grey' },
    ]
    const first = await built(items)
    const reopened = await built(items.map((one) => ({ ...one })))
    expect(reopened.result.facts.pages.map((page) => page.colour)).toEqual(first.result.facts.pages.map((page) => page.colour))
    expect(reopened.filters).toEqual(first.filters)
    expect(reopened.order).toEqual(first.order)
    expect(reopened.doc.getPages()).toHaveLength(5)
    const fresh = await built(items.map((one) => ({ id: one.id, plane: one.plane })))
    expect(fresh.result.facts.pages.map((page) => page.colour)).toEqual(['grey', 'grey', 'grey', 'grey', 'grey'])
    expect(fresh.filters).toEqual(['/DCTDecode', '/DCTDecode', '/DCTDecode', '/DCTDecode', '/DCTDecode'])
  })

  it('the same choice made twice -> the same PDF result', async () => {
    const items: Item[] = [
      { id: 'p1', plane: plain, colour: 'grey' }, { id: 'p2', plane: highlighter, colour: 'black_white' },
      { id: 'p3', plane: shadedFill, colour: 'grey' },
    ]
    const once = await built(items)
    const twice = await built(items)
    expect(twice.filters).toEqual(once.filters)
    expect(twice.result.facts.pages).toEqual(once.result.facts.pages)
    expect(twice.order).toEqual(once.order)
  })

  it('page order and count unchanged in the built PDF for 5 mixed pages', async () => {
    const items: Item[] = [
      { id: 'p1', plane: plain, colour: 'grey' }, { id: 'p2', plane: paleStampEdge, colour: 'black_white' },
      { id: 'p3', plane: shadedFill, colour: 'grey' }, { id: 'p4', plane: faint, colour: 'black_white' },
      { id: 'p5', plane: empty, colour: 'grey' },
    ]
    const mixed = await built(items)
    expect(mixed.doc.getPages()).toHaveLength(5)
    expect(mixed.result.facts.pages).toHaveLength(5)
    expect(mixed.order).toEqual(['p1', 'p2', 'p3', 'p4', 'p5'])
    expect(mixed.filters).toEqual(['/DCTDecode', '/FlateDecode', '/DCTDecode', '/FlateDecode', '/DCTDecode'])
    expect(mixed.result.facts.pages.map((page) => page.colour)).toEqual(['grey', 'black_white', 'grey', 'black_white', 'grey'])
  })
})
