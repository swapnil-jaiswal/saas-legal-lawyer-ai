// The section 138 notice reads the cheque amount and the demand amount, and speaks only from what it read.
import { describe, expect, it } from 'vitest'
import { exportGate } from './exportGate'
import { UI_CATALOGUE } from './i18n'
import { COURT_TEMPLATE_DATA } from './templateData'
import { emptyMatter } from './matterOps'
import { readAmount } from './amountWords'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1 } from './matter'

const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const notice = (docAnswers: Record<string, string | boolean>): MatterBodyV1 => ({
  ...emptyMatter(),
  docTypeId: 'notice_ni_138',
  docAnswers,
  interview: [{ key: 'filed_under', answer: 'Section 138 of the Negotiable Instruments Act',
    notApplicable: false, answeredAt: '2031-01-01T00:00:00.000Z' }],
  sections: {
    notice_subject: { sectionId: 'notice_subject', status: 'approved', currentRev: 1, staleBecause: null, revisions: [{
      rev: 1, createdAt: '2031-01-01T00:00:00.000Z', instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'ns-1', text: 'Invented subject.', factIds: [], basis: null }] }] },
    notice_body: { sectionId: 'notice_body', status: 'approved', currentRev: 1, staleBecause: null, revisions: [{
      rev: 1, createdAt: '2031-01-01T00:00:00.000Z', instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'nb-1', text: 'Invented body.', factIds: [], basis: null }] }] },
  } as never,
})
const itemFor = (cheque: string, demand: string) => exportGate({
  matter: notice({ cheque_amount: cheque, demand_amount: demand }), template: template(), unconfirmed: [],
  citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: { items: [], complete: true },
  importPending: false, defects: [], documentId: 'notice_ni_138',
}).items.find((one) => one.id === 'cheque_demand_amount')

const SAME_NOTE = 'Check that both amounts are the same'

describe('section 138 amount reading', () => {
  it('passes hyphenated word amounts equal to the cheque figure', () => {
    expect(itemFor('25000', 'Rupees twenty-five thousand only')?.status).toBe('pass')
    expect(itemFor('125000', 'Rupees one lakh twenty-five thousand only')?.status).toBe('pass')
  })

  it('shows the same-amount note for a percentage phrase and does not claim a difference', () => {
    const item = itemFor('50000', '50% of 1,00,000')
    expect(item?.status).toBe('warn')
    expect(item?.detail).toEqual([SAME_NOTE])
  })

  it('warns instead of passing when रु. prefixed figures differ', () => {
    for (const prefix of ['रु. ', 'रुपये ']) {
      const item = itemFor(`${prefix}5,00,000`, `${prefix}6,00,000`)
      expect(item?.status, prefix).toBe('warn')
      expect(item?.detail, prefix).toContain(`Cheque amount: ${prefix}5,00,000`)
      expect(item?.detail, prefix).toContain(`Amount demanded: ${prefix}6,00,000`)
    }
  })

  it('compares compound lakh and thousand amounts exactly', () => {
    expect(itemFor('5 lakh 50 thousand', '5,00,000')?.status).toBe('warn')
    expect(itemFor('5 lakh 50 thousand', '5,50,000')?.status).toBe('pass')
  })

  it('compares compound crore and lakh amounts exactly', () => {
    expect(itemFor('1 crore 20 lakh', '1 crore')?.status).toBe('warn')
  })

  it('reads Hindi number words and warns when the typed amounts differ', () => {
    expect(readAmount('पाँच लाख')).toEqual({ value: 500000, complete: true })
    expect(readAmount('पचास हज़ार')).toEqual({ value: 50000, complete: true })
    const differing = itemFor('पाँच लाख', '6,00,000')
    expect(differing?.status).toBe('warn')
    expect(differing?.detail).toEqual(['Cheque amount: पाँच लाख', 'Amount demanded: 6,00,000'])
    expect(itemFor('पाँच लाख', '5,00,000')?.status).toBe('pass')
  })

  it('gives the soft note when a bare number trails a multiplier', () => {
    for (const cheque of ['5 lakh 50', '1 crore 20', '5 lakh fifty']) {
      const item = itemFor(cheque, cheque === '1 crore 20' ? '1,00,00,000' : '5,00,000')
      expect(item?.status, cheque).toBe('warn')
      expect(item?.detail, cheque).toEqual([SAME_NOTE])
    }
    expect(readAmount('1,25,000 15 days')).toEqual({ value: 125000, complete: true })
  })

  it('shows one same-amount note when any part of either amount was not read', () => {
    const cases: readonly (readonly [string, string])[] = [['many', '1,00,000'], ['1,00,000', 'many'], ['many', 'more']]
    for (const [cheque, demand] of cases) {
      const item = itemFor(cheque, demand)
      expect(item?.status, `${cheque} / ${demand}`).toBe('warn')
      expect(item?.detail, `${cheque} / ${demand}`).toEqual([SAME_NOTE])
    }
  })

  it('compares compound Hindi and mixed amounts when both sides are read', () => {
    const crore = itemFor('एक करोड़ बीस लाख', 'एक करोड़')
    expect(crore?.status).toBe('warn')
    expect(crore?.detail).toEqual(['Cheque amount: एक करोड़ बीस लाख', 'Amount demanded: एक करोड़'])
    const lakh = itemFor('एक लाख पचास हजार', '1,00,000')
    expect(lakh?.status).toBe('warn')
    expect(lakh?.detail).toEqual(['Cheque amount: एक लाख पचास हजार', 'Amount demanded: 1,00,000'])
  })

  it('reads comma-separated parts and never passes a partly read amount', () => {
    const comma = itemFor('5 lakh, 50 thousand', '5 lakh')
    expect(comma?.status).toBe('warn')
    expect(comma?.detail).toEqual(['Cheque amount: 5 lakh, 50 thousand', 'Amount demanded: 5 lakh'])
    const trailing = itemFor('1 lakh 500', '1,00,000')
    expect(trailing?.status).toBe('warn')
    expect(trailing?.detail).toEqual([SAME_NOTE])
    expect(itemFor('5 lakh, 50 thousand', '5,50,000')?.status).toBe('pass')
  })

  it('names both typed amounts from the catalogue when both are read and differ', () => {
    const item = itemFor('5 lakh', '5 crore')
    expect(item?.status).toBe('warn')
    expect(item?.detail).toEqual([
      UI_CATALOGUE['export_panel.detail.cheque_amount']?.en.replace('{amount}', '5 lakh'),
      UI_CATALOGUE['export_panel.detail.demand_amount']?.en.replace('{amount}', '5 crore'),
    ])
  })

  it('gives the same-amount note and the amount labels in Hindi through the catalogue', () => {
    for (const key of ['export_panel.detail.amount_check_same', 'export_panel.detail.cheque_amount',
      'export_panel.detail.demand_amount', 'export_panel.places.cheque_demand_amount']) {
      const entry = UI_CATALOGUE[key]
      expect(entry, key).toBeDefined()
      expect(entry?.en, key).not.toBe('')
      expect(entry?.hi, key).toMatch(/[\u0900-\u097F]/)
    }
    expect(UI_CATALOGUE['export_panel.detail.amount_check_same']?.en).toBe(SAME_NOTE)
  })
})
