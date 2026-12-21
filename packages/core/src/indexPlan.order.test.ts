// The index lists the annexures in the order the advocate saved in the PDF panel (FilingSettings.order), the same order
// the PDF is filed in. With no saved order the index keeps the list order; an appeal's ticked annexure still comes first.
import { describe, expect, it } from 'vitest'
import { buildIndexPlan } from './indexPlan'
import { defaultFilingSettings, withFilingSettings } from './pdfJoinPlan'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { Annexure, MatterBodyV1 } from './matter'

const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const annex = (id: string, over: Partial<Annexure> = {}): Annexure =>
  ({ id, label: `A-${id}`, description: `Invented document ${id}`, date: '2030-01-02', attached: true, scanned: false, ...over })
const matter = (annexures: Annexure[], order?: string[]): MatterBodyV1 => {
  const base = {
    kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
    stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures, interview: [], sections: {},
    questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  } as MatterBodyV1
  return order === undefined ? base : withFilingSettings(base, { ...defaultFilingSettings(), order })
}
const labelsOf = (document: string, m: MatterBodyV1): (string | null)[] =>
  buildIndexPlan([], m, tpl(), document).rows.map((row) => row.annexureLabel)

const LIST = [annex('1'), annex('2'), annex('3')]

describe('the index follows the saved annexure order of the PDF panel', () => {
  it('lists the annexures in the saved order a2, a3, a1 on a petition', () => {
    expect(labelsOf('petition', matter(LIST, ['2', '3', '1']))).toEqual(['A-2', 'A-3', 'A-1'])
  })

  it('lists the saved order a2, a3, a1 for an appeal whose ticked annexure is a2, with a2 first', () => {
    const ticked = [annex('1'), annex('2', { impugned: true }), annex('3')]
    expect(labelsOf('first_appeal', matter(ticked, ['2', '3', '1']))).toEqual(['A-2', 'A-3', 'A-1'])
  })

  it('keeps the ticked impugned annexure first even when the saved order puts it later', () => {
    const ticked = [annex('1'), annex('2'), annex('3', { impugned: true })]
    expect(labelsOf('second_appeal', matter(ticked, ['1', '2', '3']))).toEqual(['A-3', 'A-1', 'A-2'])
  })

  it('ignores an unknown or repeated id in the saved order and lists the unnamed annexures in list order', () => {
    expect(labelsOf('petition', matter(LIST, ['9', '3', '3', '1']))).toEqual(['A-3', 'A-1', 'A-2'])
  })

  it('places an annexure the saved order does not name after the named ones, in list order', () => {
    expect(labelsOf('petition', matter(LIST, ['3']))).toEqual(['A-3', 'A-1', 'A-2'])
  })

  it('keeps every annexure: the saved order never drops one', () => {
    const rows = buildIndexPlan([], matter(LIST, ['2', '3', '1']), tpl(), 'petition').rows
    expect(rows.map((row) => row.annexureLabel).sort()).toEqual(['A-1', 'A-2', 'A-3'])
  })
})

describe('the index with no saved order keeps the list order', () => {
  it('lists a petition in list order a1, a2, a3', () => {
    expect(labelsOf('petition', matter(LIST))).toEqual(['A-1', 'A-2', 'A-3'])
  })

  it('lists an appeal in list order, the ticked annexure a2 first', () => {
    const ticked = [annex('1'), annex('2', { impugned: true }), annex('3')]
    expect(labelsOf('first_appeal', matter(ticked))).toEqual(['A-2', 'A-1', 'A-3'])
  })
})
