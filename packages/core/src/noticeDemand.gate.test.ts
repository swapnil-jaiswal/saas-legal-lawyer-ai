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
const withAnswers = (m: MatterBodyV1, docAnswers: Record<string, string | boolean>): MatterBodyV1 => ({ ...m, docAnswers })
const paras = (texts: readonly string[]): MatterBodyV1 => {
  const base = body(texts[0] ?? '')
  const draft = base.sections.notice_body
  if (draft === undefined) return base
  const first = draft.revisions[0]
  if (first === undefined) return base
  return { ...base, sections: { ...base.sections, notice_body: { ...draft, revisions: [{ ...first,
    paragraphs: texts.map((text, at) => ({ id: `nb-${String(at + 1)}`, text, factIds: [], basis: null })) }] } } }
}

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

describe('the section 138 notice demand: clear, unclear and none', () => {
  it('warns without stopping when the wording is unclear', () => {
    const m = body('If you fail to pay within 15 days of receipt of this notice, my client will file a complaint.')
    const g = gate(m)
    expect(item(m, 'cheque_demand_missing')?.status).toBe('pass')
    expect(item(m, 'cheque_demand_unclear')?.status).toBe('warn')
    expect(g.blockedBy).not.toContain('cheque_demand_missing')
  })

  it('stopped only when the body holds no demand at all, an unclear one not stopping', () => {
    const m = body('You are requested to reply within 15 days of this notice why you did not pay.')
    expect(item(m, 'cheque_demand_unclear')?.status).toBe('warn')
    expect(item(m, 'cheque_demand_missing')?.status).toBe('pass')
  })
})

describe('the section 138 notice amount: values, the demand sentence and an empty box', () => {
  const clearBody = (amount: string): string =>
    `You are hereby called upon to pay the amount of the cheque, ${amount}, to my client within 15 days of the receipt of this notice.`

  it('compares values, so 5 lakh and 5,00,000 agree', () => {
    const m = withAnswers(paras([clearBody('Rs. 5,00,000')]), { cheque_amount: '₹5 lakh',
      filed_under: 'Section 138 of the Negotiable Instruments Act' })
    expect(item(m, 'cheque_demand_amount')?.status).toBe('pass')
    const back = withAnswers(paras([clearBody('Rs. 5 lakh')]), { cheque_amount: 'Rs. 5,00,000',
      filed_under: 'Section 138 of the Negotiable Instruments Act' })
    expect(item(back, 'cheque_demand_amount')?.status).toBe('pass')
  })

  it('still reads the body when both answers agree, and warns on another sum in the demand sentence', () => {
    const m = withAnswers(paras([clearBody('Rs. 9,00,000')]), { cheque_amount: '5,00,000', demand_amount: '5,00,000',
      filed_under: 'Section 125 of the Negotiable Instruments Act'.replace('125', '138') })
    expect(item(m, 'cheque_demand_amount')).toEqual({ id: 'cheque_demand_amount', status: 'warn',
      detail: ['5,00,000', '9,00,000'] })
  })

  it('reads Hindi रु. and the 1, 25, 000 form by value', () => {
    const hi = withAnswers(paras([clearBody('रु. 9,00,000')]), { cheque_amount: '5,00,000',
      filed_under: 'Section 138 of the Negotiable Instruments Act' })
    expect(item(hi, 'cheque_demand_amount')?.status).toBe('warn')
    const spaced = withAnswers(paras([clearBody('Rs. 1, 25, 000')]), { cheque_amount: '1,25,000',
      filed_under: 'Section 138 of the Negotiable Instruments Act' })
    expect(item(spaced, 'cheque_demand_amount')?.status).toBe('pass')
  })

  it('never reads a loan figure standing elsewhere in the body', () => {
    const m = withAnswers(paras(['The loan of Rs. 9,00,000 remains outstanding.', clearBody('Rs. 1,25,000')]),
      { cheque_amount: '1,25,000', filed_under: 'Section 138 of the Negotiable Instruments Act' })
    expect(item(m, 'cheque_demand_amount')?.status).toBe('pass')
  })

  it('blocks with the enter-cheque-amount point when the box is empty', () => {
    const m = withAnswers(paras([clearBody('Rs. __________')]), { cheque_amount: '',
      filed_under: 'Section 138 of the Negotiable Instruments Act' })
    expect(item(m, 'cheque_demand_amount')).toEqual({ id: 'cheque_demand_amount', status: 'block',
      detail: ['enter_cheque_amount'] })
    expect(gate(m).blockedBy).toContain('cheque_demand_amount')
  })
})
