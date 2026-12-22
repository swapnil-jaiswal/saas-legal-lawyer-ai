// The result view hands its own reading's id to onAsk, so a question is tied to the reading it was typed under.
// Invented names and text only.
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReadingRecord, ReadingResult } from '@arzi/core/reading/contract'
import type { ReadingResultViewProps } from '../../contractReading'
import { ReadingResultView } from './ReadingResultView'

const t = (key: string): string => key
const RECORD_ID = '5c1e7a9d-2b3f-4e8a-9d6c-7f0a1b2c3d4e'
const summary: ReadingResult = { task: 'summary', question: null, lookedAt: null, unread: [],
  points: [{ heading: 'order', text: 'Suit decreed.', ref: { kind: 'page', n: 3 }, quote: 'The suit is decreed' }],
  notFound: [] }
const record: ReadingRecord = { id: RECORD_ID, name: 'judgment.pdf', createdAt: '2026-01-02T03:04:05.000Z',
  docHidden: [], followUps: { used: 0, limit: 15 }, results: [summary] }
const props = (o: Partial<ReadingResultViewProps> = {}): ReadingResultViewProps => ({ t, record, warnAt: 3,
  busy: false, onAsk: vi.fn(), onCopy: vi.fn(), onDownload: vi.fn(), ...o })

describe('the question carries the id of the reading it was typed under', () => {
  it('passes its own record id with the question', async () => {
    const p = props()
    render(<ReadingResultView {...p} />)
    await userEvent.type(screen.getByLabelText('reading_result.question'), 'When was notice served?')
    await userEvent.click(screen.getByRole('button', { name: 'reading_result.ask' }))
    expect(p.onAsk).toHaveBeenCalledTimes(1)
    expect(p.onAsk).toHaveBeenCalledWith('When was notice served?', RECORD_ID)
  })

  it('keeps the typed question in the box when it was refused, and clears it when it was taken', async () => {
    const onAsk = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true)
    render(<ReadingResultView {...props({ onAsk })} />)
    const box = screen.getByLabelText('reading_result.question')
    await userEvent.type(box, 'When was notice served?')
    await userEvent.click(screen.getByRole('button', { name: 'reading_result.ask' }))
    expect(box).toHaveValue('When was notice served?')
    await userEvent.click(screen.getByRole('button', { name: 'reading_result.ask' }))
    expect(box).toHaveValue('')
  })
})
