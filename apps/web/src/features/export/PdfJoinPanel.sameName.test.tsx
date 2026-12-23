// B36: choosing an updated file with the same name must replace the file held. The file box is cleared after every
// choice, so the picker fires a change event again for the same name, and the second File is the one joined.
// Made-up words only.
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

const pdfOf = (name: string, bytes: readonly number[]) =>
  new File([new Uint8Array(bytes)], name, { type: 'application/pdf' })
const mainBox = 'The finished Word file, saved as PDF'
const boxOf = (id: string) => screen.getByLabelText(`The file of Annexure ${id}`) as HTMLInputElement
const make = () => screen.getByRole('button', { name: 'Make the PDF' }) as HTMLButtonElement

/** The stand-in read reports one page for every byte of the file, so the test can tell the two files apart. */
function setup(annexures: Annexure[]) {
  const read = vi.fn(async (key: string, _name: string, _type: string, bytes: Uint8Array) =>
    (key === 'main' ? facts('main', 3) : facts(key, bytes.length)))
  const join = vi.fn(async (_input: JoinInput) => [{ fileName: 'joined.pdf', bytes: new Uint8Array([1, 2, 3]) }])
  const save = vi.fn<(fileName: string, bytes: Uint8Array) => void>()
  const props: PdfJoinPanelProps = {
    t: inLanguage('en'), annexures, settings: DEFAULTS, onChange: vi.fn(), draftTitle: 'Petition, Zorvan',
    save, read, join, device: 'laptop',
  }
  render(<PdfJoinPanel {...props} />)
  return { read, join, save }
}

const openPanel = async () => userEvent.click(screen.getByRole('button', { name: 'One PDF for e-filing' }))

const partOf = (input: JoinInput, key: string) => input.parts.find((part) => part.key === key)

describe('PdfJoinPanel, the same file name chosen again', () => {
  // Input: old.pdf is chosen for a1, then an updated file with the same name and different bytes is chosen.
  // Expected: each choice clears its file box, so the second change event fires, and the newer file replaces the old.
  it('clears the file box and replaces a file with the same name', async () => {
    const { join, save } = setup([annexure('a1')])
    await openPanel()
    const mainInput = screen.getByLabelText(mainBox) as HTMLInputElement
    await userEvent.upload(mainInput, pdfOf('matter.pdf', [1, 2, 3, 4]))
    await waitFor(() => expect(mainInput.value).toBe(''))
    expect(make().disabled).toBe(true)

    const box = boxOf('a1')
    await userEvent.upload(box, pdfOf('same.pdf', [1, 2, 3, 4, 5]))
    await waitFor(() => expect(box.value).toBe(''))
    await waitFor(() => expect(make().disabled).toBe(false))

    // An updated file of the same name, with fewer bytes.
    await userEvent.upload(box, pdfOf('same.pdf', [9, 8]))
    await waitFor(() => expect(box.value).toBe(''))
    await waitFor(() => expect(make().disabled).toBe(false))

    fireEvent.click(make())
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    const part = partOf(join.mock.calls[0]![0], 'a1')
    expect(part?.pages).toBe(2)
    expect(Array.from(part?.bytes ?? [])).toEqual([9, 8])
    cleanup()
  })

  // Input: a change event carrying the files, then the box is inspected straight away.
  // Expected: the box is empty at once, before any read answers, so the next pick of the same name can be made.
  it('empties the box as soon as a change event arrives', async () => {
    const waiting: Array<(value: SourceFacts) => void> = []
    const read = vi.fn((key: string) => (key === 'main'
      ? Promise.resolve(facts('main', 3))
      : new Promise<SourceFacts>((done) => { waiting.push(done) })))
    const join = vi.fn(async (_input: JoinInput) => [{ fileName: 'joined.pdf', bytes: new Uint8Array([1]) }])
    render(<PdfJoinPanel
      t={inLanguage('en')} annexures={[annexure('a1')]} settings={DEFAULTS} onChange={vi.fn()} draftTitle="Petition, Zorvan"
      save={vi.fn<(fileName: string, bytes: Uint8Array) => void>()} read={read} join={join} device="laptop"
    />)
    await openPanel()
    const mainInput = screen.getByLabelText(mainBox) as HTMLInputElement
    await userEvent.upload(mainInput, pdfOf('matter.pdf', [1, 2, 3]))
    await waitFor(() => expect(make().disabled).toBe(true))
    const box = boxOf('a1')
    fireEvent.change(box, { target: { files: [pdfOf('same.pdf', [1, 2])] } })
    expect(box.value).toBe('')
    fireEvent.change(box, { target: { files: [pdfOf('same.pdf', [3])] } })
    expect(box.value).toBe('')
    // Only the newer choice is read, because the first was replaced before its bytes arrived.
    await waitFor(() => expect(waiting).toHaveLength(1))
    await act(async () => { waiting[0]?.(facts('a1', 1)) })
    await waitFor(() => expect(make().disabled).toBe(false))
    fireEvent.click(make())
    await waitFor(() => expect(join).toHaveBeenCalledTimes(1))
    expect(partOf(join.mock.calls[0]![0], 'a1')?.pages).toBe(1)
    cleanup()
  })
})
