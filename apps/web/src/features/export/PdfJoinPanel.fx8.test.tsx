// FX8 point D: a check that passed is never printed beside a sentence that describes a problem.
import { describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { pdfJoinWords } from '@arzi/core/i18n-areas/pdf_join'
import { pagesFormWords } from '@arzi/core/i18n-areas/pages_form'
import type { FilingSettings, JoinInput, SourceFacts } from '@arzi/core/pdfJoinFormat'
import type { UiCatalogue } from '@arzi/core/signaturesNext'
import type { PdfJoinPanelProps } from '../../contractS3B'
import type { T } from '../../contractNext'
import { PdfJoinPanel } from './PdfJoinPanel'

const ALL_WORDS: UiCatalogue = { ...pagesFormWords, ...pdfJoinWords }

const makeT = (lang: 'en' | 'hi'): T => (key, params) => {
  const entry = ALL_WORDS[key]
  const text = entry === undefined ? key : entry[lang]
  if (params === undefined) return text
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole))
}

const DEFAULTS: FilingSettings = {
  kind: 'arzi-pdf-filing', version: 1, order: [], oneFile: true, onePerApplication: false, bookmarks: true, pageNumbers: true,
  numberPlace: 'bottom_centre', numberStart: 1, labelAnnexures: true, checkPaper: true, sizeLimitMb: null,
}

const A4 = { widthMm: 210, heightMm: 297 }
const facts = (key: string, pages: number): SourceFacts => ({
  key, kind: 'pdf', pages, bytes: 1000, encrypted: false, damaged: false, signed: false,
  pageSizes: Array.from({ length: pages }, () => A4), rotated: [],
  textPages: Array.from({ length: pages }, (_, at) => at + 1), textChecked: true,
})
const file = (name: string) => new File([new Uint8Array([37, 80, 68, 70])], name, { type: 'application/pdf' })

function setup(lang: 'en' | 'hi' = 'en') {
  const read = vi.fn(async (key: string) => facts(key, 3))
  const join = vi.fn(async (_input: JoinInput) => [{ fileName: 'joined.pdf', bytes: new Uint8Array([1, 2, 3]) }])
  const props: PdfJoinPanelProps = {
    t: makeT(lang), annexures: [], settings: DEFAULTS, onChange: vi.fn(), draftTitle: 'Petition, Zorvan',
    save: vi.fn(), read, join, device: 'laptop',
  }
  render(<PdfJoinPanel {...props} />)
  return { read }
}

describe('PdfJoinPanel: a passed check says what passed', () => {
  it('never pairs Pass with a sentence that describes a missing file', async () => {
    const { read } = setup()
    await userEvent.click(screen.getByRole('button', { name: 'One PDF for e-filing' }))
    await userEvent.upload(screen.getByLabelText('The finished Word file, saved as PDF'), file('matter.pdf'))
    await waitFor(() => expect(read).toHaveBeenCalled())
    await waitFor(() => expect(screen.getAllByText(pdfJoinWords['pdf_join.status.pass']!.en).length).toBeGreaterThan(0))
    // The problem sentence belongs to the check only when it fails, never beside Pass.
    expect(screen.queryByText(pdfJoinWords['pdf_join.check.missing_file']!.en)).toBeNull()
    expect(screen.queryByText(pdfJoinWords['pdf_join.check.encrypted']!.en)).toBeNull()
    expect(screen.queryByText(pdfJoinWords['pdf_join.check.paper_differs']!.en)).toBeNull()
    // The passed rows say what was found instead.
    expect(screen.getByText('Every annexure of the list has a file.')).toBeTruthy()
    expect(screen.getByText('No file needs a password.')).toBeTruthy()
    expect(screen.getByText('Every page is the size of the first page.')).toBeTruthy()
    cleanup()
  })

  it('says the same in Hindi with no problem sentence beside a pass', async () => {
    const { read } = setup('hi')
    await userEvent.click(screen.getByRole('button', { name: 'ई फाइलिंग के लिए एक पीडीएफ' }))
    await userEvent.upload(screen.getByLabelText(pdfJoinWords['pdf_join.main_file']!.hi), file('matter.pdf'))
    await waitFor(() => expect(read).toHaveBeenCalled())
    await waitFor(() => expect(screen.getAllByText(pdfJoinWords['pdf_join.status.pass']!.hi).length).toBeGreaterThan(0))
    expect(screen.queryByText(pdfJoinWords['pdf_join.check.missing_file']!.hi)).toBeNull()
    expect(screen.queryByText(pdfJoinWords['pdf_join.check.encrypted']!.hi)).toBeNull()
    cleanup()
  })
})
