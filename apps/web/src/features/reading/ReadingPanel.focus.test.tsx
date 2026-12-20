// P7 PANEL: the optional focus input before a summary, at most 300 characters, passed only for a summary.
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReadingPanelProps } from '../../contractReading'
import type { ReadDocument } from '@arzi/core/reading/contract'
import { MAX_FOCUS_CHARS } from '@arzi/core/reading/contract'
import { ReadingPanel } from './ReadingPanel'

const t = (key: string) => key
const doc: ReadDocument = { name: 'reply.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: 'Text of page one.' }] }
const props = (o: Partial<ReadingPanelProps> = {}): ReadingPanelProps => ({ t, open: true, onToggle: vi.fn(),
  maxPages: 150, readFile: vi.fn(async () => ({ ok: true as const, doc })), busy: false, onRun: vi.fn(),
  preview: vi.fn(() => ({ pages: [{ ref: { kind: 'page' as const, n: 1 }, text: 'Masked page.' }], unmaskedHits: [] })),
  ...o })
const pick = async (p: ReadingPanelProps) => {
  render(<ReadingPanel {...p} />)
  await userEvent.upload(screen.getByLabelText('reading.file'), new File(['x'], 'reply.pdf', { type: 'application/pdf' }))
}
const runSummary = async (p: ReadingPanelProps) => {
  await pick(p)
  await userEvent.click(screen.getByRole('button', { name: 'reading.preview' }))
  await userEvent.click(screen.getByRole('button', { name: 'reading.confirm' }))
}

describe('ReadingPanel: the optional focus of a summary', () => {
  it('offers the focus input, capped at 300 characters, only under Summary', async () => {
    await pick(props())
    const input = (await screen.findByLabelText('reading.focus_label')) as HTMLTextAreaElement
    expect(input.maxLength).toBe(MAX_FOCUS_CHARS)
    expect(MAX_FOCUS_CHARS).toBe(300)
    await userEvent.click(screen.getByRole('button', { name: 'reading.task.review' }))
    expect(screen.queryByLabelText('reading.focus_label')).toBeNull()
  })

  it('leaves the focus out when it is blank', async () => {
    const p = props()
    await runSummary(p)
    expect(p.onRun).toHaveBeenCalledWith({ doc, docHidden: [], task: 'summary' })
  })

  it('passes the typed focus on Confirm', async () => {
    const q = props()
    await pick(q)
    await userEvent.type(await screen.findByLabelText('reading.focus_label'), '  eviction of a tenant  ')
    await userEvent.click(screen.getByRole('button', { name: 'reading.preview' }))
    await userEvent.click(screen.getByRole('button', { name: 'reading.confirm' }))
    expect(q.onRun).toHaveBeenCalledWith({ doc, docHidden: [], task: 'summary', focus: 'eviction of a tenant' })
  })
})
