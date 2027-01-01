// The amount reader for the typed cheque amount, and the words the amount check shows.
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
type Outcome = 'pass' | 'same-note' | 'differ'

describe('section 138 amount reading', () => {
  it('reads one whole figure, compares it when both sides are read, and otherwise gives one soft note', () => {
    const cases: readonly (readonly [string, string, Outcome, string])[] = [
      ['Rs. 5,00,000/-', '500000', 'pass', 'currency prefix and trailing slash'],
      ['INR 1,25,000', 'INR 1,30,000', 'differ', 'the INR prefix is read on both sides'],
      ['INR 1,25,000', '1,25,000', 'pass', 'the INR prefix beside a plain figure'],
      ['Rs.\u00a01,25,000', 'Rs. 1,25,000', 'pass', 'a non-breaking space after the prefix is read'],
      ['रुपये\u00a05,00,000', '5,00,000', 'pass', 'a non-breaking space after the Hindi prefix is read'],
      ['1,25,000 only only', '1,25,000', 'same-note', 'a repeated only word is not read'],
      ['1,25,000 मात्र only', '1,25,000', 'same-note', 'two different only words are not read'],
      ['रुपये 5,00,000', '5,00,000', 'pass', 'the longer Hindi prefix is read'],
      ['रुपये 5,00,000', 'रुपये 6,00,000', 'differ', 'two read figures with the longer Hindi prefix'],
      ['5,00,000 (6,00,000)', '5,00,000', 'same-note', 'a bracket with a digit figure is not read'],
      ['5,00,000 (50,000)', '5,00,000', 'same-note', 'a bracket with a shorter digit figure is not read'],
      ['5,00,000 (₹ 1,00,000)', '5,00,000', 'same-note', 'a bracket with a currency mark and digits is not read'],
      ['5,00,000 (५,००,०००)', '5,00,000', 'same-note', 'a bracket with Hindi digits is not read'],
      ['9007199254740993', '9007199254740992', 'differ', 'two large figures that differ by one'],
      ['Rs\n50,000', '60,000', 'same-note', 'a newline inside the prefix is not read'],
      ['₹5,00,000 (Rupees five lakh only)', '5,00,000', 'same-note', 'a bracket with words is not read'],
      ['Rs 50,000 (Rupees one lakh only)', '50,000', 'same-note', 'a bracket with words is not read'],
      ['Rs 50,000 (one lakh)', '50,000', 'same-note', 'a bracket with words is not read'],
      ['Rs 50,000 (Rupees fifty thousand only)', 'Rs 50,000 (Rupees fifty thousand only)', 'pass',
        'identical texts with a bracketed part pass with no note'],
      ['5,00,000', '6,00,000', 'differ', 'two read figures that differ'],
      ['पाँच लाख', 'पाँच लाख', 'pass', 'identical unread texts pass with no note'],
      ['पाँच लाख', '5,00,000', 'same-note', 'unread text beside a figure'],
      ['1 lakh, 2 lakh', '3,00,000', 'same-note', 'two word amounts'],
      ['Rs 50,000, 60,000', '50,000', 'same-note', 'a trailing extra figure'],
      ['50% of 1,00,000', '50,000', 'same-note', 'a percentage phrase'],
    ]
    for (const [cheque, demand, outcome, why] of cases) {
      const item = itemFor(cheque, demand)
      expect(item?.status, why).toBe(outcome === 'pass' ? 'pass' : 'warn')
      if (outcome === 'pass') expect(item?.detail, why).toEqual([])
      else if (outcome === 'same-note') expect(item?.detail, why).toEqual([SAME_NOTE])
      else expect(item?.detail, why).toEqual([
        UI_CATALOGUE['export_panel.detail.cheque_amount']?.en.replace('{amount}', cheque.trim()),
        UI_CATALOGUE['export_panel.detail.demand_amount']?.en.replace('{amount}', demand.trim()),
      ])
    }
  })

  it('keeps today behaviour for empty answers', () => {
    expect(itemFor('', '')?.status).toBe('pass')
    expect(itemFor('', '')?.detail).toEqual([])
    expect(itemFor('1,00,000', '')?.status).toBe('warn')
    expect(itemFor('1,00,000', '')?.detail).toEqual([SAME_NOTE])
    expect(itemFor('', '1,00,000')?.status).toBe('warn')
    expect(itemFor('', '1,00,000')?.detail).toEqual([SAME_NOTE])
  })

  it('compares the cheque amount with an untouched demand that follows it', () => {
    const item = exportGate({
      matter: notice({ cheque_amount: '1,25,000' }), template: template(), unconfirmed: [],
      citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: { items: [], complete: true },
      importPending: false, defects: [], documentId: 'notice_ni_138',
    }).items.find((one) => one.id === 'cheque_demand_amount')
    expect(item?.status).toBe('pass')
    expect(item?.detail).toEqual([])
  })
})

describe('amount reading', () => {
  it('reads only a whole figure in digits with the allowed wrappers', () => {
    expect(readAmount('Rs 5,00,000')).toEqual({ value: 500000, complete: true })
    expect(readAmount('5,00,000.25')).toEqual({ value: 500000.25, complete: true })
    expect(readAmount('Rupees 500000 only')).toEqual({ value: 500000, complete: true })
    expect(readAmount('रु. 5,00,000 मात्र')).toEqual({ value: 500000, complete: true })
    expect(readAmount('5,00,000/- केवल')).toEqual({ value: 500000, complete: true })
    expect(readAmount('रुपये 5,00,000')).toEqual({ value: 500000, complete: true })
    expect(readAmount('INR 1,25,000')).toEqual({ value: 125000, complete: true })
    expect(readAmount('Rs.\u00a01,25,000')).toEqual({ value: 125000, complete: true })
    expect(readAmount('रुपये\u00a05,00,000')).toEqual({ value: 500000, complete: true })
    expect(readAmount('1,25,000 only only')).toEqual({ value: null, complete: false })
    expect(readAmount('1,25,000 मात्र only')).toEqual({ value: null, complete: false })
    expect(readAmount('5,00,000 only (/-)')).toEqual({ value: 500000, complete: true })
    expect(readAmount('5,00,000 (/-) मात्र')).toEqual({ value: 500000, complete: true })
    expect(readAmount('5,00,000 (6,00,000)')).toEqual({ value: null, complete: false })
    expect(readAmount('5,00,000 (50,000)')).toEqual({ value: null, complete: false })
    expect(readAmount('5,00,000 (₹ 1,00,000)')).toEqual({ value: null, complete: false })
    expect(readAmount('5,00,000 (५,००,०००)')).toEqual({ value: null, complete: false })
    expect(readAmount('Rs\n50,000')).toEqual({ value: null, complete: false })
    expect(readAmount('₹5,00,000 (Rupees five lakh only)')).toEqual({ value: null, complete: false })
    expect(readAmount('Rs 50,000 (Rupees one lakh only)')).toEqual({ value: null, complete: false })
    expect(readAmount('5,00,000 (पाँच लाख)')).toEqual({ value: null, complete: false })
    expect(readAmount('5,00,000 (a) (b)')).toEqual({ value: null, complete: false })
    expect(readAmount('5,00,000 15 days')).toEqual({ value: null, complete: false })
  })

  it('reads a figure with a scale word as its exact value in rupees, or leaves it unread when unclear', () => {
    expect(readAmount('1.5 lakh')).toEqual({ value: 150000, complete: true })
    expect(readAmount('1.5 लाख रुपये')).toEqual({ value: 150000, complete: true })
    expect(readAmount('2.25 crore')).toEqual({ value: 22500000, complete: true })
    expect(readAmount('5 lakh')).toEqual({ value: 500000, complete: true })
    expect(readAmount('Rs. 1.5 lakh only')).toEqual({ value: 150000, complete: true })
    expect(readAmount('Rupees 2.25 crore/-')).toEqual({ value: 22500000, complete: true })
    expect(readAmount('1.125 lakh')).toEqual({ value: 112500, complete: true })
    expect(readAmount('1.5 thousand')).toEqual({ value: 1500, complete: true })
    expect(readAmount('2.5 करोड़')).toEqual({ value: 25000000, complete: true })
    expect(readAmount('1.23456789 lakh')).toEqual({ value: null, complete: false })
    expect(readAmount('1.5 lakhs 2')).toEqual({ value: null, complete: false })
    expect(readAmount('1.5 kind')).toEqual({ value: null, complete: false })
  })

  it('has the amount check words in English and Hindi through the catalogue', () => {
    for (const key of ['export_panel.detail.amount_check_demand', 'export_panel.detail.cheque_amount',
      'export_panel.detail.demand_amount', 'export_panel.places.cheque_demand_amount']) {
      const entry = UI_CATALOGUE[key]
      expect(entry, key).toBeDefined()
      expect(entry?.en, key).not.toBe('')
      expect(entry?.hi, key).toMatch(/[\u0900-\u097F]/)
    }
    expect(UI_CATALOGUE['export_panel.detail.amount_check_demand']?.en)
      .toBe('Check the amount in the demand yourself')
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
