// The screen says one page, one paragraph and one part in the singular, in English and in Hindi.
// Invented text and places only.
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { translate } from '@arzi/core/i18n'
import type { ReadingRecord, ReadingResult } from '@arzi/core/reading/contract'
import type { ReadingResultViewProps } from '../../contractReading'
import { ReadingResultView } from './ReadingResultView'

const noop = (): void => {}
const en = (key: string, params?: Readonly<Record<string, string | number>>): string => translate('en', key, params)
const hi = (key: string, params?: Readonly<Record<string, string | number>>): string => translate('hi', key, params)

const result = (over: Partial<ReadingResult> = {}): ReadingResult => ({
  task: 'summary', question: null, lookedAt: null, unread: [],
  points: [{ heading: 'order', text: 'Suit decreed.', ref: { kind: 'page', n: 3 }, quote: 'The suit is decreed with costs' }],
  notFound: [], ...over,
} as ReadingResult)
const record = (r: ReadingResult): ReadingRecord => ({
  id: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', name: 'judgment.pdf', createdAt: '2026-01-02T03:04:05.000Z',
  docHidden: [], followUps: { used: 0, limit: 15 }, results: [r],
})
const props = (r: ReadingResult, t: ReadingResultViewProps['t']): ReadingResultViewProps => ({
  t, record: record(r), warnAt: 3, busy: false, onAsk: vi.fn(), onCopy: noop, onDownload: noop,
})

describe('one unread place on the screen', () => {
  it('one unread page reads in the singular in English and in Hindi', () => {
    const { unmount } = render(<ReadingResultView {...props(result({ unread: [{ kind: 'page', n: 4 }] }), en)} />)
    expect(screen.getByText('Page 4 was not read')).toBeTruthy()
    expect(screen.queryByText(/were not read/)).toBeNull()
    unmount()
    render(<ReadingResultView {...props(result({ unread: [{ kind: 'page', n: 4 }] }), hi)} />)
    expect(screen.getByText('पृष्ठ 4 नहीं पढ़ा गया')).toBeTruthy()
    expect(screen.queryByText(/नहीं पढ़े गए/)).toBeNull()
  })

  it('one unread paragraph reads in the singular in English and in Hindi', () => {
    const { unmount } = render(<ReadingResultView {...props(result({ unread: [{ kind: 'para', n: 3 }] }), en)} />)
    expect(screen.getByText('Paragraph 3 was not read')).toBeTruthy()
    expect(screen.queryByText(/were not read/)).toBeNull()
    unmount()
    render(<ReadingResultView {...props(result({ unread: [{ kind: 'para', n: 3 }] }), hi)} />)
    expect(screen.getByText('अनुच्छेद 3 नहीं पढ़ा गया')).toBeTruthy()
    expect(screen.queryByText(/नहीं पढ़े जा सके/)).toBeNull()
  })

  it('many pages and a mixed list keep the plural', () => {
    const { unmount } = render(<ReadingResultView
      {...props(result({ unread: [{ kind: 'page', n: 4 }, { kind: 'page', n: 9 }] }), en)} />)
    expect(screen.getByText('Pages 4 and 9 were not read')).toBeTruthy()
    unmount()
    render(<ReadingResultView {...props(result({ unread: [{ kind: 'page', n: 4 }, { kind: 'para', n: 3 }] }), en)} />)
    expect(screen.getByText('page 4 and para 3 were not read')).toBeTruthy()
  })
})

describe('one part read on the screen', () => {
  const stopped = (partsDone: number, of: number) => result({ task: 'review', incomplete: true,
    stopped: { limit: 'day_drafts' as const, untilMs: null, partsDone, of } } as Partial<ReadingResult>)

  it('a review stopped after its one part says one part was read, in English and in Hindi', () => {
    const { unmount } = render(<ReadingResultView {...props(stopped(1, 1), en)} />)
    expect(screen.getByText('1 of 1 part was read. The headings without a point were not assessed.')).toBeTruthy()
    expect(screen.queryByText(/parts were read/)).toBeNull()
    unmount()
    render(<ReadingResultView {...props(stopped(1, 1), hi)} />)
    expect(screen.getByText('1 में से 1 भाग पढ़ा गया। जिन शीर्षकों के अंतर्गत कोई बिंदु नहीं है, उनकी जाँच नहीं हुई।')).toBeTruthy()
  })

  it('keeps the plural when more than one part was counted', () => {
    render(<ReadingResultView {...props(stopped(1, 2), en)} />)
    expect(screen.getByText('1 of 2 parts were read. The headings without a point were not assessed.')).toBeTruthy()
  })
})
