// A summary stopped by a limit keeps a warning in the copied text and the Word note.
import { describe, expect, it } from 'vitest'
import { readingNoteText } from './readingResult'
import type { ReadingResult } from './contract'

const stoppedSummary = {
  task: 'summary', question: null, points: [], notFound: [], unread: [], lookedAt: null, incomplete: true,
  stopped: { limit: 'hour_dollars', untilMs: 1, partsDone: 2, of: 5 },
} as unknown as ReadingResult

describe('a stopped summary in the note', () => {
  it('names the parts read and never says nothing was found', () => {
    const text = readingNoteText('invented-document.pdf', stoppedSummary)
    expect(text).toContain('Stopped by a limit: 2 of 5 parts were read.')
    expect(text).not.toContain('Nothing was found in the document.')
  })
  it('says it in Hindi too', () => {
    expect(readingNoteText('invented-document.pdf', stoppedSummary, 'hi')).toContain('5 में से 2 भाग पढ़े गए')
  })
})
