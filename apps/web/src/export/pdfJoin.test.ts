// Expects export { joinPdfs } from './pdfJoin' (apps/web/src/export/pdfJoin.ts). The parts are built here with
// pdf-lib, so there is no binary fixture. The joined file is read back with pdfjs, which is how a court's reader sees
// it: the pages in order, the text still text and searchable, no page turned into a picture.
// Words on the page are letters only ('alpha'), so a digit found in the page text can only be a page number.
// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { PDFArray, PDFDocument, StandardFonts, decodePDFRawStream, degrees } from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import type { FilingSettings, JoinInput, JoinPart } from '@arzi/core/pdfJoinFormat'
import { joinPdfs } from './pdfJoin'

const A4: [number, number] = [595.28, 841.89]

const SETTINGS: FilingSettings = {
  kind: 'arzi-pdf-filing', version: 1, order: [], oneFile: true, onePerApplication: false, bookmarks: true, pageNumbers: true,
  numberPlace: 'bottom_centre', numberStart: 1, labelAnnexures: true, checkPaper: true, sizeLimitMb: null,
}

const part = async (key: string, words: readonly string[], label: string | null): Promise<JoinPart> => {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  for (const word of words) {
    const page = doc.addPage(A4)
    page.drawText(word, { x: 50, y: 700, size: 12, font })
  }
  const bytes = await doc.save()
  return { key, kind: label === null ? 'main' : 'annexure', label, pages: words.length, bytes }
}

/** Every text item of every page of a PDF, page by page. */
const textOfPages = async (bytes: Uint8Array): Promise<string[]> => {
  const pdf = await getDocument({ data: new Uint8Array(bytes), useSystemFonts: false }).promise
  const out: string[] = []
  for (let at = 1; at <= pdf.numPages; at += 1) {
    const page = await pdf.getPage(at)
    const content = await page.getTextContent()
    out.push(content.items.map((item) => ('str' in item ? item.str : '')).join(' '))
  }
  return out
}

const countPages = async (bytes: Uint8Array): Promise<number> => (await PDFDocument.load(bytes)).getPageCount()

const input = async (over: Partial<JoinInput> = {}): Promise<JoinInput> => ({
  parts: [await part('main', ['alphaone', 'alphatwo', 'alphathree'], null),
    await part('a1', ['bravone', 'bravtwo'], 'Annexure A-1')],
  settings: SETTINGS,
  mainTitle: 'Petition, Zorvan',
  ...over,
})

describe('joinPdfs, one file', () => {
  it('makes one file of every page, in the order it was given, named after the draft', async () => {
    const out = await joinPdfs(await input())
    expect(out.map((file) => file.fileName)).toEqual(['petition-zorvan-filing.pdf'])
    expect(await countPages(out[0]!.bytes)).toBe(5)
  })

  it('keeps every page as text, so it stays searchable, and never turns a page into a picture', async () => {
    const out = await joinPdfs(await input())
    const pages = await textOfPages(out[0]!.bytes)
    expect(pages[0]).toContain('alphaone')
    expect(pages[3]).toContain('bravone')
    expect(pages.join(' ')).toContain('bravtwo')
  })

  it('prints one number on each page, from the number the advocate chose', async () => {
    const out = await joinPdfs(await input({ settings: { ...SETTINGS, numberStart: 7 } }))
    const pages = await textOfPages(out[0]!.bytes)
    expect(pages.map((text) => text.match(/\d+$/)![0])).toEqual(['7', '8', '9', '10', '11'])
  })

  it('prints no number at all when the numbers are turned off', async () => {
    const out = await joinPdfs(await input({ settings: { ...SETTINGS, pageNumbers: false } }))
    // A page number is drawn as one text item of plain digits, in the margin. The annexure's own label
    // 'Annexure A-1' carries a digit of its own, so a digit anywhere in the page text is not a page number: the item
    // of digits is what must be absent, on every page.
    const pages = await textOfPages(out[0]!.bytes)
    for (const page of pages) expect(page.split(' ').some((item) => /^\d+$/.test(item))).toBe(false)
    // And the label is still printed, which is where the digit on page 4 comes from.
    expect(pages[3]).toContain('Annexure A-1')
  })

  it('prints the label of an annexure on its first page only, and nothing when the label is turned off', async () => {
    const labelled = await joinPdfs(await input())
    const pages = await textOfPages(labelled[0]!.bytes)
    expect(pages[3]).toContain('Annexure A-1')
    expect(pages[4]).not.toContain('Annexure A-1')
    const plain = await joinPdfs(await input({ settings: { ...SETTINGS, labelAnnexures: false } }))
    expect((await textOfPages(plain[0]!.bytes)).join(' ')).not.toContain('Annexure A-1')
  })

  it('writes a bookmark for each part, at the page it starts on', async () => {
    const out = await joinPdfs(await input())
    const raw = new TextDecoder('latin1').decode(out[0]!.bytes)
    expect(raw).toContain('Petition, Zorvan')
    expect(raw).toContain('Annexure A-1')
    // Two bookmarks and two destinations: one per part, no more.
    expect((raw.match(/\/Title/g) ?? []).length).toBe(2)
    expect((raw.match(/\/Type\s*\/Outlines?/g) ?? []).length).toBeGreaterThan(0)
  })

  it('leaves the advocate’s own files as they were', async () => {
    const given = await input()
    const before = given.parts.map((entry) => Array.from(entry.bytes))
    await joinPdfs(given)
    expect(given.parts.map((entry) => Array.from(entry.bytes))).toEqual(before)
  })
})

/** The decoded content streams of one page. */
const pageStreamText = (doc: PDFDocument, page: import('pdf-lib').PDFPage): string => {
  const contents = page.node.Contents()
  if (contents === undefined) return ''
  const looked = doc.context.lookup(contents)
  const out: string[] = []
  const readOne = (value: import('pdf-lib').PDFObject | import('pdf-lib').PDFRef | undefined) => {
    if (value === undefined) return
    const stream = doc.context.lookup(value)
    if (stream !== null && typeof stream === 'object' && 'contents' in stream) {
      const raw = decodePDFRawStream(stream as import('pdf-lib').PDFRawStream).decode()
      out.push(new TextDecoder('latin1').decode(raw))
    }
  }
  if (looked instanceof PDFArray) {
    for (let index = 0; index < looked.size(); index += 1) readOne(looked.get(index))
  } else {
    readOne(looked)
  }
  return out.join('\n')
}

type Box = { text: string; corners: { x: number; y: number }[] }

/** Every text drawn by the join, with the box its baseline and glyph height span in page space. */
const drawnBoxes = async (bytes: Uint8Array): Promise<Box[]> => {
  const doc = await PDFDocument.load(bytes)
  const probe = await PDFDocument.create()
  const helvetica = await probe.embedFont(StandardFonts.Helvetica)
  const boxes: Box[] = []
  const pattern = /([-\d.eE]+) ([-\d.eE]+) ([-\d.eE]+) ([-\d.eE]+) ([-\d.eE]+) ([-\d.eE]+) Tm\s*<([0-9A-Fa-f]*)> Tj/g
  for (const page of doc.getPages()) {
    const source = pageStreamText(doc, page)
    for (const match of source.matchAll(pattern)) {
      const [a, b, c, d, e, f] = match.slice(1, 7).map(Number) as [number, number, number, number, number, number]
      const text = Buffer.from(match[7] ?? '', 'hex').toString('latin1')
      const size = Number((/\/(?:[^\s]+) ([-\d.eE]+) Tf/.exec(source)?.[1]) ?? 10)
      const width = helvetica.widthOfTextAtSize(text, size)
      const point = (tx: number, ty: number) => ({ x: a * tx + c * ty + e, y: b * tx + d * ty + f })
      boxes.push({
        text,
        corners: [point(0, 0), point(width, 0), point(width, size), point(0, size)],
      })
    }
  }
  return boxes
}

describe('joinPdfs, the visible part of a cropped page', () => {
  const CROP = { x: 80, y: 40, width: 320, height: 460 }

  const croppedPart = async (crop: { x: number; y: number; width: number; height: number },
    rotation: 0 | 90 | 180 | 270): Promise<JoinPart> => {
    const doc = await PDFDocument.create()
    const page = doc.addPage([600, 800])
    page.setCropBox(crop.x, crop.y, crop.width, crop.height)
    if (rotation !== 0) page.setRotation(degrees(rotation))
    const bytes = await doc.save()
    return { key: 'a1', kind: 'annexure', label: 'Annexure A-2', pages: 1, bytes }
  }

  it.each([0, 90, 180, 270] as const)('keeps the number and label inside the crop box (turn %i)', async (rotation) => {
    const out = await joinPdfs({
      parts: [await croppedPart(CROP, rotation)],
      settings: SETTINGS,
      mainTitle: 'Petition, Zorvan',
    })
    const boxes = await drawnBoxes(out[0]!.bytes)
    expect(boxes.map((box) => box.text).sort()).toEqual(['1', 'Annexure A-2'])
    for (const box of boxes) {
      for (const corner of box.corners) {
        expect(corner.x).toBeGreaterThanOrEqual(CROP.x - 0.01)
        expect(corner.x).toBeLessThanOrEqual(CROP.x + CROP.width + 0.01)
        expect(corner.y).toBeGreaterThanOrEqual(CROP.y - 0.01)
        expect(corner.y).toBeLessThanOrEqual(CROP.y + CROP.height + 0.01)
      }
    }
  })
})

describe('joinPdfs, a crop box that reaches past the page', () => {
  // MediaBox [0, 0, 600, 800]. The crop box reaches x 900 and y 1100, so a reader shows only what lies on the page:
  // [500, 700] to [600, 800], a square of 100 points, 35.3 mm. The number and the label go in that part.
  const MEDIA = { x: 0, y: 0, width: 600, height: 800 }
  const PARTLY_OUTSIDE = { x: 500, y: 700, width: 400, height: 400 }
  const ON_THE_PAGE = { x: 500, y: 700, width: 100, height: 100 }
  const WHOLLY_OUTSIDE = { x: 700, y: 900, width: 100, height: 100 }

  const partCropped = async (crop: { x: number; y: number; width: number; height: number },
    rotation: 0 | 90 | 180 | 270): Promise<JoinPart> => {
    const doc = await PDFDocument.create()
    const page = doc.addPage([MEDIA.width, MEDIA.height])
    page.setCropBox(crop.x, crop.y, crop.width, crop.height)
    if (rotation !== 0) page.setRotation(degrees(rotation))
    return { key: 'a1', kind: 'annexure', label: 'Annexure A-3', pages: 1, bytes: await doc.save() }
  }

  const expectInside = (boxes: readonly Box[], area: typeof MEDIA): void => {
    expect(boxes.map((box) => box.text).sort()).toEqual(['1', 'Annexure A-3'])
    for (const box of boxes) {
      for (const corner of box.corners) {
        expect(corner.x).toBeGreaterThanOrEqual(area.x - 0.01)
        expect(corner.x).toBeLessThanOrEqual(area.x + area.width + 0.01)
        expect(corner.y).toBeGreaterThanOrEqual(area.y - 0.01)
        expect(corner.y).toBeLessThanOrEqual(area.y + area.height + 0.01)
      }
    }
  }

  it.each([0, 90] as const)('places the label and the number in the crop box only where it lies on the page (turn %i)', async (rotation) => {
    const out = await joinPdfs({ parts: [await partCropped(PARTLY_OUTSIDE, rotation)], settings: SETTINGS,
      mainTitle: 'Petition, Zorvan' })
    expectInside(await drawnBoxes(out[0]!.bytes), ON_THE_PAGE)
  })

  it.each([0, 90] as const)('uses the whole page when the crop box lies wholly outside it (turn %i)', async (rotation) => {
    const out = await joinPdfs({ parts: [await partCropped(WHOLLY_OUTSIDE, rotation)], settings: SETTINGS,
      mainTitle: 'Petition, Zorvan' })
    expectInside(await drawnBoxes(out[0]!.bytes), MEDIA)
  })

  it('leaves a crop box that lies inside the page as it is', async () => {
    const inside = { x: 80, y: 40, width: 320, height: 460 }
    const out = await joinPdfs({ parts: [await partCropped(inside, 0)], settings: SETTINGS, mainTitle: 'Petition, Zorvan' })
    expectInside(await drawnBoxes(out[0]!.bytes), inside)
  })
})

describe('joinPdfs, the old both-off settings are still one joined PDF', () => {
  it('reads oneFile false with onePerApplication false as the single joined PDF, never one file per input', async () => {
    const out = await joinPdfs(await input({ settings: { ...SETTINGS, oneFile: false, onePerApplication: false } }))
    expect(out.map((file) => file.fileName)).toEqual(['petition-zorvan-filing.pdf'])
    expect(await countPages(out[0]!.bytes)).toBe(5)
    const pages = await textOfPages(out[0]!.bytes)
    expect(pages[3]).toContain('bravone')
  })

  it('makes nothing at all for no part, rather than an empty file', async () => {
    expect(await joinPdfs({ parts: [], settings: SETTINGS, mainTitle: 'Petition, Zorvan' })).toEqual([])
  })

  it('names a file from letters and digits only, whatever the draft is called', async () => {
    const out = await joinPdfs(await input({ mainTitle: 'Petition / 2 * "Zorvan" — copy' }))
    expect(out[0]!.fileName).toBe('petition-2-zorvan-copy-filing.pdf')
    const unnamed = await joinPdfs(await input({ mainTitle: '—' }))
    expect(unnamed[0]!.fileName).toBe('filing-filing.pdf')
  })
})
