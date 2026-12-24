// A count of one reads in the singular: one part read, one place not read. Invented text and places only.
import { describe, expect, it } from 'vitest'
import { readingNoteText } from './readingResult'
import type { ReadingResult } from './contract'

const stopped = (task: 'summary' | 'review', partsDone: number, of: number): ReadingResult => ({
  task, question: null, points: [], notFound: [], unread: [], lookedAt: null, incomplete: true,
  stopped: { limit: 'hour_dollars', untilMs: 1, partsDone, of },
} as unknown as ReadingResult)

describe('a count of one in the note', () => {
  it('a summary stopped after its one part says one part was read', () => {
    const text = readingNoteText('invented-document.pdf', stopped('summary', 1, 1))
    expect(text).toContain('Stopped by a limit: 1 of 1 part was read.')
    expect(text).not.toContain('1 of 1 parts')
  })

  it('says it in Hindi with one part', () => {
    const text = readingNoteText('invented-document.pdf', stopped('summary', 1, 1), 'hi')
    expect(text).toContain('1 में से 1 भाग पढ़ा गया')
    expect(text).not.toContain('1 में से 1 भाग पढ़े गए')
  })

  it('a review stopped after its one part says one part was read', () => {
    const text = readingNoteText('invented-document.pdf', stopped('review', 1, 1))
    expect(text).toContain('1 of 1 part was read. The headings without a point were not assessed.')
    expect(text).not.toContain('1 of 1 parts')
  })

  it('says it in Hindi with one part for a review too', () => {
    const text = readingNoteText('invented-document.pdf', stopped('review', 1, 1), 'hi')
    expect(text).toContain('1 में से 1 भाग पढ़ा गया')
    expect(text).not.toContain('1 में से 1 भाग पढ़े गए')
  })

  it('keeps the plural when more than one part was counted', () => {
    expect(readingNoteText('invented-document.pdf', stopped('summary', 1, 2)))
      .toContain('Stopped by a limit: 1 of 2 parts were read.')
    expect(readingNoteText('invented-document.pdf', stopped('review', 1, 2)))
      .toContain('1 of 2 parts were read.')
    expect(readingNoteText('invented-document.pdf', stopped('summary', 2, 5)))
      .toContain('Stopped by a limit: 2 of 5 parts were read.')
  })

  it('names one unread page and one unread paragraph in the singular', () => {
    const page = { ...stopped('summary', 1, 1), incomplete: undefined, stopped: undefined,
      unread: [{ kind: 'page', n: 4 }] } as unknown as ReadingResult
    expect(readingNoteText('invented-document.pdf', page)).toContain('Not read: page 4')
    const para = { ...page, unread: [{ kind: 'para', n: 3 }] } as unknown as ReadingResult
    expect(readingNoteText('invented-document.pdf', para)).toContain('Not read: para 3')
  })
})
