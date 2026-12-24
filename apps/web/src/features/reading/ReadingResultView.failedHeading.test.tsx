// A review point whose quotation failed the check still belongs to its heading: the heading never reads as checked
// and empty. Invented words only.
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { ReadingRecord, ReadingResult } from '@arzi/core/reading/contract'
import { readingNoteText } from '@arzi/core/reading/readingResult'
import { translate } from '@arzi/core/i18n'
import { ReadingResultView } from './ReadingResultView'

const review: ReadingResult = { task: 'review', question: null, lookedAt: null, unread: [], points: [],
  notFound: [{ heading: 'denied', text: 'They deny receiving the notice.', ref: { kind: 'page', n: 2 },
    quote: 'the notice was never received' }] }
const record: ReadingRecord = { id: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', name: 'reply.pdf',
  createdAt: '2026-01-02T03:04:05.000Z', docHidden: [], followUps: { used: 0, limit: 15 }, results: [review] }

describe('a heading whose only point failed the quote check', () => {
  it.each(['en', 'hi'] as const)('does not say nothing was found under it, in the note (%s)', (lang) => {
    const lines = readingNoteText('reply.pdf', review, lang).split('\n')
    const under = lines[lines.indexOf(translate(lang, 'reading_result.heading.denied')) + 1]
    expect(under).toBe(`  ${translate(lang, 'reading_result.heading_failed')}`)
    expect(translate(lang, 'reading_result.heading_failed')).not.toBe('reading_result.heading_failed')
  })

  it('does not say nothing was found under it, on the screen', () => {
    render(<ReadingResultView t={(key, params) => translate('en', key, params)} record={record} warnAt={3} busy={false}
      onAsk={() => {}} onCopy={() => {}} onDownload={() => {}} />)
    const heading = screen.getByRole('heading', { name: 'Denied' }).parentElement
    expect(heading?.textContent).toContain('listed under “Not found in the document”')
    expect(heading?.textContent).not.toContain('Nothing was found under this heading.')
  })
})
