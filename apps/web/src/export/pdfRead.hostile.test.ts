// The hard cases of piece S3B-3 (web reader), beside the planner's own test. Nothing here needs a binary fixture: a
// PNG and a JPEG are written byte by byte in this file, so both are original and no image of anyone's is committed.
// What each case proves is that a fact is measured and never guessed: a picture is one page with no text layer, a
// page of white space holds no searchable text, a signature is found in a form field and as a bare /Sig object, and
// a cold read of 200 pages stays a fact of the file and not of the machine.
// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { PDFArray, PDFDict, PDFDocument, PDFName, StandardFonts, degrees } from 'pdf-lib'
import { readSource } from './pdfRead'

const near = (value: number, target: number) => Math.abs(value - target) < 1

// ---------------------------------------------------------------------------------------------------------------
// A picture, made here rather than taken from anywhere.
const crcTable = ((): Int32Array => {
  const table = new Int32Array(256)
  for (let entry = 0; entry < 256; entry += 1) {
    let value = entry
    for (let bit = 0; bit < 8; bit += 1) value = (value & 1) === 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    table[entry] = value
  }
  return table
})()

const crc32 = (bytes: Uint8Array): number => {
  let value = -1
  for (const byte of bytes) value = crcTable[(value ^ byte) & 0xff]! ^ (value >>> 8)
  return (value ^ -1) >>> 0
}

/** A zlib stream of stored blocks: the PNG needs one, and this keeps the test free of any package it does not have. */
const zlibStore = (raw: Uint8Array): Uint8Array => {
  const blocks: number[] = [0x78, 0x01]
  let at = 0
  do {
    const size = Math.min(0xffff, raw.length - at)
    const last = at + size >= raw.length ? 1 : 0
    blocks.push(last, size & 0xff, size >> 8, ~size & 0xff, (~size >> 8) & 0xff)
    for (let index = 0; index < size; index += 1) blocks.push(raw[at + index]!)
    at += size
  } while (at < raw.length)
  let first = 1
  let second = 0
  for (const byte of raw) {
    first = (first + byte) % 65521
    second = (second + first) % 65521
  }
  const sum = ((second << 16) | first) >>> 0
  blocks.push((sum >>> 24) & 0xff, (sum >>> 16) & 0xff, (sum >>> 8) & 0xff, sum & 0xff)
  return new Uint8Array(blocks)
}

const pngChunk = (type: string, data: Uint8Array): Uint8Array => {
  const head = new Uint8Array(4)
  new DataView(head.buffer).setUint32(0, data.length)
  const body = new Uint8Array(type.length + data.length)
  for (let index = 0; index < type.length; index += 1) body[index] = type.charCodeAt(index)
  body.set(data, type.length)
  const tail = new Uint8Array(4)
  new DataView(tail.buffer).setUint32(0, crc32(body))
  const out = new Uint8Array(4 + body.length + 4)
  out.set(head, 0)
  out.set(body, 4)
  out.set(tail, 4 + body.length)
  return out
}

/** A white PNG of the given pixels, with the filter byte of every row and the CRCs the format asks for. */
const buildPng = (width: number, height: number): Uint8Array => {
  const row = width * 3 + 1
  const raw = new Uint8Array(row * height)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) raw.fill(255, y * row + 1 + x * 3, y * row + 4 + x * 3)
  }
  const header = new Uint8Array(13)
  const view = new DataView(header.buffer)
  view.setUint32(0, width)
  view.setUint32(4, height)
  header[8] = 8 // bits per channel
  header[9] = 2 // truecolour
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', zlibStore(raw)),
    pngChunk('IEND', new Uint8Array(0)),
  ]
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

/**
 * A baseline JPEG of one 8 by 8 block, written here: one quantisation table, one component, a DC table and an AC
 * table of a single code each, and the two codes a flat block needs (DC category 0, then end of block).
 */
const buildJpeg = (): Uint8Array => {
  const segment = (marker: number, data: readonly number[]): number[] => [0xff, marker, (data.length + 2) >> 8,
    (data.length + 2) & 0xff, ...data]
  const counts = (one: boolean): number[] => Array.from({ length: 16 }, (_, index) => (index === 0 && one ? 1 : 0))
  const jfif = [0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]
  const quantisation = [0, 0, ...Array.from({ length: 64 }, () => 16)]
  const frame = [8, 0, 8, 0, 8, 1, 1, 0x11, 0] // 8 bits, 8 x 8, one component, 1x1 sampling
  const dc = [0x00, ...counts(true), 0x00] // DC table 0: one code, symbol 0 (difference zero)
  const ac = [0x10, ...counts(true), 0x00] // AC table 0: one code, symbol 0 (end of block)
  const scan = [1, 1, 0, 0, 0x3f, 0x00] // one component, tables 0/0, spectral range 0..63
  const bytes = [0xff, 0xd8, ...segment(0xe0, jfif), ...segment(0xdb, quantisation), ...segment(0xc0, frame),
    ...segment(0xc4, dc), ...segment(0xc4, ac), ...segment(0xda, scan), 0x3f, 0xff, 0xd9]
  return new Uint8Array(bytes)
}

// ---------------------------------------------------------------------------------------------------------------
describe('readSource, a picture', () => {
  it('reads a PNG made here as one page with no text layer and no paper', async () => {
    const png = buildPng(4, 4)
    const facts = await readSource('a1', 'chart.png', 'image/png', png)
    expect(facts.kind).toBe('image')
    expect(facts.pages).toBe(1)
    expect(facts.bytes).toBe(png.length)
    expect(facts.textPages).toEqual([])
    // The question was asked, and the answer is that a picture has no text: this is a fact, not a failure.
    expect(facts.textChecked).toBe(true)
    // A picture's paper is decided when it is placed, so none is claimed.
    expect(facts.pageSizes).toEqual([])
    expect(facts.rotated).toEqual([])
    expect(facts.damaged).toBe(false)
    expect(facts.encrypted).toBe(false)
    expect(facts.signed).toBe(false)
  })

  it('reads a JPEG made here as one page with no text layer', async () => {
    const jpeg = buildJpeg()
    const facts = await readSource('a1', 'scan.jpg', 'image/jpeg', jpeg)
    expect(facts.kind).toBe('image')
    expect(facts.pages).toBe(1)
    expect(facts.textChecked).toBe(true)
    expect(facts.textPages).toEqual([])
    expect(facts.damaged).toBe(false)
  })

  it('reports a PNG sent as a JPEG as damaged, because it is not the file it claims to be', async () => {
    const facts = await readSource('a1', 'chart.png', 'image/jpeg', buildPng(2, 2))
    expect(facts.damaged).toBe(true)
    expect(facts.pages).toBe(0)
  })

  it('reports a picture with its own bytes cut short as damaged', async () => {
    const png = buildPng(8, 8)
    const facts = await readSource('a1', 'chart.png', 'image/png', png.slice(0, 40))
    expect(facts.damaged).toBe(true)
    expect(facts.pages).toBe(0)
  })

  it('reads a PNG or a JPEG whose type the browser did not report, by its own bytes', async () => {
    // A phone or a file manager may report no type or a generic one for a picture the panel accepted by its name.
    for (const type of ['', 'application/octet-stream']) {
      const png = buildPng(4, 4)
      const fromPng = await readSource('a1', 'chart.png', type, png)
      expect({ type, kind: fromPng.kind, pages: fromPng.pages, damaged: fromPng.damaged, checked: fromPng.textChecked })
        .toEqual({ type, kind: 'image', pages: 1, damaged: false, checked: true })
      const jpeg = buildJpeg()
      const fromJpeg = await readSource('a1', 'scan.jpg', type, jpeg)
      expect({ type, kind: fromJpeg.kind, pages: fromJpeg.pages, damaged: fromJpeg.damaged })
        .toEqual({ type, kind: 'image', pages: 1, damaged: false })
    }
  })
})

// ---------------------------------------------------------------------------------------------------------------
describe('readSource, a file that holds no page at all', () => {
  it('reports 0 pages, no paper and no text, and calls it neither damaged nor encrypted', async () => {
    // A PDF with an empty page tree, written here with its own cross reference table: pdf-lib's own writer cannot
    // make one, and a portal can hand the advocate such a file.
    const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [] /Count 0 >>']
    let body = '%PDF-1.7\n'
    const offsets: number[] = []
    for (const [index, object] of objects.entries()) {
      offsets.push(new TextEncoder().encode(body).length)
      body += `${index + 1} 0 obj\n${object}\nendobj\n`
    }
    const xrefAt = new TextEncoder().encode(body).length
    body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
    for (const offset of offsets) body += `${String(offset).padStart(10, '0')} 00000 n \n`
    body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`

    const facts = await readSource('a1', 'no-pages.pdf', 'application/pdf', new TextEncoder().encode(body))
    expect(facts.pages).toBe(0)
    expect(facts.damaged).toBe(false)
    expect(facts.encrypted).toBe(false)
    expect(facts.pageSizes).toEqual([])
    expect(facts.textPages).toEqual([])
    // The text question was asked and answered: there is no page that could hold text.
    expect(facts.textChecked).toBe(true)
  })
})

// ---------------------------------------------------------------------------------------------------------------
describe('readSource, paper and turned pages', () => {
  it('reports a turned legal page as it will be seen: 356 by 216 millimetres', async () => {
    const doc = await PDFDocument.create()
    const font = await doc.embedFont(StandardFonts.Helvetica)
    const flat = doc.addPage([612, 1008])                       // legal, 216 x 356 mm as stored
    flat.drawText('alpha', { x: 50, y: 700, size: 12, font })
    const turned = doc.addPage([612, 1008])
    turned.setRotation(degrees(90))
    const facts = await readSource('main', 'matter.pdf', 'application/pdf', await doc.save())
    // The brief's fact: 612 x 1008 points turned a quarter is 1008 x 612 points, which is 355.6 x 215.9 mm.
    expect(near(facts.pageSizes[0]!.widthMm, 216)).toBe(true)
    expect(near(facts.pageSizes[0]!.heightMm, 356)).toBe(true)
    expect(near(facts.pageSizes[1]!.widthMm, 356)).toBe(true)
    expect(near(facts.pageSizes[1]!.heightMm, 216)).toBe(true)
    expect(facts.rotated).toEqual([2])
  })

  it('does not call a full turn a turned page, and reports the paper as it stands', async () => {
    const doc = await PDFDocument.create()
    doc.addPage([612, 1008]).setRotation(degrees(360))
    const facts = await readSource('a1', 'annex.pdf', 'application/pdf', await doc.save())
    expect(facts.rotated).toEqual([])
    expect(near(facts.pageSizes[0]!.widthMm, 216)).toBe(true)
    expect(near(facts.pageSizes[0]!.heightMm, 356)).toBe(true)
  })
})

// ---------------------------------------------------------------------------------------------------------------
describe('readSource, text that is not there', () => {
  it('names no page for an empty page and for a page of white space only', async () => {
    const doc = await PDFDocument.create()
    const font = await doc.embedFont(StandardFonts.Helvetica)
    doc.addPage([595.28, 841.89])                                // nothing drawn at all
    doc.addPage([595.28, 841.89]).drawText('   ', { x: 50, y: 700, size: 12, font }) // spaces only
    const facts = await readSource('a1', 'annex.pdf', 'application/pdf', await doc.save())
    expect(facts.pages).toBe(2)
    expect(facts.textChecked).toBe(true)
    expect(facts.textPages).toEqual([])
  })
})

// ---------------------------------------------------------------------------------------------------------------
describe('readSource, a signature', () => {
  it('finds a form field whose FT is Sig', async () => {
    const doc = await PDFDocument.create()
    doc.addPage([595.28, 841.89])
    const field = PDFDict.withContext(doc.context)
    field.set(PDFName.of('FT'), PDFName.of('Sig'))
    field.set(PDFName.of('T'), PDFName.of('Signature1'))
    const fields = doc.context.obj([doc.context.register(field)])
    const form = doc.context.obj({})
    form.set(PDFName.of('Fields'), fields)
    doc.catalog.set(PDFName.of('AcroForm'), doc.context.register(form))
    const facts = await readSource('a1', 'signed.pdf', 'application/pdf', await doc.save())
    expect(facts.signed).toBe(true)
    expect(facts.damaged).toBe(false)
  })

  it('finds a bare object of Type Sig and calls a plain file unsigned', async () => {
    const signedDoc = await PDFDocument.create()
    signedDoc.addPage([595.28, 841.89])
    const sig = PDFDict.withContext(signedDoc.context)
    sig.set(PDFName.of('Type'), PDFName.of('Sig'))
    signedDoc.context.register(sig)
    const signed = await readSource('a1', 'signed.pdf', 'application/pdf', await signedDoc.save())
    expect(signed.signed).toBe(true)

    const plainDoc = await PDFDocument.create()
    plainDoc.addPage([595.28, 841.89])
    const plain = await readSource('a2', 'plain.pdf', 'application/pdf', await plainDoc.save())
    expect(plain.signed).toBe(false)
  })

  it('never reports the fields of one file as a signature of another', async () => {
    const doc = await PDFDocument.create()
    doc.addPage([595.28, 841.89])
    const form = doc.context.obj({})
    const field = doc.context.obj({ FT: 'Tx', T: 'Party' })
    form.set(PDFName.of('Fields'), PDFArray.withContext(doc.context))
    const fields = form.get(PDFName.of('Fields'))
    if (fields instanceof PDFArray) fields.push(doc.context.register(field))
    doc.catalog.set(PDFName.of('AcroForm'), doc.context.register(form))
    const facts = await readSource('a1', 'form.pdf', 'application/pdf', await doc.save())
    expect(facts.signed).toBe(false)
  })
})

// ---------------------------------------------------------------------------------------------------------------
describe('readSource, a long file and a cold buffer', () => {
  it('counts 200 pages and the text of each one', async () => {
    const doc = await PDFDocument.create()
    const font = await doc.embedFont(StandardFonts.Helvetica)
    for (let page = 0; page < 200; page += 1) {
      const added = doc.addPage([595.28, 841.89])
      if (page % 2 === 0) added.drawText(`page ${page}`, { x: 50, y: 700, size: 12, font })
    }
    const bytes = await doc.save()
    const facts = await readSource('main', 'big.pdf', 'application/pdf', bytes)
    expect(facts.pages).toBe(200)
    expect(facts.pageSizes).toHaveLength(200)
    expect(facts.textPages).toHaveLength(100)
    expect(facts.textPages[0]).toBe(1)
    expect(facts.textPages.at(-1)).toBe(199)
    expect(facts.damaged).toBe(false)
  })

  it('leaves the caller’s bytes whole, so the file can still be joined after it is read', async () => {
    const doc = await PDFDocument.create()
    const font = await doc.embedFont(StandardFonts.Helvetica)
    doc.addPage([595.28, 841.89]).drawText('alpha', { x: 50, y: 700, size: 12, font })
    const bytes = await doc.save()
    const before = bytes.slice()
    await readSource('main', 'matter.pdf', 'application/pdf', bytes)
    expect(bytes.length).toBe(before.length)
    expect(Array.from(bytes)).toEqual(Array.from(before))
  })

  it('reads a file whose name holds a newline, and keeps none of that name', async () => {
    const doc = await PDFDocument.create()
    doc.addPage([595.28, 841.89])
    const facts = await readSource('a1', 'client\nname.pdf', 'application/pdf', await doc.save())
    expect(facts.damaged).toBe(false)
    expect(JSON.stringify(facts)).not.toContain('client')
    expect(JSON.stringify(facts)).not.toContain('\\n')
  })
})
