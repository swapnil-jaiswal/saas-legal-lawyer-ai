// The name of the main part on the Filed with list of the PDF join: "Main petition" for a petition, the name of the
// draft's own paper for a notice or an appeal. An application's draft offers the petition it is filed with and itself. English and Hindi, every word from the catalogues.
import { describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { pdfJoinWords } from '@arzi/core/i18n-areas/pdf_join'
import { translate } from '@arzi/core/i18n'
import type { Annexure } from '@arzi/core/matter'
import type { FilingSettings, SourceFacts } from '@arzi/core/pdfJoinFormat'
import type { T } from '../../contractNext'
import { PdfJoinPanel } from './PdfJoinPanel'

const DRAFT_TITLE = 'Invented Paper, Zorvan'
const SPLIT: FilingSettings = {
  kind: 'arzi-pdf-filing', version: 1, order: [], oneFile: false, onePerApplication: true, bookmarks: true,
  pageNumbers: true, numberPlace: 'bottom_centre', numberStart: 1, labelAnnexures: true, checkPaper: true,
  sizeLimitMb: null,
}
const A4 = { widthMm: 210, heightMm: 297 }
const facts = (key: string): SourceFacts => ({
  key, kind: 'pdf', pages: 1, bytes: 1000, encrypted: false, damaged: false, signed: false,
  pageSizes: [A4], rotated: [], textPages: [1], textChecked: true,
})
const pdf = () => new File([new Uint8Array([37, 80, 68, 70])], 'p.pdf', { type: 'application/pdf' })
const a1: Annexure = { id: 'a1', label: 'Annexure A-1', description: 'Notice', date: null, attached: true, scanned: false }

type Lang = 'en' | 'hi'

/** The Filed with options of the main part, read from the screen, for one draft of one type. */
const mainOptions = async (lang: Lang, docType: string, annexures: Annexure[] = []): Promise<string[]> => {
  const t: T = (key, params) => translate(lang, key, params)
  const read = vi.fn(async (key: string) => facts(key))
  render(
    <PdfJoinPanel t={t} annexures={annexures} settings={SPLIT} onChange={vi.fn()} onAnnexureChange={vi.fn()}
      docType={docType} document={docType as never} draftTitle={DRAFT_TITLE} save={vi.fn()} read={read}
      join={vi.fn(async () => [])} device="laptop" />,
  )
  await userEvent.click(screen.getByRole('button', { name: translate(lang, 'pdf_join.open') }))
  await userEvent.upload(screen.getByLabelText(translate(lang, 'pdf_join.main_file')), pdf())
  const row = await waitFor(() => {
    const found = screen.getAllByRole('listitem').find((item) => within(item).queryByText(DRAFT_TITLE) !== null)
    expect(found).toBeDefined()
    return found!
  })
  const main = within(row).getByRole('combobox', { name: translate(lang, 'pdf_join.filed_with') }) as HTMLSelectElement
  return Array.from(main.options).map((option) => option.textContent ?? '')
}

// The main part of each paper, named by the catalogue word the paper has in the app.
const CASES: ReadonlyArray<readonly [string, string, string]> = [
  ['a petition', 'petition', 'pdf_join.main_petition'],
  ['a petition with a stay application', 'petition', 'pdf_join.main_petition'],
  ['a notice', 'notice_ni_138', 'doctype.title.notice_ni_138'],
  ['a first appeal', 'first_appeal', 'doctype.title.first_appeal'],
  ['a second appeal', 'second_appeal', 'doctype.title.second_appeal'],
]

describe('the main part of the PDF join is named for its paper', () => {
  it.each(['en', 'hi'] as const)('%s: the names come from the catalogue', (lang) => {
    expect(translate(lang, 'pdf_join.main_petition')).not.toBe('pdf_join.main_petition')
    expect(translate(lang, 'pdf_join.application.stay')).not.toBe('pdf_join.application.stay')
    expect(pdfJoinWords['pdf_join.main_petition']![lang]).toBe(translate(lang, 'pdf_join.main_petition'))
  })

  it.each(['en', 'hi'] as const)('%s: a petition keeps Main petition, with or without a stay application', async (lang) => {
    const alone = await mainOptions(lang, 'petition')
    expect(alone[0]).toBe(translate(lang, 'pdf_join.main_petition'))
    cleanup()
    const withStay = await mainOptions(lang, 'petition', [{ ...a1, application: 'stay' }])
    expect(withStay[0]).toBe(translate(lang, 'pdf_join.main_petition'))
    cleanup()
  })

  it.each(CASES.flatMap(([, docType, key]) => (['en', 'hi'] as const).map((lang) => [lang, docType, key] as const)))(
    '%s: the main part of %s is named by %s',
    async (lang, docType, key) => {
      const options = await mainOptions(lang, docType)
      expect(options[0]).toBe(translate(lang, key))
      if (key !== 'pdf_join.main_petition') {
        expect(options[0]).not.toBe(translate(lang, 'pdf_join.main_petition'))
      }
      cleanup()
    },
  )

  it.each(['en', 'hi'] as const)('%s: a stay application alone offers the petition and itself, each once', async (lang) => {
    const options = await mainOptions(lang, 'stay')
    expect(options[0]).toBe(translate(lang, 'pdf_join.main_petition'))
    expect(options.filter((name) => name === translate(lang, 'pdf_join.application.stay'))).toHaveLength(1)
    expect(new Set(options).size).toBe(options.length)
    cleanup()
  })
})
