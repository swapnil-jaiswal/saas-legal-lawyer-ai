// The annexure label and the page number of a joined page never draw on top of each other, from a tiny visible box to
// an A4 page, at every turn. The file is read back the way the tests in pdfJoin.test.ts read it, with the text boxes
// taken from the content stream. Words on the page are letters only, so a digit found there is a page number.
// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { PDFArray, PDFDocument, StandardFonts, decodePDFRawStream, degrees } from 'pdf-lib'
import type { FilingSettings, JoinPart } from '@arzi/core/pdfJoinFormat'
import { joinPdfs } from './pdfJoin'

const SETTINGS: FilingSettings = {
  kind: 'arzi-pdf-filing', version: 1, order: [], oneFile: true, onePerApplication: false, bookmarks: true, pageNumbers: true,
  numberPlace: 'bottom_centre', numberStart: 1, labelAnnexures: true, checkPaper: true, sizeLimitMb: null,
}

const LABEL = 'Annexure G-3'

const BOXES = {
  tiny: { x: 50, y: 60, width: 40, height: 14 },
  small: { x: 50, y: 60, width: 100, height: 20 },
  medium: { x: 50, y: 60, width: 180, height: 40 },
  large: { x: 50, y: 60, width: 420, height: 600 },
  a4: { x: 0, y: 0, width: 595.28, height: 841.89 },
} as const

/** A one-page annexure whose visible box is the given crop box, turned by the given angle. */
const markedPart = async (box: { x: number; y: number; width: number; height: number }, turn: 0 | 90 | 180 | 270):
  Promise<JoinPart> => {
  const doc = await PDFDocument.create()
  const page = doc.addPage([Math.max(600, box.x + box.width), Math.max(800, box.y + box.height)])
  page.setCropBox(box.x, box.y, box.width, box.height)
  if (turn !== 0) page.setRotation(degrees(turn))
  return { key: 'a1', kind: 'annexure', label: LABEL, pages: 1, bytes: await doc.save() }
}

const overlap = (a: Box, b: Box): boolean => {
  const rect = (box: Box) => {
    const xs = box.corners.map((corner) => corner.x)
    const ys = box.corners.map((corner) => corner.y)
    return { left: Math.min(...xs), right: Math.max(...xs), bottom: Math.min(...ys), top: Math.max(...ys) }
  }
  const p = rect(a)
  const q = rect(b)
  return p.left < q.right && q.left < p.right && p.bottom < q.top && q.bottom < p.top
}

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

/** Helvetica's descender, as a fraction of the font size: a `g` or a `y` reaches this far below the baseline. */
const DESCENDER_EM = 0.207

/** Every text drawn by the join, with the box its ascent and descent span in page space. */
const drawnBoxes = async (bytes: Uint8Array): Promise<Box[]> => {
  const doc = await PDFDocument.load(bytes)
  const probe = await PDFDocument.create()
  const helvetica = await probe.embedFont(StandardFonts.Helvetica)
  const boxes: Box[] = []
  // Size and text are read in stream order: each Tf sets the size of the Tm/Tj that follows it.
  const item = /\/(?:[^\s]+) ([-\d.eE]+) Tf|([-\d.eE]+) ([-\d.eE]+) ([-\d.eE]+) ([-\d.eE]+) ([-\d.eE]+) ([-\d.eE]+) Tm\s*<([0-9A-Fa-f]*)> Tj/g
  for (const page of doc.getPages()) {
    const source = pageStreamText(doc, page)
    let size = 10
    for (const match of source.matchAll(item)) {
      if (match[1] !== undefined) {
        size = Number(match[1])
        continue
      }
      const [a, b, c, d, e, f] = match.slice(2, 8).map(Number) as [number, number, number, number, number, number]
      const text = Buffer.from(match[8] ?? '', 'hex').toString('latin1')
      const width = helvetica.widthOfTextAtSize(text, size)
      const point = (tx: number, ty: number) => ({ x: a * tx + c * ty + e, y: b * tx + d * ty + f })
      const descent = DESCENDER_EM * size
      boxes.push({
        text,
        corners: [point(0, 0), point(width, 0), point(width, size), point(0, size),
          point(0, -descent), point(width, -descent)],
      })
    }
  }
  return boxes
}

const expectInside = (boxes: readonly Box[], area: { x: number; y: number; width: number; height: number }): void => {
  for (const box of boxes) {
    for (const corner of box.corners) {
      expect(corner.x, box.text).toBeGreaterThanOrEqual(area.x - 0.01)
      expect(corner.x, box.text).toBeLessThanOrEqual(area.x + area.width + 0.01)
      expect(corner.y, box.text).toBeGreaterThanOrEqual(area.y - 0.01)
      expect(corner.y, box.text).toBeLessThanOrEqual(area.y + area.height + 0.01)
    }
  }
}

const expectNoClash = (boxes: readonly Box[]): void => {
  for (let at = 0; at < boxes.length; at += 1) {
    for (let next = at + 1; next < boxes.length; next += 1) {
      expect(overlap(boxes[at]!, boxes[next]!), `${boxes[at]!.text} and ${boxes[next]!.text}`).toBe(false)
    }
  }
}

describe('joinPdfs, the label and the number never draw on top of each other', () => {
  for (const turn of [0, 90, 180, 270] as const) {
    for (const [name, box] of Object.entries(BOXES)) {
      for (const numberPlace of ['bottom_centre', 'top_centre'] as const) {
        it(`keeps ${name} at turn ${turn} with the number ${numberPlace} clear of the label`, async () => {
          const out = await joinPdfs({ parts: [await markedPart(box, turn)], settings: { ...SETTINGS, numberPlace },
            mainTitle: 'Petition, Zorvan' })
          const boxes = await drawnBoxes(out[0]!.bytes)
          expectNoClash(boxes)
          expectInside(boxes, box)
          const drawn = boxes.map((one) => one.text)
          // A mark that is not drawn is named as left off: a page is never silently missing its label or number.
          if (!drawn.includes(LABEL) || !drawn.includes('1')) {
            expect(out[0]!.warnings).toEqual([{ id: 'marks_left_off', pages: [1] }])
          } else {
            expect(out[0]!.warnings ?? []).toEqual([])
          }
        })
      }
    }
  }

  it('keeps the number and leaves the label off in a box that holds one line only', async () => {
    const out = await joinPdfs({ parts: [await markedPart({ x: 50, y: 60, width: 200, height: 14 }, 0)],
      settings: { ...SETTINGS, numberPlace: 'top_centre' }, mainTitle: 'Petition, Zorvan' })
    const boxes = await drawnBoxes(out[0]!.bytes)
    expect(boxes.map((one) => one.text)).toEqual(['1'])
    expectInside(boxes, { x: 50, y: 60, width: 200, height: 14 })
    expect(out[0]!.warnings).toEqual([{ id: 'marks_left_off', pages: [1] }])
  })

  it('draws a normal A4 page with the label at the top left and the number at the bottom centre, as before', async () => {
    const out = await joinPdfs({ parts: [await markedPart(BOXES.a4, 0)], settings: SETTINGS, mainTitle: 'Petition, Zorvan' })
    const boxes = await drawnBoxes(out[0]!.bytes)
    const label = boxes.find((one) => one.text === LABEL)!
    const number = boxes.find((one) => one.text === '1')!
    expect(label.corners[0]!.x).toBeCloseTo(30, 2)
    expect(label.corners[0]!.y).toBeCloseTo(841.89 - 30, 2)
    expect(number.corners[0]!.y).toBeCloseTo(22, 2)
    expect(out[0]!.warnings ?? []).toEqual([])
  })
})
