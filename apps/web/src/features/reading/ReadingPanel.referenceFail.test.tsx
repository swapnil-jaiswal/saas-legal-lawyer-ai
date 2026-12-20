// A second paper that could not be read blocks Preview and Confirm until the advocate replaces or removes it.
// No failed pick may quietly turn a two-paper Review into a one-paper review. Invented names and text only.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReadingPanelProps } from '../../contractReading'
import type { ReadDocument, MaskedPage } from '@arzi/core/reading/contract'
import type { MaskMap } from '@arzi/core/masking'
import { readingShared } from '../../app/useReading'
import { ReadingPanel } from './ReadingPanel'

const t = (key: string) => key
const REF_LABEL = 'reading.reference_label'
const MAIN_TEXT = 'Reply filed for [[PARTY_1]].'
const REF_TEXT = 'Plaint filed by [[PARTY_2]] in the earlier suit.'
const MAIN_MAP: MaskMap = { entries: [{ original: 'Zorvan Quillfeather', token: '[[PARTY_1]]' }] }

const doc: ReadDocument = { name: 'reply.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: 'Reply filed for Zorvan Quillfeather.' }] }
const refDoc: ReadDocument = { name: 'plaint.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: 'Plaint filed by Mirelda Thornbrook.' }] }
const mainPages: MaskedPage[] = [{ ref: { kind: 'page', n: 1 }, text: MAIN_TEXT }]
const refPages: MaskedPage[] = [{ ref: { kind: 'page', n: 1 }, text: REF_TEXT }]
const mainFile = new File(['x'], 'reply.pdf', { type: 'application/pdf' })
const lockedFile = new File(['y'], 'locked.pdf', { type: 'application/pdf' })
const goodRefFile = new File(['z'], 'plaint.pdf', { type: 'application/pdf' })

const props = (o: Partial<ReadingPanelProps> = {}): ReadingPanelProps => ({
  t, open: true, onToggle: vi.fn(), maxPages: 150, busy: false, onRun: vi.fn(),
  readFile: vi.fn(async (file: File) => {
    if (file.name === lockedFile.name) return { ok: false as const, reason: 'password' as const }
    if (file.name === goodRefFile.name) return { ok: true as const, doc: refDoc }
    return { ok: true as const, doc }
  }),
  preview: vi.fn((d: ReadDocument) => ({ pages: d === refDoc ? refPages : mainPages, unmaskedHits: [], maskMap: MAIN_MAP })),
  ...o,
})

const openReview = async (p: ReadingPanelProps): Promise<void> => {
  render(<ReadingPanel {...p} />)
  await userEvent.upload(screen.getByLabelText('reading.file'), mainFile)
  await userEvent.click(await screen.findByRole('button', { name: 'reading.task.review' }))
}
const pickRef = async (file: File): Promise<void> => {
  await userEvent.upload(screen.getByLabelText(REF_LABEL), file)
}

beforeEach(() => {
  readingShared.reset()
})

describe('a failed second-paper pick under Review', () => {
  it('blocks Preview and Confirm with a clear message until the advocate replaces the file', async () => {
    const p = props()
    await openReview(p)
    await pickRef(lockedFile)
    await screen.findByText('reading.error.password')
    expect(screen.getByText('locked.pdf')).toBeTruthy()
    expect(screen.getByText('reading.reference_failed_block')).toBeTruthy()
    const preview = screen.getByRole('button', { name: 'reading.preview' }) as HTMLButtonElement
    const confirm = screen.getByRole('button', { name: 'reading.confirm' }) as HTMLButtonElement
    expect(preview.disabled).toBe(true)
    expect(confirm.disabled).toBe(true)
    expect(p.preview).not.toHaveBeenCalled()

    // Replacing the failed pick with a good file clears the block and lets the two-paper review go ahead.
    await pickRef(goodRefFile)
    await screen.findByText('plaint.pdf')
    expect(screen.queryByText('reading.reference_failed_block')).toBeNull()
    expect((screen.getByRole('button', { name: 'reading.preview' }) as HTMLButtonElement).disabled).toBe(false)
    await userEvent.click(screen.getByRole('button', { name: 'reading.preview' }))
    expect(await screen.findByText(REF_TEXT)).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'reading.confirm' }))
    await waitFor(() => expect(p.onRun).toHaveBeenCalledWith({ doc, docHidden: [], task: 'review', refDoc }))
  })

  it('allows a one-paper Review only after the failed pick is explicitly removed', async () => {
    const p = props()
    await openReview(p)
    await pickRef(lockedFile)
    await screen.findByText('reading.error.password')
    await userEvent.click(screen.getByRole('button', { name: 'reading.reference_remove' }))
    expect(screen.queryByText('locked.pdf')).toBeNull()
    expect(screen.queryByText('reading.error.password')).toBeNull()
    expect(screen.queryByText('reading.reference_failed_block')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'reading.preview' }))
    await userEvent.click(screen.getByRole('button', { name: 'reading.confirm' }))
    await waitFor(() => expect(p.onRun).toHaveBeenCalledTimes(1))
    const args = vi.mocked(p.onRun).mock.calls[0]?.[0]
    expect(args).toEqual({ doc, docHidden: [], task: 'review' })
    expect(args === undefined ? true : 'refDoc' in args).toBe(false)
  })
})
