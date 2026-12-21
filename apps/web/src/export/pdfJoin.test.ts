// Expects export { joinPdfs } from './pdfJoin' (apps/web/src/export/pdfJoin.ts). The parts are built here with
// pdf-lib, so there is no binary fixture. The joined file is read back with pdfjs, which is how a court's reader sees
// it: the pages in order, the text still text and searchable, no page turned into a picture.
// Words on the page are letters only ('alpha'), so a digit found in the page text can only be a page number.
// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { PDFDocument, StandardFonts } from 'pdf-lib'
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

describe('joinPdfs, a file for each part', () => {
  it('makes one file per part, numbered on from where the joined file would have put it', async () => {
    const out = await joinPdfs(await input({ settings: { ...SETTINGS, oneFile: false } }))
    expect(out.map((file) => file.fileName)).toEqual(['petition-zorvan-1.pdf', 'petition-zorvan-2.pdf'])
    expect(await countPages(out[0]!.bytes)).toBe(3)
    expect(await countPages(out[1]!.bytes)).toBe(2)
    const second = await textOfPages(out[1]!.bytes)
    expect(second[0]!.match(/\d+$/)![0]).toBe('4')
    expect(second[1]!.match(/\d+$/)![0]).toBe('5')
  })

  it('gives every part its own bookmark when the parts are separate files', async () => {
    const out = await joinPdfs(await input({ settings: { ...SETTINGS, oneFile: false } }))
    const second = new TextDecoder('latin1').decode(out[1]!.bytes)
    expect(second).toContain('Annexure A-1')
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
