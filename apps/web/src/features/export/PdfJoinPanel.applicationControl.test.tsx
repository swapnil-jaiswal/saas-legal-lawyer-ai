// Q15: the PDF join panel offers the same "Filed with" select on every filing part. The main part is the
// application's own document on an application draft, and an annexure without its own field inherits it.
import { describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { pdfJoinWords } from '@arzi/core/i18n-areas/pdf_join'
import { defaultApplicationFor } from '@arzi/core/filingApplications'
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
  key, kind: 'pdf', pages: 1, bytes: 1000, encrypted: false, damaged: false, signed: false,
  pageSizes: [A4], rotated: [], textPages: [1], textChecked: true,
})
const file = (name: string) => new File([new Uint8Array([37, 80, 68, 70])], name, { type: 'application/pdf' })

const a1: Annexure = { id: 'a1', label: 'Annexure A-1', description: 'Notice', date: null, attached: true, scanned: false }
const a2: Annexure = { ...a1, id: 'a2', label: 'Annexure A-2', description: 'Reply', application: 'stay' }

function setup(options: { annexures?: Annexure[]; docType?: string; document?: string;
  settings?: FilingSettings } = {}) {
  const onChange = vi.fn<(next: FilingSettings | null) => void>()
  const onAnnexureChange = vi.fn<(next: Annexure[]) => void>()
  const join = vi.fn(async (_input: JoinInput) => [{ fileName: 'joined.pdf', bytes: new Uint8Array([1, 2, 3]) }])
  const read = vi.fn(async (key: string) => facts(key))
  let annexures = options.annexures ?? [a1, a2]
  let settings = options.settings ?? DEFAULTS
  const panel = () => (
    <PdfJoinPanel t={makeT('en')} annexures={annexures}
      settings={settings} onChange={onChange} onAnnexureChange={onAnnexureChange}
      docType={options.docType ?? 'petition'} document={options.document}
      draftTitle="Petition, Zorvan"
      save={vi.fn()} read={read} join={join} device="laptop" />
  )
  const view = render(panel())
  const update = (next: { annexures?: Annexure[]; settings?: FilingSettings }) => {
    if (next.annexures !== undefined) annexures = next.annexures
    if (next.settings !== undefined) settings = next.settings
    view.rerender(panel())
  }
  return { onChange, onAnnexureChange, join, update }
}

const ALL_OPTIONS = ['Main petition', 'Stay application', 'Miscellaneous application', 'Condonation of delay',
  'Early hearing application', 'Amendment application', 'Substitution application', 'Interim relief application',
  'Application for temporary injunction']

const open = async () => userEvent.click(screen.getByRole('button', { name: 'One PDF for e-filing' }))
const rowOf = (text: string): HTMLElement =>
  screen.getAllByRole('listitem').find((row) => within(row).queryByText(text) !== null)!

describe('PdfJoinPanel, filed with', () => {
  it('offers the main petition and every application on every part and shows the stored choice', async () => {
    setup()
    await open()
    const main = within(rowOf('Petition, Zorvan')).getByRole('combobox', { name: 'Filed with' }) as HTMLSelectElement
    const first = within(rowOf('Annexure A-1')).getByRole('combobox', { name: 'Filed with' }) as HTMLSelectElement
    const second = within(rowOf('Annexure A-2')).getByRole('combobox', { name: 'Filed with' }) as HTMLSelectElement
    expect(Array.from(main.options).map((option) => option.textContent)).toEqual(ALL_OPTIONS)
    expect(main.value).toBe('main')
    expect(first.value).toBe('main')
    expect(second.value).toBe('stay')
    cleanup()
  })

  it('assigns an annexure to a miscellaneous application that can be filed with the petition', async () => {
    const { onAnnexureChange } = setup({ annexures: [a1] })
    await open()
    const annexure = within(rowOf('Annexure A-1')).getByRole('combobox', { name: 'Filed with' }) as HTMLSelectElement
    await userEvent.selectOptions(annexure, 'misc_application')
    expect(onAnnexureChange.mock.calls.at(-1)![0].map((entry) => [entry.id, entry.application]))
      .toEqual([['a1', 'misc_application']])
    cleanup()
  })

  it('sends the chosen application of the main part on with the rest of the settings', async () => {
    const { onChange } = setup()
    await open()
    await userEvent.selectOptions(within(rowOf('Petition, Zorvan')).getByRole('combobox', { name: 'Filed with' }), 'stay')
    expect(onChange).toHaveBeenCalledWith({ ...DEFAULTS, mainApplication: 'stay' })
    cleanup()
  })

  it('reports an annexure application change through its own callback and removes the field for Main petition', async () => {
    const { onAnnexureChange } = setup()
    await open()
    await userEvent.selectOptions(within(rowOf('Annexure A-1')).getByRole('combobox', { name: 'Filed with' }), 'stay')
    expect(onAnnexureChange.mock.calls.at(-1)![0].map((entry) => [entry.id, entry.application]))
      .toEqual([['a1', 'stay'], ['a2', 'stay']])
    await userEvent.selectOptions(within(rowOf('Annexure A-2')).getByRole('combobox', { name: 'Filed with' }), 'main')
    const next = onAnnexureChange.mock.calls.at(-1)![0]
    expect(Object.prototype.hasOwnProperty.call(next.find((entry) => entry.id === 'a2'), 'application')).toBe(false)
    cleanup()
  })

  // Review finding Sol #12 / deepseek M1: the select shows the shared annexure default and the plan follows it.
  it('shows an annexure without a field on the draft default, and files it with the main petition when the main part is filed elsewhere', async () => {
    const { join } = setup({
      annexures: [a1],
      docType: 'petition',
      settings: { ...DEFAULTS, mainApplication: 'stay' },
    })
    await open()
    const main = within(rowOf('Petition, Zorvan')).getByRole('combobox', { name: 'Filed with' }) as HTMLSelectElement
    const annexure = within(rowOf('Annexure A-1')).getByRole('combobox', { name: 'Filed with' }) as HTMLSelectElement
    expect(main.value).toBe('stay')
    expect(annexure.value).toBe('main')
    await userEvent.upload(screen.getByLabelText('The finished Word file, saved as PDF'), file('matter.pdf'))
    await userEvent.upload(screen.getByLabelText('The file of Annexure A-1'), file('a1.pdf'))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Make the PDF' })).not.toBeDisabled())
    await userEvent.click(screen.getByRole('button', { name: 'Make the PDF' }))
    await waitFor(() => expect(join).toHaveBeenCalledTimes(1))
    const input = join.mock.calls[0]![0] as JoinInput
    // The select says Main petition, and the part is filed in the main petition (never in the stay application).
    expect(input.parts.map((part) => [part.key, part.application])).toEqual([['main', 'stay'], ['a1', 'main']])
    cleanup()
  })

  it('keeps a stay draft annexure on the stay default when the main part was changed to Main petition', async () => {
    const { onAnnexureChange } = setup({
      annexures: [a1],
      docType: 'stay',
      settings: { ...DEFAULTS, mainApplication: 'main' },
    })
    await open()
    const annexure = within(rowOf('Annexure A-1')).getByRole('combobox', { name: 'Filed with' }) as HTMLSelectElement
    expect(annexure.value).toBe('stay')
    await userEvent.selectOptions(annexure, 'main')
    expect(onAnnexureChange.mock.calls.at(-1)![0].map((entry) => [entry.id, entry.application]))
      .toEqual([['a1', 'main']])
    cleanup()
  })

  it('renders and joins an unknown stored application as the draft default', async () => {
    const { join } = setup({
      annexures: [{ ...a1, application: 'future_type' }],
      docType: 'petition',
    })
    await open()
    const annexure = within(rowOf('Annexure A-1')).getByRole('combobox', { name: 'Filed with' }) as HTMLSelectElement
    expect(annexure.value).toBe('main')
    await userEvent.upload(screen.getByLabelText('The finished Word file, saved as PDF'), file('matter.pdf'))
    await userEvent.upload(screen.getByLabelText('The file of Annexure A-1'), file('a1.pdf'))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Make the PDF' })).not.toBeDisabled())
    await userEvent.click(screen.getByRole('button', { name: 'Make the PDF' }))
    await waitFor(() => expect(join).toHaveBeenCalledTimes(1))
    const input = join.mock.calls[0]![0] as JoinInput
    expect(input.parts.map((part) => [part.key, part.application])).toEqual([['main', 'main'], ['a1', 'main']])
    cleanup()
  })

  it('defaults the main document to stay but blocks Make while an unset annexure would be an annexure-only PDF, then makes it after assignment', async () => {
    // Decision: the stay document is the stay application's own document. An annexure with no application of its own
    // is the main petition: the select shows Main petition and the plan files the part with the main petition, not
    // stay. In one-PDF-per-application mode that is a packet of annexures alone, so Make is blocked until the
    // annexure is assigned to an application that has a paper.
    const { join, onAnnexureChange, update } = setup({
      annexures: [a1],
      docType: 'petition',
      document: 'stay',
      settings: { ...DEFAULTS, onePerApplication: true },
    })
    await open()
    const main = within(rowOf('Petition, Zorvan')).getByRole('combobox', { name: 'Filed with' }) as HTMLSelectElement
    const annexure = within(rowOf('Annexure A-1')).getByRole('combobox', { name: 'Filed with' }) as HTMLSelectElement
    expect(main.value).toBe('stay')
    expect(annexure.value).toBe('main')
    expect(Array.from(main.options).map((option) => option.textContent)).toEqual(['Main petition', 'Stay application'])
    expect(Array.from(annexure.options).map((option) => option.textContent)).toEqual(ALL_OPTIONS)
    await userEvent.upload(screen.getByLabelText('The finished Word file, saved as PDF'), file('stay.pdf'))
    await userEvent.upload(screen.getByLabelText('The file of Annexure A-1'), file('a1.pdf'))
    const make = screen.getByRole('button', { name: 'Make the PDF' })
    await waitFor(() => expect(make).toBeDisabled())
    const reason = pdfJoinWords['pdf_join.no_principal_paper']!.en.replace('{list}', 'Annexure A-1 Notice')
    expect(screen.getByText(reason)).toBeTruthy()
    await userEvent.click(make)
    expect(join).not.toHaveBeenCalled()
    // Assigning the annexure to the stay application, whose main document is the stay paper, clears the block.
    await userEvent.selectOptions(annexure, 'stay')
    const assigned = onAnnexureChange.mock.calls.at(-1)![0]
    update({ annexures: assigned })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Make the PDF' })).not.toBeDisabled())
    await userEvent.click(screen.getByRole('button', { name: 'Make the PDF' }))
    await waitFor(() => expect(join).toHaveBeenCalledTimes(1))
    const input = join.mock.calls[0]![0] as JoinInput
    // The original result keeps the main document first and the annexure second; its application is now stay.
    expect(input.parts.map((part) => [part.key, part.application])).toEqual([['main', 'stay'], ['a1', 'stay']])
    cleanup()
  })

  // Review finding Opus #9 / Sol #12: an annexure with no application of its own goes with the main document, never alone.
  it('shows a stored miscellaneous application on an annexure in the stay export document, and files it with the main part', async () => {
    // Decision: the annexure select offers the draft's applications in either export mode, so both screens agree.
    // An application with no document in this filing (misc here) is no packet of its own, so the annexure goes with the main document.
    const { join } = setup({
      annexures: [{ ...a1, application: 'misc_application' }],
      docType: 'petition',
      document: 'stay',
      settings: { ...DEFAULTS, onePerApplication: true },
    })
    await open()
    const annexure = within(rowOf('Annexure A-1')).getByRole('combobox', { name: 'Filed with' }) as HTMLSelectElement
    expect(annexure.value).toBe('misc_application')
    await userEvent.upload(screen.getByLabelText('The finished Word file, saved as PDF'), file('stay.pdf'))
    await userEvent.upload(screen.getByLabelText('The file of Annexure A-1'), file('a1.pdf'))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Make the PDF' })).not.toBeDisabled())
    await userEvent.click(screen.getByRole('button', { name: 'Make the PDF' }))
    await waitFor(() => expect(join).toHaveBeenCalledTimes(1))
    const input = join.mock.calls[0]![0] as JoinInput
    expect(input.parts.map((part) => [part.key, part.application]))
      .toEqual([['main', 'stay'], ['a1', 'stay']])
    cleanup()
  })

  it('stores an explicit stay choice in the stay export document and reads it back after reload', async () => {
    // Decision: a stay choice differs from the petition draft's shared default (main), so it is stored, never absence.
    const { onAnnexureChange } = setup({
      annexures: [a1],
      docType: 'petition',
      document: 'stay',
    })
    await open()
    await userEvent.selectOptions(
      within(rowOf('Annexure A-1')).getByRole('combobox', { name: 'Filed with' }), 'stay')
    const saved = onAnnexureChange.mock.calls.at(-1)![0]
    expect(saved[0]!.application).toBe('stay')
    cleanup()
    const reloaded = JSON.parse(JSON.stringify(saved)) as Annexure[]
    setup({ annexures: reloaded, docType: 'petition', document: 'stay' })
    await open()
    const box = within(rowOf('Annexure A-1')).getByRole('combobox', { name: 'Filed with' }) as HTMLSelectElement
    expect(box.value).toBe('stay')
    // In the petition export mode the same stored choice still reads as stay.
    cleanup()
    setup({ annexures: reloaded, docType: 'petition', document: 'petition' })
    await open()
    const petitionBox = within(rowOf('Annexure A-1')).getByRole('combobox', { name: 'Filed with' }) as HTMLSelectElement
    expect(petitionBox.value).toBe('stay')
    cleanup()
  })

  it('agrees with AnnexureList in both export modes for an unset annexure on a petition draft', async () => {
    // Decision: both screens use one shared default function with the draft's document type.
    expect(defaultApplicationFor('petition')).toBe('main')
    for (const exportDocument of ['petition', 'stay']) {
      setup({ annexures: [a1], docType: 'petition', document: exportDocument })
      await open()
      const box = within(rowOf('Annexure A-1')).getByRole('combobox', { name: 'Filed with' }) as HTMLSelectElement
      expect(box.value).toBe(defaultApplicationFor('petition'))
      cleanup()
    }
  })

  it('defaults the main document and an annexure with no field to the stay application on a stay draft', async () => {
    const { join } = setup({ annexures: [a1], docType: 'stay' })
    await open()
    const main = within(rowOf('Petition, Zorvan')).getByRole('combobox', { name: 'Filed with' }) as HTMLSelectElement
    const annexure = within(rowOf('Annexure A-1')).getByRole('combobox', { name: 'Filed with' }) as HTMLSelectElement
    expect(main.value).toBe('stay')
    expect(annexure.value).toBe('stay')
    await userEvent.upload(screen.getByLabelText('The finished Word file, saved as PDF'), file('matter.pdf'))
    await userEvent.upload(screen.getByLabelText('The file of Annexure A-1'), file('a1.pdf'))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Make the PDF' })).not.toBeDisabled())
    await userEvent.click(screen.getByRole('button', { name: 'Make the PDF' }))
    await waitFor(() => expect(join).toHaveBeenCalledTimes(1))
    const input = join.mock.calls[0]![0] as JoinInput
    expect(input.parts.map((part) => [part.key, part.application])).toEqual([['main', 'stay'], ['a1', 'stay']])
    cleanup()
  })

  it('speaks the select and its options in Hindi', async () => {
    render(<PdfJoinPanel t={makeT('hi')} annexures={[a1]} settings={DEFAULTS} onChange={vi.fn()}
      docType="petition" draftTitle="Petition, Zorvan" save={vi.fn()} read={vi.fn(async (key: string) => facts(key))}
      join={vi.fn(async () => [{ fileName: 'joined.pdf', bytes: new Uint8Array([1]) }])} device="laptop" />)
    await userEvent.click(screen.getByRole('button', { name: 'ई फाइलिंग के लिए एक पीडीएफ' }))
    const box = screen.getAllByRole('combobox', { name: 'किसके साथ दायर' })[0] as HTMLSelectElement
    expect(Array.from(box.options).map((option) => option.textContent)).toEqual(['मुख्य याचिका', 'स्थगन आवेदन',
      'विविध आवेदन', 'विलंब की क्षमा', 'शीघ्र सुनवाई आवेदन', 'संशोधन आवेदन', 'प्रतिस्थापन आवेदन',
      'अंतरिम राहत आवेदन', 'अस्थायी निषेधाज्ञा आवेदन'])
    cleanup()
  })
})
