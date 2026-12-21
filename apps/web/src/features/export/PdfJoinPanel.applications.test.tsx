// Piece q4-pdf-split: the panel's "One PDF per application" choice and the signing notice beside the download.
// Reading and joining are stand-ins, as in the other panel tests, so the test sees exactly what the panel sends.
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

const a1: Annexure = {
  id: 'a1', label: 'Annexure A-1', description: 'Notice to Zorvan Quillfeather', date: null, attached: true,
  scanned: false, application: 'stay',
}

const NOTICE = 'Sign each PDF with your own digital signature before e-filing. Arzi does not sign files.'

function setup(settings: FilingSettings = DEFAULTS, lang: 'en' | 'hi' = 'en',
  joinOut: readonly { fileName: string; bytes: Uint8Array }[] = [{ fileName: 'joined.pdf', bytes: new Uint8Array([1, 2, 3]) }]) {
  const onChange = vi.fn<(next: FilingSettings | null) => void>()
  const read = vi.fn(async (key: string) => facts(key))
  const join = vi.fn(async (_input: JoinInput) => joinOut)
  const save = vi.fn<(fileName: string, bytes: Uint8Array) => void>()
  render(<PdfJoinPanel t={makeT(lang)} annexures={[a1]} settings={settings} onChange={onChange}
    draftTitle="Petition, Zorvan" save={save} read={read} join={join} device="laptop" />)
  return { onChange, join, save }
}

const open = async (lang: 'en' | 'hi' = 'en') => {
  await userEvent.click(screen.getByRole('button', { name: pdfJoinWords['pdf_join.open']![lang] }))
}

describe('PdfJoinPanel, one PDF per application', () => {
  it('offers the choice, off by default, and sends it on with the rest of the settings', async () => {
    const { onChange } = setup()
    await open()
    const box = screen.getByLabelText('One PDF per application') as HTMLInputElement
    expect(box.checked).toBe(false)
    await userEvent.click(box)
    // Decision: the two modes are exclusive, so choosing one PDF per application turns the whole-filing file off.
    expect(onChange).toHaveBeenCalledWith({ ...DEFAULTS, oneFile: false, onePerApplication: true })
    cleanup()
  })

  it('shows the per-application checkbox as the only mode when a stored record has both on', async () => {
    setup({ ...DEFAULTS, oneFile: true, onePerApplication: true })
    await open()
    const whole = screen.getByLabelText('One file for the whole filing') as HTMLInputElement
    const perApplication = screen.getByLabelText('One PDF per application') as HTMLInputElement
    expect(whole.checked).toBe(false)
    expect(perApplication.checked).toBe(true)
    cleanup()
  })

  it('turns the per-application mode off when the whole filing is chosen again', async () => {
    const split: FilingSettings = { ...DEFAULTS, oneFile: false, onePerApplication: true }
    const { onChange } = setup(split)
    await open()
    const whole = screen.getByLabelText('One file for the whole filing') as HTMLInputElement
    const perApplication = screen.getByLabelText('One PDF per application') as HTMLInputElement
    expect(whole.checked).toBe(false)
    expect(perApplication.checked).toBe(true)
    await userEvent.click(whole)
    expect(onChange).toHaveBeenCalledWith({ ...split, oneFile: true, onePerApplication: false })
    cleanup()
  })

  it('sends each annexure’s own application to the join and keeps the default one PDF', async () => {
    const { join } = setup()
    await open()
    await userEvent.upload(screen.getByLabelText('The finished Word file, saved as PDF'),
      new File([new Uint8Array([37, 80, 68, 70])], 'matter.pdf', { type: 'application/pdf' }))
    await userEvent.upload(screen.getByLabelText('The file of Annexure A-1'),
      new File([new Uint8Array([37, 80, 68, 70])], 'annex.pdf', { type: 'application/pdf' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Make the PDF' })).not.toBeDisabled())
    await userEvent.click(screen.getByRole('button', { name: 'Make the PDF' }))
    await waitFor(() => expect(join).toHaveBeenCalledTimes(1))
    const input = join.mock.calls[0]![0] as JoinInput
    expect(input.settings.onePerApplication).toBe(false)
    // An annexure named for an application with no document of its own is filed with the main document.
    expect(input.parts.find((part) => part.key === 'a1')?.application).toBe('main')
    expect(input.parts.find((part) => part.key === 'main')?.application).toBe('main')
    cleanup()
  })

  it('names the over-limit file by its own name when the split makes two files', async () => {
    const split: FilingSettings = { ...DEFAULTS, onePerApplication: true, sizeLimitMb: 1 }
    const outputs = [
      { fileName: 'petition-zorvan-1.pdf', bytes: new Uint8Array([1, 2, 3]) },
      { fileName: 'petition-zorvan-2.pdf', bytes: new Uint8Array(1_000_001) },
    ]
    const { join, save } = setup(split, 'en', outputs)
    await open()
    await userEvent.upload(screen.getByLabelText('The finished Word file, saved as PDF'),
      new File([new Uint8Array([37, 80, 68, 70])], 'matter.pdf', { type: 'application/pdf' }))
    await userEvent.upload(screen.getByLabelText('The file of Annexure A-1'),
      new File([new Uint8Array([37, 80, 68, 70])], 'annex.pdf', { type: 'application/pdf' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Make the PDF' })).not.toBeDisabled())
    await userEvent.click(screen.getByRole('button', { name: 'Make the PDF' }))
    await waitFor(() => expect(join).toHaveBeenCalledTimes(1))
    await waitFor(() => {
      const alerts = screen.getAllByRole('alert').map((node) => node.textContent ?? '')
      expect(alerts.some((text) => text.includes('petition-zorvan-2.pdf'))).toBe(true)
    })
    expect(screen.queryAllByRole('alert').some((node) => (node.textContent ?? '').includes('petition-zorvan-1.pdf'))).toBe(false)
    expect(save).not.toHaveBeenCalled()
    cleanup()
  })

  it('names the over-limit application group, never an unrelated annexure, when a made file has no name', async () => {
    const split: FilingSettings = { ...DEFAULTS, onePerApplication: true, oneFile: false, sizeLimitMb: 1 }
    const outputs = [
      { fileName: '', bytes: new Uint8Array(1_000_001) },
    ]
    const { join, save } = setup(split, 'en', outputs)
    await open()
    await userEvent.upload(screen.getByLabelText('The finished Word file, saved as PDF'),
      new File([new Uint8Array([37, 80, 68, 70])], 'matter.pdf', { type: 'application/pdf' }))
    await userEvent.upload(screen.getByLabelText('The file of Annexure A-1'),
      new File([new Uint8Array([37, 80, 68, 70])], 'annex.pdf', { type: 'application/pdf' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Make the PDF' })).not.toBeDisabled())
    await userEvent.click(screen.getByRole('button', { name: 'Make the PDF' }))
    await waitFor(() => expect(join).toHaveBeenCalledTimes(1))
    await waitFor(() => {
      const alerts = screen.getAllByRole('alert').map((node) => node.textContent ?? '')
      expect(alerts.some((text) => text.includes('Petition, Zorvan'))).toBe(true)
    })
    expect(screen.queryAllByRole('alert').some((node) => (node.textContent ?? '').includes('Stay application'))).toBe(false)
    expect(save).not.toHaveBeenCalled()
    cleanup()
  })

  it('says beside the download that the advocate must sign each PDF', async () => {
    setup()
    await open()
    expect(pdfJoinWords['pdf_join.sign_notice']!.en).toBe(NOTICE)
    expect(screen.getByText(NOTICE)).toBeTruthy()
    cleanup()
  })

  it('says the signing notice in Hindi too, with no English sentence left beside it', async () => {
    setup(DEFAULTS, 'hi')
    await open('hi')
    expect(pdfJoinWords['pdf_join.sign_notice']!.hi).not.toBe(NOTICE)
    expect(pdfJoinWords['pdf_join.sign_notice']!.hi).toMatch(/डिजिटल/)
    expect(screen.getByText(pdfJoinWords['pdf_join.sign_notice']!.hi)).toBeTruthy()
    expect(screen.queryByText(NOTICE)).toBeNull()
    cleanup()
  })
})

describe('PdfJoinPanel, annexures with no application of their own', () => {
  it('warns, naming the annexure, when it goes with the main PDF without an application of its own', async () => {
    setup({ ...DEFAULTS, oneFile: false, onePerApplication: true })
    await open()
    await userEvent.upload(screen.getByLabelText('The finished Word file, saved as PDF'),
      new File([new Uint8Array([37, 80, 68, 70])], 'matter.pdf', { type: 'application/pdf' }))
    await userEvent.upload(screen.getByLabelText('The file of Annexure A-1'),
      new File([new Uint8Array([37, 80, 68, 70])], 'annex.pdf', { type: 'application/pdf' }))
    const warning = await screen.findByRole('alert', {}, { timeout: 3000 })
    expect(warning.textContent).toContain('Annexure A-1')
    expect(warning.textContent).toContain(pdfJoinWords['pdf_join.unassigned_warning']!.en.split('{list}')[0]!.trim())
    cleanup()
  })
})
