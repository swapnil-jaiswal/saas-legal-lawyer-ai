// A second paper inside its own caps can still leave too little room for the first paper's single long page:
// the panel names the same refusal the client gives before Confirm, not only after it. Invented text only.
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReadDocument, MaskedPage } from '@arzi/core/reading/contract'
import { READING_REFERENCE_MAX_CHARS } from '@arzi/core/reading/contract'
import type { ReadingPanelProps } from '../../contractReading'
import { ReadingPanel } from './ReadingPanel'

const t = (key: string) => key
const doc: ReadDocument = { name: 'reply.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: 'Reply filed for Zorvan Quillfeather.' }] }
const refDoc: ReadDocument = { name: 'plaint.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: 'Plaint filed by Mirelda Thornbrook.' }] }
// The second paper is exactly at its character cap; the first paper's one page is one character past what is left.
const mainPages: MaskedPage[] = [{ ref: { kind: 'page', n: 1 }, text: 'a'.repeat(READING_REFERENCE_MAX_CHARS + 1) }]
const refPages: MaskedPage[] = [{ ref: { kind: 'page', n: 1 }, text: 'b'.repeat(READING_REFERENCE_MAX_CHARS) }]
const mainFile = new File(['x'], 'reply.pdf', { type: 'application/pdf' })
const refFile = new File(['y'], 'plaint.pdf', { type: 'application/pdf' })

const props = (o: Partial<ReadingPanelProps> = {}): ReadingPanelProps => ({
  t, open: true, onToggle: vi.fn(), maxPages: 150, busy: false, onRun: vi.fn(),
  readFile: vi.fn(async (file: File) => ({ ok: true as const, doc: file.name === refFile.name ? refDoc : doc })),
  preview: vi.fn((d: ReadDocument) => ({ pages: d === refDoc ? refPages : mainPages, unmaskedHits: [] })),
  ...o,
})

describe('ReadingPanel, a second paper inside its caps that leaves no room for the first', () => {
  it('says so at preview time and keeps Confirm off', async () => {
    const p = props()
    render(<ReadingPanel {...p} />)
    await userEvent.upload(screen.getByLabelText('reading.file'), mainFile)
    await userEvent.click(await screen.findByRole('button', { name: 'reading.task.review' }))
    await userEvent.upload(await screen.findByLabelText(/reading\.reference_label|second paper to compare/i), refFile)
    await screen.findByText(refFile.name)
    await userEvent.click(screen.getByRole('button', { name: 'reading.preview' }))
    const alert = await screen.findByText('reading.error.reference_too_long')
    expect(alert.getAttribute('role')).toBe('alert')
    const confirm = screen.getByRole('button', { name: 'reading.confirm' }) as HTMLButtonElement
    expect(confirm.disabled).toBe(true)
  })

  it('keeps Confirm on when both papers fit together', async () => {
    const fitting: MaskedPage[] = [{ ref: { kind: 'page', n: 1 }, text: 'a'.repeat(READING_REFERENCE_MAX_CHARS) }]
    const p = props({ preview: vi.fn((d: ReadDocument) => ({ pages: d === refDoc ? refPages : fitting, unmaskedHits: [] })) })
    render(<ReadingPanel {...p} />)
    await userEvent.upload(screen.getByLabelText('reading.file'), mainFile)
    await userEvent.click(await screen.findByRole('button', { name: 'reading.task.review' }))
    await userEvent.upload(await screen.findByLabelText(/reading\.reference_label|second paper to compare/i), refFile)
    await screen.findByText(refFile.name)
    await userEvent.click(screen.getByRole('button', { name: 'reading.preview' }))
    expect(screen.queryByText('reading.error.reference_too_long')).toBeNull()
  })
})
