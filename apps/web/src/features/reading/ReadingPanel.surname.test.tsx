// S1-FIX: a surname that stands alone in the preview. It is never hidden by itself: the panel lists it, marked, and one
// press hides every one of them. `t` returns the key, so the assertions name catalogue keys. Invented names only.
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReadingPanelProps } from '../../contractReading'
import type { ReadDocument, MaskedPage } from '@arzi/core/reading/contract'
import { ReadingPanel } from './ReadingPanel'

// The keys are what the tests name, and a key with a count or a list in it shows that list, so the words are visible.
const t = ((key: string, params?: Record<string, unknown>) =>
  (params === undefined ? key : `${key} ${String(params['words'] ?? params['n'] ?? '')}`)) as unknown as ReadingPanelProps['t']
const doc: ReadDocument = { name: 'judgment.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: 'Notice was issued to H. Tolwalkar of Chandpur.' },
] }
const masked = (text: string): MaskedPage => ({ ref: { kind: 'page', n: 1 }, text })

/** A preview that answers as the hook does: the surname list shrinks once the words are hidden for this document. */
const previewOf = () => vi.fn((_doc: ReadDocument, hidden: string[]) => ({
  pages: [masked(hidden.length === 0 ? 'Notice was issued to H. Tolwalkar of Chandpur.' : 'Notice was issued to [[PARTY_2]] of Chandpur.')],
  unmaskedHits: [],
  surnameWords: hidden.length === 0 ? ['H. Tolwalkar'] : [],
}))

const props = (o: Partial<ReadingPanelProps> = {}): ReadingPanelProps => ({
  t, open: true, onToggle: vi.fn(), maxPages: 150, busy: false, onRun: vi.fn(),
  readFile: vi.fn(async () => ({ ok: true as const, doc })), preview: previewOf(), ...o,
})

const pick = async (p: ReadingPanelProps): Promise<void> => {
  render(<ReadingPanel {...p} />)
  await userEvent.upload(screen.getByLabelText('reading.file'), new File(['x'], 'judgment.pdf', { type: 'application/pdf' }))
}

describe('a surname that stands alone before sending', () => {
  it('lists the word, marked, and does not hide it by itself', async () => {
    const p = props()
    await pick(p)
    await userEvent.click(await screen.findByRole('button', { name: 'reading.preview' }))
    const marked = screen.getByRole('group', { name: 'reading.surname_heading' })
    expect(marked.textContent).toContain('reading.surname_warn')
    expect(marked.textContent).toContain('H. Tolwalkar')
    // Nothing was hidden for the advocate: the pages still hold the word, and confirm waits for the tick.
    expect(p.preview).toHaveBeenLastCalledWith(doc, [], undefined, undefined, expect.any(Function))
    expect(screen.getByRole('region', { name: 'reading.what_is_sent' }).textContent).toContain('H. Tolwalkar')
    const confirm = screen.getByRole('button', { name: 'reading.confirm' })
    expect(confirm).toBeDisabled()
    await userEvent.click(screen.getByRole('checkbox', { name: 'masking.checked' }))
    expect(confirm).toBeEnabled()
    // Another task shows another preview, and a tick for the old one does not count for it.
    await userEvent.click(screen.getByRole('button', { name: 'reading.task.review' }))
    await userEvent.click(screen.getByRole('button', { name: 'reading.preview' }))
    expect(screen.getByRole('button', { name: 'reading.confirm' })).toBeDisabled()
    expect(p.onRun).not.toHaveBeenCalled()
  })

  it('hides every one of them with one press, and shows the pages again as they now stand', async () => {
    const p = props()
    await pick(p)
    await userEvent.click(await screen.findByRole('button', { name: 'reading.preview' }))
    await userEvent.click(screen.getByRole('button', { name: 'reading.surname_hide_all' }))
    expect(p.preview).toHaveBeenLastCalledWith(doc, ['H. Tolwalkar'], undefined, undefined, expect.any(Function))
    const region = screen.getByRole('region', { name: 'reading.what_is_sent' })
    expect(region.textContent).not.toContain('H. Tolwalkar')
    expect(region.textContent).toContain('[[PARTY_2]]')
    expect(screen.queryByRole('group', { name: 'reading.surname_heading' })).toBeNull()
    // And the run carries the words that were hidden, so the follow-up masks them too.
    await userEvent.click(screen.getByRole('button', { name: 'reading.confirm' }))
    expect(p.onRun).toHaveBeenCalledWith({ doc, docHidden: ['H. Tolwalkar'], task: 'summary' })
  })

  it('shows nothing when the preview lists no shortened name', async () => {
    const p = props({ preview: vi.fn(() => ({ pages: [masked('Masked [[PARTY_1]] page.')], unmaskedHits: [] })) })
    await pick(p)
    await userEvent.click(await screen.findByRole('button', { name: 'reading.preview' }))
    expect(screen.queryByRole('group', { name: 'reading.surname_heading' })).toBeNull()
  })
})
