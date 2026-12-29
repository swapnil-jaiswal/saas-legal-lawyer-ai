// The gate stops a section 138 notice without a demand, and warns when the demand paragraph names another sum.
import { describe, expect, it } from 'vitest'
import { exportGate } from './exportGate'
import { emptyMatter } from './matterOps'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1 } from './matter'

const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const body = (text: string): MatterBodyV1 => ({
  ...emptyMatter(),
  docTypeId: 'notice_ni_138',
  docAnswers: { cheque_amount: '1,25,000', filed_under: 'Section 138 of the Negotiable Instruments Act' },
  interview: [{ key: 'filed_under', answer: 'Section 138 of the Negotiable Instruments Act',
    notApplicable: false, answeredAt: '2031-01-01T00:00:00.000Z' }],
  sections: {
    notice_subject: { sectionId: 'notice_subject', status: 'approved', currentRev: 1, staleBecause: null, revisions: [{
      rev: 1, createdAt: '2031-01-01T00:00:00.000Z', instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'ns-1', text: 'Invented subject.', factIds: [], basis: null }] }] },
    notice_body: { sectionId: 'notice_body', status: 'approved', currentRev: 1, staleBecause: null, revisions: [{
      rev: 1, createdAt: '2031-01-01T00:00:00.000Z', instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'nb-1', text, factIds: [], basis: null }] }] },
  } as never,
})
const gate = (m: MatterBodyV1) => exportGate({
  matter: m, template: template(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: { items: [], complete: true }, importPending: false, defects: [], documentId: 'notice_ni_138',
})
const item = (m: MatterBodyV1, id: string) => gate(m).items.find((one) => one.id === id)

describe('the section 138 notice demand', () => {
  it('stops a notice whose body has no demand for payment within 15 days', () => {
    const g = gate(body('The cheque was dishonoured. The demand made in this notice is noted.'))
    expect(item(body('The cheque was dishonoured. The demand made in this notice is noted.'), 'cheque_demand_missing')?.status).toBe('block')
    expect(g.blockedBy).toContain('cheque_demand_missing')
  })

  it('passes a notice whose body carries the demand', () => {
    expect(item(body('You are hereby called upon to pay the amount of the cheque, Rs. 1,25,000, to my client within 15 days of the receipt of this notice.'), 'cheque_demand_missing')?.status).toBe('pass')
  })

  it('warns and names both sums when the demand paragraph names another figure', () => {
    const m = body('You are hereby called upon to pay the amount of the cheque, Rs. 1,30,000, to my client within 15 days of the receipt of this notice.')
    expect(item(m, 'cheque_demand_amount')).toEqual({ id: 'cheque_demand_amount', status: 'warn',
      detail: ['1,25,000', '1,30,000'] })
  })
})
