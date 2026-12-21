// RF-3: the Word note of a cut-off review carries the incomplete warning and the not-assessed lines, the same text
// the copied note holds. Invented names and text only.
import { describe, expect, it } from 'vitest'
import { READING_NOTE_MARK } from '@arzi/core/reading/contract'
import type { ReadingResult } from '@arzi/core/reading/contract'
import { readingResultWords } from '@arzi/core/i18n-areas/reading_result'
import { readZipEntry } from '../export/zip'
import { buildReadingDocx } from './readingDocx'

const noInflate = async (): Promise<Uint8Array> => { throw new Error('stored') }
const word = (key: string, lang: 'en' | 'hi'): string => readingResultWords[key]?.[lang] ?? ''
const paragraphsOf = (xml: string): string[] =>
  (xml.match(/<w:p[ >]/gu) ?? []).length === 0 ? [] : xml.split(/<w:p[ >]/u).slice(1)
    .map((part) => [...part.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/gu)].map((m) => m[1] ?? '').join(''))
const linesOf = async (result: ReadingResult, lang?: 'en' | 'hi'): Promise<string[]> => {
  const blob = lang === undefined ? await buildReadingDocx('reply.pdf', result) : await buildReadingDocx('reply.pdf', result, lang)
  const entry = await readZipEntry(new Uint8Array(await blob.arrayBuffer()), 'word/document.xml', noInflate)
  return paragraphsOf(new TextDecoder().decode(entry ?? new Uint8Array()))
}

const cutOff: ReadingResult = {
  task: 'review', question: null, unread: [], lookedAt: null, notFound: [],
  points: [{ heading: 'denied', text: 'The notice is denied.', ref: { kind: 'page', n: 2 },
    quote: 'denies that any notice was received' }],
  ...({ incomplete: true } as object),
}

describe('buildReadingDocx: the Word note of a cut-off review', () => {
  it('starts with the caution and carries the incomplete warning and the not-assessed lines', async () => {
    const lines = await linesOf(cutOff)
    const text = lines.join('\n')
    expect(lines[0]).toBe(READING_NOTE_MARK)
    expect(text).toContain(word('reading_result.incomplete', 'en'))
    expect(text.split(word('reading_result.heading_not_assessed', 'en'))).toHaveLength(5)
    expect(text.split(word('reading_result.heading_empty', 'en'))).toHaveLength(2)
    const unanswered = lines.indexOf(word('reading_result.heading.unanswered', 'en'))
    expect(lines[unanswered + 1]).toBe(`  ${word('reading_result.heading_not_assessed', 'en')}`)
  })

  it('writes both lines in Hindi when Hindi is asked for', async () => {
    const text = (await linesOf(cutOff, 'hi')).join('\n')
    expect(text).toContain(word('reading_result.incomplete', 'hi'))
    expect(text).toContain(word('reading_result.heading_not_assessed', 'hi'))
    expect(text).not.toContain(word('reading_result.incomplete', 'en'))
    expect(text).not.toContain(word('reading_result.heading_not_assessed', 'en'))
  })
})
