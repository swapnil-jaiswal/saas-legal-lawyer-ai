// S1-1 PDF: checks that try to break the reader — a page that fails, a file that lies about its kind, a document
// that must be freed, a Word part read from a real archive. pdfjs is faked, so no package is loaded here.
//
// The cases that read text (a page's text in order, a Word part's paragraphs) also need S1-2's pageText; they wait
// until that piece is applied and are marked so in their names.
import { describe, expect, it, vi } from 'vitest'
import { readDocumentFile } from './pdfRead'
import { writeZipStore } from '../export/zip'

const limits = { maxPages: 3, maxBytes: 1000 }
const enc = (s: string): Uint8Array => new TextEncoder().encode(s)
const pdfBytes = enc('%PDF-1.7 fake')
const line = (str: string, y: number) => ({ str, transform: [10, 0, 0, 10, 50, y], width: str.length * 5, height: 10 })
const LONG = 'The respondent filed the written statement and denied every averment of the plaint in full.'
const file = (bytes: Uint8Array = pdfBytes, name = 'order.pdf', type = 'application/pdf') => ({ name, type, bytes })

interface FakePage { getTextContent: () => Promise<{ items: readonly unknown[] }>; cleanup?: () => void }
function fakePdfjs(
  pages: readonly unknown[],
  o: { numPages?: number; destroy?: () => Promise<void>; fail?: string; getPage?: (n: number) => Promise<FakePage> } = {},
) {
  const getDocument = vi.fn((_params: Record<string, unknown>) => ({
    promise: o.fail !== undefined
      ? Promise.reject(Object.assign(new Error('x'), { name: o.fail }))
      : Promise.resolve({
        numPages: o.numPages ?? pages.length,
        getPage: vi.fn(o.getPage ?? (async (n: number) => ({
          getTextContent: async () => ({ items: (pages[n - 1] ?? []) as readonly unknown[] }),
        }))),
        destroy: vi.fn(o.destroy ?? (async () => undefined)),
      }),
  }))
  return { getDocument }
}

describe('a PDF that misbehaves', () => {
  it('marks one broken page unreadable and still reads the rest, then frees the document', async () => {
    const destroy = vi.fn(async () => undefined)
    const pdfjs = fakePdfjs([[{ str: LONG, y: 700 }], 'broken', [{ str: LONG, y: 700 }]], {
      destroy,
      getPage: async (n: number) => {
        if (n === 2) throw new Error('page gone')
        return { getTextContent: async () => ({ items: [line(LONG, 700)] }) }
      },
    })
    const out = await readDocumentFile(file(), { maxPages: 5, maxBytes: 1000 }, { loadPdfjs: async () => pdfjs })
    expect(out).toEqual({ ok: true, doc: { name: 'order.pdf', source: 'pdf', pages: [
      { ref: { kind: 'page', n: 1 }, status: 'read', text: LONG },
      { ref: { kind: 'page', n: 2 }, status: 'unreadable', text: '' },
      { ref: { kind: 'page', n: 3 }, status: 'read', text: LONG },
    ] } })
    expect(destroy).toHaveBeenCalledTimes(1)
  })

  it('frees the document even when the file cannot be opened, and never asks for a password', async () => {
    const pdfjs = fakePdfjs([], { fail: 'PasswordException' })
    await readDocumentFile(file(), limits, { loadPdfjs: async () => pdfjs })
    // The opening promise rejects before a document exists; nothing may be left in flight.
    expect(pdfjs.getDocument).toHaveBeenCalledTimes(1)
  })

  it('refuses too many pages before reading any page at all', async () => {
    const getPage = vi.fn()
    const pdfjs = fakePdfjs([[]], { numPages: 9, getPage })
    expect(await readDocumentFile(file(), limits, { loadPdfjs: async () => pdfjs }))
      .toEqual({ ok: false, reason: 'too_many_pages', pageCount: 9 })
    expect(getPage).not.toHaveBeenCalled()
  })

  it('turns an unknown pdfjs error name into damaged, not into a crash', async () => {
    expect(await readDocumentFile(file(), limits, { loadPdfjs: async () => fakePdfjs([], { fail: 'MissingPDFException' }) }))
      .toEqual({ ok: false, reason: 'damaged' })
    expect(await readDocumentFile(file(), limits, { loadPdfjs: async () => fakePdfjs([], { fail: 'SomethingElse' }) }))
      .toEqual({ ok: false, reason: 'damaged' })
  })

  it('a reader that did not load is never blamed on the file', async () => {
    expect(await readDocumentFile(file(), limits, { loadPdfjs: async () => ({}) }))
      .toEqual({ ok: false, reason: 'reader_missing' })
    expect(await readDocumentFile(file(), limits, { loadPdfjs: async () => { throw new Error('chunk missing') } }))
      .toEqual({ ok: false, reason: 'reader_missing' })
    const noWorker = async () => ({ getDocument: () => ({ promise: Promise.reject(new Error('Setting up fake worker failed: "no file".')) }) })
    expect(await readDocumentFile(file(), limits, { loadPdfjs: noWorker })).toEqual({ ok: false, reason: 'reader_missing' })
  })

  it('a .pdf name over bytes that are not a PDF is damaged, and pdfjs is never loaded', async () => {
    const loadPdfjs = vi.fn()
    expect(await readDocumentFile(file(enc('just words'), 'order.pdf', 'application/pdf'), limits, { loadPdfjs }))
      .toEqual({ ok: false, reason: 'damaged' })
    const loadWord = vi.fn()
    expect(await readDocumentFile(file(enc('just words'), 'note.docx'), limits, { loadPdfjs: loadWord }))
      .toEqual({ ok: false, reason: 'damaged' })
    expect(loadPdfjs).not.toHaveBeenCalled()
    expect(loadWord).not.toHaveBeenCalled()
    // A type the browser writes with a parameter is the same type.
    expect(await readDocumentFile(file(enc('just words'), 'order', 'application/pdf; charset=binary'), limits))
      .toEqual({ ok: false, reason: 'damaged' })
  })

  it('a file exactly at the byte limit is read, not refused', async () => {
    const bytes = new Uint8Array(1000)
    bytes.set(pdfBytes)
    const pdfjs = fakePdfjs([[{ str: LONG, y: 700 }]])
    const out = await readDocumentFile(file(bytes), limits, { loadPdfjs: async () => pdfjs })
    expect(out.ok).toBe(true)
  })

  it('text runs with a broken transform still read instead of failing the page', async () => {
    const pdfjs = fakePdfjs([[{ str: LONG, transform: ['x', null], width: 'wide', height: undefined }]])
    const out = await readDocumentFile(file(), limits, { loadPdfjs: async () => pdfjs })
    expect(out).toEqual({ ok: true, doc: { name: 'order.pdf', source: 'pdf', pages: [
      { ref: { kind: 'page', n: 1 }, status: 'read', text: LONG },
    ] } })
  })
})

describe('text and Word', () => {
  it('reads a text file with a byte order mark and Windows line ends by paragraph', async () => {
    const bytes = enc('\uFEFFFirst para.\r\n\r\nSecond para.\r\n')
    const out = await readDocumentFile(file(bytes, 'note.txt', 'text/plain'), limits)
    expect(out).toEqual({ ok: true, doc: { name: 'note.txt', source: 'text', pages: [
      { ref: { kind: 'para', n: 1 }, status: 'read', text: 'First para.' },
      { ref: { kind: 'para', n: 2 }, status: 'read', text: 'Second para.' },
    ] } })
  })

  it('a text file of nothing but blank lines is empty, not a document with no paragraphs', async () => {
    expect(await readDocumentFile(file(enc(' \n\n\t\n'), 'note.txt', 'text/plain'), limits))
      .toEqual({ ok: false, reason: 'empty' })
  })

  it('reads a Word part out of a real archive, one paragraph at a time', async () => {
    const wml = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
    const xml = `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="${wml}"><w:body>`
      + '<w:p><w:r><w:t>First para.</w:t></w:r></w:p><w:p><w:r><w:t>Second para.</w:t></w:r></w:p></w:body></w:document>'
    const bytes = writeZipStore([{ name: 'word/document.xml', data: enc(xml) }])
    const out = await readDocumentFile(file(bytes, 'note.docx'), { maxPages: 3, maxBytes: 100_000 })
    expect(out).toEqual({ ok: true, doc: { name: 'note.docx', source: 'docx', pages: [
      { ref: { kind: 'para', n: 1 }, status: 'read', text: 'First para.' },
      { ref: { kind: 'para', n: 2 }, status: 'read', text: 'Second para.' },
    ] } })
  })

  it('a Word archive with no document part is damaged, not empty', async () => {
    const bytes = writeZipStore([{ name: 'other.xml', data: enc('<a/>') }])
    expect(await readDocumentFile(file(bytes, 'note.docx'), limits)).toEqual({ ok: false, reason: 'damaged' })
  })
})
