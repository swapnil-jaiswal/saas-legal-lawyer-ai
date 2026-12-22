// S1-10 RESULT VIEW: must turn green. `t` returns the key and its params, so the tests name catalogue keys.
import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReadingRecord } from '@arzi/core/reading/contract'
import { readingResultWords } from '@arzi/core/i18n-areas/reading_result'
import type { ReadingResultViewProps } from '../../contractReading'
import { ReadingResultView, describePlaces } from './ReadingResultView'

const t = (key: string, params?: Readonly<Record<string, string | number>>) =>
  params === undefined ? key : `${key} ${JSON.stringify(params)}`
const record = (used = 0): ReadingRecord => ({ id: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', name: 'j.pdf', createdAt: '2026-01-02T03:04:05.000Z',
  docHidden: [], followUps: { used, limit: 15 }, results: [{ task: 'summary', question: null, lookedAt: null,
    unread: [{ kind: 'page', n: 4 }, { kind: 'page', n: 9 }],
    points: [{ heading: 'order', text: 'Suit decreed.', ref: { kind: 'page', n: 3 }, quote: 'The suit is decreed with costs' }],
    notFound: [{ heading: 'findings', text: 'Invented finding.', ref: { kind: 'page', n: 2 }, quote: 'not on the page at all' }] }] })
const props = (o: Partial<ReadingResultViewProps> = {}): ReadingResultViewProps => ({ t, record: record(), warnAt: 3, busy: false,
  onAsk: vi.fn(), onCopy: vi.fn(), onDownload: vi.fn(), ...o })

describe('ReadingResultView', () => {
  it('names the pages not read at the top', () => {
    render(<ReadingResultView {...props()} />)
    expect(screen.getByText(/reading_result\.unread/)).toBeTruthy()
  })
  it('keeps points not found apart from the good ones', () => {
    render(<ReadingResultView {...props()} />)
    const good = screen.getByRole('region', { name: 'reading_result.points' })
    const bad = screen.getByRole('region', { name: 'reading_result.not_found' })
    expect(good.textContent).toContain('Suit decreed.')
    expect(good.textContent).toContain('The suit is decreed with costs')
    expect(good.textContent).not.toContain('Invented finding.')
    expect(within(bad).getByText(/Invented finding\./)).toBeTruthy()
  })
  it('asks a follow-up, warns when few remain and stops at none', async () => {
    const onAsk = vi.fn()
    const { rerender } = render(<ReadingResultView {...props({ onAsk, record: record(12) })} />)
    expect(screen.getByRole('status').textContent).toContain('reading_result.few_left')
    await userEvent.type(screen.getByLabelText('reading_result.question'), 'Was rent paid?')
    await userEvent.click(screen.getByRole('button', { name: 'reading_result.ask' }))
    expect(onAsk).toHaveBeenCalledWith('Was rent paid?', record(12).id)
    rerender(<ReadingResultView {...props({ onAsk, record: record(15) })} />)
    expect((screen.getByRole('button', { name: 'reading_result.ask' }) as HTMLButtonElement).disabled).toBe(true)
  })
  it('copies and downloads', async () => {
    const p = props()
    render(<ReadingResultView {...p} />)
    await userEvent.click(screen.getByRole('button', { name: 'reading_result.copy' }))
    expect(vi.mocked(p.onCopy).mock.calls[0]?.[0]).toContain('The suit is decreed with costs')
    await userEvent.click(screen.getByRole('button', { name: 'reading_result.download' }))
    expect(p.onDownload).toHaveBeenCalledWith(p.record.results[0])
  })
  it('describePlaces uses the catalogue for one and many places', () => {
    expect(describePlaces(t, [])).toBe('')
    expect(describePlaces(t, [{ kind: 'page', n: 4 }])).toContain('4')
    expect(describePlaces(t, [{ kind: 'page', n: 4 }, { kind: 'page', n: 9 }])).toContain('9')
  })
})

describe('reading_result catalogue', () => {
  it('has every key in English and Hindi', () => {
    for (const k of ['reading_result.unread', 'reading_result.points', 'reading_result.not_found', 'reading_result.question',
      'reading_result.ask', 'reading_result.few_left', 'reading_result.copy', 'reading_result.download', 'reading_result.ai_note'])
      expect(Object.keys(readingResultWords)).toContain(k)
    for (const v of Object.values(readingResultWords)) { expect(v.hi.length).toBeGreaterThan(0); expect(v.en).not.toMatch(/[—–]|, and /) }
  })
})

describe('ReadingResultView: a result cut at the output limit', () => {
  it('shows the result with a plain line that it is not complete', () => {
    const base = record();
    const cutRecord: ReadingRecord = { ...base, results: [
      { ...(base.results[0]!), incomplete: true } as ReadingRecord['results'][number],
    ] };
    render(<ReadingResultView {...props({ record: cutRecord })} />);
    expect(screen.getByText('reading_result.incomplete')).toBeTruthy()
  })

  it('shows no such line for a complete result', () => {
    render(<ReadingResultView {...props()} />);
    expect(screen.queryByText('reading_result.incomplete')).toBeNull()
  })
})
