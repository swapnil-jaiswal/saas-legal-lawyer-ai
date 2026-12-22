// HX3: the panel turns Confirm off when the month's summaries and reviews are used, and says when the count starts
// again. A follow-up on a counted document stays possible. The real panel and the real result view.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract'
import { readingWords } from '@arzi/core/i18n-areas/reading'
import type { ReadingPanelProps, ReadingResultViewProps } from '../../contractReading'
import type { T } from '../../contractNext'
import { readingShared } from '../../app/useReading'
import { askFlow } from './askFlow'
import { ReadingPanel } from './ReadingPanel'
import { ReadingResultView } from './ReadingResultView'

const fill = (text: string, params?: Readonly<Record<string, string | number>>): string =>
  text.replace(/\{(\w+)\}/g, (whole: string, name: string) =>
    params !== undefined && Object.hasOwn(params, name) ? String(params[name]) : whole)
const tEn: T = (key, params) => {
  const entry = readingWords[key]
  return entry === undefined ? key : fill(entry.en, params)
}
const tKey: T = (key, params) => (params === undefined ? key : `${key} ${JSON.stringify(params)}`)

const doc: ReadDocument = { name: 'order.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: 'Text of page one.' }] }

const panelProps = (o: Partial<ReadingPanelProps> = {}): ReadingPanelProps => ({
  t: tEn, open: true, onToggle: vi.fn(), maxPages: 150,
  readFile: vi.fn(async () => ({ ok: true as const, doc })),
  preview: vi.fn(() => ({ pages: [{ ref: { kind: 'page' as const, n: 1 }, text: 'Masked [[PARTY_1]] page.' }], unmaskedHits: [] })),
  onRun: vi.fn(), busy: false, ...o,
})

const pickAndPreview = async (p: ReadingPanelProps): Promise<void> => {
  render(<ReadingPanel {...p} />)
  await userEvent.upload(screen.getByLabelText(tEn('reading.file')), new File(['x'], 'order.pdf', { type: 'application/pdf' }))
  await userEvent.click(await screen.findByRole('button', { name: tEn('reading.preview') }))
}
const confirmButton = (): HTMLButtonElement =>
  screen.getByRole('button', { name: new RegExp(`${tEn('reading.confirm')}|${tEn('reading.working')}`) }) as HTMLButtonElement

const record: ReadingRecord = {
  id: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', name: 'order.pdf', createdAt: '2026-01-02T03:04:05.000Z', docHidden: [],
  followUps: { used: 1, limit: 15 },
  results: [{ task: 'summary', question: null, lookedAt: null, unread: [], notFound: [],
    points: [{ heading: 'order', text: 'Suit decreed.', ref: { kind: 'page', n: 1 }, quote: 'Text of page one.' }] }],
}
const viewProps = (o: Partial<ReadingResultViewProps> = {}): ReadingResultViewProps => ({
  t: tKey, record, warnAt: 3, busy: false, onAsk: vi.fn(), onCopy: vi.fn(), onDownload: vi.fn(), ...o,
})

beforeEach(() => {
  askFlow.clear()
  readingShared.reset()
})

describe('ReadingPanel when the month is used up', () => {
  it('keeps Confirm off, says when the count starts again and sends nothing', async () => {
    readingShared.update({ month: '2026-12', summaryReview: { used: 15, limit: 15, remaining: 0 } })
    const p = panelProps()
    await pickAndPreview(p)
    const button = confirmButton()
    expect(button.disabled).toBe(true)
    const line = screen.getByRole('status').textContent ?? ''
    expect(line).toContain('All summaries and reviews for this month are used.')
    expect(line).toContain('1 January 2027')
    expect(line).toContain('half past five')
    await userEvent.click(button)
    expect(p.onRun).not.toHaveBeenCalled()
  })

  it('names the next month for any month key and falls back when the key is damaged', async () => {
    readingShared.update({ month: '2026-01', summaryReview: { used: 20, limit: 15, remaining: 0 } })
    const p = panelProps()
    await pickAndPreview(p)
    expect(screen.getByRole('status').textContent).toContain('1 February 2026')
    expect(confirmButton().disabled).toBe(true)
  })

  it('turns Confirm off when the limit is zero and says so without a date when the month is missing', async () => {
    readingShared.update({ month: null, summaryReview: { used: 0, limit: 0, remaining: 0 } })
    const p = panelProps()
    await pickAndPreview(p)
    expect(confirmButton().disabled).toBe(true)
    expect(screen.getByRole('status').textContent).toContain('first day of next month')
  })

  it('falls back to plain words for a damaged month key, and stays off', async () => {
    readingShared.update({ month: '2026-13', summaryReview: { used: 15, limit: 15, remaining: 0 } })
    const p = panelProps()
    await pickAndPreview(p)
    expect(confirmButton().disabled).toBe(true)
    expect(screen.getByRole('status').textContent).toContain('first day of next month')
  })

  it('leaves Confirm free when units remain', async () => {
    readingShared.update({ month: '2026-12', summaryReview: { used: 14, limit: 15, remaining: 1 } })
    const p = panelProps()
    await pickAndPreview(p)
    expect(confirmButton().disabled).toBe(false)
    expect(screen.queryByRole('status')).toBeNull()
    await userEvent.click(confirmButton())
    expect(p.onRun).toHaveBeenCalledTimes(1)
  })
})

describe('a follow-up on a counted document while the month is used up', () => {
  it('still lets the question be asked', async () => {
    readingShared.update({ month: '2026-12', summaryReview: { used: 15, limit: 15, remaining: 0 } })
    const p = viewProps()
    render(<ReadingResultView {...p} />)
    const box = screen.getByLabelText('reading_result.question')
    expect((box as HTMLTextAreaElement).disabled).toBe(false)
    await userEvent.type(box, 'What did the court order?')
    const ask = screen.getByRole('button', { name: 'reading_result.ask' }) as HTMLButtonElement
    expect(ask.disabled).toBe(false)
    await userEvent.click(ask)
    expect(p.onAsk).toHaveBeenCalledWith('What did the court order?', record.id)
  })
})
