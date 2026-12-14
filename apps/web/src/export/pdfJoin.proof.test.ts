// S3B-FIN: the proofs the last brief asks for, each one with a PDF built here in code. No binary fixture is
// committed: pdf-lib writes what it can write, and the one file pdf-lib cannot write (a Hindi page with an embedded
// font, because embedding a font needs fontkit, which is not installed) is written byte by byte in this file.
//
// What is proved, and how:
//   a 300 page filing  - the whole join is timed and read back with pdf-lib.
//  the bookmarks       - the outline tree of the made file is walked and each title is followed to its page, and the
//                        words of that page are read back with pdfjs, so a bookmark points at a real page.
//  the Hindi text      - the made file is read back with pdfjs and still yields Devanagari.
//  turned and other paper - each printed number is placed through the viewport of its own page, then checked for
//                        being upright (no sideways digits) and in the corner that was chosen.
//  the form and the signature - the reader names them before the join, the checks warn about the pages, and the made
//                        file is proved to hold neither the form nor the signature.
//  scripts and attachments - a source file that carries both is joined, and the made file is proved to carry neither.
// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFString, StandardFonts, degrees,
} from 'pdf-lib'
import { Util, getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import type { FilingRowInput, FilingSettings, JoinPart } from '@arzi/core/pdfJoinFormat'
import { checkFiling } from '@arzi/core/pdfJoinChecks'
import { defaultFilingSettings, planFiling } from '@arzi/core/pdfJoinPlan'
import { joinPdfs } from './pdfJoin'
import { readSource } from './pdfRead'

const A4: [number, number] = [595.28, 841.89]
const LEGAL: [number, number] = [612, 1008]

const settings = (over: Partial<FilingSettings> = {}): FilingSettings => ({ ...defaultFilingSettings(), ...over })

/** One page as it is built: its own paper, its own turn and its own words. */
interface PageSpec {
  size?: [number, number]
  turn?: number
  words?: string
}

/** A part of a filing, built with pdf-lib. */
const partOf = async (key: string, kind: 'main' | 'annexure', label: string | null,
  pages: readonly PageSpec[]): Promise<JoinPart> => {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  for (const spec of pages) {
    const box = spec.size ?? A4
    const page = doc.addPage([box[0], box[1]])
    if (spec.turn !== undefined) page.setRotation(degrees(spec.turn))
    if (spec.words !== undefined) page.drawText(spec.words, { x: 50, y: 700, size: 12, font })
  }
  return { key, kind, label, pages: pages.length, bytes: await doc.save() }
}

const openTask = (bytes: Uint8Array) =>
  getDocument({ data: new Uint8Array(bytes), verbosity: 0, useSystemFonts: false, disableFontFace: true })

/** The text of every page, in order, as a court's reader extracts it. */
const textOf = async (bytes: Uint8Array): Promise<string[]> => {
  const task = openTask(bytes)
  const pdf = await task.promise
  const out: string[] = []
  for (let at = 1; at <= pdf.numPages; at += 1) {
    const page = await pdf.getPage(at)
    const content = await page.getTextContent()
    out.push(content.items.map((item) => ('str' in item ? item.str : '')).join(' ').trim())
    page.cleanup()
  }
  await task.destroy()
  return out
}

interface Mark { title: string; page: number }

/** The bookmark tree of a made file, each title with the 1-based page its destination names. */
const marksOf = async (bytes: Uint8Array): Promise<Mark[]> => {
  const doc = await PDFDocument.load(new Uint8Array(bytes))
  const pageRefs = doc.getPages().map((page) => page.ref)
  const out: Mark[] = []
  const outlines = doc.context.lookupMaybe(doc.catalog.get(PDFName.of('Outlines')), PDFDict)
  if (outlines === undefined) return out
  let node = doc.context.lookupMaybe(outlines.get(PDFName.of('First')), PDFDict)
  for (let guard = 0; node !== undefined && guard < 200; guard += 1) {
    const title = doc.context.lookupMaybe(node.get(PDFName.of('Title')), PDFString, PDFHexString)
    const dest = doc.context.lookupMaybe(node.get(PDFName.of('Dest')), PDFArray)
    const target = dest === undefined ? undefined : dest.get(0)
    out.push({
      title: title === undefined ? '' : title.decodeText(),
      page: pageRefs.findIndex((ref) => ref === target) + 1,
    })
    node = doc.context.lookupMaybe(node.get(PDFName.of('Next')), PDFDict)
  }
  return out
}

interface Spot { page: number; text: string; upright: boolean; left: number; top: number; width: number; height: number }

/**
 * Every number drawn on the made file, placed on the page as the reader sees it: the text matrix of the item is put
 * through the viewport of its own page, which is what applies the page's turn. `left` and `top` are measured from the
 * left edge and the top edge of the page as it is seen, so a corner can be checked on any page.
 */
const spotsOf = async (bytes: Uint8Array): Promise<Spot[]> => {
  const task = openTask(bytes)
  const pdf = await task.promise
  const out: Spot[] = []
  for (let at = 1; at <= pdf.numPages; at += 1) {
    const page = await pdf.getPage(at)
    const viewport = page.getViewport({ scale: 1 })
    const content = await page.getTextContent()
    for (const item of content.items) {
      if (!('str' in item) || !/^\d+$/.test(item.str)) continue
      const placed = Util.transform(viewport.transform, item.transform)
      const run = Math.hypot(placed[0], placed[1])
      out.push({
        page: at,
        text: item.str,
        // A line reads upright when its own direction, in the page as seen, is straight to the right.
        upright: run > 0 && placed[0] > 0 && Math.abs(placed[1]) / run < 0.01,
        left: placed[4],
        top: placed[5],
        width: viewport.width,
        height: viewport.height,
      })
    }
    page.cleanup()
  }
  await task.destroy()
  return out
}

describe('a 300 page filing', () => {
  it('joins it in a reasonable time and keeps all 300 pages', async () => {
    const pages: PageSpec[] = Array.from({ length: 300 }, (_, at) => ({ words: `leaf number ${at + 1} of the bundle` }))
    const main = await partOf('main', 'main', null, pages)
    const started = performance.now()
    const out = await joinPdfs({ parts: [main], settings: settings(), mainTitle: 'Petition, Zorvan' })
    const elapsed = performance.now() - started
    expect(out).toHaveLength(1)
    expect((await PDFDocument.load(out[0]!.bytes)).getPageCount()).toBe(300)
    // 300 pages of copied text and 300 drawn numbers. A second per page would be a fault, not a slow machine.
    expect(elapsed).toBeLessThan(15_000)
  }, 120_000)
})

describe('the bookmarks of a joined filing', () => {
  it('opens the page each part really starts on', async () => {
    const out = await joinPdfs({
      parts: [
        await partOf('main', 'main', null, [{ words: 'alpha one' }, { words: 'alpha two' }]),
        await partOf('a1', 'annexure', 'Annexure A-1',
          [{ words: 'bravo one' }, { words: 'bravo two' }, { words: 'bravo three' }]),
        await partOf('a2', 'annexure', 'Annexure A-2', [{ words: 'charlie one' }]),
      ],
      settings: settings(),
      mainTitle: 'Petition, Zorvan',
    })
    const marks = await marksOf(out[0]!.bytes)
    expect(marks).toEqual([
      { title: 'Petition, Zorvan', page: 1 },
      { title: 'Annexure A-1', page: 3 },
      { title: 'Annexure A-2', page: 6 },
    ])
    // The page a bookmark opens holds the first words of that part, so the destination is the right page.
    const pages = await textOf(out[0]!.bytes)
    expect(pages[marks[1]!.page - 1]).toContain('bravo one')
    expect(pages[marks[2]!.page - 1]).toContain('charlie one')
  })
})

describe('a Hindi file with an embedded font', () => {
  // A real TrueType program: pdfjs-dist ships its own standard fonts, so this file is read from the installed package
  // rather than committed. The page's own ToUnicode maps its CIDs to Devanagari, which is what a search reads.
  // The module name is built at run time on purpose: this project's types are the browser's (vite/client and
  // vitest/globals), and the app itself never reads a file from disk, so it must not gain the node types to allow it.
  const HINDI = 'नमस्ते भारत'
  const hex4 = (value: number): string => value.toString(16).toUpperCase().padStart(4, '0')
  const FONT_FILE = '../../../../node_modules/pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf'

  /** The bytes as a one-byte-per-character string, and back: how a PDF stream is written in this file. */
  const latin1 = (bytes: Uint8Array): string =>
    Array.from(bytes, (byte) => String.fromCharCode(byte)).join('')
  const bytesOf = (text: string): Uint8Array =>
    Uint8Array.from(Array.from(text, (char) => char.charCodeAt(0)))

  /** One A4 page of Hindi, written byte by byte: Type0 font, Identity-H, an embedded program and a ToUnicode map. */
  const hindiPdf = (fontProgram: Uint8Array): Uint8Array => {
    const points = Array.from(HINDI).map((char) => char.codePointAt(0) ?? 0)
    const content = `BT /F1 24 Tf 1 0 0 1 50 700 Tm <${points.map((_, at) => hex4(at + 1)).join(' ')}> Tj ET\n`
    const toUnicode = [
      '/CIDInit /ProcSet findresource begin', '12 dict begin', 'begincmap',
      '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
      '/CMapName /Adobe-Identity-UCS def', '/CMapType 2 def', '1 begincodespacerange', '<0000> <FFFF>',
      'endcodespacerange', `${points.length} beginbfchar`,
      points.map((point, at) => `<${hex4(at + 1)}> <${hex4(point)}>`).join('\n'),
      'endbfchar', 'endcmap', 'CMapName currentdict /CMap defineresource pop', 'end', 'end', '',
    ].join('\n')
    const objects = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
      `<< /Length ${content.length} >>\nstream\n${content}endstream`,
      '<< /Type /Font /Subtype /Type0 /BaseFont /EmbeddedHindi /Encoding /Identity-H /DescendantFonts [6 0 R] /ToUnicode 9 0 R >>',
      '<< /Type /Font /Subtype /CIDFontType2 /BaseFont /EmbeddedHindi /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor 7 0 R /DW 1000 /CIDToGIDMap /Identity >>',
      '<< /Type /FontDescriptor /FontName /EmbeddedHindi /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /CapHeight 700 /StemV 80 /FontFile2 8 0 R >>',
      `<< /Length ${fontProgram.length} /Length1 ${fontProgram.length} >>\nstream\n${latin1(fontProgram)}\nendstream`,
      `<< /Length ${toUnicode.length} >>\nstream\n${toUnicode}endstream`,
    ]
    let file = '%PDF-1.7\n'
    const offsets: number[] = []
    objects.forEach((body, at) => {
      offsets.push(file.length)
      file += `${at + 1} 0 obj\n${body}\nendobj\n`
    })
    const start = file.length
    file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
    for (const offset of offsets) file += `${String(offset).padStart(10, '0')} 00000 n \n`
    file += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`
    return bytesOf(file)
  }

  it('is searchable in Hindi before the join and still searchable after it', async () => {
    const fs = await import(/* @vite-ignore */ ['node', 'fs'].join(':')) as { readFileSync(path: URL): Uint8Array }
    const fontProgram = fs.readFileSync(new URL(FONT_FILE, import.meta.url))
    const source = hindiPdf(fontProgram)
    // The file really does carry a font program of its own, not a name a reader has to provide.
    expect(new TextDecoder('latin1').decode(source)).toContain('/FontFile2')
    expect(fontProgram.length).toBeGreaterThan(10_000)
    // Each CID comes back as its own item, so the space of the source reads as a run of spaces here.
    expect((await textOf(source))[0]?.replace(/\s+/g, ' ')).toBe(HINDI)

    const main: JoinPart = { key: 'main', kind: 'main', label: null, pages: 1, bytes: source }
    const out = await joinPdfs({ parts: [main], settings: settings(), mainTitle: 'Petition, Zorvan' })
    const pages = await textOf(out[0]!.bytes)
    expect(pages).toHaveLength(1)
    // The joined page carries the Hindi words and the page number drawn on it, in that order.
    expect(pages[0]?.replace(/\s+/g, ' ')).toBe(`${HINDI} 1`)
    // The font goes with the copied page, which is why the text still reads as Hindi and not as guesses.
    expect(new TextDecoder('latin1').decode(out[0]!.bytes)).toContain('/FontFile2')
  })
})

describe('the page number of every page', () => {
  it('sits upright in the right corner of a page of another size', async () => {
    const out = await joinPdfs({
      parts: [
        await partOf('main', 'main', null, [{ words: 'alpha one' }]),
        await partOf('a1', 'annexure', 'Annexure A-1', [{ size: LEGAL, words: 'bravo one' }]),
      ],
      settings: settings({ numberPlace: 'bottom_right' }),
      mainTitle: 'Petition, Zorvan',
    })
    const spots = await spotsOf(out[0]!.bytes)
    expect(spots.map((spot) => spot.text)).toEqual(['1', '2'])
    for (const spot of spots) {
      expect(spot.upright).toBe(true)
      expect(spot.left).toBeGreaterThan(spot.width * 0.6)
      expect(spot.top).toBeGreaterThan(spot.height * 0.8)
    }
    // The legal page keeps its own width, so the number is measured on the page it is printed on and not on the first.
    expect(spots[1]!.width).toBeGreaterThan(spots[0]!.width)
  })

  it('is upright on pages turned by 90, 180 and 270 degrees, in the corner that was chosen', async () => {
    const out = await joinPdfs({
      parts: [
        await partOf('main', 'main', null, [{ words: 'alpha one' }, { words: 'alpha two' }]),
        await partOf('a1', 'annexure', 'Annexure A-1', [
          { turn: 90, words: 'bravo one' },
          { turn: 180, words: 'bravo two' },
          { turn: 270, words: 'bravo three' },
        ]),
      ],
      settings: settings({ numberPlace: 'top_right' }),
      mainTitle: 'Petition, Zorvan',
    })
    const spots = await spotsOf(out[0]!.bytes)
    expect(spots).toHaveLength(5)
    expect(spots.map((spot) => spot.text)).toEqual(['1', '2', '3', '4', '5'])
    for (const spot of spots) {
      expect(spot.upright).toBe(true)
      expect(spot.left).toBeGreaterThan(spot.width * 0.6)
      expect(spot.top).toBeLessThan(spot.height * 0.2)
    }
    // The three turned pages are seen the other way round: 90 and 270 give a wide page, 180 keeps the tall one.
    expect(spots[2]!.width).toBeGreaterThan(spots[2]!.height)
    expect(spots[3]!.height).toBeGreaterThan(spots[3]!.width)
    expect(spots[4]!.width).toBeGreaterThan(spots[4]!.height)
  })
})

describe('a file that carries a form field and a signature', () => {
  /** One page with a filled text field and a signature field, as a signed and filled PDF file holds them. */
  const signedPdf = async (): Promise<Uint8Array> => {
    const doc = await PDFDocument.create()
    const page = doc.addPage(A4)
    const font = await doc.embedFont(StandardFonts.Helvetica)
    page.drawText('alpha', { x: 50, y: 700, size: 12, font })
    const form = doc.getForm()
    const field = form.createTextField('ApplicantName')
    field.setText('Zorvan')
    field.addToPage(page, { x: 50, y: 600, width: 200, height: 20 })
    // pdf-lib has no signature field, so the widget a signed file holds is written here as its own object.
    const widget = doc.context.register(doc.context.obj({
      Type: 'Annot', Subtype: 'Widget', FT: 'Sig', T: PDFString.of('ApplicantSignature'),
      Rect: [50, 500, 200, 550], F: 4, P: page.ref,
    }))
    page.node.Annots()?.push(widget)
    const acro = doc.context.lookupMaybe(doc.catalog.get(PDFName.of('AcroForm')), PDFDict)
    doc.context.lookupMaybe(acro?.get(PDFName.of('Fields')), PDFArray)?.push(widget)
    // Objects outside object streams, so the marks of the file can be read in the bytes themselves.
    return doc.save({ useObjectStreams: false })
  }

  it('is named before the join, and the made file holds neither the form nor the signature', async () => {
    const bytes = await signedPdf()
    const facts = await readSource('main', 'signed.pdf', 'application/pdf', bytes)
    expect(facts.pages).toBe(1)
    expect(facts.formFields).toBe(1)
    expect(facts.signed).toBe(true)

    // The checks name the pages before a page is copied, so the advocate reads it before the file is made.
    const rows: FilingRowInput[] = [{ key: 'main', kind: 'main', label: null, title: 'Petition, Zorvan',
      annexureId: null, pages: facts.pages, bytes: facts.bytes }]
    const report = checkFiling(planFiling(rows, [], settings()), [facts], 'laptop')
    expect(report.items.find((item) => item.id === 'form_fields_lost'))
      .toEqual({ id: 'form_fields_lost', status: 'warn', pages: [1] })
    expect(report.items.find((item) => item.id === 'signature_lost')?.status).toBe('warn')

    // And the join really does lose them, which is why the warning is not a worry without a cause: the made file has
    // no form at all, so no field is a field any more and its signature value is gone. A field's own widget can
    // travel with the page it sits on, as an annotation with no form behind it, so this is asked of the reader and of
    // the catalog rather than of a word in the bytes.
    const out = await joinPdfs({ parts: [{ key: 'main', kind: 'main', label: null, pages: 1, bytes }],
      settings: settings(), mainTitle: 'Petition, Zorvan' })
    const made = await PDFDocument.load(new Uint8Array(out[0]!.bytes))
    expect(made.catalog.get(PDFName.of('AcroForm'))).toBeUndefined()
    const readBack = await readSource('main', 'joined.pdf', 'application/pdf', out[0]!.bytes)
    expect(readBack.signed).toBe(false)
    expect(readBack.formFields).toBeUndefined()
    // The page itself is kept and its own words are still there.
    expect((await textOf(out[0]!.bytes))[0]).toContain('alpha')
  })
})

describe('a file that carries a script and an attachment', () => {
  const attackingPdf = async (): Promise<Uint8Array> => {
    const doc = await PDFDocument.create()
    const page = doc.addPage(A4)
    const font = await doc.embedFont(StandardFonts.Helvetica)
    page.drawText('alpha', { x: 50, y: 700, size: 12, font })
    // A script the reader of the file would run when it opens.
    const script = doc.context.register(doc.context.obj({ S: 'JavaScript', JS: PDFString.of('app.alert(1)') }))
    doc.catalog.set(PDFName.of('OpenAction'), script)
    // A second script, reachable through the name tree a viewer looks a script up in.
    doc.catalog.set(PDFName.of('Names'), doc.context.obj({
      JavaScript: doc.context.obj({ Names: doc.context.obj(['alert', script]) }),
    }))
    doc.attach(new TextEncoder().encode('a note of the source file'), 'note.txt', { mimeType: 'text/plain' })
    return doc.save({ useObjectStreams: false })
  }

  it('passes neither the script nor the attachment on to the made file', async () => {
    const bytes = await attackingPdf()
    const raw = new TextDecoder('latin1').decode(bytes)
    expect(raw).toContain('JavaScript')
    expect(raw).toContain('EmbeddedFiles')

    const out = await joinPdfs({ parts: [{ key: 'main', kind: 'main', label: null, pages: 1, bytes }],
      settings: settings(), mainTitle: 'Petition, Zorvan' })
    const joined = new TextDecoder('latin1').decode(out[0]!.bytes)
    for (const mark of ['JavaScript', 'EmbeddedFiles', 'Filespec', 'note.txt', 'OpenAction']) {
      expect(joined, mark).not.toContain(mark)
    }
    const made = await PDFDocument.load(new Uint8Array(out[0]!.bytes))
    expect(made.catalog.get(PDFName.of('OpenAction'))).toBeUndefined()
    expect(made.catalog.get(PDFName.of('Names'))).toBeUndefined()
    // The page is kept, its words are kept and the number is still printed on it.
    const text = (await textOf(out[0]!.bytes))[0] ?? ''
    expect(text).toContain('alpha')
    expect(text).toMatch(/(^|\s)1$/)
  })
})
