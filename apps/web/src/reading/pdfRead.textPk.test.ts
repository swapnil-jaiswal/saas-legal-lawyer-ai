// A text file whose first two letters are "PK" is text, not a Word archive: the ZIP signature is the four-byte
// local file header, not its first two bytes. Invented names and data only.
import { describe, expect, it, vi } from 'vitest'
import { readDocumentFile } from './pdfRead'

const limits = { maxPages: 3, maxBytes: 1000 }
const enc = (s: string): Uint8Array => new TextEncoder().encode(s)

describe('a text file that opens with PK', () => {
  it('is read as text, not as a Word file', async () => {
    const loadPdfjs = vi.fn()
    const out = await readDocumentFile(
      { name: 'note.txt', type: 'text/plain', bytes: enc('PK Sharma filed the petition.') }, limits, { loadPdfjs })
    expect(out).toEqual({ ok: true, doc: { name: 'note.txt', source: 'text', pages: [
      { ref: { kind: 'para', n: 1 }, status: 'read', text: 'PK Sharma filed the petition.' },
    ] } })
    expect(loadPdfjs).not.toHaveBeenCalled()
  })

  it('is read as text when the name has no extension and only the type says text', async () => {
    const out = await readDocumentFile(
      { name: 'note', type: 'text/plain', bytes: enc('PK Sharma filed the petition.') }, limits)
    expect(out).toEqual({ ok: true, doc: { name: 'note', source: 'text', pages: [
      { ref: { kind: 'para', n: 1 }, status: 'read', text: 'PK Sharma filed the petition.' },
    ] } })
  })
})
