// P9 contract (decision 10, reading/contract.ts): red until the panel offers the second paper. Invented text only.
// `t` returns the key, so the second picker is found by its key reading.reference_label (or its English words) and
// the second group of the preview by reading.reference_preview ('Second paper').
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReadingPanelProps } from '../../contractReading'
import type { ReadDocument, MaskedPage } from '@arzi/core/reading/contract'
import { READING_REFERENCE_MAX_CHARS } from '@arzi/core/reading/contract'
import type { MaskMap } from '@arzi/core/masking'
import { ReadingPanel } from './ReadingPanel'

const t = (key: string) => key
const REF_LABEL = /reading\.reference_label|second paper to compare/i
const REF_GROUP = /^(reading\.reference_preview|second paper)$/i

const doc: ReadDocument = { name: 'reply.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: 'Reply filed for Zorvan Quillfeather.' }] }
const refDoc: ReadDocument = { name: 'plaint.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: 'Plaint filed by Mirelda Thornbrook.' }] }
const REF_PAGES_TEXT = 'Plaint filed by Mirelda Thornbrook.'
const MAIN_TEXT = 'Reply filed for [[PARTY_1]].'
const REF_TEXT = 'Plaint filed by [[PARTY_2]] in the earlier suit.'
const mainPages: MaskedPage[] = [{ ref: { kind: 'page', n: 1 }, text: MAIN_TEXT }]
const refPages: MaskedPage[] = [{ ref: { kind: 'page', n: 1 }, text: REF_TEXT }]
const MAIN_MAP: MaskMap = { entries: [{ original: 'Reply filed', token: '[[PARTY_1]]' }] }
const bigRefPages: MaskedPage[] = [{ ref: { kind: 'page', n: 1 }, text: 'b'.repeat(READING_REFERENCE_MAX_CHARS + 1) }]
const mainFile = new File(['x'], 'reply.pdf', { type: 'application/pdf' })
const refFile = new File(['y'], 'plaint.pdf', { type: 'application/pdf' })

// Built once per test, before render: the fakes answer per document so each paper's pages are told apart.
const props = (o: Partial<ReadingPanelProps> = {}): ReadingPanelProps => ({
  t, open: true, onToggle: vi.fn(), maxPages: 150, busy: false, onRun: vi.fn(),
  readFile: vi.fn(async (file: File) => ({ ok: true as const, doc: file.name === refFile.name ? refDoc : doc })),
  preview: vi.fn((d: ReadDocument) => ({ pages: d === refDoc ? refPages : mainPages, unmaskedHits: [] })),
  ...o,
})

const pickMain = async (p: ReadingPanelProps): Promise<void> => {
  render(<ReadingPanel {...p} />)
  await userEvent.upload(screen.getByLabelText('reading.file'), mainFile)
}
const chooseReview = async (): Promise<void> => {
  await userEvent.click(await screen.findByRole('button', { name: 'reading.task.review' }))
}
const pickRef = async (): Promise<void> => {
  await userEvent.upload(await screen.findByLabelText(REF_LABEL), refFile)
}
const confirmButton = (): HTMLButtonElement => screen.getByRole('button', { name: 'reading.confirm' }) as HTMLButtonElement

describe('ReadingPanel: the optional second paper under Review', () => {
  it('offers the second picker only after Review is chosen', async () => {
    await pickMain(props())
    await screen.findByRole('button', { name: 'reading.task.summary' })
    expect(screen.queryByLabelText(REF_LABEL)).toBeNull()
    await chooseReview()
    expect(screen.getByLabelText(REF_LABEL)).toBeTruthy()
  })

  it('reads the second file with readFile and previews its masked pages under their own group', async () => {
    const p = props()
    await pickMain(p)
    await chooseReview()
    await pickRef()
    expect(p.readFile).toHaveBeenCalledWith(refFile)
    await screen.findByText(refFile.name)
    await userEvent.click(screen.getByRole('button', { name: 'reading.preview' }))
    expect(p.preview).toHaveBeenCalledWith(doc, [], undefined, [REF_PAGES_TEXT], expect.any(Function))
    expect(p.preview).toHaveBeenCalledWith(refDoc, [], undefined, [REF_PAGES_TEXT], expect.any(Function))
    const region = screen.getByRole('region', { name: 'reading.what_is_sent' })
    const heading = screen.getByText(REF_GROUP)
    expect(region.contains(heading)).toBe(true)
    const main = screen.getByText(MAIN_TEXT)
    const ref = screen.getByText(REF_TEXT)
    // The first paper's pages come before the second group's heading, the reference's pages after it.
    expect(main.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(heading.compareDocumentPosition(ref) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('asks one tick and one Confirm for both papers and runs once with refDoc', async () => {
    const p = props()
    await pickMain(p)
    await chooseReview()
    await pickRef()
    await screen.findByText(refFile.name)
    await userEvent.click(screen.getByRole('button', { name: 'reading.preview' }))
    // Never a second tick for the second paper: at most one box, and it covers both.
    const ticks = screen.queryAllByRole('checkbox')
    expect(ticks.length).toBeLessThanOrEqual(1)
    if (ticks[0] !== undefined) await userEvent.click(ticks[0])
    expect(screen.getAllByRole('button', { name: 'reading.confirm' })).toHaveLength(1)
    await userEvent.click(confirmButton())
    expect(p.onRun).toHaveBeenCalledTimes(1)
    expect(vi.mocked(p.onRun).mock.calls[0]?.[0]).toEqual({ doc, docHidden: [], task: 'review', refDoc })
  })

  it('drops the second paper when the task goes back to Summary', async () => {
    const p = props()
    await pickMain(p)
    await chooseReview()
    await pickRef()
    await screen.findByText(refFile.name)
    await userEvent.click(screen.getByRole('button', { name: 'reading.task.summary' }))
    expect(screen.queryByLabelText(REF_LABEL)).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'reading.preview' }))
    expect(screen.queryByText(REF_GROUP)).toBeNull()
    expect(screen.queryByText(REF_TEXT)).toBeNull()
    await userEvent.click(confirmButton())
    const args = vi.mocked(p.onRun).mock.calls[0]?.[0]
    expect(args).toEqual({ doc, docHidden: [], task: 'summary' })
    expect(args === undefined ? true : 'refDoc' in args).toBe(false)
  })

  it('PIN: Review with no second file runs with exactly doc, docHidden and task, no refDoc key', async () => {
    const p = props()
    await pickMain(p)
    await chooseReview()
    await userEvent.click(screen.getByRole('button', { name: 'reading.preview' }))
    await userEvent.click(confirmButton())
    expect(p.onRun).toHaveBeenCalledTimes(1)
    const args = vi.mocked(p.onRun).mock.calls[0]?.[0]
    expect(args).toEqual({ doc, docHidden: [], task: 'review' })
    expect(args === undefined ? true : 'refDoc' in args).toBe(false)
  })

  it('previews the second paper from the first paper\'s extended map, using the same tokens as the send', async () => {
    const preview = vi.fn((d: ReadDocument, _h: string[], base?: MaskMap) =>
      d === refDoc
        ? { pages: refPages, unmaskedHits: [], ...(base === undefined ? {} : { maskMap: base }) }
        : { pages: mainPages, unmaskedHits: [], maskMap: MAIN_MAP })
    const p = props({ preview })
    await pickMain(p)
    await chooseReview()
    await pickRef()
    await screen.findByText(refFile.name)
    await userEvent.click(screen.getByRole('button', { name: 'reading.preview' }))
    expect(preview).toHaveBeenCalledWith(doc, [], undefined, [REF_PAGES_TEXT], expect.any(Function))
    expect(preview).toHaveBeenCalledWith(refDoc, [], MAIN_MAP, [REF_PAGES_TEXT], expect.any(Function))
    await screen.findByText(REF_TEXT)
  })

  it('shows the reference-too-long error at preview time and blocks Confirm for a second paper over the cap', async () => {
    const preview = vi.fn((d: ReadDocument) =>
      ({ pages: d === refDoc ? bigRefPages : mainPages, unmaskedHits: [] }))
    const p = props({ preview })
    await pickMain(p)
    await chooseReview()
    await pickRef()
    await screen.findByText(refFile.name)
    expect(screen.queryByText('reading.error.reference_too_long')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'reading.preview' }))
    const alert = await screen.findByText('reading.error.reference_too_long')
    expect(alert.getAttribute('role')).toBe('alert')
    const ticks = screen.queryAllByRole('checkbox')
    if (ticks[0] !== undefined) await userEvent.click(ticks[0])
    expect(confirmButton().disabled).toBe(true)
  })

  it('Cancel clears the second file as well as the first', async () => {
    const p = props()
    await pickMain(p)
    await chooseReview()
    await pickRef()
    await screen.findByText(refFile.name)
    await userEvent.click(screen.getByRole('button', { name: 'reading.cancel' }))
    expect(screen.queryByText(refFile.name)).toBeNull()
    await userEvent.upload(screen.getByLabelText('reading.file'), mainFile)
    await chooseReview()
    expect(screen.getByLabelText(REF_LABEL)).toBeTruthy()
    expect(screen.queryByText(refFile.name)).toBeNull()
    vi.mocked(p.preview).mockClear()
    await userEvent.click(screen.getByRole('button', { name: 'reading.preview' }))
    expect(p.preview).not.toHaveBeenCalledWith(refDoc, expect.anything())
    expect(screen.queryByText(REF_GROUP)).toBeNull()
    await userEvent.click(confirmButton())
    expect(vi.mocked(p.onRun).mock.calls[0]?.[0]).toEqual({ doc, docHidden: [], task: 'review' })
  })
})
