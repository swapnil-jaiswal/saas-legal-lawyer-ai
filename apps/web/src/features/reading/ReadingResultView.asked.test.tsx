// A follow-up question that brought no answer comes back into the box, and one unread page is named in the singular.
// Invented data only.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReadingRecord, ReadingResult } from '@arzi/core/reading/contract'
import { readingResultWords } from '../../../../../packages/core/src/i18n-areas/reading_result'
import type { ReadingResultViewProps } from '../../contractReading'
import { askFlow } from './askFlow'
import { ReadingResultView } from './ReadingResultView'

const t = (key: string, params?: Readonly<Record<string, string | number>>): string => {
  let text = (readingResultWords as Record<string, { en: string }>)[key]?.en ?? key
  for (const [name, value] of Object.entries(params ?? {})) text = text.replace(`{${name}}`, String(value))
  return text
}
const summary: ReadingResult = { task: 'summary', question: null, lookedAt: null, unread: [], points: [], notFound: [] }
const QUESTION = 'What was said about rent?'
const answer: ReadingResult = { ...summary, task: 'followup', question: QUESTION }
const record = (results: ReadingResult[]): ReadingRecord => ({
  id: 'a1111111-2222-4333-8444-555555555555', name: 'plaint.pdf', createdAt: '2026-01-02T03:04:05.000Z',
  docHidden: [], followUps: { used: 0, limit: 15 }, results,
})
const props = (o: Partial<ReadingResultViewProps> = {}): ReadingResultViewProps => ({
  t, record: record([summary]), warnAt: 3, busy: false, onAsk: vi.fn(() => true), onCopy: vi.fn(), onDownload: vi.fn(), ...o,
})
// The hook says which question is on its way, and that the screen is busy.
const onItsWay = (question: string | null) => act(() => askFlow.asking(question === null ? null : { recordId: record([]).id, question }))
const box = () => screen.getByLabelText(t('reading_result.question'))
const ask = async () => {
  await userEvent.type(box(), QUESTION)
  await userEvent.click(screen.getByRole('button', { name: t('reading_result.ask') }))
  expect(box()).toHaveValue('')
}

afterEach(() => { cleanup(); act(() => askFlow.clear()) })

describe('a follow-up question that was taken', () => {
  it('comes back when the call fails, and goes when Try again brings the answer', async () => {
    const { rerender } = render(<ReadingResultView {...props()} />)
    await ask()
    onItsWay(QUESTION)
    rerender(<ReadingResultView {...props({ busy: true })} />)
    expect(box()).toHaveValue('')
    onItsWay(null)
    rerender(<ReadingResultView {...props()} />)
    expect(box()).toHaveValue(QUESTION)
    onItsWay(QUESTION)
    rerender(<ReadingResultView {...props({ busy: true })} />)
    rerender(<ReadingResultView {...props({ record: record([summary, answer]) })} />)
    expect(box()).toHaveValue('')
  })

  it('stays away once it is answered', async () => {
    const { rerender } = render(<ReadingResultView {...props()} />)
    await ask()
    onItsWay(QUESTION)
    rerender(<ReadingResultView {...props({ busy: true })} />)
    rerender(<ReadingResultView {...props({ record: record([summary, answer]) })} />)
    expect(box()).toHaveValue('')
  })

  it('is not filled in again after the advocate clears it', async () => {
    const { rerender } = render(<ReadingResultView {...props()} />)
    await ask()
    onItsWay(QUESTION)
    rerender(<ReadingResultView {...props({ busy: true })} />)
    onItsWay(null)
    rerender(<ReadingResultView {...props()} />)
    await userEvent.clear(box())
    onItsWay(QUESTION)
    rerender(<ReadingResultView {...props({ busy: true })} />)
    onItsWay(null)
    rerender(<ReadingResultView {...props()} />)
    expect(box()).toHaveValue('')
  })

  it('is not touched when Try again sends an older question', async () => {
    const { rerender } = render(<ReadingResultView {...props()} />)
    await ask()
    onItsWay(QUESTION)
    onItsWay(null)
    expect(box()).toHaveValue(QUESTION)
    onItsWay('An older question')
    rerender(<ReadingResultView {...props({ busy: true })} />)
    expect(box()).toHaveValue(QUESTION)
    onItsWay(null)
    rerender(<ReadingResultView {...props({ record: record([summary, { ...answer, question: 'An older question' }]) })} />)
    expect(box()).toHaveValue(QUESTION)
  })

  it('comes back when the question is cancelled at its preview', async () => {
    const id = record([]).id
    const onAsk = vi.fn(() => { askFlow.wait(id, { masked: QUESTION, doubtful: ['rent'] }, () => undefined); return true })
    render(<ReadingResultView {...props({ onAsk })} />)
    await userEvent.type(box(), QUESTION)
    await userEvent.click(screen.getByRole('button', { name: t('reading_result.ask') }))
    act(() => askFlow.choose('cancel'))
    expect(box()).toHaveValue(QUESTION)
  })

  it('can be reworded while its preview waits, and leaves the box when it is sent', async () => {
    const id = record([]).id
    const onAsk = vi.fn(() => { askFlow.wait(id, { masked: QUESTION, doubtful: ['rent'] }, () => undefined); return true })
    const { rerender } = render(<ReadingResultView {...props({ onAsk })} />)
    await userEvent.type(box(), QUESTION)
    await userEvent.click(screen.getByRole('button', { name: t('reading_result.ask') }))
    expect(box()).toHaveValue(QUESTION)
    await userEvent.type(box(), '!')
    expect(box()).toHaveValue(`${QUESTION}!`)
    await userEvent.clear(box())
    expect(box()).toHaveValue('')
    await userEvent.type(box(), QUESTION)
    await userEvent.click(screen.getByRole('button', { name: t('reading_result.ask') }))
    act(() => askFlow.choose('send'))
    onItsWay(QUESTION)
    rerender(<ReadingResultView {...props({ onAsk, busy: true })} />)
    expect(box()).toHaveValue('')
  })
})

describe('the line on pages that were not read', () => {
  it.each([[[4], 'Page 4 was not read'], [[4, 9], 'Pages 4 and 9 were not read']])('%j', (pages, words) => {
    render(<ReadingResultView {...props({ record: record([{ ...summary, unread: pages.map((n) => ({ kind: 'page' as const, n })) }]) })} />)
    expect(screen.getByText(words)).toBeInTheDocument()
  })
})
