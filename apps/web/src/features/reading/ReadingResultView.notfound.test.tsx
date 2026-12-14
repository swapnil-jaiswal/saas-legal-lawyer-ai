// The heading "Not found in the document" is drawn only when there is a point that was not found. Invented text only.
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { ReadingRecord } from '@arzi/core/reading/contract'
import type { ReadingResultViewProps } from '../../contractReading'
import { ReadingResultView } from './ReadingResultView'

const t = (key: string) => key
const record = (notFoundCount: number): ReadingRecord => ({
  id: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', name: 'order.pdf', createdAt: '2026-01-02T03:04:05.000Z',
  docHidden: [], followUps: { used: 0, limit: 15 },
  results: [{
    task: 'summary', question: null, lookedAt: null, unread: [],
    points: [{ heading: 'order', text: 'Suit decreed.', ref: { kind: 'page', n: 1 }, quote: 'the suit is decreed' }],
    notFound: notFoundCount === 0 ? [] : [{ heading: 'order', text: 'Invented point.', ref: { kind: 'page', n: 1 },
      quote: 'not there at all' }],
  }],
})
const props = (r: ReadingRecord): ReadingResultViewProps => ({ t, record: r, warnAt: 3, busy: false,
  onAsk: vi.fn(), onCopy: vi.fn(), onDownload: vi.fn() })

describe('the heading of the points not found', () => {
  it('is not drawn when the list is empty', () => {
    render(<ReadingResultView {...props(record(0))} />)
    expect(screen.queryByRole('region', { name: 'reading_result.not_found' })).toBeNull()
    expect(screen.queryByText('reading_result.not_found')).toBeNull()
  })

  it('is drawn with its heading when there is a point in the list', () => {
    render(<ReadingResultView {...props(record(1))} />)
    expect(screen.getByRole('region', { name: 'reading_result.not_found' })).toBeTruthy()
    expect(screen.getByText('reading_result.not_found')).toBeTruthy()
  })
})
