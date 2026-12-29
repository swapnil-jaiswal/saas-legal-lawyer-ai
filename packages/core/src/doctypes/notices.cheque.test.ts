// The section 138 notice demands the cheque amount: two amount questions and the gate check before download.
import { describe, expect, it } from 'vitest'
import { NOTICE_DEFINITIONS } from './notices'
import { exportGate } from '../exportGate'
import { COURT_TEMPLATE_DATA } from '../templateData'
import { emptyMatter } from '../matterOps'
import type { CourtTemplateV1 } from '../courtFormat'
import type { MatterBodyV1 } from '../matter'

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
const gate = (m: MatterBodyV1) => exportGate({
  matter: m, template: template(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: { items: [], complete: true }, importPending: false, defects: [], documentId: 'notice_ni_138',
})

describe('the section 138 notice amount', () => {
  it('asks for the cheque amount and the amount demanded', () => {
    const definition = NOTICE_DEFINITIONS.find((d) => d.id === 'notice_ni_138')
    expect(definition?.questions.map((q) => q.key)).toContain('cheque_amount')
    expect(definition?.questions.map((q) => q.key)).toContain('demand_amount')
  })

  it('passes when the demanded figure equals the cheque amount', () => {
    expect(gate(notice({ cheque_amount: '1,25,000', demand_amount: '125000' }))
      .items.find((one) => one.id === 'cheque_demand_amount')?.status).toBe('pass')
  })

  it('blocks when the demanded figure differs from the cheque amount', () => {
    const result = gate(notice({ cheque_amount: '1,25,000', demand_amount: '1,30,000' }))
    expect(result.items.find((one) => one.id === 'cheque_demand_amount')?.status).toBe('block')
    expect(result.blockedBy).toContain('cheque_demand_amount')
  })
})
