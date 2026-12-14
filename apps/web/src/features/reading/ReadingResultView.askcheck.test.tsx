// A held question that carries a number or a visible name part asks for the tick for exactly that question text.
// Invented names and numbers only.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReadingRecord, ReadingResult } from '@arzi/core/reading/contract'
import type { ReadingResultViewProps } from '../../contractReading'
import { askFlow } from './askFlow'
import { ReadingResultView } from './ReadingResultView'

const t = (key: string, params?: Readonly<Record<string, string | number>>) =>
  params === undefined ? key : `${key} ${JSON.stringify(params)}`

const PHONE = ['98', '765', '43210'].join(' ')
const AADHAAR = ['2345', '6789', '0123'].join(' ')
const QUESTION = `Is ${PHONE} his number and ${AADHAAR} his Aadhaar?`

const summary: ReadingResult = { task: 'summary', question: null, lookedAt: null, unread: [], points: [], notFound: [] }
const record = (): ReadingRecord => ({
  id: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', name: 'order.pdf', createdAt: '2026-01-02T03:04:05.000Z',
  docHidden: [], followUps: { used: 0, limit: 15 }, results: [summary],
})
const props = (o: Partial<ReadingResultViewProps> = {}): ReadingResultViewProps => ({
  t, record: record(), warnAt: 3, busy: false, onAsk: vi.fn(), onCopy: vi.fn(), onDownload: vi.fn(), ...o,
})

beforeEach(() => {
  askFlow.clear()
})

describe('a held question with a number or a visible name part', () => {
  it('names the number kinds, never the digits, and sends only after the tick', async () => {
    const onDecide = vi.fn()
    render(<ReadingResultView {...props()} />)
    act(() => askFlow.wait(record().id, { masked: QUESTION, doubtful: [], warnings: ['phone', 'aadhaar_like'] }, onDecide))
    const region = screen.getByRole('region', { name: 'reading_result.ask_preview' })
    expect(region.textContent).toContain(QUESTION)
    expect(region.textContent).toContain('masking.warning.phone')
    expect(region.textContent).toContain('masking.warning.aadhaar_like')
    const warnings = screen.getByRole('list', { name: 'masking.warnings_label' })
    expect(warnings.textContent).not.toContain(PHONE)
    expect(warnings.textContent).not.toContain(AADHAAR)
    const send = screen.getByRole('button', { name: 'reading_result.ask_send' }) as HTMLButtonElement
    expect(send.disabled).toBe(true)
    const box = screen.getByRole('checkbox', { name: 'masking.checked' }) as HTMLInputElement
    await userEvent.click(box)
    expect(send.disabled).toBe(false)
    await userEvent.click(send)
    expect(onDecide).toHaveBeenCalledWith('send')
  })

  it('names a visible part of a name and still asks for the tick', async () => {
    render(<ReadingResultView {...props()} />)
    act(() => askFlow.wait(record().id, { masked: 'Is Qoshelle his name?', doubtful: [], visibleParts: ['Qoshelle'] },
      () => undefined))
    const region = screen.getByRole('region', { name: 'reading_result.ask_preview' })
    expect(region.textContent).toContain('Qoshelle')
    expect(region.textContent).toContain('reading_result.ask_visible_one')
    expect((screen.getByRole('button', { name: 'reading_result.ask_send' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('takes the tick away when the question is changed', async () => {
    render(<ReadingResultView {...props()} />)
    const one = { masked: QUESTION, doubtful: [], warnings: ['phone', 'aadhaar_like'] as const }
    act(() => askFlow.wait(record().id, one, () => undefined))
    await userEvent.click(screen.getByRole('checkbox', { name: 'masking.checked' }))
    expect((screen.getByRole('checkbox', { name: 'masking.checked' }) as HTMLInputElement).checked).toBe(true)
    await userEvent.type(screen.getByLabelText('reading_result.question'), 'Changed question')
    expect(screen.queryByRole('checkbox', { name: 'masking.checked' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'reading_result.ask_preview' })).toBeNull()
  })

  it('shows changed pages and asks for a fresh tick', async () => {
    const onDecide = vi.fn()
    render(<ReadingResultView {...props()} />)
    const pages = [{ ref: { kind: 'page' as const, n: 1 }, text: 'Notice to Harbans Tolwalkar was served.' }]
    act(() => askFlow.wait(record().id, { masked: 'When was notice served?', doubtful: [], pages }, onDecide))
    const region = screen.getByRole('region', { name: 'reading_result.ask_preview' })
    expect(region.textContent).toContain('Notice to Harbans Tolwalkar was served.')
    const send = screen.getByRole('button', { name: 'reading_result.ask_send' }) as HTMLButtonElement
    expect(send.disabled).toBe(true)
    await userEvent.click(screen.getByRole('checkbox', { name: 'masking.checked' }))
    expect(send.disabled).toBe(false)
    await userEvent.click(send)
    expect(onDecide).toHaveBeenCalledWith('send')
  })

  it('asks again for the tick when the preview is replaced with a new one', async () => {
    render(<ReadingResultView {...props()} />)
    const one = { masked: QUESTION, doubtful: [], warnings: ['phone'] as const }
    act(() => askFlow.wait(record().id, one, () => undefined))
    await userEvent.click(screen.getByRole('checkbox', { name: 'masking.checked' }))
    expect((screen.getByRole('checkbox', { name: 'masking.checked' }) as HTMLInputElement).checked).toBe(true)
    act(() => askFlow.wait(record().id, { masked: 'Did [[PARTY_2]] call [[PARTY_1]]?', doubtful: [], forceTick: true },
      () => undefined))
    const box = screen.getByRole('checkbox', { name: 'masking.checked' }) as HTMLInputElement
    expect(box.checked).toBe(false)
    expect((screen.getByRole('button', { name: 'reading_result.ask_send' }) as HTMLButtonElement).disabled).toBe(true)
  })
})
