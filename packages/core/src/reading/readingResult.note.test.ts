// S1-FIN: one text for the copied note and the Word note. The note is built once, by readingNoteText, and its headings
// are the catalogue's words in the interface language. Invented names and text only.
import { describe, expect, it } from 'vitest'
import { READING_NOTE_MARK } from './contract'
import type { ReadingResult } from './contract'
import { readingNoteText } from './readingResult'
import { readingResultWords } from '../i18n-areas/reading_result'

const QUOTE = 'filed the suit for recovery of rent'
const result = (over: Partial<ReadingResult> = {}): ReadingResult => ({
  task: 'summary', question: null, lookedAt: null,
  points: [{ heading: 'order', text: 'The suit was decreed.', ref: { kind: 'page', n: 3 }, quote: QUOTE }],
  notFound: [], unread: [{ kind: 'page', n: 2 }], ...over,
})

describe('readingNoteText, in the language it is asked for', () => {
  it('writes English headings when no language is given, and the same words in Hindi when it is', () => {
    const en = readingNoteText('judgment.pdf', result())
    const hi = readingNoteText('judgment.pdf', result(), 'hi')
    expect(en).toContain(`\n\n${readingResultWords['reading_result.heading.order']?.en ?? ''}\n`)
    expect(hi).toContain(`\n\n${readingResultWords['reading_result.heading.order']?.hi ?? ''}\n`)
    // Nothing but the headings moves: the mark, the file name, the place, the quote and the not-read line are the same.
    expect(en.split('\n').filter((line) => !line.includes('आदेश'))).toContain(READING_NOTE_MARK)
    expect(hi.split('\n')[0]).toBe(READING_NOTE_MARK)
    expect(hi).toContain('Document: judgment.pdf')
    expect(hi).toContain('Not read: page 2')
    expect(hi).toContain(QUOTE)
    expect(hi).toContain('page 3')
  })

  it('names the points not found under the catalogue heading of the language asked for', () => {
    const failed = { heading: 'facts' as const, text: 'The notice was served.', ref: { kind: 'page' as const, n: 4 },
      quote: 'not on this page at all' }
    const en = readingNoteText('judgment.pdf', result({ notFound: [failed] }))
    const hi = readingNoteText('judgment.pdf', result({ notFound: [failed] }), 'hi')
    expect(en).toContain(readingResultWords['reading_result.not_found']?.en ?? '')
    expect(hi).toContain(readingResultWords['reading_result.not_found']?.hi ?? '')
    expect(hi).not.toContain(readingResultWords['reading_result.not_found']?.en ?? '')
  })

  it('is the same text for every heading a follow-up answer carries, never a second writer', () => {
    const followUp = readingNoteText('judgment.pdf', result({ task: 'followup', question: 'Was rent paid?',
      points: [{ heading: 'answer', text: 'Rent was paid.', ref: { kind: 'page', n: 5 }, quote: QUOTE }] }), 'hi')
    expect(followUp).toContain('Question: Was rent paid?')
    expect(followUp).toContain(readingResultWords['reading_result.heading.answer']?.hi ?? '')
  })

  it('writes the nothing-found line in the note language, never the English sentence in a Hindi note', () => {
    const empty = result({ points: [], unread: [] })
    const en = readingNoteText('judgment.pdf', empty)
    const hi = readingNoteText('judgment.pdf', empty, 'hi')
    expect(en).toContain(readingResultWords['reading_result.nothing_found']?.en ?? '')
    expect(hi).toContain(readingResultWords['reading_result.nothing_found']?.hi ?? '')
    expect(hi).toContain('दस्तावेज़ में कुछ नहीं मिला।')
    expect(hi).not.toContain('Nothing was found in the document.')
  })

  it('names all six review headings, with the empty line under each heading that holds no point (RV M1)', () => {
    const review = readingNoteText('reply.pdf', result({ task: 'review',
      points: [{ heading: 'admitted', text: 'The tenancy is admitted.', ref: { kind: 'page', n: 2 }, quote: QUOTE }] }))
    const empty = readingResultWords['reading_result.heading_empty']?.en ?? ''
    for (const heading of ['admitted', 'denied', 'unanswered', 'contradiction', 'missing_document', 'citation_to_check']) {
      expect(review).toContain(readingResultWords[`reading_result.heading.${heading}`]?.en ?? 'missing key')
    }
    expect(review.split(empty)).toHaveLength(6)
    // A summary keeps only the headings that hold a point.
    expect(readingNoteText('judgment.pdf', result())).not.toContain(empty)
  })
})
