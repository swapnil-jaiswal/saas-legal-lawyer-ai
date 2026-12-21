// P7 contract: the optional focus of a judgment summary and the 'ratio' heading it brings. Invented text only.
import { describe, expect, it } from 'vitest'
import type { ReadingRequest } from '../apiReading'
import { MAX_FOCUS_CHARS, READING_PART_MAX_CHARS } from './contract'
import { parseReadingOutput, readingNoteText } from './readingResult'

describe('the optional focus of a summary', () => {
  it('is at most 300 characters and rides as an optional field of the request', () => {
    expect(MAX_FOCUS_CHARS).toBe(300)
    expect(MAX_FOCUS_CHARS).toBeLessThan(READING_PART_MAX_CHARS)
    const plain: ReadingRequest = { task: 'reading_summary', docId: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f',
      requestId: 'r1', part: { index: 0, count: 1 }, pages: [{ ref: 'page', n: 1, text: 'The notice was served.' }] }
    expect('focus' in plain).toBe(false)
    const focused: ReadingRequest = { ...plain, focus: 'eviction of a tenant' }
    expect(focused.focus).toBe('eviction of a tenant')
  })

  it('keeps a ratio point of a summary, first, and prints it first in the note', () => {
    const raw = { points: [
      { heading: 'facts', text: 'The tenant did not pay rent.', page: 2, quote: 'the tenant did not pay rent' },
      { heading: 'ratio', text: 'Para 12 holds that notice is mandatory.', page: 4, quote: 'notice is mandatory' },
    ] }
    const parsed = parseReadingOutput('summary', raw)
    expect(parsed?.map((point) => point.heading)).toEqual(['facts', 'ratio'])
    const note = readingNoteText('j.pdf', { task: 'summary', question: null, points: parsed ?? [], notFound: [],
      unread: [], lookedAt: null }, 'en')
    expect(note.indexOf('Ratio for your point')).toBeGreaterThan(-1)
    expect(note.indexOf('Ratio for your point')).toBeLessThan(note.indexOf('\nFacts\n'))
  })
})
