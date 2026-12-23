// The second paper of a Review is compared to the same caps the client and the relay use: characters and UTF-8
// bytes. Invented text only.
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReadDocument, MaskedPage } from '@arzi/core/reading/contract'
import { READING_PART_MAX_BYTES, READING_REFERENCE_MAX_CHARS } from '@arzi/core/reading/contract'
import type { ReadingPanelProps } from '../../contractReading'
import { ReadingPanel } from './ReadingPanel'

const t = (key: string) => key
const doc: ReadDocument = { name: 'reply.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: 'Reply filed for Zorvan Quillfeather.' }] }
const refDoc: ReadDocument = { name: 'plaint.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: 'Plaint filed by Mirelda Thornbrook.' }] }
const mainPages: MaskedPage[] = [{ ref: { kind: 'page', n: 1 }, text: 'Reply filed for [[PARTY_1]].' }]
// Three-byte letters: inside the character cap, over the byte cap.
const chars = Math.floor(READING_PART_MAX_BYTES / 3) + 1
expect(chars).toBeLessThan(READING_REFERENCE_MAX_CHARS)
const overByteCap: MaskedPage[] = [{ ref: { kind: 'page', n: 1 }, text: 'क'.repeat(chars) }]
const mainFile = new File(['x'], 'reply.pdf', { type: 'application/pdf' })
const refFile = new File(['y'], 'plaint.pdf', { type: 'application/pdf' })

const props = (o: Partial<ReadingPanelProps> = {}): ReadingPanelProps => ({
  t, open: true, onToggle: vi.fn(), maxPages: 150, busy: false, onRun: vi.fn(),
  readFile: vi.fn(async (file: File) => ({ ok: true as const, doc: file.name === refFile.name ? refDoc : doc })),
  preview: vi.fn((d: ReadDocument) => ({ pages: d === refDoc ? overByteCap : mainPages, unmaskedHits: [] })),
  ...o,
})

describe('ReadingPanel, the second paper over the byte cap', () => {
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
})
