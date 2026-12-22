// Marks the joiner left off a page must reach the advocate: the warning names the pages, and the file when the
// filing is split into one PDF per application, and is announced as a status line in English and Hindi.
import { describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentType } from 'react'
import { pdfJoinWords } from '@arzi/core/i18n-areas/pdf_join';
import type { Annexure } from '@arzi/core/matter'
import type { FilingSettings, JoinInput, JoinOutput, SourceFacts } from '@arzi/core/pdfJoinFormat'
import type { PdfJoinPanelProps } from '../../contractS3B'
import type { T } from '../../contractNext'

const modPath = './PdfJoinPanel';
const { PdfJoinPanel } = (await import(/* @vite-ignore */ modPath)) as { PdfJoinPanel: ComponentType<PdfJoinPanelProps> }

const makeT = (lang: 'en' | 'hi'): T => (key, params) => {
  const entry = pdfJoinWords[key]
  const text = entry === undefined ? key : entry[lang]
  if (params === undefined) return text
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole))
}

const DEFAULTS: FilingSettings = {
  kind: 'arzi-pdf-filing', version: 1, order: [], oneFile: true, onePerApplication: false, bookmarks: true, pageNumbers: true,
  numberPlace: 'bottom_centre', numberStart: 1, labelAnnexures: true, checkPaper: true, sizeLimitMb: null,
}

const a1: Annexure = { id: 'a1', label: 'Annexure A-1', description: 'Notice to Zorvan Quillfeather', date: null, attached: true, scanned: false }
const a2: Annexure = { id: 'a2', label: 'Annexure A-2', description: 'Reply of Mirel Tandakar', date: null, attached: true, scanned: false }

const A4 = { widthMm: 210, heightMm: 297 }
const facts = (key: string, pages: number): SourceFacts => ({
  key, kind: 'pdf', pages, bytes: 1000, encrypted: false, damaged: false, signed: false,
  pageSizes: Array.from({ length: pages }, () => A4), rotated: [],
  textPages: Array.from({ length: pages }, (_, at) => at + 1), textChecked: true,
})

const file = (name: string) => new File([new Uint8Array([37, 80, 68, 70])], name, { type: 'application/pdf' })

async function joinAndRead(lang: 'en' | 'hi', settings: FilingSettings,
  outputs: readonly JoinOutput[]): Promise<void> {
  const join = vi.fn(async (_input: JoinInput) => outputs)
  const save = vi.fn<(fileName: string, bytes: Uint8Array) => void>()
  render(<PdfJoinPanel t={makeT(lang)} annexures={[a1, a2]} settings={settings} onChange={vi.fn()}
    draftTitle="Petition, Zorvan" save={save} read={async (key: string) => facts(key, key === 'main' ? 3 : 2)}
    join={join} device="laptop" />)
  await userEvent.click(screen.getByRole('button', { name: lang === 'en' ? 'One PDF for e-filing' : 'ई फाइलिंग के लिए एक पीडीएफ' }))
  const mainLabel = lang === 'en' ? 'The finished Word file, saved as PDF' : pdfJoinWords['pdf_join.main_file']!.hi
  const oneLabel = lang === 'en' ? 'The file of Annexure A-1' : pdfJoinWords['pdf_join.annexure_file']!.hi.replace('{label}', 'Annexure A-1')
  const twoLabel = lang === 'en' ? 'The file of Annexure A-2' : pdfJoinWords['pdf_join.annexure_file']!.hi.replace('{label}', 'Annexure A-2')
  await userEvent.upload(screen.getByLabelText(mainLabel), file('matter.pdf'))
  await userEvent.upload(screen.getByLabelText(oneLabel), file('annex-1.pdf'))
  await userEvent.upload(screen.getByLabelText(twoLabel), file('annex-2.pdf'))
  const makeButton = screen.getByRole('button', { name: lang === 'en' ? 'Make the PDF' : pdfJoinWords['pdf_join.download']!.hi }) as HTMLButtonElement
  await waitFor(() => expect(makeButton.disabled).toBe(false))
  await userEvent.click(makeButton)
  await waitFor(() => expect(save).toHaveBeenCalled())
}

describe('PdfJoinPanel, marks left off', () => {
  it('names the pages left without a mark and announces the warning in English', async () => {
    await joinAndRead('en', DEFAULTS, [{
      fileName: 'petition-zorvan-filing.pdf', bytes: new Uint8Array([1, 2, 3]),
      warnings: [{ id: 'marks_left_off', pages: [4] }],
    }])
    const line = await screen.findByText(pdfJoinWords['pdf_join.warning.marks_left_off']!.en
      .replace('{pages}', '4'))
    expect(line.getAttribute('role')).toBe('status')
    cleanup()
  })

  it('names the file as well as the pages when the filing is split into one PDF per application', async () => {
    await joinAndRead('en', { ...DEFAULTS, oneFile: false, onePerApplication: true }, [
      { fileName: 'petition-zorvan-1.pdf', bytes: new Uint8Array([1]), warnings: [{ id: 'marks_left_off', pages: [1] }] },
      { fileName: 'petition-zorvan-2.pdf', bytes: new Uint8Array([2]), warnings: [{ id: 'marks_left_off', pages: [2, 3] }] },
    ])
    const words = pdfJoinWords['pdf_join.warning.marks_left_off']!.en
    const first = await screen.findByText(`petition-zorvan-1.pdf: ${words.replace('{pages}', '1')}`)
    expect(first.getAttribute('role')).toBe('status')
    const second = screen.getByText(`petition-zorvan-2.pdf: ${words.replace('{pages}', '2, 3')}`)
    expect(second.getAttribute('role')).toBe('status')
    cleanup()
  })

  it('announces the warning in Hindi', async () => {
    await joinAndRead('hi', DEFAULTS, [{
      fileName: 'petition-zorvan-filing.pdf', bytes: new Uint8Array([1, 2, 3]),
      warnings: [{ id: 'marks_left_off', pages: [2] }],
    }])
    const line = await screen.findByText(pdfJoinWords['pdf_join.warning.marks_left_off']!.hi
      .replace('{pages}', '2'))
    expect(line.getAttribute('role')).toBe('status')
    cleanup()
  })

  it('says nothing about marks when every page has its label and number', async () => {
    await joinAndRead('en', DEFAULTS, [{ fileName: 'petition-zorvan-filing.pdf', bytes: new Uint8Array([1, 2, 3]) }])
    expect(screen.queryByText(pdfJoinWords['pdf_join.warning.marks_left_off']!.en.replace('{pages}', ''))).toBeNull()
    expect(screen.queryByText(/did not fit in the visible part/)).toBeNull()
    cleanup()
  })
})
