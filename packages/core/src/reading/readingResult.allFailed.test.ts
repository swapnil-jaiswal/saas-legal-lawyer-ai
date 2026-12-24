// A summary whose every quotation failed the check did find points: the copied note does not say that nothing
// was found. Invented words only.
import { describe, expect, it } from 'vitest'
import type { ReadingResult } from './contract'
import { readingNoteText } from './readingResult'
import { translate } from '../i18n'

const summary: ReadingResult = { task: 'summary', question: null, lookedAt: null, unread: [], points: [],
  notFound: [{ heading: 'order', text: 'The suit is decreed.', ref: { kind: 'page', n: 2 },
    quote: 'the suit stands decreed' }] }

describe('a summary with only points that failed the quote check', () => {
  it.each(['en', 'hi'] as const)('does not say nothing was found, in the note (%s)', (lang) => {
    const note = readingNoteText('order.pdf', summary, lang)
    expect(note).toContain('The suit is decreed.')
    expect(note).not.toContain(translate(lang, 'reading_result.nothing_found'))
    expect(note).not.toContain(translate(lang, 'reading_result.no_points'))
  })

})
