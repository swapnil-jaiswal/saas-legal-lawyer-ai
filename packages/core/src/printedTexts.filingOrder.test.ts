// The annexure list rows printedTexts reports follow the saved filing order, the same order buildIndexPlan prints.
import { describe, expect, it } from 'vitest'
import { printedTexts } from './printedTexts'
import { defaultFilingSettings, withFilingSettings } from './pdfJoinPlan'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { Annexure, MatterBodyV1 } from './matter'

const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const annex = (id: string, description: string): Annexure =>
  ({ id, label: `A-${id}`, description, date: '2030-01-02', attached: true, scanned: false })
const matter = (annexures: Annexure[], order: string[]): MatterBodyV1 => {
  const base = {
    kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
    stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures, interview: [], sections: {},
    questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  } as MatterBodyV1
  return withFilingSettings(base, { ...defaultFilingSettings(), order })
}

describe('printedTexts reads the annexure list in the saved filing order', () => {
  it('names row 1 with the annexure filed first and row 2 with the one filed after it', () => {
    const m = matter([annex('1', 'Invented document one'), annex('2', 'Invented document two')], ['2', '1'])
    const texts = printedTexts(m, 'petition', tpl())
    const row = (n: number): string[] => texts.filter((p) => p.place === `Annexure list, row ${n}`).map((p) => p.text)
    expect(row(1)).toContain('Invented document two')
    expect(row(2)).toContain('Invented document one')
  })
})
