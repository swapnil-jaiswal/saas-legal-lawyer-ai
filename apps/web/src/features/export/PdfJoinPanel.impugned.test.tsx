// Decision (n21 review, Opus #4 / Sol #4 / Sol #12): the PDF follows the same rule as the index. Every annexure is
// listed, the ticked impugned order or decree first, nothing dropped; an appeal with no tick is told so; and a late
// appeal can file its condonation of delay with the PDF.
import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { pdfJoinWords } from '@arzi/core/i18n-areas/pdf_join'
import { pagesFormWords } from '@arzi/core/i18n-areas/pages_form'
import { listedAnnexures } from '@arzi/core/indexPlan'
import type { Annexure } from '@arzi/core/matter'
import type { FilingSettings, JoinInput, SourceFacts } from '@arzi/core/pdfJoinFormat'
import type { UiCatalogue } from '@arzi/core/signaturesNext'
import type { T } from '../../contractNext'
import { PdfJoinPanel } from './PdfJoinPanel'

const WORDS: UiCatalogue = { ...pagesFormWords, ...pdfJoinWords }
const t: T = (key, params) => {
  const text = WORDS[key]?.en ?? key
  return params === undefined ? text : text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole))
}
const DEFAULTS: FilingSettings = {
  kind: 'arzi-pdf-filing', version: 1, order: [], oneFile: true, onePerApplication: false, bookmarks: true, pageNumbers: true,
  numberPlace: 'bottom_centre', numberStart: 1, labelAnnexures: true, checkPaper: true, sizeLimitMb: null,
}
const annexure = (id: string, over: Partial<Annexure> = {}): Annexure =>
  ({ id, label: `Annexure ${id}`, description: `Invented paper ${id}`, date: null, attached: true, scanned: false, ...over })
const A4 = { widthMm: 210, heightMm: 297 }
const facts = (key: string): SourceFacts => ({ key, kind: 'pdf', pages: 2, bytes: 1000, encrypted: false, damaged: false,
  signed: false, pageSizes: [A4, A4], rotated: [], textPages: [1, 2], textChecked: true })
const file = (name: string) => new File([new Uint8Array([37, 80, 68, 70])], name, { type: 'application/pdf' })

function setup(annexures: Annexure[], docType: string, document?: string, settings: FilingSettings = DEFAULTS) {
  const join = vi.fn(async (_input: JoinInput) => [{ fileName: 'joined.pdf', bytes: new Uint8Array([1]) }])
  const view = render(<PdfJoinPanel t={t} annexures={annexures} settings={settings} onChange={vi.fn()} draftTitle="Invented appeal"
    save={vi.fn()} read={async (key) => facts(key)} join={join} device="laptop" docType={docType} document={document} />)
  const rerender = (nextAnnexures: Annexure[], nextSettings: FilingSettings = settings) => {
    view.rerender(<PdfJoinPanel t={t} annexures={nextAnnexures} settings={nextSettings} onChange={vi.fn()} draftTitle="Invented appeal"
      save={vi.fn()} read={async (key) => facts(key)} join={join} device="laptop" docType={docType} document={document} />)
  }
  return { join, rerender }
}
const open = async () => userEvent.click(screen.getByRole('button', { name: 'One PDF for e-filing' }))
const headings = () => screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)

describe('PdfJoinPanel, the impugned order or decree', () => {
  const list = [annexure('a1'), annexure('a2', { impugned: true }), annexure('a3')]

  it('lists every annexure with the ticked one first, as the index does', async () => {
    setup(list, 'first_appeal')
    await open()
    expect(headings().filter((h) => h?.startsWith('Annexure'))).toEqual(['Annexure a2', 'Annexure a1', 'Annexure a3'])
    expect(listedAnnexures('first_appeal', list).map((a) => a.label)).toEqual(['Annexure a2', 'Annexure a1', 'Annexure a3'])
  })

  it('joins the files in that order and drops none', async () => {
    const { join } = setup(list, 'first_appeal')
    await open()
    await userEvent.upload(screen.getByLabelText('The finished Word file, saved as PDF'), file('main.pdf'))
    for (const id of ['a1', 'a2', 'a3']) await userEvent.upload(screen.getByLabelText(`The file of Annexure ${id}`), file(`${id}.pdf`))
    const button = screen.getByRole('button', { name: 'Make the PDF' }) as HTMLButtonElement
    await waitFor(() => expect(button.disabled).toBe(false))
    fireEvent.click(button)
    await waitFor(() => expect(join).toHaveBeenCalledTimes(1))
    expect(join.mock.calls[0]![0].parts.map((p) => p.key)).toEqual(['main', 'a2', 'a1', 'a3'])
  })

  it('keeps the order as entered for a petition', async () => {
    setup(list, 'petition')
    await open()
    expect(headings().filter((h) => h?.startsWith('Annexure'))).toEqual(['Annexure a1', 'Annexure a2', 'Annexure a3'])
  })

  it('offers condonation of delay as a filing choice of an appeal', async () => {
    setup(list, 'first_appeal')
    await open()
    const boxes = screen.getAllByRole('combobox', { name: 'Filed with' }) as HTMLSelectElement[]
    expect(boxes.length).toBeGreaterThan(0)
    for (const box of boxes) {
      expect(Array.from(box.options).map((o) => o.textContent)).toContain('Condonation of delay')
    }
  })

  it('refuses to make an unticked appeal PDF even with every file uploaded, and says why', async () => {
    const { join } = setup([annexure('a1')], 'second_appeal')
    await open()
    await userEvent.upload(screen.getByLabelText('The finished Word file, saved as PDF'), file('main.pdf'))
    await userEvent.upload(screen.getByLabelText('The file of Annexure a1'), file('a1.pdf'))
    const button = screen.getByRole('button', { name: 'Make the PDF' }) as HTMLButtonElement
    expect(button.disabled).toBe(true)
    expect(screen.getAllByText(pdfJoinWords['pdf_join.impugned_missing']!.en).length).toBeGreaterThan(0)
    const reasons = (button.getAttribute('aria-describedby') ?? '').split(' ')
      .map((key) => document.getElementById(key)?.textContent ?? '')
    expect(reasons).toContain(pdfJoinWords['pdf_join.impugned_missing']!.en)
    fireEvent.click(button)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(join).not.toHaveBeenCalled()
  })

  it('says nothing about the tick once one is ticked', async () => {
    setup([annexure('a1', { impugned: true })], 'second_appeal')
    await open()
    expect(screen.queryByText(pdfJoinWords['pdf_join.impugned_missing']!.en)).toBeNull()
  })

  it('blocks Make in one PDF per application mode when the ticked impugned order is filed with another application', async () => {
    const assigned = [
      annexure('a1'), annexure('a2', { impugned: true, application: 'condonation_application' }), annexure('a3'),
    ]
    // Decision (f7-orphan-c): the block is for one PDF per application mode only; a single PDF holds every annexure.
    const { join } = setup(assigned, 'first_appeal', 'petition', { ...DEFAULTS, oneFile: false, onePerApplication: true })
    await open()
    await userEvent.upload(screen.getByLabelText('The finished Word file, saved as PDF'), file('main.pdf'))
    for (const id of ['a1', 'a2', 'a3']) {
      await userEvent.upload(screen.getByLabelText(`The file of Annexure ${id}`), file(`${id}.pdf`))
    }
    await userEvent.upload(screen.getByLabelText('The principal paper of the Condonation of delay, saved as PDF'), file('cond.pdf'))
    const button = screen.getByRole('button', { name: 'Make the PDF' }) as HTMLButtonElement
    await waitFor(() => expect(button.disabled).toBe(true))
    const reason = pdfJoinWords['pdf_join.impugned_elsewhere']!.en
      .replace('{list}', 'Annexure a2 Invented paper a2')
    expect(screen.getAllByText(reason).length).toBeGreaterThan(0)
    const reasons = (button.getAttribute('aria-describedby') ?? '').split(' ')
      .map((key) => document.getElementById(key)?.textContent ?? '')
    expect(reasons).toContain(reason)
    fireEvent.click(button)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(join).not.toHaveBeenCalled()
  })

  it('does not block Make in single-PDF mode merely because the ticked order is assigned to another application', async () => {
    const assigned = [
      annexure('a1'), annexure('a2', { impugned: true, application: 'condonation_application' }), annexure('a3'),
    ]
    const { join } = setup(assigned, 'first_appeal')
    await open()
    await userEvent.upload(screen.getByLabelText('The finished Word file, saved as PDF'), file('main.pdf'))
    for (const id of ['a1', 'a2', 'a3']) {
      await userEvent.upload(screen.getByLabelText(`The file of Annexure ${id}`), file(`${id}.pdf`))
    }
    const button = screen.getByRole('button', { name: 'Make the PDF' }) as HTMLButtonElement
    await waitFor(() => expect(button.disabled).toBe(false))
    expect(screen.queryByText(/The impugned order or decree .* is filed with another application/)).toBeNull()
    fireEvent.click(button)
    await waitFor(() => expect(join).toHaveBeenCalledTimes(1))
  })

  it('blocks an unassigned ticked order when the main paper is filed with another application in split mode', async () => {
    const split: FilingSettings = { ...DEFAULTS, oneFile: false, onePerApplication: true, mainApplication: 'condonation_application' }
    const list = [annexure('a1'), annexure('a2', { impugned: true })]
    const { join } = setup(list, 'first_appeal', 'petition', split)
    await open()
    await userEvent.upload(screen.getByLabelText('The finished Word file, saved as PDF'), file('main.pdf'))
    await userEvent.upload(screen.getByLabelText('The file of Annexure a1'), file('a1.pdf'))
    await userEvent.upload(screen.getByLabelText('The file of Annexure a2'), file('a2.pdf'))
    const button = screen.getByRole('button', { name: 'Make the PDF' }) as HTMLButtonElement
    await waitFor(() => expect(button.disabled).toBe(true))
    const reason = pdfJoinWords['pdf_join.impugned_elsewhere']!.en.replace('{list}', 'Annexure a2 Invented paper a2')
    expect(screen.getByText(reason)).toBeTruthy()
    fireEvent.click(button)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(join).not.toHaveBeenCalled()
  })

  it('names every ticked order filed elsewhere when several are ticked', async () => {
    const split: FilingSettings = { ...DEFAULTS, oneFile: false, onePerApplication: true }
    const list = [
      annexure('a1'), annexure('a2', { impugned: true, application: 'condonation_application' }),
      annexure('a3', { impugned: true, application: 'misc_application' }),
    ]
    setup(list, 'first_appeal', 'petition', split)
    await open()
    const reasons = screen.getAllByText(new RegExp(pdfJoinWords['pdf_join.impugned_elsewhere']!.en
      .split('{list}')[0]!.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
    expect(reasons.some((node) => (node.textContent ?? '').includes('Annexure a2 Invented paper a2')
      && (node.textContent ?? '').includes('Annexure a3 Invented paper a3'))).toBe(true)
  })

  it('blocks a ticked order whose PDF file has not been chosen yet', async () => {
    const split: FilingSettings = { ...DEFAULTS, oneFile: false, onePerApplication: true }
    const list = [
      annexure('a1'), annexure('a2', { impugned: true, application: 'condonation_application' }),
    ]
    setup(list, 'first_appeal', 'petition', split)
    await open()
    const button = screen.getByRole('button', { name: 'Make the PDF' }) as HTMLButtonElement
    expect(button.disabled).toBe(true)
    const reason = pdfJoinWords['pdf_join.impugned_elsewhere']!.en.replace('{list}', 'Annexure a2 Invented paper a2')
    expect(screen.getByText(reason)).toBeTruthy()
  })

  it('blocks when the assignment changes after a PDF was chosen', async () => {
    const split: FilingSettings = { ...DEFAULTS, oneFile: false, onePerApplication: true }
    const base = [annexure('a1'), annexure('a2', { impugned: true }), annexure('a3')]
    const { join, rerender } = setup(base, 'first_appeal', 'petition', split)
    await open()
    await userEvent.upload(screen.getByLabelText('The finished Word file, saved as PDF'), file('main.pdf'))
    for (const id of ['a1', 'a2', 'a3']) {
      await userEvent.upload(screen.getByLabelText(`The file of Annexure ${id}`), file(`${id}.pdf`))
    }
    const button = screen.getByRole('button', { name: 'Make the PDF' }) as HTMLButtonElement
    await waitFor(() => expect(button.disabled).toBe(false))
    rerender(base.map((one) => (one.id === 'a2' ? { ...one, application: 'condonation_application' } : one)))
    await waitFor(() => expect(button.disabled).toBe(true))
    const reason = pdfJoinWords['pdf_join.impugned_elsewhere']!.en.replace('{list}', 'Annexure a2 Invented paper a2')
    expect(screen.getByText(reason)).toBeTruthy()
    fireEvent.click(button)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(join).not.toHaveBeenCalled()
  })

  it('blocks in single-PDF mode when the ticked impugned order has no PDF file, with the split mode reason', async () => {
    const list = [annexure('a1'), annexure('a2', { impugned: true })]
    const { join } = setup(list, 'first_appeal')
    await open()
    await userEvent.upload(screen.getByLabelText('The finished Word file, saved as PDF'), file('main.pdf'))
    await userEvent.upload(screen.getByLabelText('The file of Annexure a1'), file('a1.pdf'))
    const button = screen.getByRole('button', { name: 'Make the PDF' }) as HTMLButtonElement
    await waitFor(() => expect(button.disabled).toBe(true))
    const reasons = (button.getAttribute('aria-describedby') ?? '').split(' ')
      .map((key) => document.getElementById(key)?.textContent ?? '')
    expect(reasons).toContain(pdfJoinWords['pdf_join.make_missing']!.en)
    fireEvent.click(button)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(join).not.toHaveBeenCalled()
  })

  it('treats old both-off settings as one joined PDF for an appeal with its ticked order attached', async () => {
    const list = [annexure('a1'), annexure('a2', { impugned: true })]
    const { join } = setup(list, 'first_appeal', 'petition', { ...DEFAULTS, oneFile: false, onePerApplication: false })
    await open()
    await userEvent.upload(screen.getByLabelText('The finished Word file, saved as PDF'), file('main.pdf'))
    for (const id of ['a1', 'a2']) await userEvent.upload(screen.getByLabelText(`The file of Annexure ${id}`), file(`${id}.pdf`))
    const button = screen.getByRole('button', { name: 'Make the PDF' }) as HTMLButtonElement
    await waitFor(() => expect(button.disabled).toBe(false))
    fireEvent.click(button)
    await waitFor(() => expect(join).toHaveBeenCalledTimes(1))
    const input = join.mock.calls[0]![0]
    expect(input.settings.oneFile).toBe(true)
    expect(input.settings.onePerApplication).toBe(false)
    expect(input.parts.map((part) => part.key)).toEqual(['main', 'a2', 'a1'])
  })

  it('speaks the impugned block in Hindi', async () => {
    const split: FilingSettings = { ...DEFAULTS, oneFile: false, onePerApplication: true }
    const assigned = [annexure('a1'), annexure('a2', { impugned: true, application: 'condonation_application' })]
    const words = pdfJoinWords['pdf_join.impugned_elsewhere']!.hi.replace('{list}', 'Annexure a2 Invented paper a2')
    render(<PdfJoinPanel t={(key, params) => {
      const entry = pdfJoinWords[key]
      const text = entry === undefined ? key : entry.hi
      return params === undefined ? text : text.replace(/\{(\w+)\}/g, (whole, name: string) =>
        (name in params ? String(params[name]) : whole))
    }} annexures={assigned} settings={split} onChange={vi.fn()} draftTitle="Invented appeal"
      save={vi.fn()} read={async (key) => facts(key)} join={vi.fn()} device="laptop" docType="first_appeal" />)
    await userEvent.click(screen.getByRole('button', { name: 'ई फाइलिंग के लिए एक पीडीएफ' }))
    expect(screen.getByText(words)).toBeTruthy()
    expect(screen.queryByText(/The impugned order must be filed with the appeal/)).toBeNull()
  })
})
