// P1: the Review button says what the review is, "Review of the other side's draft", and Summary stays the default
// choice with its own hint. The words are read from the real catalogue, so the sentence on the button is the one the
// advocate and a browser test see. Invented names and words only.
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReadingPanelProps } from '../../contractReading'
import type { T } from '../../contractNext'
import { readingWords } from '@arzi/core/i18n-areas/reading'
import { ReadingPanel } from './ReadingPanel'

const fill = (text: string, params?: Readonly<Record<string, string | number>>): string =>
  text.replace(/\{(\w+)\}/g, (whole: string, name: string) =>
    params !== undefined && Object.hasOwn(params, name) ? String(params[name]) : whole)

const tEn: T = (key, params) => {
  const entry = readingWords[key]
  return entry === undefined ? key : fill(entry.en, params)
}

const doc = {
  name: 'reply.pdf',
  source: 'pdf' as const,
  pages: [{ ref: { kind: 'page' as const, n: 1 }, status: 'read' as const, text: 'Text of page one.' }],
}
const panelProps: ReadingPanelProps = {
  t: tEn, open: true, onToggle: vi.fn(), maxPages: 150,
  readFile: vi.fn(async () => ({ ok: true as const, doc })),
  preview: vi.fn(() => ({ pages: [{ ref: { kind: 'page' as const, n: 1 }, text: 'Masked [[PARTY_1]] page.' }],
    unmaskedHits: [] })),
  onRun: vi.fn(), busy: false,
}

const pick = async (): Promise<void> => {
  render(<ReadingPanel {...panelProps} />)
  await userEvent.upload(screen.getByLabelText(tEn('reading.file')),
    new File(['x'], 'reply.pdf', { type: 'application/pdf' }))
}

describe('ReadingPanel Review labels', () => {
  it('names the Review button "Review of the other side\'s draft"', async () => {
    await pick()
    const button = await screen.findByRole('button', { name: "Review of the other side's draft" })
    expect(button).toBeTruthy()
    expect(button.getAttribute('aria-pressed')).toBe('false')
    expect(readingWords['reading.task.review']?.en).toBe("Review of the other side's draft")
  })

  it('keeps Summary as the default choice with the summary hint', async () => {
    await pick()
    const summaryButton = await screen.findByRole('button', { name: 'Summary' })
    expect(summaryButton.getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText(tEn('reading.task.summary_hint'))).toBeTruthy()
    expect(screen.queryByText(tEn('reading.task.review_hint'))).toBeNull()
  })

  it('shows the review hint once the Review choice is pressed', async () => {
    await pick()
    await userEvent.click(await screen.findByRole('button', { name: "Review of the other side's draft" }))
    expect(screen.getByRole('button', { name: "Review of the other side's draft" }).getAttribute('aria-pressed'))
      .toBe('true')
    expect(screen.getByRole('button', { name: 'Summary' }).getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByText(tEn('reading.task.review_hint'))).toBeTruthy()
  })
})
