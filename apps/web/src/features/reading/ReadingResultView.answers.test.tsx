// S1-FIX: every answer has its own Copy and Word note, with its own question in the text; and a question that waits
// for the advocate is shown as it would go out, with its doubtful words marked. `t` returns the key and its params,
// so the assertions name catalogue keys. Invented names and cases only.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReadingRecord, ReadingResult } from '@arzi/core/reading/contract'
import type { ReadingResultViewProps } from '../../contractReading'
import { askFlow } from './askFlow'
import { ReadingResultView } from './ReadingResultView'

const t = (key: string, params?: Readonly<Record<string, string | number>>) =>
  params === undefined ? key : `${key} ${JSON.stringify(params)}`

const summary: ReadingResult = { task: 'summary', question: null, lookedAt: null, unread: [],
  points: [{ heading: 'order', text: 'Suit decreed.', ref: { kind: 'page', n: 3 }, quote: 'The suit is decreed with costs' }],
  notFound: [] }
const answerOf = (question: string): ReadingResult => ({ task: 'followup', question, lookedAt: null, unread: [],
  points: [{ heading: 'answer', text: 'Notice was served.', ref: { kind: 'page', n: 2 }, quote: 'the notice was served in time' }],
  notFound: [{ heading: 'answer', text: 'Not on the page.', ref: { kind: 'page', n: 1 }, quote: 'a passage that is not there' }] })

const record = (results: ReadingResult[] = [summary, answerOf('What did Tolwalkar say?')]): ReadingRecord => ({
  id: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', name: 'judgment.pdf', createdAt: '2026-01-02T03:04:05.000Z',
  docHidden: [], followUps: { used: 1, limit: 15 }, results,
})

const props = (o: Partial<ReadingResultViewProps> = {}): ReadingResultViewProps => ({ t, record: record(), warnAt: 3,
  busy: false, onAsk: vi.fn(), onCopy: vi.fn(), onDownload: vi.fn(), ...o })

describe('an answer keeps its own Copy and Word note', () => {
  beforeEach(() => {
    askFlow.clear()
  })

  it('copies the answer that was asked for, with its question in the text, not the summary', async () => {
    const p = props()
    render(<ReadingResultView {...p} />)
    const answer = screen.getByRole('region', { name: 'reading_result.your_question {"question":"What did Tolwalkar say?"}' })
    await userEvent.click(within(answer).getByRole('button', { name: /reading_result\.copy_this/ }))
    const copied = vi.mocked(p.onCopy).mock.calls[0]?.[0] ?? ''
    expect(copied).toContain('Question: What did Tolwalkar say?')
    expect(copied).toContain('Notice was served.')
    expect(copied).toContain('a passage that is not there')
    expect(copied).not.toContain('Suit decreed.')
  })

  it('saves that answer as a Word note of its own, never the summary', async () => {
    const p = props()
    render(<ReadingResultView {...p} />)
    const answer = screen.getByRole('region', { name: 'reading_result.your_question {"question":"What did Tolwalkar say?"}' })
    await userEvent.click(within(answer).getByRole('button', { name: /reading_result\.download_this/ }))
    expect(p.onDownload).toHaveBeenCalledWith(p.record.results[1])
  })

  it('keeps the summary buttons carrying the summary', async () => {
    const p = props()
    render(<ReadingResultView {...p} />)
    await userEvent.click(screen.getByRole('button', { name: 'reading_result.copy' }))
    const copied = vi.mocked(p.onCopy).mock.calls[0]?.[0] ?? ''
    expect(copied).toContain('Suit decreed.')
    expect(copied).not.toContain('Notice was served.')
    await userEvent.click(screen.getByRole('button', { name: 'reading_result.download' }))
    expect(p.onDownload).toHaveBeenCalledWith(p.record.results[0])
  })
})

describe('a question that waits for the advocate', () => {
  beforeEach(() => {
    askFlow.clear()
  })

  it('shows the question as it would go out, marks the doubtful words and sends nothing yet', () => {
    const p = props()
    render(<ReadingResultView {...p} />)
    act(() => askFlow.wait(p.record.id, { masked: 'Did the State pay?', doubtful: ['State'] }, () => undefined))
    // The screen reads the waiting question, with its own named region and the doubtful word named in it.
    const region = screen.getByRole('region', { name: 'reading_result.ask_preview' })
    expect(region.textContent).toContain('Did the State pay?')
    expect(region.textContent).toContain('reading_result.ask_doubtful {"words":"State"}')
    // The Ask button is off while the question waits, so the same question is not asked twice.
    expect((screen.getByRole('button', { name: 'reading_result.ask' }) as HTMLButtonElement).disabled).toBe(true)
    expect(p.onAsk).not.toHaveBeenCalled()
  })

  it('offers the two choices, and each one is taken once', async () => {
    const onDecide = vi.fn()
    render(<ReadingResultView {...props()} />)
    const recordId = '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f'
    act(() => askFlow.wait(recordId, { masked: 'Did the State pay?', doubtful: ['State'] }, onDecide))
    await userEvent.click(screen.getByRole('button', { name: 'reading_result.ask_hide_send' }))
    expect(onDecide).toHaveBeenCalledWith('hide')
    expect(screen.queryByRole('region', { name: 'reading_result.ask_preview' })).toBeNull()
  })

  it('drops the waiting question when the advocate does not send it', async () => {
    const onDecide = vi.fn()
    render(<ReadingResultView {...props()} />)
    act(() => askFlow.wait('0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', { masked: 'Did the State pay?', doubtful: ['State'] }, onDecide))
    await userEvent.click(screen.getByRole('button', { name: 'reading_result.ask_cancel' }))
    expect(onDecide).toHaveBeenCalledWith('cancel')
    expect(screen.queryByRole('region', { name: 'reading_result.ask_preview' })).toBeNull()
  })

  it('shows the question as it was sent once a word was replaced', () => {
    const p = props()
    render(<ReadingResultView {...p} />)
    act(() => askFlow.sent(p.record.id, 'What did [[PARTY_1]] say?'))
    expect(screen.getByRole('status').textContent).toContain('What did [[PARTY_1]] say?')
  })

  it('shows nothing of another reading, so two readings in one draft stay apart', () => {
    const p = props()
    act(() => askFlow.wait('11111111-2222-4333-8444-555555555555', { masked: 'Other question', doubtful: ['Other'] }, () => undefined))
    render(<ReadingResultView {...p} />)
    expect(screen.queryByRole('region', { name: 'reading_result.ask_preview' })).toBeNull()
  })
})
