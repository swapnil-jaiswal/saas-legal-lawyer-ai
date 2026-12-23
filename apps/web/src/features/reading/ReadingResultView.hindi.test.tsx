// A damaged follow-up count fails closed, and the looked-at line of a single place reads right in Hindi.
// Invented text and places only.
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { translate } from '@arzi/core/i18n'
import type { ReadingRecord, ReadingResult } from '@arzi/core/reading/contract'
import type { ReadingResultViewProps } from '../../contractReading'
import { ReadingResultView } from './ReadingResultView'

const tKey = (key: string, params?: Readonly<Record<string, string | number>>): string =>
  params === undefined ? key : `${key} ${JSON.stringify(params)}`
const noop = (): void => {}

const summary: ReadingResult = { task: 'summary', question: null, lookedAt: null, unread: [],
  points: [{ heading: 'order', text: 'Suit decreed.', ref: { kind: 'page', n: 3 }, quote: 'The suit is decreed with costs' }],
  notFound: [] }
const followUp = (lookedAt: ReadingResult['lookedAt']): ReadingResult => ({ task: 'followup',
  question: 'What did the notice say?', lookedAt, unread: [],
  points: [{ heading: 'answer', text: 'Notice was served.', ref: { kind: 'page', n: 5 }, quote: 'the notice was served in time' }],
  notFound: [] })

const record = (o: Partial<ReadingRecord> = {}): ReadingRecord => ({
  id: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', name: 'judgment.pdf', createdAt: '2026-01-02T03:04:05.000Z',
  docHidden: [], followUps: { used: 0, limit: 15 }, results: [summary], ...o,
})
const props = (o: Partial<ReadingResultViewProps> = {}): ReadingResultViewProps => ({ t: tKey, record: record(),
  warnAt: 3, busy: false, onAsk: vi.fn(), onCopy: noop, onDownload: noop, ...o })

describe('a damaged follow-up count fails closed', () => {
  it('shows no questions left when only the used count is damaged', () => {
    const broken = { used: Number.NaN, limit: 15 } as { used: number; limit: number }
    render(<ReadingResultView {...props({ record: record({ followUps: broken }) })} />)
    expect(screen.getByText('reading_result.no_left')).toBeTruthy()
    expect(screen.queryByText(/reading_result\.left/)).toBeNull()
    expect((screen.getByRole('button', { name: 'reading_result.ask' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('the looked-at line in Hindi', () => {
  const hai = (key: string, params?: Readonly<Record<string, string | number>>): string =>
    translate('hi', key, params)

  it('reads a single looked-at page in the singular', () => {
    render(<ReadingResultView {...props({ t: hai,
      record: record({ results: [summary, followUp([{ kind: 'page', n: 5 }])] }) })} />)
    expect(screen.getByText('पृष्ठ 5 देखा गया')).toBeTruthy()
    expect(screen.queryByText('पृष्ठ 5 देखे गए')).toBeNull()
  })

  it('keeps the plural for many looked-at pages', () => {
    render(<ReadingResultView {...props({ t: hai,
      record: record({ results: [summary, followUp([{ kind: 'page', n: 5 }, { kind: 'page', n: 6 }])] }) })} />)
    expect(screen.getByText('पृष्ठ 5 और 6 देखे गए')).toBeTruthy()
  })
})
