// S1-FIN: the import box reads a PDF with the reading stream's own reader (readDocumentFile), and the old reading of a
// .docx and a .txt is not changed by it. pdfjs is faked here, so no package is loaded; the Word file is a real archive.
// Invented names and text only.
import { describe, expect, it, vi } from 'vitest'
import { extractImportText } from '@arzi/core/importText'
import type * as E from '@arzi/core/export'
import { writeZipStore } from '../export/zip'
import { readImportText, unzipEntry } from './exportDeps'

const enc = (s: string): Uint8Array => new TextEncoder().encode(s)
const pdfBytes = enc('%PDF-1.7 fake')
const LINE = 'Zorvan Quillfeather filed the suit for recovery of rent in the year 2018.'
const line = (str: string, y: number) => ({ str, transform: [10, 0, 0, 10, 50, y], width: str.length * 5, height: 10 })

const input = (bytes: Uint8Array, name: string, mime: string): E.ImportInput =>
  ({ fileName: name, mime, bytes, pasted: null })

interface FakePage { getTextContent: () => Promise<{ items: readonly unknown[] }>; cleanup?: () => void }
function fakePdfjs(pages: readonly unknown[], fail?: string) {
  return {
    getDocument: vi.fn((_params: Record<string, unknown>) => ({
      promise: fail !== undefined ? Promise.reject(Object.assign(new Error('x'), { name: fail })) : Promise.resolve({
        numPages: pages.length,
        getPage: async (n: number): Promise<FakePage> => ({
          getTextContent: async () => ({ items: (pages[n - 1] ?? []) as readonly unknown[] }),
        }),
        destroy: async () => undefined,
      }),
    })),
  }
}
const deps = (pages: readonly unknown[], fail?: string) => ({ loadPdfjs: async () => fakePdfjs(pages, fail) })

describe('the import box reads a PDF with readDocumentFile', () => {
  it('keeps the annexure and reads the text of the pages that hold any', async () => {
    const out = await readImportText(input(pdfBytes, 'order.pdf', 'application/pdf'),
      deps([[line(LINE, 700)], []]))
    expect(out.kind).toBe('pdf')
    expect(out.messageKey).toBe('imported')
    expect(out.text).toContain(LINE)
    expect(out.paragraphCount).toBe(1)
    // The annexure rule is kept: the PDF is still listed, and the file is still never kept.
    expect(out.annexure).toEqual({ description: 'PDF attachment', scanned: false })
  })

  it('names the pages with no readable text, in page order, beside the text it read', async () => {
    const SECOND = 'Another long invented order line that passes the readable text count.'
    const out = await readImportText(input(pdfBytes, 'order.pdf', 'application/pdf'),
      deps([[line(LINE, 700)], [], [line(SECOND, 690)], []]))
    expect(out.kind).toBe('pdf')
    expect(out.messageKey).toBe('imported')
    expect(out.noTextPages).toEqual([2, 4])
    expect(out.text).toContain(LINE)
    expect(out.text).toContain(SECOND)
    expect(out.text).not.toContain('\n\n\n\n')
  })

  it('leaves the field off when every page gave text', async () => {
    const out = await readImportText(input(pdfBytes, 'order.pdf', 'application/pdf'),
      deps([[line(LINE, 700)]]))
    expect(out.messageKey).toBe('imported')
    expect('noTextPages' in out).toBe(false)
  })

  it('a scanned PDF says it gave no text, is still an annexure, and offers nothing invented', async () => {
    const out = await readImportText(input(pdfBytes, 'scan.pdf', 'application/pdf'), deps([[]]))
    expect(out).toEqual({ kind: 'pdf', text: '', paragraphCount: 0,
      annexure: { description: 'PDF attachment', scanned: true }, messageKey: 'pdf_attached_not_read' })
  })

  it('a PDF with more pages than are read is annexed and not read, and is not called a scan', async () => {
    const pages = Array.from({ length: 151 }, () => [line(LINE, 700)])
    const out = await readImportText(input(pdfBytes, 'long.pdf', 'application/pdf'), deps(pages))
    expect(out).toEqual({ kind: 'pdf', text: '', paragraphCount: 0,
      annexure: { description: 'PDF attachment', scanned: false }, messageKey: 'pdf_attached_not_read' })
  })

  it('a PDF that cannot be opened is annexed and not read, never an error and never a throw', async () => {
    for (const fail of ['PasswordException', 'InvalidPDFException', 'SomethingElse']) {
      const out = await readImportText(input(pdfBytes, 'order.pdf', 'application/pdf'), deps([], fail))
      expect(out, fail).toMatchObject({ kind: 'pdf', text: '', messageKey: 'pdf_attached_not_read',
        annexure: { scanned: true } })
    }
    // A reader that does not load at all is the same: the advocate still gets the annexure line.
    const broken = { loadPdfjs: async (): Promise<unknown> => { throw new Error('chunk missing') } }
    expect(await readImportText(input(pdfBytes, 'order.pdf', 'application/pdf'), broken))
      .toMatchObject({ messageKey: 'pdf_attached_not_read' })
  })

  it('a file that claims to be a PDF and is not is annexed and not read, as before', async () => {
    const out = await readImportText(input(enc('just words'), 'order.pdf', 'application/pdf'), deps([[]]))
    expect(out).toMatchObject({ kind: 'pdf', text: '', messageKey: 'pdf_attached_not_read' })
  })
})

describe('the reading of a .docx and a .txt does not change', () => {
  const wml = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
  const docx = writeZipStore([{ name: 'word/document.xml', data: enc(
    `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="${wml}"><w:body>`
    + '<w:p><w:r><w:t>First para.</w:t></w:r></w:p><w:p><w:r><w:t>Second para.</w:t></w:r></w:p>'
    + '</w:body></w:document>') }])

  it('a .docx gives exactly what extractImportText gives', async () => {
    const picked = input(docx, 'note.docx', '')
    expect(await readImportText(picked)).toEqual(await extractImportText(picked, { unzip: unzipEntry }))
  })

  it('a .txt gives exactly what extractImportText gives, in every encoding it knows', async () => {
    const variants: (readonly [string, Uint8Array])[] = [
      ['plain.txt', enc('Mirel Tandakar filed it.\nA second line.')],
      ['bom.txt', enc('\ufeffMirel Tandakar filed it.')],
      ['crlf.txt', enc('Mirel Tandakar filed it.\r\nA second line.\r\n')],
      ['utf16.txt', new Uint8Array([0xff, 0xfe, ...enc('Mirel Tandakar filed it.')])],
      ['blank.txt', enc('   \n\t\n')],
    ]
    for (const [name, bytes] of variants) {
      const picked = input(bytes, name, 'text/plain')
      expect(await readImportText(picked), name).toEqual(await extractImportText(picked, { unzip: unzipEntry }))
    }
  })

  it('pasted text is not touched by the PDF reader', async () => {
    const pasted: E.ImportInput = { fileName: null, mime: null, bytes: null, pasted: 'Mirel Tandakar filed it.' }
    expect(await readImportText(pasted)).toEqual(await extractImportText(pasted, { unzip: unzipEntry }))
  })
})
