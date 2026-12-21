// Hard cases for the join, written after the planner's test. These exist to be broken: each one tries to make the join
// lie (a file that is not a PDF, a part with no page, a name with nothing left in it) or to make it damage the
// advocate's own file. Nothing here is a fixture of a real case: the words are 'alpha' and 'bravo' and the labels are
// invented.
// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { PDFDict, PDFDocument, PDFName, StandardFonts, degrees } from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import type { FilingSettings, JoinPart } from '@arzi/core/pdfJoinFormat'
import { joinPdfs } from './pdfJoin'

const A4: [number, number] = [595.28, 841.89]

const settings = (over: Partial<FilingSettings> = {}): FilingSettings => ({
  kind: 'arzi-pdf-filing', version: 1, order: [], oneFile: true, onePerApplication: false, bookmarks: true, pageNumbers: true,
  numberPlace: 'bottom_centre', numberStart: 1, labelAnnexures: true, checkPaper: true, sizeLimitMb: null,
  ...over,
})

/** A part of the filing, built here with pdf-lib: one page per word, the word drawn on it. */
const part = async (key: string, words: readonly string[], label: string | null,
  over: Partial<JoinPart> = {}): Promise<JoinPart> => {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  for (const word of words) doc.addPage(A4).drawText(word, { x: 50, y: 700, size: 12, font })
  const bytes = await doc.save()
  return { key, kind: label === null ? 'main' : 'annexure', label, pages: words.length, bytes, ...over }
}

const textOfPages = async (bytes: Uint8Array): Promise<string[]> => {
  const pdf = await getDocument({ data: new Uint8Array(bytes) }).promise
  const out: string[] = []
  for (let at = 1; at <= pdf.numPages; at += 1) {
    const page = await pdf.getPage(at)
    const content = await page.getTextContent()
    out.push(content.items.map((item) => ('str' in item ? item.str : '')).join(' '))
  }
  return out
}

const latin1 = (bytes: Uint8Array): string => new TextDecoder('latin1').decode(bytes)

/** How many pictures the page's own resources hold. A copied page of text must hold none: nothing was flattened. */
const imageCount = async (bytes: Uint8Array, at: number): Promise<number> => {
  const doc = await PDFDocument.load(bytes)
  const xObjects = doc.getPage(at).node.Resources()?.lookupMaybe(PDFName.of('XObject'), PDFDict)
  if (xObjects === undefined) return 0
  return xObjects.keys().filter((key) => {
    const stream = xObjects.lookupMaybe(key, PDFDict)
    return stream?.get(PDFName.of('Subtype'))?.toString() === '/Image'
  }).length
}

/** The raw bytes, compressed the way a PNG holds them, through the platform's own deflate. */
const deflate = async (bytes: Uint8Array): Promise<Uint8Array> => {
  const stream = new Blob([new Uint8Array(bytes)]).stream().pipeThrough(new CompressionStream('deflate'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** A tiny PNG of the given pixel size, built here: no fixture, no library. */
const pngOf = async (width: number, height: number): Promise<Uint8Array> => {
  const table = new Uint32Array(256)
  for (let at = 0; at < 256; at += 1) {
    let value = at
    for (let bit = 0; bit < 8; bit += 1) value = (value & 1) === 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    table[at] = value >>> 0
  }
  const crc32 = (bytes: Uint8Array): number => {
    let value = 0xffffffff
    for (const byte of bytes) value = table[(value ^ byte) & 0xff]! ^ (value >>> 8)
    return (value ^ 0xffffffff) >>> 0
  }
  const concat = (parts: readonly Uint8Array[]): Uint8Array => {
    const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0))
    let at = 0
    for (const part of parts) {
      out.set(part, at)
      at += part.length
    }
    return out
  }
  const chunk = (type: string, body: Uint8Array): Uint8Array => {
    const head = new Uint8Array(4)
    new DataView(head.buffer).setUint32(0, body.length)
    const named = concat([new TextEncoder().encode(type), body])
    const tail = new Uint8Array(4)
    new DataView(tail.buffer).setUint32(0, crc32(named))
    return concat([head, named, tail])
  }
  const header = new Uint8Array(13)
  const view = new DataView(header.buffer)
  view.setUint32(0, width)
  view.setUint32(4, height)
  header[8] = 8 // bits a channel
  header[9] = 2 // truecolour
  const rows = new Uint8Array(height * (1 + width * 3))
  for (let row = 0; row < height; row += 1) {
    const start = row * (1 + width * 3)
    rows[start] = 0
    for (let column = 0; column < width; column += 1) {
      const at = start + 1 + column * 3
      rows[at] = 40
      rows[at + 1] = 90
      rows[at + 2] = 200
    }
  }
  return concat([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header), chunk('IDAT', await deflate(rows)), chunk('IEND', new Uint8Array(0))])
}

/** The bytes of a bookmark title written as UTF-16, which is how a Hindi label is held in the file. */
const utf16HexOf = (text: string): string => {
  let hex = 'feff'
  for (let at = 0; at < text.length; at += 1) hex += text.charCodeAt(at).toString(16).padStart(4, '0')
  return hex
}

describe('joinPdfs, refusals: a plain error and no file', () => {
  it('refuses bytes that are not a PDF at all', async () => {
    const notPdf = new TextEncoder().encode('Dear Sir, this is not a PDF at all.')
    const bad: JoinPart = { key: 'main', kind: 'main', label: null, pages: 1, bytes: notPdf }
    await expect(joinPdfs({ parts: [bad], settings: settings(), mainTitle: 'Petition' }))
      .rejects.toThrow(/neither a PDF nor a picture/)
  })

  it('refuses a PDF it cannot read, and makes no half file', async () => {
    const whole = await part('main', ['alphaone'], null)
    const torn: JoinPart = { ...whole, bytes: whole.bytes.subarray(0, 120) }
    await expect(joinPdfs({ parts: [torn], settings: settings(), mainTitle: 'Petition' }))
      .rejects.toThrow(/not a readable PDF/)
  })

  it('refuses a part that claims no page', async () => {
    const empty: JoinPart = await part('main', ['alphaone'], null, { pages: 0 })
    await expect(joinPdfs({ parts: [empty], settings: settings(), mainTitle: 'Petition' }))
      .rejects.toThrow(/no page to file/)
  })

  it('refuses a part whose page count is not the one the filing was planned with', async () => {
    const lying: JoinPart = await part('main', ['alphaone', 'alphatwo'], null, { pages: 3 })
    await expect(joinPdfs({ parts: [lying], settings: settings(), mainTitle: 'Petition' }))
      .rejects.toThrow(/does not hold the pages/)
  })

  it('refuses 200 parts, over the bound of 60, and builds no file', async () => {
    const one = await part('a', ['alphaone'], 'Annexure A')
    const many = Array.from({ length: 200 }, (_unused, at) => ({ ...one, key: `a${at}` }))
    await expect(joinPdfs({ parts: many, settings: settings({ oneFile: false }), mainTitle: 'Petition' }))
      .rejects.toThrow(/over the limit of 60 parts/)
  })

  it('refuses more pages than the feature agrees to join', async () => {
    const big = await part('main', ['alphaone'], null, { pages: 2001 })
    await expect(joinPdfs({ parts: [big], settings: settings(), mainTitle: 'Petition' }))
      .rejects.toThrow(/over the limit of 2000 pages/)
  })

  it('refuses a first page number outside the safe range', async () => {
    const one = await part('main', ['alphaone'], null)
    await expect(joinPdfs({ parts: [one], settings: settings({ numberStart: -1 }), mainTitle: 'Petition' }))
      .rejects.toThrow(/first page number/)
    await expect(joinPdfs({ parts: [one], settings: settings({ numberStart: 2.5 }), mainTitle: 'Petition' }))
      .rejects.toThrow(/first page number/)
  })

  it('gives nothing at all for no part, in either setting', async () => {
    expect(await joinPdfs({ parts: [], settings: settings(), mainTitle: 'Petition' })).toEqual([])
    expect(await joinPdfs({ parts: [], settings: settings({ oneFile: false }), mainTitle: 'Petition' })).toEqual([])
  })
})

describe('joinPdfs, names', () => {
  it('cuts a 500 character title to a 60 character stem of letters and digits', async () => {
    const long = `${'Zorvan '.repeat(70)}`
    const out = await joinPdfs({ parts: [await part('main', ['alphaone'], null)], settings: settings(),
      mainTitle: long })
    const name = out[0]!.fileName
    expect(name).toMatch(/^[a-z0-9-]+-filing\.pdf$/)
    expect(name.length - '-filing.pdf'.length).toBeLessThanOrEqual(60)
    expect(name.startsWith('zorvan-zorvan')).toBe(true)
  })

  it('numbers the joined file on from a first number that is not 1, even with old both-off settings', async () => {
    const out = await joinPdfs({ parts: [await part('main', ['alphaone', 'alphatwo'], null),
      await part('a1', ['bravone'], 'Annexure A-1')],
    settings: settings({ oneFile: false, onePerApplication: false, numberStart: 0 }), mainTitle: 'Petition' })
    expect(out.map((file) => file.fileName)).toEqual(['petition-filing.pdf'])
    const pages = await textOfPages(out[0]!.bytes)
    expect(pages[0]).toMatch(/\b0$/)
    expect(pages[2]).toMatch(/\b2$/)
  })
})

describe('joinPdfs, the hard pages', () => {
  it('joins a 300 page filing, writes it, and reads it back with pdf-lib and pdfjs', async () => {
    const long = await part('a1', Array.from({ length: 300 }, (_unused, at) => `bravo${at + 1}`), 'Annexure A-1')
    const out = await joinPdfs({ parts: [await part('main', ['alphaone'], null), long], settings: settings(),
      mainTitle: 'Petition' })
    expect(out).toHaveLength(1)
    expect((await PDFDocument.load(out[0]!.bytes)).getPageCount()).toBe(301)

    // The file as it leaves the browser: one whole PDF file, held in a Blob, then read back from those bytes only.
    // (This project's web tsconfig carries no Node types and this piece may not edit it, so the file is not written to
    // a directory here; the round trip through Blob is the same bytes a download would write.)
    const file = new Blob([new Uint8Array(out[0]!.bytes)], { type: 'application/pdf' })
    expect(file.size).toBe(out[0]!.bytes.length)
    const onDisk = new Uint8Array(await file.arrayBuffer())
    expect((await PDFDocument.load(onDisk)).getPageCount()).toBe(301)
    const pages = await textOfPages(onDisk)
    expect(pages).toHaveLength(301)
    expect(pages[0]).toMatch(/\b1$/)
    expect(pages[300]).toMatch(/\b301$/)
    expect(pages[300]).toContain('bravo300')
  })

  it('copies a page whole: its own words stay words and no picture is added', async () => {
    const source = await part('a1', ['bravone', 'bravtwo'], 'Annexure A-1')
    const out = await joinPdfs({ parts: [await part('main', ['alphaone'], null), source], settings: settings(),
      mainTitle: 'Petition' })
    const pages = await textOfPages(out[0]!.bytes)
    expect(pages[1]).toContain('bravone')
    expect(await imageCount(out[0]!.bytes, 1)).toBe(0)
    // The copied page keeps the source's own content stream, byte for byte: nothing was redrawn or flattened.
    const sourceContent = latin1(source.bytes).match(/stream\n([\s\S]*?)\nendstream/)![1]!
    expect(latin1(out[0]!.bytes)).toContain(sourceContent)
  })

  it('keeps a Hindi label as text in the bookmark, and prints no broken label on the page', async () => {
    const label = 'अनुसूची अ'
    const out = await joinPdfs({ parts: [await part('main', ['alphaone'], null),
      await part('a1', ['bravone'], label)], settings: settings(), mainTitle: 'Petition' })
    const raw = latin1(out[0]!.bytes)
    expect(raw.toLowerCase()).toContain(utf16HexOf(label))
    expect(raw).toContain('/Title')
    // The standard font cannot show Devanagari, so the page keeps the part's own words whole and gains no mojibake.
    const pages = await textOfPages(out[0]!.bytes)
    expect(pages[1]).toContain('bravone')
    expect(pages[1]).not.toContain('\ufffd')
  })

  it('makes one line of a label with a newline or a slash', async () => {
    const out = await joinPdfs({ parts: [await part('main', ['alphaone'], null),
      await part('a1', ['bravone'], ' Annexure A/1\npage  ')], settings: settings(), mainTitle: 'Petition' })
    const pages = await textOfPages(out[0]!.bytes)
    expect(pages[1]).toContain('Annexure A/1 page')
    expect(pages[1]).not.toContain('\n')
    expect(latin1(out[0]!.bytes)).toContain('(Annexure A/1 page)')
  })

  it('takes a PNG as one page at its own pixels, at 96 dots to the inch', async () => {
    const image: JoinPart = { key: 'a1', kind: 'annexure', label: 'Annexure A-2', pages: 1,
      bytes: await pngOf(200, 100) }
    const out = await joinPdfs({ parts: [await part('main', ['alphaone'], null), image], settings: settings(),
      mainTitle: 'Petition' })
    const doc = await PDFDocument.load(out[0]!.bytes)
    expect(doc.getPageCount()).toBe(2)
    const size = doc.getPage(1).getSize()
    expect(size.width).toBeCloseTo(150, 5)
    expect(size.height).toBeCloseTo(75, 5)
    // A picture has no text of its own, so the only word on its page is the number this join printed.
    expect((await textOfPages(out[0]!.bytes))[1]).toMatch(/\b2$/)
  })

  it('refuses a picture that claims more than one page', async () => {
    const image: JoinPart = { key: 'a1', kind: 'annexure', label: 'Annexure A-2', pages: 2, bytes: await pngOf(4, 2) }
    await expect(joinPdfs({ parts: [image], settings: settings(), mainTitle: 'Petition' }))
      .rejects.toThrow(/picture part is one page/)
  })

  it('leaves the caller’s own list and bytes exactly as they were', async () => {
    const main = await part('main', ['alphaone'], null)
    const annexure = await part('a1', ['bravone'], 'Annexure A-1')
    const parts = [main, annexure]
    const before = parts.map((entry) => Array.from(entry.bytes))
    await joinPdfs({ parts, settings: settings({ oneFile: false }), mainTitle: 'Petition' })
    expect(parts.map((entry) => entry.key)).toEqual(['main', 'a1'])
    expect(parts.map((entry) => Array.from(entry.bytes))).toEqual(before)
  })

  it('prints the number upright on a turned page, and keeps the page turned', async () => {
    const turned = await part('a1', ['bravone'], 'Annexure A-1')
    const doc = await PDFDocument.load(turned.bytes)
    doc.getPage(0).setRotation(degrees(90))
    const source: JoinPart = { ...turned, bytes: await doc.save() }

    const out = await joinPdfs({ parts: [await part('main', ['alphaone'], null), source], settings: settings(),
      mainTitle: 'Petition' })
    const joined = await PDFDocument.load(out[0]!.bytes)
    expect(joined.getPage(1).getRotation().angle).toBe(90)

    const pdf = await getDocument({ data: new Uint8Array(out[0]!.bytes) }).promise
    const page = await pdf.getPage(2)
    const content = await page.getTextContent()
    const number = content.items.find((item) => 'str' in item && item.str === '2')
    expect(number).toBeDefined()
    // pdfjs reports the text matrix in the page's own space, before the page's turn is applied, so a page turned
    // 90 degrees needs its number drawn turned by 90 degrees too, or the reader sees it sideways: a is then 0 and b
    // is the size. The number also sits in the margin the reader sees at the foot of the page, which on this page is
    // the right hand edge.
    const transform = (number as { transform: number[] }).transform
    expect(Math.abs(transform[0]!)).toBeLessThan(0.01)
    expect(Math.abs(transform[1]!)).toBeCloseTo(10, 1)
    expect(transform[4]!).toBeGreaterThan(550)
  })
})
