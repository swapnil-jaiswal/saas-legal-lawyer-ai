// S1-9 PANEL: must turn green. `t` returns the key, so the tests name catalogue keys (area reading.*).
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReadingPanelProps } from '../../contractReading'
import type { ReadDocument } from '@arzi/core/reading/contract'
import { readingWords } from '@arzi/core/i18n-areas/reading'
import { ReadingPanel } from './ReadingPanel'

const t = (key: string) => key
const doc: ReadDocument = { name: 'reply.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: 'Text of page one.' },
  { ref: { kind: 'page', n: 4 }, status: 'scanned', text: '' }] }
const props = (o: Partial<ReadingPanelProps> = {}): ReadingPanelProps => ({ t, open: true, onToggle: vi.fn(), maxPages: 150,
  readFile: vi.fn(async () => ({ ok: true as const, doc })), busy: false, onRun: vi.fn(),
  preview: vi.fn(() => ({ pages: [{ ref: { kind: 'page' as const, n: 1 }, text: 'Masked [[PARTY_1]] page.' }], unmaskedHits: [] })), ...o })
const pick = async (p: ReadingPanelProps) => {
  render(<ReadingPanel {...p} />)
  await userEvent.upload(screen.getByLabelText('reading.file'), new File(['x'], 'reply.pdf', { type: 'application/pdf' }))
}

describe('ReadingPanel', () => {
  it('is closed by default behind one button and opens with the keyboard', async () => {
    const onToggle = vi.fn()
    render(<ReadingPanel {...props({ open: false, onToggle })} />)
    expect(screen.queryByLabelText('reading.file')).toBeNull()
    screen.getByRole('button', { name: 'reading.open' }).focus()
    await userEvent.keyboard('{Enter}')
    expect(onToggle).toHaveBeenCalledTimes(1)
  })
  it('lists the pages not read after a file is read', async () => {
    await pick(props())
    expect(await screen.findByText(/reading\.unread/)).toBeTruthy()
  })
  it('shows the masked pages exactly and runs only after confirm', async () => {
    const p = props()
    await pick(p)
    await userEvent.click(await screen.findByRole('button', { name: 'reading.task.review' }))
    await userEvent.click(screen.getByRole('button', { name: 'reading.preview' }))
    expect(screen.getByRole('region', { name: 'reading.what_is_sent' }).textContent).toContain('Masked [[PARTY_1]] page.')
    expect(p.onRun).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'reading.confirm' }))
    expect(p.onRun).toHaveBeenCalledWith({ doc, docHidden: [], task: 'review' })
  })
  it('passes words hidden for this document to the preview and the run', async () => {
    const p = props()
    await pick(p)
    await userEvent.type(await screen.findByLabelText('reading.hide_word'), 'Qutubpur')
    await userEvent.click(screen.getByRole('button', { name: 'reading.hide_it' }))
    await userEvent.click(screen.getByRole('button', { name: 'reading.preview' }))
    expect(p.preview).toHaveBeenLastCalledWith(doc, ['Qutubpur'], undefined, undefined, expect.any(Function))
    await userEvent.click(screen.getByRole('button', { name: 'reading.confirm' }))
    expect(p.onRun).toHaveBeenCalledWith({ doc, docHidden: ['Qutubpur'], task: 'summary' })
  })
  it('blocks confirm while names are not masked', async () => {
    await pick(props({ preview: vi.fn(() => ({ pages: [], unmaskedHits: ['Tolwalkar'] })) }))
    await userEvent.click(await screen.findByRole('button', { name: 'reading.preview' }))
    expect((screen.getByRole('button', { name: 'reading.confirm' }) as HTMLButtonElement).disabled).toBe(true)
  })
  it('shows a plain error sentence for a file it cannot read', async () => {
    await pick(props({ readFile: vi.fn(async () => ({ ok: false as const, reason: 'password' as const })) }))
    expect((await screen.findByRole('alert')).textContent).toContain('reading.error.password')
  })
})

describe('reading catalogue', () => {
  it('has every key in English and Hindi, plain words, no dashes', () => {
    const keys = Object.keys(readingWords)
    for (const k of ['reading.open', 'reading.file', 'reading.preview', 'reading.confirm', 'reading.what_is_sent',
      'reading.error.password', 'reading.error.damaged', 'reading.error.too_large', 'reading.error.too_many_pages',
      'reading.error.unsupported', 'reading.error.empty', 'reading.error.nothing_readable', 'reading.task.summary',
      'reading.task.review', 'reading.hide_word', 'reading.hide_it', 'reading.unread']) expect(keys).toContain(k)
    for (const [k, v] of Object.entries(readingWords)) {
      expect(k.startsWith('reading.')).toBe(true)
      expect(v.en.length).toBeGreaterThan(0); expect(v.hi.length).toBeGreaterThan(0)
      expect(v.en).not.toMatch(/[—–]|, and /)
    }
  })
})
