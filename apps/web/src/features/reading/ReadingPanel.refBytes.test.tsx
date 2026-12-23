// A second paper of Hindi text can fit the character cap and still pass the byte cap the client applies: the panel
// must say so before the tick, as it does for a paper over the character cap. Invented text only.
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReadingPanelProps } from '../../contractReading'
import type { ReadDocument, MaskedPage } from '@arzi/core/reading/contract'
import { READING_PART_MAX_BYTES, READING_REFERENCE_MAX_CHARS } from '@arzi/core/reading/contract'
import { ReadingPanel } from './ReadingPanel'

const t = (key: string) => key
const doc: ReadDocument = { name: 'reply.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: 'Reply filed for Zorvan Quillfeather.' }] }
const refDoc: ReadDocument = { name: 'plaint.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: 'Plaint filed by Mirelda Thornbrook.' }] }
const mainPages: MaskedPage[] = [{ ref: { kind: 'page', n: 1 }, text: 'Reply filed for [[PARTY_1]].' }]
// Hindi letters, three bytes each: under the character cap, over the byte cap.
const hindiChars = Math.floor(READING_PART_MAX_BYTES / 3) + 1
const refPages: MaskedPage[] = [{ ref: { kind: 'page', n: 1 }, text: 'क'.repeat(hindiChars) }]
const mainFile = new File(['x'], 'reply.pdf', { type: 'application/pdf' })
const refFile = new File(['y'], 'plaint.pdf', { type: 'application/pdf' })

const props = (): ReadingPanelProps => ({
  t, open: true, onToggle: vi.fn(), maxPages: 150, busy: false, onRun: vi.fn(),
  readFile: vi.fn(async (file: File) => ({ ok: true as const, doc: file.name === refFile.name ? refDoc : doc })),
  preview: vi.fn((d: ReadDocument) => ({ pages: d === refDoc ? refPages : mainPages, unmaskedHits: [] })),
})

describe('ReadingPanel: a second paper over the byte cap', () => {
  it('says the second paper is too long and keeps Confirm off', async () => {
    expect(hindiChars).toBeLessThanOrEqual(READING_REFERENCE_MAX_CHARS)
    const p = props()
    render(<ReadingPanel {...p} />)
    await userEvent.upload(screen.getByLabelText('reading.file'), mainFile)
    await userEvent.click(await screen.findByRole('button', { name: 'reading.task.review' }))
    await userEvent.upload(await screen.findByLabelText('reading.reference_label'), refFile)
    await screen.findByText(refFile.name)
    await userEvent.click(screen.getByRole('button', { name: 'reading.preview' }))
    expect(screen.getByText('reading.error.reference_too_long')).toBeTruthy()
    const confirm = screen.getByRole('button', { name: 'reading.confirm' }) as HTMLButtonElement
    expect(confirm.disabled).toBe(true)
    await userEvent.click(confirm)
    expect(p.onRun).not.toHaveBeenCalled()
  })
})
