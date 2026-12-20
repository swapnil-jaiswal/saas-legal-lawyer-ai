// My own checks on the Word note: it is a real zip, its first paragraph is READING_NOTE_MARK, and a damaged stored
// result still gives the advocate a file. Invented names only.
import { describe, expect, it } from 'vitest'
import { READING_NOTE_MARK } from '@arzi/core/reading/contract'
import type { ReadingResult } from '@arzi/core/reading/contract'
import { readingResultWords } from '@arzi/core/i18n-areas/reading_result'
import { readZipEntry, writeZipStore } from '../export/zip'
import { writeDocx } from '../export/docxPackage'
import { buildReadingDocx, plainNoteParts } from './readingDocx'

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
// The note is packed with the store method, so no entry is ever deflated.
const noInflate = async (): Promise<Uint8Array> => { throw new Error('stored') }

const NAME = 'j.pdf'
const result: ReadingResult = {
  task: 'summary',
  question: null,
  points: [{ heading: 'facts', text: 'Harbans Tolwalkar sued for rent.', ref: { kind: 'page', n: 1 },
    quote: 'filed the suit for recovery of rent' }],
  notFound: [],
  unread: [{ kind: 'page', n: 2 }],
  lookedAt: null,
}

const bytesOf = async (blob: Blob): Promise<Uint8Array> => new Uint8Array(await blob.arrayBuffer())
const stored = async (blob: Blob): Promise<string> => {
  const entry = await readZipEntry(await bytesOf(blob), 'word/document.xml', noInflate)
  expect(entry).not.toBeNull()
  return new TextDecoder().decode(entry ?? new Uint8Array())
}
// The text of each paragraph, in order, as Word shows it.
const paragraphsOf = (xml: string): string[] =>
  (xml.match(/<w:p[ >]/gu) ?? []).length === 0 ? [] : xml.split(/<w:p[ >]/u).slice(1)
    .map((part) => [...part.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/gu)].map((m) => m[1] ?? '').join(''))

describe('buildReadingDocx', () => {
  it('is a zip that holds word/document.xml', async () => {
    const blob = await buildReadingDocx(NAME, result)
    expect(blob.type).toBe(DOCX_MIME)
    const bytes = await bytesOf(blob)
    // A stored zip starts with the local file header signature.
    expect([...bytes.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04])
    expect(await readZipEntry(bytes, 'word/document.xml', noInflate)).not.toBeNull()
    expect(await readZipEntry(bytes, '[Content_Types].xml', noInflate)).not.toBeNull()
    expect(await readZipEntry(bytes, '_rels/.rels', noInflate)).not.toBeNull()
  })

  it('starts with the caution, then the file name, the pages not read and the checked point', async () => {
    const lines = paragraphsOf(await stored(await buildReadingDocx(NAME, result)))
    expect(lines[0]).toBe(READING_NOTE_MARK)
    expect(lines[1]).toBe(`Document: ${NAME}`)
    expect(lines.join('\n')).toContain('Not read: page 2')
    expect(lines.join('\n')).toContain('Harbans Tolwalkar sued for rent.')
    expect(lines.join('\n')).toContain('filed the suit for recovery of rent')
    // One paragraph per line of the note: the empty line between its parts is kept as an empty paragraph.
    expect(lines.filter((line) => line === '').length).toBeGreaterThan(0)
  })

  it('sets the note on A4 paper, not the template default for new documents', async () => {
    const xml = await stored(await buildReadingDocx(NAME, result))
    expect(xml).toContain('<w:pgSz w:w="11906" w:h="16838"/>')
    expect(xml).not.toContain('<w:pgSz w:w="12240" w:h="20160"/>')
  })

  it('a damaged stored result still gives a note that starts with the caution', async () => {
    const damaged = { task: 'summary', question: null, points: 'gone', notFound: 7, unread: null, lookedAt: 'x' }
    const lines = paragraphsOf(await stored(await buildReadingDocx(NAME, damaged as unknown as ReadingResult)))
    expect(lines[0]).toBe(READING_NOTE_MARK)
  })

  it('writes the note headings in the language it is given, the same words the copied text carries', async () => {
    const hindi = paragraphsOf(await stored(await buildReadingDocx(NAME, result, 'hi'))).join('\n')
    expect(hindi).toContain(readingResultWords['reading_result.heading.facts']?.hi ?? '')
    expect(hindi).not.toContain(readingResultWords['reading_result.heading.facts']?.en ?? '')
    // The rest of the note is the same document text in both languages.
    const english = paragraphsOf(await stored(await buildReadingDocx(NAME, result, 'en'))).join('\n')
    expect(hindi).toContain(`Document: ${NAME}`)
    expect(english).toContain(`Document: ${NAME}`)
    expect(hindi).toContain('filed the suit for recovery of rent')
  })

  it('the plain fallback is a readable zip whose first paragraph is the caution', async () => {
    // The path taken when the shipped template cannot be read: the note is still written, by hand.
    const bytes = writeDocx(plainNoteParts([READING_NOTE_MARK, 'Document: j.pdf', '', 'A line with & and < in it']),
      { zip: writeZipStore })
    const xml = new TextDecoder().decode((await readZipEntry(bytes, 'word/document.xml', noInflate)) ?? new Uint8Array())
    // An empty line is an empty paragraph, and the escaping is done: a raw & or < would make the file unreadable.
    expect(paragraphsOf(xml)).toEqual([READING_NOTE_MARK, 'Document: j.pdf', 'A line with &amp; and &lt; in it'])
    expect(xml).toContain('<w:p/>')
    expect(xml).toContain('<w:sectPr>')
  })
})
