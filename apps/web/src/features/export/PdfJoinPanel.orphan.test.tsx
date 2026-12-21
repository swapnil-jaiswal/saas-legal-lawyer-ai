// f7-orphan-b: in one PDF per application a packet with annexures and no principal paper is blocked, with a plain
// message naming the annexures, in English and Hindi, and every real way out clears it.
import { describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { pdfJoinWords } from '@arzi/core/i18n-areas/pdf_join'
import type { Annexure } from '@arzi/core/matter'
import type { FilingSettings, JoinInput, SourceFacts } from '@arzi/core/pdfJoinFormat'
import type { T } from '../../contractNext'
import { PdfJoinPanel } from './PdfJoinPanel'

const makeT = (lang: 'en' | 'hi'): T => (key, params) => {
  const entry = pdfJoinWords[key]
  const text = entry === undefined ? key : entry[lang]
  if (params === undefined) return text
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole))
}

const DEFAULTS: FilingSettings = {
  kind: 'arzi-pdf-filing', version: 1, order: [], oneFile: true, onePerApplication: false, bookmarks: true,
  pageNumbers: true, numberPlace: 'bottom_centre', numberStart: 1, labelAnnexures: true, checkPaper: true,
  sizeLimitMb: null,
}
const SPLIT: FilingSettings = { ...DEFAULTS, oneFile: false, onePerApplication: true }
const A4 = { widthMm: 210, heightMm: 297 }
const facts = (key: string): SourceFacts => ({
  key, kind: 'pdf', pages: 1, bytes: 1000, encrypted: false, damaged: false, signed: false,
  pageSizes: [A4], rotated: [], textPages: [1], textChecked: true,
})
const a1: Annexure = { id: 'a1', label: 'Annexure A-1', description: 'Notice', date: null, attached: true, scanned: false }
const pdf = () => new File([new Uint8Array([37, 80, 68, 70])], 'p.pdf', { type: 'application/pdf' })

function setup(options: { lang?: 'en' | 'hi'; settings?: FilingSettings } = {}) {
  const join = vi.fn(async (_input: JoinInput) => [{ fileName: 'joined.pdf', bytes: new Uint8Array([1, 2, 3]) }])
  const read = vi.fn(async (key: string) => facts(key))
  const onAnnexureChange = vi.fn<(next: Annexure[]) => void>()
  let annexures: Annexure[] = [a1]
  let settings = options.settings ?? SPLIT
  const panel = () => (
    <PdfJoinPanel t={makeT(options.lang ?? 'en')} annexures={annexures} settings={settings}
      onChange={vi.fn()} onAnnexureChange={onAnnexureChange} docType="petition" document="stay"
      draftTitle="Petition, Zorvan" save={vi.fn()} read={read} join={join} device="laptop" />
  )
  const view = render(panel())
  const update = (next: { annexures?: Annexure[]; settings?: FilingSettings }) => {
    if (next.annexures !== undefined) annexures = next.annexures
    if (next.settings !== undefined) settings = next.settings
    view.rerender(panel())
  }
  return { join, onAnnexureChange, update }
}

const open = (lang: 'en' | 'hi' = 'en') =>
  userEvent.click(screen.getByRole('button', { name: pdfJoinWords['pdf_join.open']![lang] }))

const uploadFiles = async () => {
  await userEvent.upload(screen.getByLabelText(pdfJoinWords['pdf_join.main_file']!.en), pdf())
  await userEvent.upload(screen.getByLabelText('The file of Annexure A-1'), pdf())
}

const rowOf = (text: string): HTMLElement =>
  screen.getAllByRole('listitem').find((row) => within(row).queryByText(text) !== null)!

const expected = (lang: 'en' | 'hi', list: string): string =>
  pdfJoinWords['pdf_join.no_principal_paper']![lang].replace('{list}', list)

describe('PdfJoinPanel, annexures with no principal paper in one PDF per application', () => {
  it('blocks Make with a message naming the annexure by label and description', async () => {
    const { join } = setup()
    await open()
    await uploadFiles()
    const make = screen.getByRole('button', { name: 'Make the PDF' })
    await waitFor(() => expect(make).toBeDisabled())
    expect(screen.getByText(expected('en', 'Annexure A-1 Notice'))).toBeTruthy()
    expect(screen.getByText(pdfJoinWords['pdf_join.check.no_principal_paper']!.en)).toBeTruthy()
    expect(make.getAttribute('aria-describedby') ?? '').toContain('-blocked')
    await userEvent.click(make)
    expect(join).not.toHaveBeenCalled()
    cleanup()
  })

  it('blocks with the same message in Hindi', async () => {
    setup({ lang: 'hi' })
    await open('hi')
    await userEvent.upload(screen.getByLabelText(pdfJoinWords['pdf_join.main_file']!.hi), pdf())
    await userEvent.upload(screen.getByLabelText(
      pdfJoinWords['pdf_join.annexure_file']!.hi.replace('{label}', 'Annexure A-1')), pdf())
    await waitFor(() => expect(screen.getByRole('button', { name: pdfJoinWords['pdf_join.download']!.hi })).toBeDisabled())
    const text = expected('hi', 'Annexure A-1 Notice')
    expect(screen.getByText(text)).toBeTruthy()
    expect(text).toMatch(/अनुलग्नक/)
    expect(screen.queryByText(expected('en', 'Annexure A-1 Notice'))).toBeNull()
    cleanup()
  })

  it('clears as soon as the annexure is assigned to the application that has the paper', async () => {
    const { join, onAnnexureChange, update } = setup()
    await open()
    await uploadFiles()
    const annexure = within(rowOf('Annexure A-1')).getByRole('combobox', { name: 'Filed with' })
    await userEvent.selectOptions(annexure, 'stay')
    update({ annexures: onAnnexureChange.mock.calls.at(-1)![0] })
    const make = screen.getByRole('button', { name: 'Make the PDF' })
    await waitFor(() => expect(make).not.toBeDisabled())
    expect(screen.queryByText(expected('en', 'Annexure A-1 Notice'))).toBeNull()
    await userEvent.click(make)
    await waitFor(() => expect(join).toHaveBeenCalledTimes(1))
    const input = join.mock.calls[0]![0] as JoinInput
    expect(input.parts.map((part) => [part.key, part.application])).toEqual([['main', 'stay'], ['a1', 'stay']])
    cleanup()
  })

  it('clears as soon as one PDF per application is turned off, with single-PDF placement unchanged', async () => {
    const { join, update } = setup()
    await open()
    await uploadFiles()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Make the PDF' })).toBeDisabled())
    update({ settings: { ...DEFAULTS, onePerApplication: false, oneFile: true } })
    const make = screen.getByRole('button', { name: 'Make the PDF' })
    await waitFor(() => expect(make).not.toBeDisabled())
    expect(screen.queryByText(expected('en', 'Annexure A-1 Notice'))).toBeNull()
    await userEvent.click(make)
    await waitFor(() => expect(join).toHaveBeenCalledTimes(1))
    const input = join.mock.calls[0]![0] as JoinInput
    expect(input.parts.map((part) => [part.key, part.application])).toEqual([['main', 'stay'], ['a1', 'main']])
    cleanup()
  })

  it('does not block in single-PDF mode from the start', async () => {
    const { join } = setup({ settings: DEFAULTS })
    await open()
    await uploadFiles()
    const make = screen.getByRole('button', { name: 'Make the PDF' })
    await waitFor(() => expect(make).not.toBeDisabled())
    expect(screen.queryByText(expected('en', 'Annexure A-1 Notice'))).toBeNull()
    expect(screen.queryByText(pdfJoinWords['pdf_join.check.no_principal_paper']!.en)).toBeNull()
    await userEvent.click(make)
    await waitFor(() => expect(join).toHaveBeenCalledTimes(1))
    cleanup()
  })

  it('says the annexures are blocked instead of claiming they go with a main paper that is not there', async () => {
    // Decision (f7-orphan-c): the unassigned warning says they go with the main petition PDF; it must not stand
    // beside the block that says this split filing has no main paper for them.
    setup()
    await open()
    await uploadFiles()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Make the PDF' })).toBeDisabled())
    expect(screen.getByText(expected('en', 'Annexure A-1 Notice'))).toBeTruthy()
    const head = pdfJoinWords['pdf_join.unassigned_warning']!.en.split('{list}')[0]!.trim()
    expect(screen.queryAllByRole('alert').some((node) => (node.textContent ?? '').includes(head))).toBe(false)
    cleanup()
  })

  it('offers no petition PDF slot when the stay is open, so the message names only steps that exist', async () => {
    setup()
    await open()
    await uploadFiles()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Make the PDF' })).toBeDisabled())
    const petitionSlot = pdfJoinWords['pdf_join.principal_file']!.en
      .replace('{application}', pdfJoinWords['pdf_join.main_petition']!.en)
    expect(screen.queryByLabelText(petitionSlot)).toBeNull()
    const main = within(rowOf('Petition, Zorvan')).getByRole('combobox', { name: 'Filed with' }) as HTMLSelectElement
    expect(Array.from(main.options).map((option) => option.textContent)).toEqual(['Main petition', 'Stay application'])
    expect(expected('en', 'Annexure A-1 Notice')).toContain('open the petition and make its PDF there')
    expect(expected('en', 'Annexure A-1 Notice')).toContain('turn off One PDF per application')
    cleanup()
  })
})
