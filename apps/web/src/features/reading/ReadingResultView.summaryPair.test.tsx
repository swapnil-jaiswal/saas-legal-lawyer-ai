// FX5: with an answer on the screen, the top Copy and Word buttons still carry the summary. They must say so, so an
// advocate who presses the first of them knows what the clipboard holds. `t` returns the key, so the assertions name
// catalogue keys. Invented names and cases only.
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReadingRecord, ReadingResult } from '@arzi/core/reading/contract'
import type { ReadingResultViewProps } from '../../contractReading'
import { ReadingResultView } from './ReadingResultView'

const t = (key: string, params?: Readonly<Record<string, string | number>>) =>
  params === undefined ? key : `${key} ${JSON.stringify(params)}`

const summary: ReadingResult = { task: 'summary', question: null, lookedAt: null, unread: [],
  points: [{ heading: 'order', text: 'Suit decreed.', ref: { kind: 'page', n: 3 }, quote: 'The suit is decreed with costs' }],
  notFound: [] }
const answer: ReadingResult = { task: 'followup', question: 'Was notice served?', lookedAt: null, unread: [],
  points: [{ heading: 'answer', text: 'Notice was served.', ref: { kind: 'page', n: 2 }, quote: 'the notice was served' }],
  notFound: [] }

const record = (results: ReadingResult[]): ReadingRecord => ({
  id: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', name: 'judgment.pdf', createdAt: '2026-01-02T03:04:05.000Z',
  docHidden: [], followUps: { used: 1, limit: 15 }, results,
})
const props = (o: Partial<ReadingResultViewProps> = {}): ReadingResultViewProps => ({ t, record: record([summary]),
  warnAt: 3, busy: false, onAsk: vi.fn(), onCopy: vi.fn(), onDownload: vi.fn(), ...o })

describe('the top Copy and Word buttons beside an answer', () => {
  it('say that they carry the summary, and still carry it', async () => {
    const p = props({ record: record([summary, answer]) })
    render(<ReadingResultView {...p} />)
    // The line says what the two buttons give, and each button is described by it.
    const note = screen.getByText('reading_result.summary_pair')
    expect(note.textContent).toBe('reading_result.summary_pair')
    const copy = screen.getByRole('button', { name: 'reading_result.copy' })
    expect(copy.getAttribute('aria-describedby')).toBe(note.id)
    const download = screen.getByRole('button', { name: 'reading_result.download' })
    expect(download.getAttribute('aria-describedby')).toBe(note.id)
    await userEvent.click(copy)
    expect(String(vi.mocked(p.onCopy).mock.calls[0]?.[0])).toContain('Suit decreed.')
    expect(String(vi.mocked(p.onCopy).mock.calls[0]?.[0])).not.toContain('Notice was served.')
  })

  it('say nothing extra when the summary is the only result', () => {
    render(<ReadingResultView {...props()} />)
    expect(screen.queryByText('reading_result.summary_pair')).toBeNull()
    expect(screen.getByRole('button', { name: 'reading_result.copy' }).getAttribute('aria-describedby')).toBeNull()
  })
})
