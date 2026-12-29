// The sentences the PDF join shows for an appeal and for a notice name the main paper, never the petition; a petition
// keeps its own words. English and Hindi, every word from the catalogues.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { translate } from '@arzi/core/i18n'
import type { Annexure } from '@arzi/core/matter'
import type { FilingSettings, SourceFacts } from '@arzi/core/pdfJoinFormat'
import type { T } from '../../contractNext'
import { PdfJoinPanel } from './PdfJoinPanel'

type Lang = 'en' | 'hi'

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
const annexure = (over: Partial<Annexure> = {}): Annexure => ({
  id: 'a1', label: 'Annexure A-1', description: 'Invented paper', date: null, attached: true, scanned: false, ...over,
})

const FORBIDDEN: Readonly<Record<Lang, RegExp>> = {
  en: /main petition|the petition/i,
  hi: /मुख्य याचिका|याचिका/,
}
const MAIN_PAPER: Readonly<Record<Lang, RegExp>> = {
  en: /main paper/i,
  hi: /मुख्य काग़ज़/,
}

const mount = (lang: Lang, docType: string, annexures: Annexure[]): void => {
  const t: T = (key, params) => translate(lang, key, params)
  const read = vi.fn(async (key: string) => facts(key))
  render(
    <PdfJoinPanel t={t} annexures={annexures} settings={SPLIT} onChange={vi.fn()} onAnnexureChange={vi.fn()}
      docType={docType} document={docType} draftTitle={DRAFT_TITLE} save={vi.fn()} read={read}
      join={vi.fn(async () => [])} device="laptop" />,
  )
}

const open = (lang: Lang) =>
  userEvent.click(screen.getByRole('button', { name: translate(lang, 'pdf_join.open') }))
const mainFile = (lang: Lang) => screen.getByLabelText(translate(lang, 'pdf_join.main_file'))
const annexureFile = (lang: Lang) =>
  screen.getByLabelText(translate(lang, 'pdf_join.annexure_file', { label: 'Annexure A-1' }))

const sentenceWith = (role: 'alert' | 'status', pattern: RegExp): string => {
  const node = screen.queryAllByRole(role).map((one) => one.textContent ?? '').find((text) => pattern.test(text))
  expect(node, `no ${role} matching ${pattern}`).toBeDefined()
  return node!
}
const waitForSentence = async (role: 'alert' | 'status', pattern: RegExp): Promise<string> =>
  waitFor(() => sentenceWith(role, pattern))

const expectNamesMainPaper = (text: string, lang: Lang): void => {
  expect(text).not.toMatch(FORBIDDEN[lang])
  expect(text).toMatch(MAIN_PAPER[lang])
}

afterEach(cleanup)

describe.each(['en', 'hi'] as const)('the PDF join sentences in %s', (lang) => {
  it.each([['a notice', 'notice_ni_138'], ['a first appeal', 'first_appeal'], ['a second appeal', 'second_appeal']])(
    'the unassigned warning for %s names the main paper, not the petition', async (_name, docType) => {
      mount(lang, docType, [annexure()])
      await open(lang)
      await userEvent.upload(mainFile(lang), pdf())
      await userEvent.upload(annexureFile(lang), pdf())
      const text = await waitForSentence('alert', /Assign each one to an application|किसी आवेदन को सौंपें/)
      expectNamesMainPaper(text, lang)
    },
  )

  it.each([['a notice', 'notice_ni_138'], ['a first appeal', 'first_appeal'], ['a second appeal', 'second_appeal']])(
    'the no-principal-paper reason for %s names the main paper, not the petition', async (_name, docType) => {
      const a1 = docType === 'notice_ni_138' ? annexure() : annexure({ impugned: true })
      mount(lang, docType, [a1])
      await open(lang)
      await userEvent.upload(annexureFile(lang), pdf())
      const text = await waitForSentence('status', /would make a PDF with annexures|अनुलग्नकों की एक पीडीएफ़ बनेगी/)
      expectNamesMainPaper(text, lang)
    },
  )

  it('the missing-paper warning for an appeal names the main paper, not the petition', async () => {
    mount(lang, 'first_appeal', [annexure({ application: 'misc_application', impugned: true })])
    await open(lang)
    await userEvent.upload(mainFile(lang), pdf())
    await userEvent.upload(annexureFile(lang), pdf())
    const text = await waitForSentence('alert', /has annexures filed with it but no principal paper|के साथ अनुलग्नक दर्ज हैं/)
    expectNamesMainPaper(text, lang)
  })

  it('a petition keeps its own words', async () => {
    mount(lang, 'petition', [annexure()])
    await open(lang)
    await userEvent.upload(mainFile(lang), pdf())
    await userEvent.upload(annexureFile(lang), pdf())
    const text = await waitForSentence('alert', /Assign each one to an application|किसी आवेदन को सौंपें/)
    expect(text).toMatch(lang === 'en' ? /main petition PDF/i : /मुख्य याचिका की पीडीएफ़/)
  })
})
