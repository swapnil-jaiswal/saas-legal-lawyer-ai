// P1-3 FILE. The cases of the file reader: the fingerprint, the reasons, and the texts kept apart from the paper.
import { describe, expect, it, vi } from 'vitest'
import { readPaperFile } from './paperFile'

const limits = { maxPages: 150, maxBytes: 1000 }
const own = { id: '00000000-0000-4000-8000-000000000001', at: '2031-03-01T10:00:00.000Z' }
const text = (words: string) => ({ name: 'invented.txt', type: 'text/plain', bytes: new TextEncoder().encode(words) })

describe('readPaperFile', () => {
  it('gives the paper without text, and the texts apart', async () => {
    const out = await readPaperFile(text('abc'), limits, own)
    // The SHA-256 of "abc" is the published test value of the standard.
    expect(out).toEqual({ ok: true, texts: new Map([[1, 'abc']]), paper: { v: 1, id: own.id, name: 'invented.txt', source: 'text',
      fingerprint: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', addedAt: own.at, unitKind: 'para',
      unitCount: 1, unread: [], decisions: [], setAside: [] } })
  })

  it('passes on why a file could not be read', async () => {
    expect(await readPaperFile(text(''), limits, own)).toEqual({ ok: false, reason: 'empty' })
    expect(await readPaperFile({ name: 'a.exe', type: '', bytes: new Uint8Array([1, 2]) }, limits, own)).toEqual({ ok: false, reason: 'unsupported' })
  })

  it('holds no text for a page that was not read, and takes the fingerprint before the reader empties the bytes', async () => {
    const words = 'Invented words long enough to count as a page that was read.'
    const pdfjs = { getDocument: ({ data }: { data: Uint8Array }) => {
      data.fill(0)
      return { promise: Promise.resolve({ numPages: 2, getPage: async (n: number) => ({ getTextContent: async () => ({
        items: n === 1 ? [{ str: words, transform: [1, 0, 0, 1, 0, 700], width: 300, height: 10 }] : [] }) }) }) }
    } }
    const bytes = new TextEncoder().encode('%PDF-invented')
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes.slice()))
    const print = [...digest].map((one) => one.toString(16).padStart(2, '0')).join('')
    const out = await readPaperFile({ name: 'a.pdf', type: 'application/pdf', bytes }, limits, own, { loadPdfjs: async () => pdfjs })
    expect(out).toMatchObject({ ok: true, paper: { fingerprint: print, unitCount: 2, unread: [{ n: 2, status: 'scanned' }] } })
    expect(out.ok && [...out.texts.keys()]).toEqual([1])
  })

  it('keeps the reference-paper page limit at 150 when the reading default is lower', async () => {
    vi.resetModules()
    vi.doMock('@arzi/core/reading/contract', async (importOriginal) => ({
      ...(await importOriginal<typeof import('@arzi/core/reading/contract')>()),
      DEFAULT_PAGES_PER_DOCUMENT: 40,
    }))
    try {
      const fresh = await import('./paperFile')
      expect(fresh.REFERENCE_PAPERS_MAX_PAGES).toBe(150)
      expect(fresh.REFERENCE_PAPERS_LIMITS.maxPages).toBe(150)
    } finally {
      vi.doUnmock('@arzi/core/reading/contract')
      vi.resetModules()
    }
  })
})
