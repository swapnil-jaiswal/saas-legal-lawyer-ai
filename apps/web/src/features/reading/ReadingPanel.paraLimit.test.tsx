// A Word or text file has paragraphs, not pages: the page allowance must not block a long .docx. Invented text only.
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReadingPanelProps } from '../../contractReading'
import type { ReadDocument } from '@arzi/core/reading/contract'
import { ReadingPanel } from './ReadingPanel'

const t = (key: string) => key
const para = (n: number) => ({ ref: { kind: 'para' as const, n }, status: 'read' as const, text: `Para ${n}.` })
const docx: ReadDocument = { name: 'reply.docx', source: 'docx', pages: [para(1), para(2), para(3)] }

const props = (o: Partial<ReadingPanelProps> = {}): ReadingPanelProps => ({
  t, open: true, onToggle: vi.fn(), maxPages: 1, busy: false, onRun: vi.fn(),
  readFile: vi.fn(async () => ({ ok: true as const, doc: docx })),
  preview: vi.fn(() => ({ pages: [{ ref: { kind: 'para' as const, n: 1 }, text: 'Masked page.' }], unmaskedHits: [] })),
  ...o,
})

describe('ReadingPanel: the page limit and a Word file', () => {
  it('does not call a Word file of three paragraphs over the page limit, and still lets it be sent', async () => {
    const p = props()
    render(<ReadingPanel {...p} />)
    await userEvent.upload(screen.getByLabelText('reading.file'), new File(['x'], 'reply.docx'))
    await screen.findByRole('button', { name: 'reading.task.summary' })
    expect(screen.queryByText('reading.over_limit')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'reading.preview' }))
    const confirm = screen.getByRole('button', { name: 'reading.confirm' }) as HTMLButtonElement
    expect(confirm.disabled).toBe(false)
    await userEvent.click(confirm)
    expect(p.onRun).toHaveBeenCalledWith({ doc: docx, docHidden: [], task: 'summary' })
  })
})
