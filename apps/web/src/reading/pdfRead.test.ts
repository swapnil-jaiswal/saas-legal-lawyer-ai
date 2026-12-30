// S1-1 PDF: must turn green. pdfjs is faked through deps.loadPdfjs; the real module is never loaded in unit tests.
import { describe, expect, it, vi } from 'vitest'
import { readDocumentFile } from './pdfRead'

const limits = { maxPages: 3, maxBytes: 1000 }
const pdfBytes = new TextEncoder().encode('%PDF-1.7 fake')
const line = (str: string, y: number) => ({ str, transform: [10, 0, 0, 10, 50, y], width: str.length * 5, height: 10 })
const LONG = 'The respondent filed the written statement and denied every averment of the plaint in full.'

function fakePdfjs(pages: { str: string; y: number }[][], o: { fail?: string; numPages?: number } = {}) {
  const getDocument = vi.fn((_args: Record<string, unknown>) => ({
    promise: o.fail !== undefined ? Promise.reject(Object.assign(new Error('x'), { name: o.fail })) : Promise.resolve({
      numPages: o.numPages ?? pages.length,
      getPage: vi.fn(async (n: number) => ({ getTextContent: async () => ({ items: (pages[n - 1] ?? []).map((i) => line(i.str, i.y)) }) })),
      getAttachments: vi.fn(), destroy: vi.fn(async () => undefined),
    }),
  }))
  return { getDocument, GlobalWorkerOptions: { workerSrc: '' } }
}
const file = (bytes = pdfBytes, name = 'order.pdf', type = 'application/pdf') => ({ name, type, bytes })

describe('readDocumentFile for a PDF', () => {
  it('gives each page its number, text in reading order and status', async () => {
    const pdfjs = fakePdfjs([[{ str: 'second', y: 680 }, { str: LONG, y: 700 }], []])
    const out = await readDocumentFile(file(), limits, { loadPdfjs: async () => pdfjs })
    expect(out).toEqual({ ok: true, doc: { name: 'order.pdf', source: 'pdf', pages: [
      { ref: { kind: 'page', n: 1 }, status: 'read', text: LONG + '\nsecond' },
      { ref: { kind: 'page', n: 2 }, status: 'scanned', text: '' },
    ] } })
  })
  it('never runs scripts or opens attachments: eval and XFA off, no attachments read', async () => {
    const pdfjs = fakePdfjs([[{ str: LONG, y: 700 }]])
    await readDocumentFile(file(), limits, { loadPdfjs: async () => pdfjs })
    const args = pdfjs.getDocument.mock.calls[0]?.[0] ?? {}
    expect(args.isEvalSupported).toBe(false)
    expect(args.enableXfa).toBe(false)
    const doc = await pdfjs.getDocument.mock.results[0]?.value.promise
    expect(doc.getAttachments).not.toHaveBeenCalled()
  })
  it('a password, a damaged file, too many pages and too many bytes give plain reasons', async () => {
    expect(await readDocumentFile(file(), limits, { loadPdfjs: async () => fakePdfjs([], { fail: 'PasswordException' }) }))
      .toEqual({ ok: false, reason: 'password' })
    expect(await readDocumentFile(file(), limits, { loadPdfjs: async () => fakePdfjs([], { fail: 'InvalidPDFException' }) }))
      .toEqual({ ok: false, reason: 'damaged' })
    expect(await readDocumentFile(file(), limits, { loadPdfjs: async () => fakePdfjs([[]], { numPages: 4 }) }))
      .toEqual({ ok: false, reason: 'too_many_pages', pageCount: 4 })
    const loadPdfjs = vi.fn(async () => fakePdfjs([]))
    expect(await readDocumentFile(file(new Uint8Array(1001)), limits, { loadPdfjs })).toEqual({ ok: false, reason: 'too_large' })
    expect(loadPdfjs).not.toHaveBeenCalled()
  })
  it('a PDF with no pages is empty, not a scan', async () => {
    const out = await readDocumentFile(file(), limits, { loadPdfjs: async () => fakePdfjs([], { numPages: 0 }) })
    expect(out).toEqual({ ok: false, reason: 'empty' })
  })
  it('a PDF of only scanned pages is nothing_readable, never an empty read document', async () => {
    const out = await readDocumentFile(file(), limits, { loadPdfjs: async () => fakePdfjs([[], [{ str: '4', y: 20 }]]) })
    expect(out).toEqual({ ok: false, reason: 'nothing_readable' })
  })
  it('an empty file is empty and a file that is no PDF, Word or text is unsupported', async () => {
    expect(await readDocumentFile(file(new Uint8Array(0)), limits)).toEqual({ ok: false, reason: 'empty' })
    expect(await readDocumentFile(file(new Uint8Array([1, 2, 3]), 'a.exe', 'application/octet-stream'), limits))
      .toEqual({ ok: false, reason: 'unsupported' })
  })
})

describe('readDocumentFile for text', () => {
  it('reads plain text by paragraph without loading pdfjs', async () => {
    const loadPdfjs = vi.fn()
    const bytes = new TextEncoder().encode('First para.\n\nSecond para.')
    const out = await readDocumentFile(file(bytes, 'note.txt', 'text/plain'), limits, { loadPdfjs })
    expect(out).toEqual({ ok: true, doc: { name: 'note.txt', source: 'text', pages: [
      { ref: { kind: 'para', n: 1 }, status: 'read', text: 'First para.' },
      { ref: { kind: 'para', n: 2 }, status: 'read', text: 'Second para.' }] } })
    expect(loadPdfjs).not.toHaveBeenCalled()
  })
})
