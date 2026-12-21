// A review stopped by a limit on screen: one line naming the parts read and the headings without a point not
// assessed, once, and never the cut-off line. An old saved reading with both flags shows the same. Invented data.
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { ReadingRecord, ReadingResult } from '@arzi/core/reading/contract'
import type { ReadingResultViewProps } from '../../contractReading'
import { ReadingResultView } from './ReadingResultView'

const t = (key: string, params?: Readonly<Record<string, string | number>>): string =>
  params === undefined ? key : `${key} ${JSON.stringify(params)}`
const noop = (): void => {}

const stopped = { limit: 'day_drafts' as const, untilMs: null, partsDone: 1, of: 2 }
const review = (over: Partial<ReadingResult> = {}): ReadingResult => ({
  task: 'review', question: null, unread: [], lookedAt: null, notFound: [],
  points: [{ heading: 'denied', text: 'The notice is denied.', ref: { kind: 'page', n: 2 },
    quote: 'denies that any notice was received' }],
  incomplete: true, stopped, ...over,
} as ReadingResult)
const recordOf = (result: ReadingResult): ReadingRecord => ({
  id: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', name: 'written-statement.pdf',
  createdAt: '2026-01-02T03:04:05.000Z', docHidden: [], followUps: { used: 0, limit: 15 }, results: [result],
})
const propsOf = (result: ReadingResult): ReadingResultViewProps => ({
  t, record: recordOf(result), warnAt: 3, busy: false, onAsk: noop, onCopy: noop, onDownload: noop,
})

describe('ReadingResultView: a review stopped by a limit', () => {
  it('shows the stopped line once with the parts read and shows no cut-off line', () => {
    render(<ReadingResultView {...propsOf(review())} />)
    const lines = screen.getAllByText(/^reading_result\.stopped_review /)
    expect(lines).toHaveLength(1)
    expect(lines[0]?.textContent).toBe('reading_result.stopped_review {"done":1,"of":2}')
    expect(screen.queryByText('reading_result.incomplete')).toBeNull()
    expect(screen.getAllByText(/reading_result\.stopped_review/)).toHaveLength(1)
  })

  it('an old saved reading with both incomplete and stopped shows the same line', () => {
    const opened = review() as ReadingResult & { incomplete?: boolean }
    expect(opened.incomplete).toBe(true)
    expect(opened.stopped).toEqual(stopped)
    render(<ReadingResultView {...propsOf(opened)} />)
    expect(screen.getAllByText(/^reading_result\.stopped_review /)).toHaveLength(1)
    expect(screen.queryByText('reading_result.incomplete')).toBeNull()
  })

  it('a review cut off with no stop keeps the cut-off line and shows no stopped line', () => {
    render(<ReadingResultView {...propsOf(review({ stopped: undefined } as Partial<ReadingResult>))} />)
    expect(screen.getByText('reading_result.incomplete')).toBeTruthy()
    expect(screen.queryByText(/reading_result\.stopped_review/)).toBeNull()
  })
})
