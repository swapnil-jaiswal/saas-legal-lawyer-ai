// Characterisation tests for the annexure order the PDF panel shows and saves. The panel reads the same ordering rule
// as the Word index, so the PDF and the index cannot disagree. Made-up annexures only.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { pdfJoinWords } from '@arzi/core/i18n-areas/pdf_join'
import { pagesFormWords } from '@arzi/core/i18n-areas/pages_form'
import { buildIndexPlan } from '@arzi/core/indexPlan'
import { withFilingSettings } from '@arzi/core/pdfJoinPlan'
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData'
import type { CourtTemplateV1 } from '@arzi/core/courtFormat'
import type { Annexure, MatterBodyV1 } from '@arzi/core/matter'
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
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1

function matter(annexures: Annexure[], settings: FilingSettings): MatterBodyV1 {
  const base = {
    kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
    stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures, interview: [], sections: {},
    questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  } as MatterBodyV1
  return withFilingSettings(base, settings)
}

interface SetupOptions {
  annexures: Annexure[]
  settings?: FilingSettings
  docType?: string
  document?: string
}

function setup({ annexures, settings = DEFAULTS, docType = 'petition', document }: SetupOptions) {
  const onChange = vi.fn<(next: FilingSettings | null) => void>()
  const join = vi.fn(async (_input: JoinInput) => [{ fileName: 'joined.pdf', bytes: new Uint8Array([1]) }])
  render(<PdfJoinPanel t={t} annexures={annexures} settings={settings} onChange={onChange} draftTitle="Invented petition"
    save={vi.fn()} read={async (key) => facts(key)} join={join} device="laptop" docType={docType} document={document} />)
  return { onChange, join }
}

const open = async () => userEvent.click(screen.getByRole('button', { name: 'One PDF for e-filing' }))
const rows = (): HTMLElement[] => screen.getAllByRole('listitem')
const rowOf = (label: string): HTMLElement => rows().find((row) => within(row).queryByText(label) !== null)!
const labelsInOrder = (): string[] => rows().slice(1).map((row) => row.querySelector('h3')?.textContent ?? '')

afterEach(() => cleanup())

const LIST = [annexure('a1'), annexure('a2'), annexure('a3')]

describe('PdfJoinPanel, the annexure order', () => {
  it('keeps the list order when no order has been saved', async () => {
    setup({ annexures: LIST })
    await open()
    expect(labelsInOrder()).toEqual(['Annexure a1', 'Annexure a2', 'Annexure a3'])
  })

  it('shows the saved order first', async () => {
    setup({ annexures: LIST, settings: { ...DEFAULTS, order: ['a3', 'a1', 'a2'] } })
    await open()
    expect(labelsInOrder()).toEqual(['Annexure a3', 'Annexure a1', 'Annexure a2'])
  })

  it('skips unknown and repeated ids and puts missing ones after the saved ones in list order', async () => {
    setup({ annexures: LIST, settings: { ...DEFAULTS, order: ['ghost', 'a3', 'a3', 'a1'] } })
    await open()
    expect(labelsInOrder()).toEqual(['Annexure a3', 'Annexure a1', 'Annexure a2'])
  })

  it('puts one ticked impugned annexure of an appeal first even when the saved order puts it last', async () => {
    const list = [annexure('a1'), annexure('a2'), annexure('a3', { impugned: true })]
    setup({ annexures: list, settings: { ...DEFAULTS, order: ['a1', 'a2', 'a3'] }, docType: 'first_appeal' })
    await open()
    expect(labelsInOrder()).toEqual(['Annexure a3', 'Annexure a1', 'Annexure a2'])
  })

  it('puts two ticked impugned annexures of an appeal first in list order even when the saved order puts them last', async () => {
    const list = [annexure('a1'), annexure('a2', { impugned: true }), annexure('a3', { impugned: true })]
    setup({ annexures: list, settings: { ...DEFAULTS, order: ['a1', 'a2', 'a3'] }, docType: 'second_appeal' })
    await open()
    expect(labelsInOrder()).toEqual(['Annexure a2', 'Annexure a3', 'Annexure a1'])
  })

  it('does not move a ticked annexure first for a document type that is not an appeal', async () => {
    const list = [annexure('a1', { impugned: true }), annexure('a2'), annexure('a3')]
    setup({ annexures: list, settings: { ...DEFAULTS, order: ['a2', 'a3', 'a1'] }, docType: 'misc_application' })
    await open()
    expect(labelsInOrder()).toEqual(['Annexure a2', 'Annexure a3', 'Annexure a1'])
  })

  it('saves the whole record with the new order when a row moves down', async () => {
    const { onChange } = setup({ annexures: LIST, settings: { ...DEFAULTS, order: ['a3', 'a1', 'a2'] } })
    await open()
    await userEvent.click(within(rowOf('Annexure a3')).getByRole('button', { name: 'Move down' }))
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ ...DEFAULTS, order: ['a1', 'a3', 'a2'] })
  })

  it('saves the whole record with the new order when a row moves up', async () => {
    const { onChange } = setup({ annexures: LIST })
    await open()
    await userEvent.click(within(rowOf('Annexure a3')).getByRole('button', { name: 'Move up' }))
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ ...DEFAULTS, order: ['a1', 'a3', 'a2'] })
  })

  it('shows the same annexure order as the annexure rows of the Word index', async () => {
    const cases: { document: string; annexures: Annexure[]; settings: FilingSettings }[] = [
      { document: 'petition', annexures: LIST, settings: { ...DEFAULTS, order: ['a3', 'a1', 'a2'] } },
      {
        document: 'first_appeal',
        annexures: [annexure('a1'), annexure('a2', { impugned: true }), annexure('a3', { impugned: true })],
        settings: { ...DEFAULTS, order: ['a1', 'a2', 'a3'] },
      },
    ]
    for (const one of cases) {
      setup({ annexures: one.annexures, settings: one.settings, docType: one.document })
      await open()
      const panelOrder = labelsInOrder()
      const indexOrder = buildIndexPlan([], matter(one.annexures, one.settings), tpl(), one.document)
        .rows.map((row) => row.annexureLabel)
      expect(panelOrder).toEqual(indexOrder)
      cleanup()
    }
  })
})
