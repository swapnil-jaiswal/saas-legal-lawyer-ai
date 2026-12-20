// FX1 finding 2: a file that is replaced while it is read. Only the newest choice for a place counts, so a slow read of
// a file the advocate has already replaced can never be joined under that place, and a place that was cleared or whose
// annexure left the filing keeps nothing. Make stays off while any file is being read. Reads and joins are stand-ins;
// the panel and its rules are the real modules. Made-up words only.
import { describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { pdfJoinWords } from '@arzi/core/i18n-areas/pdf_join'
import { pagesFormWords } from '@arzi/core/i18n-areas/pages_form'
import type { Annexure } from '@arzi/core/matter'
import type { FilingSettings, JoinInput, SourceFacts } from '@arzi/core/pdfJoinFormat'
import type { UiCatalogue } from '@arzi/core/signaturesNext'
import type { PdfJoinPanelProps } from '../../contractS3B'
import type { T } from '../../contractNext'
import { PdfJoinPanel } from './PdfJoinPanel'

const ALL_WORDS: UiCatalogue = { ...pagesFormWords, ...pdfJoinWords }

const inLanguage = (lang: 'en' | 'hi'): T => (key, params) => {
  const entry = ALL_WORDS[key]
  const text = entry === undefined ? key : entry[lang]
  if (params === undefined) return text
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole))
}

const DEFAULTS: FilingSettings = {
  kind: 'arzi-pdf-filing', version: 1, order: [], oneFile: true, onePerApplication: false, bookmarks: true, pageNumbers: true,
  numberPlace: 'bottom_centre', numberStart: 1, labelAnnexures: true, checkPaper: true, sizeLimitMb: null,
}

const annexure = (id: string): Annexure => ({
  id, label: `Annexure ${id}`, description: `Notice to Zorvan Quillfeather ${id}`, date: null, attached: true, scanned: false,
})

const A4 = { widthMm: 210, heightMm: 297 }
const facts = (key: string, pages: number): SourceFacts => ({
  key, kind: 'pdf', pages, bytes: 1000 * pages, encrypted: false, damaged: false, signed: false,
  pageSizes: Array.from({ length: pages }, () => A4), rotated: [],
  textPages: Array.from({ length: pages }, (_, at) => at + 1), textChecked: true,
})

const file = (name: string) => new File([new Uint8Array([37, 80, 68, 70])], name, { type: 'application/pdf' })
const mainBox = 'The finished Word file, saved as PDF'
const boxOf = (id: string) => screen.getByLabelText(`The file of Annexure ${id}`)
const make = () => screen.getByRole('button', { name: 'Make the PDF' }) as HTMLButtonElement

/** A read whose answer is given by the test, one per call, so a slow read can finish after a newer one. */
function setup(annexures: Annexure[]) {
  const waiting: Array<(value: SourceFacts) => void> = []
  const read = vi.fn((key: string) => {
    if (key === 'main') return Promise.resolve(facts('main', 3))
    return new Promise<SourceFacts>((done) => { waiting.push(done) })
  })
  const join = vi.fn(async (_input: JoinInput) => [{ fileName: 'joined.pdf', bytes: new Uint8Array([1, 2, 3]) }])
  const save = vi.fn<(fileName: string, bytes: Uint8Array) => void>()
  const props: PdfJoinPanelProps = {
    t: inLanguage('en'), annexures, settings: DEFAULTS, onChange: vi.fn(), draftTitle: 'Petition, Zorvan',
    save, read, join, device: 'laptop',
  }
  render(<PdfJoinPanel {...props} />)
  return { read, join, save, waiting }
}

const openPanel = async () => userEvent.click(screen.getByRole('button', { name: 'One PDF for e-filing' }))

const answer = async (done: (value: SourceFacts) => void, value: SourceFacts) => {
  await act(async () => { done(value) })
}

const partOf = (input: JoinInput, key: string) => input.parts.find((part) => part.key === key)

describe('PdfJoinPanel, a file replaced while it is read', () => {
  // Input: old.pdf is chosen for Annexure a1 and its read is still running when new.pdf is chosen for the same place.
  // old.pdf answers after the replacement was chosen, and new.pdf is read only after the old read settles; only the
  // newest choice counts and Make stays off while a file is being read.
  // Expected: the place holds new.pdf's facts, so the join gets two pages and not nine.
  it('files the newest choice, never the file it replaced', async () => {
    const { join, save, waiting } = setup([annexure('a1')])
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), file('matter.pdf'))
    await userEvent.upload(boxOf('a1'), file('old.pdf'))
    expect(waiting).toHaveLength(1)
    // The old file is still being read, so there is a file in hand and Make is off.
    expect(make().disabled).toBe(true)

    await userEvent.upload(boxOf('a1'), file('new.pdf'))
    // The old read has not settled, so the new read waits beside it and only one read is running.
    expect(waiting).toHaveLength(1)
    // The replaced file answers late and changes nothing; the new read then starts.
    await answer(waiting[0]!, facts('a1', 9))
    await waitFor(() => expect(waiting).toHaveLength(2))
    expect(make().disabled).toBe(true)
    await answer(waiting[1]!, facts('a1', 2))

    await waitFor(() => expect(make().disabled).toBe(false))
    fireEvent.click(make())
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    expect(partOf(join.mock.calls[0]![0], 'a1')?.pages).toBe(2)
    cleanup()
  })

  // Input: a file is chosen for a1 and the read is still running when the place is cleared.
  // Expected: nothing is filed under a1, the plan names it missing and Make stays off, even after the read answers.
  it('keeps nothing for a place that was cleared while its file was read', async () => {
    const { join, waiting } = setup([annexure('a1')])
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), file('matter.pdf'))
    await userEvent.upload(boxOf('a1'), file('old.pdf'))
    expect(waiting).toHaveLength(1)
    fireEvent.change(boxOf('a1'), { target: { files: [] } })
    await answer(waiting[0]!, facts('a1', 9))
    await waitFor(() => expect(screen.getByText('No file is added for Annexure a1.')).toBeTruthy())
    expect(make().disabled).toBe(true)
    fireEvent.click(make())
    expect(join).not.toHaveBeenCalled()
    cleanup()
  })

  // Input: the main file is replaced while its own read runs.
  // Expected: the newest main file is the one joined.
  it('files the newest main file, never the one it replaced', async () => {
    const waitMain: Array<(value: SourceFacts) => void> = []
    const read = vi.fn((key: string) => new Promise<SourceFacts>((done) => {
      if (key !== 'main') { done(facts(key, 2)); return }
      waitMain.push(done)
    }))
    const join = vi.fn(async (_input: JoinInput) => [{ fileName: 'joined.pdf', bytes: new Uint8Array([1, 2, 3]) }])
    const save = vi.fn<(fileName: string, bytes: Uint8Array) => void>()
    render(<PdfJoinPanel
      t={inLanguage('en')} annexures={[]} settings={DEFAULTS} onChange={vi.fn()} draftTitle="Petition, Zorvan"
      save={save} read={read} join={join} device="laptop"
    />)
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), file('first.pdf'))
    await userEvent.upload(screen.getByLabelText(mainBox), file('second.pdf'))
    // The first read has not settled, so the second read waits for it.
    expect(waitMain).toHaveLength(1)
    await answer(waitMain[0]!, facts('main', 12))
    await waitFor(() => expect(waitMain).toHaveLength(2))
    await answer(waitMain[1]!, facts('main', 7))
    await waitFor(() => expect(make().disabled).toBe(false))
    fireEvent.click(make())
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    expect(partOf(join.mock.calls[0]![0], 'main')?.pages).toBe(7)
    cleanup()
  })

  // Input: the annexure is taken out of the draft while its file is still being read, then added back.
  // Expected: the place comes back empty, so a file the draft no longer held is never filed when it returns.
  it('keeps no file for an annexure that left the draft while its file was read', async () => {
    const waiting: Array<(value: SourceFacts) => void> = []
    const read = vi.fn((key: string) => (key === 'main'
      ? Promise.resolve(facts('main', 3))
      : new Promise<SourceFacts>((done) => { waiting.push(done) })))
    const props = {
      t: inLanguage('en'), annexures: [annexure('a1')], settings: DEFAULTS, onChange: vi.fn(),
      draftTitle: 'Petition, Zorvan', save: vi.fn<(fileName: string, bytes: Uint8Array) => void>(),
      read, join: vi.fn(async (_input: JoinInput) => []), device: 'laptop' as const,
    }
    const { rerender } = render(<PdfJoinPanel {...props} />)
    await openPanel()
    await userEvent.upload(screen.getByLabelText(mainBox), file('matter.pdf'))
    await userEvent.upload(boxOf('a1'), file('old.pdf'))
    expect(waiting).toHaveLength(1)
    // The annexure leaves the draft, and its file answers afterwards anyway.
    rerender(<PdfJoinPanel {...props} annexures={[]} />)
    await answer(waiting[0]!, facts('a1', 9))
    // It is added again: nothing of the file it held is filed with it.
    rerender(<PdfJoinPanel {...props} annexures={[annexure('a1')]} />)
    await waitFor(() => expect(screen.getByText('No file is added for Annexure a1.')).toBeTruthy())
    expect(make().disabled).toBe(true)
    cleanup()
  })
})
