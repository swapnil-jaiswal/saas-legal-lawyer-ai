// Piece q4-pdf-split: "One PDF per application". The petition with its own papers is one PDF and each application
// filed with it is a separate PDF, with its own bookmarks and every page at the paper's own size. The default
// remains one PDF. Read back with pdfjs, the way a court's reader sees the file.
// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import type { FilingSettings, JoinInput, JoinPart } from '@arzi/core/pdfJoinFormat'
import { joinPdfs } from './pdfJoin'

const A4: [number, number] = [595.28, 841.89]
const LEGAL: [number, number] = [612, 1008]

const SETTINGS: FilingSettings = {
  kind: 'arzi-pdf-filing', version: 1, order: [], oneFile: true, onePerApplication: false, bookmarks: true,
  pageNumbers: true, numberPlace: 'bottom_centre', numberStart: 1, labelAnnexures: true, checkPaper: true,
  sizeLimitMb: null,
}

const part = async (key: string, words: readonly string[], label: string | null,
  application?: string, size: [number, number] = A4): Promise<JoinPart> => {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  for (const word of words) {
    const page = doc.addPage(size)
    page.drawText(word, { x: 50, y: 700, size: 12, font })
  }
  const bytes = await doc.save()
  return { key, kind: label === null ? 'main' : 'annexure', label, pages: words.length, bytes,
    ...(application === undefined ? {} : { application }) }
}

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

const outlineOf = async (bytes: Uint8Array): Promise<[string, number][]> => {
  const pdf = await getDocument({ data: new Uint8Array(bytes), useSystemFonts: false }).promise
  const outline = (await pdf.getOutline()) ?? []
  const out: [string, number][] = []
  for (const entry of outline) {
    const dest = typeof entry.dest === 'string' ? await pdf.getDestination(entry.dest) : entry.dest
    if (!Array.isArray(dest)) throw new Error('a bookmark points nowhere')
    out.push([entry.title, (await pdf.getPageIndex(dest[0] as never)) + 1])
  }
  return out
}

const sizesOf = async (bytes: Uint8Array): Promise<[number, number][]> => {
  const pdf = await PDFDocument.load(bytes)
  return pdf.getPages().map((page) => {
    const { width, height } = page.getSize()
    return [Math.round(width), Math.round(height)]
  })
}

const filing = async (over: Partial<JoinInput> = {}, settings: Partial<FilingSettings> = {}): Promise<JoinInput> => ({
  parts: [
    await part('main', ['alphaone', 'alphatwo'], null),
    await part('a1', ['bravone'], 'Annexure A-1'),
    await part('stay-app', ['charlieone'], 'Stay Application', 'stay', LEGAL),
    await part('stay-aff', ['deltatwo', 'deltathree'], 'Affidavit', 'stay', LEGAL),
  ],
  settings: { ...SETTINGS, ...settings },
  mainTitle: 'Petition, Zorvan',
  ...over,
})

describe('joinPdfs, one PDF per application', () => {
  it('makes one PDF for the petition with its papers and one for each application filed with it', async () => {
    const out = await joinPdfs(await filing({}, { onePerApplication: true }))
    expect(out.map((file) => file.fileName)).toEqual(['petition-zorvan-1.pdf', 'petition-zorvan-2.pdf'])
    expect(await textOfPages(out[0]!.bytes)).toHaveLength(3)
    expect(await textOfPages(out[1]!.bytes)).toHaveLength(3)
    const first = (await textOfPages(out[0]!.bytes)).join(' ')
    const second = (await textOfPages(out[1]!.bytes)).join(' ')
    expect(first).toContain('alphaone')
    expect(first).toContain('bravone')
    expect(first).not.toContain('charlieone')
    expect(second).toContain('charlieone')
    expect(second).toContain('deltatwo')
    expect(second).not.toContain('alphaone')
  })

  it('keeps every page at the paper size of its own application, even when the papers differ', async () => {
    const out = await joinPdfs(await filing({}, { onePerApplication: true }))
    expect(await sizesOf(out[0]!.bytes)).toEqual([[595, 842], [595, 842], [595, 842]])
    expect(await sizesOf(out[1]!.bytes)).toEqual([[612, 1008], [612, 1008], [612, 1008]])
  })

  it('gives every application PDF its own bookmarks, pointing at the pages of that PDF', async () => {
    const out = await joinPdfs(await filing({}, { onePerApplication: true }))
    expect(await outlineOf(out[0]!.bytes)).toEqual([
      ['Petition, Zorvan', 1], ['Annexure A-1', 3],
    ])
    expect(await outlineOf(out[1]!.bytes)).toEqual([
      ['Stay Application', 1], ['Affidavit', 2],
    ])
  })

  it('numbers the pages of each application PDF from the chosen first number', async () => {
    const out = await joinPdfs(await filing({}, { onePerApplication: true, numberStart: 7 }))
    const first = await textOfPages(out[0]!.bytes)
    const second = await textOfPages(out[1]!.bytes)
    expect(first.map((text) => text.match(/\d+$/)![0])).toEqual(['7', '8', '9'])
    expect(second.map((text) => text.match(/\d+$/)![0])).toEqual(['7', '8', '9'])
  })

  it('keeps the pages as searchable text in each application PDF', async () => {
    const out = await joinPdfs(await filing({}, { onePerApplication: true }))
    expect((await textOfPages(out[0]!.bytes))[0]).toContain('alphaone')
    expect((await textOfPages(out[1]!.bytes))[2]).toContain('deltathree')
  })

  it('still makes one PDF for the whole filing by default', async () => {
    const out = await joinPdfs(await filing())
    expect(out.map((file) => file.fileName)).toEqual(['petition-zorvan-filing.pdf'])
    expect(await textOfPages(out[0]!.bytes)).toHaveLength(6)
    expect(await outlineOf(out[0]!.bytes)).toEqual([
      ['Petition, Zorvan', 1], ['Annexure A-1', 3], ['Stay Application', 4], ['Affidavit', 5],
    ])
  })

  it('puts every part in the petition application when no part names another application', async () => {
    const input = await filing({}, { onePerApplication: true })
    const parts = input.parts.map(({ application: _application, ...rest }) => rest)
    const out = await joinPdfs({ ...input, parts })
    expect(out).toHaveLength(1)
    expect(await textOfPages(out[0]!.bytes)).toHaveLength(6)
  })
})
