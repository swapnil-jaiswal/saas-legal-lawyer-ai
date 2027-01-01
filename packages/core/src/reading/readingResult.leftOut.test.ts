// A page with a damaged Hindi letterhead beside sound English is read for its readable part: the result names the
// pages whose Hindi part was left out, and the copy/Word note says so in both languages. Invented text only.
import { describe, expect, it } from 'vitest'
import { readingResultWords } from '../i18n-areas/reading_result'
import { checkPoints, readingNoteText } from './readingResult'
import type { ReadDocument } from './contract'

const word = (key: string, lang: 'en' | 'hi'): string => readingResultWords[key]?.[lang] ?? ''
const english = 'The petition came up for hearing before the court and the learned counsel for both sides were heard '
  + 'at length on the question of maintainability of the appeal and the record was called for.'
const doc: ReadDocument = { name: 'paper.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: english, leftOut: 'hindi' },
  { ref: { kind: 'page', n: 2 }, status: 'read', text: english },
] }

describe('a page whose damaged Hindi part was left out', () => {
  const result = checkPoints({ task: 'summary', question: null, points: [], doc, map: { entries: [] }, lookedAt: null })

  it('is named in the result as left out, not as a page not read', () => {
    expect(result.leftOut).toEqual([{ kind: 'page', n: 1 }])
    expect(result.unread).toEqual([])
  })

  it('is named in the note in both languages', () => {
    const en = readingNoteText('paper.pdf', result)
    const hi = readingNoteText('paper.pdf', result, 'hi')
    expect(word('reading_result.hindi_left_out', 'en')).not.toBe('')
    expect(en).toContain(word('reading_result.hindi_left_out', 'en').split('{places}').join('page 1'))
    expect(hi).toContain(word('reading_result.hindi_left_out', 'hi').split('{places}').join('page 1'))
  })

  it('a document with no such page carries no leftOut list', () => {
    const plain = checkPoints({ task: 'summary', question: null, points: [],
      doc: { ...doc, pages: [doc.pages[1]!] }, map: { entries: [] }, lookedAt: null })
    expect(plain.leftOut).toBeUndefined()
  })
})
