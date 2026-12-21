// f7-orphan-c: an application with only a principal paper and no annexures can be added, removed, saved and made as
// its own output in one-PDF-per-application mode, and as its own section after the packets with annexures otherwise.
import { describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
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
const A4 = { widthMm: 210, heightMm: 297 }
const facts = (key: string): SourceFacts => ({
  key, kind: 'pdf', pages: key === 'main' ? 2 : 1, bytes: 1000, encrypted: false, damaged: false, signed: false,
  pageSizes: Array.from({ length: key === 'main' ? 2 : 1 }, () => A4), rotated: [],
  textPages: Array.from({ length: key === 'main' ? 2 : 1 }, (_, at) => at + 1), textChecked: true,
})
const pdf = () => new File([new Uint8Array([37, 80, 68, 70])], 'p.pdf', { type: 'application/pdf' })
const a1: Annexure = { id: 'a1', label: 'Annexure A-1', description: 'Notice', date: null, attached: true, scanned: false }

function setup(options: { annexures?: Annexure[]; settings?: FilingSettings; lang?: 'en' | 'hi' } = {}) {
  const onChange = vi.fn<(next: FilingSettings | null) => void>()
  const join = vi.fn(async (_input: JoinInput) => [{ fileName: 'joined.pdf', bytes: new Uint8Array([1, 2, 3]) }])
  const read = vi.fn(async (key: string) => facts(key))
  let annexures = options.annexures ?? []
  let settings = options.settings ?? DEFAULTS
  const lang = options.lang ?? 'en'
  const panel = () => (
    <PdfJoinPanel t={makeT(lang)} annexures={annexures} settings={settings} onChange={onChange}
      docType="petition" draftTitle="Petition, Zorvan" save={vi.fn()} read={read} join={join} device="laptop" />
  )
  const view = render(panel())
  const update = (next: { annexures?: Annexure[]; settings?: FilingSettings }) => {
    if (next.annexures !== undefined) annexures = next.annexures
    if (next.settings !== undefined) settings = next.settings
    view.rerender(panel())
  }
  const applyChange = () => {
    const next = onChange.mock.calls.at(-1)?.[0]
    if (next !== null && next !== undefined) update({ settings: next })
  }
  return { join, onChange, update, applyChange }
}

const open = (lang: 'en' | 'hi' = 'en') =>
  userEvent.click(screen.getByRole('button', { name: pdfJoinWords['pdf_join.open']![lang] }))

describe('PdfJoinPanel, a paper-only application packet', () => {
  it('adds an application paper, blocks Make until its file is chosen, then makes it as its own output', async () => {
    const split: FilingSettings = { ...DEFAULTS, oneFile: false, onePerApplication: true }
    const { join, onChange, applyChange } = setup({ settings: split })
    await open()
    const add = screen.getByLabelText('Add an application paper') as HTMLSelectElement
    expect(Array.from(add.options).map((option) => option.textContent)).toContain('Stay application')
    await userEvent.selectOptions(add, 'stay')
    const saved = onChange.mock.calls.at(-1)![0] as FilingSettings
    expect(saved.paperApplications).toEqual(['stay'])
    applyChange()
    expect(screen.getByRole('heading', { level: 3, name: 'Stay application' })).toBeTruthy()
    await userEvent.upload(screen.getByLabelText('The finished Word file, saved as PDF'), pdf())
    const make = screen.getByRole('button', { name: 'Make the PDF' }) as HTMLButtonElement
    await waitFor(() => expect(make.disabled).toBe(true))
    const reasons = (make.getAttribute('aria-describedby') ?? '').split(' ')
      .map((key) => document.getElementById(key)?.textContent ?? '')
    expect(reasons).toContain(pdfJoinWords['pdf_join.make_missing']!.en)
    await userEvent.upload(screen.getByLabelText('The principal paper of the Stay application, saved as PDF'), pdf())
    await waitFor(() => expect(make.disabled).toBe(false))
    await userEvent.click(make)
    await waitFor(() => expect(join).toHaveBeenCalledTimes(1))
    const input = join.mock.calls[0]![0] as JoinInput
    expect(input.parts.map((part) => [part.key, part.application])).toEqual([
      ['main', 'main'], ['principal:stay', 'stay'],
    ])
    expect(input.settings.onePerApplication).toBe(true)
    cleanup()
  })

  it('removes the added paper again and clears the missing-file block', async () => {
    const split: FilingSettings = { ...DEFAULTS, oneFile: false, onePerApplication: true }
    const { onChange, applyChange } = setup({ settings: split })
    await open()
    await userEvent.selectOptions(screen.getByLabelText('Add an application paper'), 'stay')
    applyChange()
    await userEvent.upload(screen.getByLabelText('The finished Word file, saved as PDF'), pdf())
    const make = screen.getByRole('button', { name: 'Make the PDF' }) as HTMLButtonElement
    await waitFor(() => expect(make.disabled).toBe(true))
    await userEvent.click(screen.getByRole('button', { name: 'Remove the Stay application paper' }))
    expect((onChange.mock.calls.at(-1)![0] as FilingSettings).paperApplications).toEqual([])
    applyChange()
    expect(screen.queryByRole('heading', { level: 3, name: 'Stay application' })).toBeNull()
    await waitFor(() => expect(make.disabled).toBe(false))
    cleanup()
  })

  it('places a paper-only packet after the packets with annexures in single-PDF mode', async () => {
    const { join, applyChange } = setup({ annexures: [a1] })
    await open()
    await userEvent.selectOptions(screen.getByLabelText('Add an application paper'), 'stay')
    applyChange()
    await userEvent.upload(screen.getByLabelText('The finished Word file, saved as PDF'), pdf())
    await userEvent.upload(screen.getByLabelText('The file of Annexure A-1'), pdf())
    await userEvent.upload(screen.getByLabelText('The principal paper of the Stay application, saved as PDF'), pdf())
    const make = screen.getByRole('button', { name: 'Make the PDF' }) as HTMLButtonElement
    await waitFor(() => expect(make.disabled).toBe(false))
    await userEvent.click(make)
    await waitFor(() => expect(join).toHaveBeenCalledTimes(1))
    const input = join.mock.calls[0]![0] as JoinInput
    // Decision (f7-orphan-c): main paper and its annexures first, then the paper-only packet as its own section.
    expect(input.parts.map((part) => [part.key, part.application])).toEqual([
      ['main', 'main'], ['a1', 'main'], ['principal:stay', 'stay'],
    ])
    cleanup()
  })

  it('loads a saved added paper slot and drops an unknown one safely', async () => {
    setup({ settings: { ...DEFAULTS, paperApplications: ['stay', 'future_type'] } })
    await open()
    expect(screen.getByRole('heading', { level: 3, name: 'Stay application' })).toBeTruthy()
    expect(screen.queryByRole('heading', { level: 3, name: 'future_type' })).toBeNull()
    cleanup()
  })

  it('offers the add control and remove button in Hindi', async () => {
    const split: FilingSettings = { ...DEFAULTS, oneFile: false, onePerApplication: true }
    setup({ settings: split, lang: 'hi' })
    await open('hi')
    expect(screen.getByLabelText(pdfJoinWords['pdf_join.add_application_paper']!.hi)).toBeTruthy()
    await userEvent.selectOptions(screen.getByLabelText(pdfJoinWords['pdf_join.add_application_paper']!.hi), 'stay')
    cleanup()
  })

  it('moves focus to the next Remove button, else the previous one, else the Add list', async () => {
    const split: FilingSettings = {
      ...DEFAULTS, oneFile: false, onePerApplication: true,
      paperApplications: ['stay', 'early_hearing_application'],
    }
    const { applyChange, update } = setup({ settings: split })
    await open()
    const first = screen.getByRole('button', { name: 'Remove the Stay application paper' })
    const second = screen.getByRole('button', { name: 'Remove the Early hearing application paper' })
    first.focus()
    await userEvent.keyboard('{Enter}')
    applyChange()
    expect(document.activeElement).toBe(second)
    second.focus()
    await userEvent.keyboard('{Enter}')
    applyChange()
    expect(document.activeElement).toBe(screen.getByLabelText('Add an application paper'))
    // A row that goes away while its Remove button holds the focus also lands on the Add list.
    const one: FilingSettings = { ...split, paperApplications: ['stay'] }
    update({ settings: one })
    const remove = screen.getByRole('button', { name: 'Remove the Stay application paper' })
    remove.focus()
    update({ settings: one, annexures: [{ ...a1, application: 'stay' }] })
    expect(document.activeElement).toBe(screen.getByLabelText('Add an application paper'))
    cleanup()
  })
})
