// A review stopped by a limit: the copied text and the Word note carry one line, in the interface language, naming
// the parts read and saying the headings without a point were not assessed. An old saved reading that has both the
// incomplete flag and the stop shows the same line, never the cut-off line. Invented data only.
import { describe, expect, it } from 'vitest'
import { readingResultWords } from '../i18n-areas/reading_result'
import { readingNoteText, sanitizeReadings } from './readingResult'
import type { ReadingResult } from './contract'

const word = (key: string, lang: 'en' | 'hi'): string => readingResultWords[key]?.[lang] ?? ''
const stopped = { limit: 'day_drafts' as const, untilMs: null, partsDone: 1, of: 2 }
const review = (over: Partial<ReadingResult> = {}): ReadingResult => ({
  task: 'review', question: null, unread: [], lookedAt: null, notFound: [],
  points: [{ heading: 'denied', text: 'The notice is denied.', ref: { kind: 'page', n: 2 },
    quote: 'denies that any notice was received' }],
  incomplete: true, stopped, ...over,
} as ReadingResult)
const savedReview = (): ReadingResult => {
  const record = {
    id: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', name: 'written-statement.pdf',
    createdAt: '2026-01-02T03:04:05.000Z', docHidden: [], followUps: { used: 0, limit: 15 },
    results: [review()],
  }
  const kept = sanitizeReadings([record])[0]?.results[0]
  if (kept === undefined) throw new Error('the saved reading did not open')
  return kept
}

describe('readingNoteText: a review stopped by a limit', () => {
  it('carries the stopped line once in English and never the cut-off line', () => {
    const note = readingNoteText('written-statement.pdf', review())
    const line = word('reading_result.stopped_review', 'en').replace('{done}', '1').replace('{of}', '2')
    expect(note).toContain(line)
    expect(note.split(line)).toHaveLength(2)
    expect(note).not.toContain(word('reading_result.incomplete', 'en'))
  })

  it('carries the line in Hindi, once, with no English line', () => {
    const note = readingNoteText('written-statement.pdf', review(), 'hi')
    const line = word('reading_result.stopped_review', 'hi').replace('{done}', '1').replace('{of}', '2')
    expect(note).toContain(line)
    expect(note.split(line)).toHaveLength(2)
    expect(note).not.toContain('were not assessed')
    expect(note).not.toContain(word('reading_result.incomplete', 'hi'))
    expect(note).not.toContain(word('reading_result.incomplete', 'en'))
  })

  it('an old saved reading with both incomplete and stopped opens and shows the same line, not the cut-off line', () => {
    const opened = savedReview()
    expect((opened as ReadingResult & { incomplete?: boolean }).incomplete).toBe(true)
    expect(opened.stopped).toEqual(stopped)
    const note = readingNoteText('written-statement.pdf', opened)
    const line = word('reading_result.stopped_review', 'en').replace('{done}', '1').replace('{of}', '2')
    expect(note).toContain(line)
    expect(note.split(line)).toHaveLength(2)
    expect(note).not.toContain(word('reading_result.incomplete', 'en'))
  })

  it('a review cut off with no stop still carries the cut-off line and not the stopped line', () => {
    const cutOff = review({ stopped: undefined } as Partial<ReadingResult>)
    const note = readingNoteText('written-statement.pdf', cutOff)
    expect(note).toContain(word('reading_result.incomplete', 'en'))
    expect(note).not.toContain('were not assessed')
  })

  it('a complete review carries neither line', () => {
    const complete = review({ stopped: undefined, incomplete: undefined } as Partial<ReadingResult>)
    const note = readingNoteText('written-statement.pdf', complete)
    expect(note).not.toContain(word('reading_result.incomplete', 'en'))
    expect(note).not.toContain('were not assessed')
  })
})

describe('the stopped-review words', () => {
  it('has an English line and a Hindi line in Devanagari that names both parts and headings', () => {
    const entry = readingResultWords['reading_result.stopped_review']
    expect(entry?.en ?? '').toContain('{done}')
    expect(entry?.en ?? '').toContain('{of}')
    expect(entry?.hi ?? '').toContain('{done}')
    expect(entry?.hi ?? '').toContain('{of}')
    expect(entry?.hi ?? '').toMatch(/[\u0900-\u097F]/)
    expect(entry?.hi ?? '').not.toBe(entry?.en ?? '')
  })
})
