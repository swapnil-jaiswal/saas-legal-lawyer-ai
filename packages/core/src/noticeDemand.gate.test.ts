// The gate warns on a section 138 notice demand (missing, unclear, amount); only the app's own blank demand blocks.
import { describe, expect, it } from 'vitest'
import { exportGate } from './exportGate'
import { demandParagraph } from './noticeDemand'
import { emptyMatter } from './matterOps'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1 } from './matter'

const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const SOFT = 'Check the amount in the demand yourself'
const body = (text: string): MatterBodyV1 => ({
  ...emptyMatter(), paperLayout: 2,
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
  it('warns, never blocks, a notice whose body has no demand for payment within 15 days', () => {
    const m = body('The cheque was dishonoured. The demand made in this notice is noted.')
    expect(item(m, 'cheque_demand_missing')?.status).toBe('warn')
    expect(gate(m).blockedBy).not.toContain('cheque_demand_missing')
    const noDays = body('You are called upon to pay Rs. 1,25,000 to my client.')
    expect(item(noDays, 'cheque_demand_missing')?.status).toBe('warn')
    expect(gate(noDays).blockedBy).not.toContain('cheque_demand_missing')
  })

  it('passes a notice whose body carries the demand', () => {
    expect(item(body('You are hereby called upon to pay the amount of the cheque, Rs. 1,25,000, to my client within 15 days of the receipt of this notice.'), 'cheque_demand_missing')?.status).toBe('pass')
  })

  it('stops and names both sums when the demand paragraph names another figure', () => {
    const m = body('You are hereby called upon to pay the amount of the cheque, Rs. 1,30,000, to my client within 15 days of the receipt of this notice.')
    expect(item(m, 'cheque_demand_amount')).toEqual({ id: 'cheque_demand_amount', status: 'block',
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

  it('still warns when the body holds no demand at all, an unclear one also only warning', () => {
    const m = body('You are requested to reply within 15 days of this notice why you did not pay.')
    expect(item(m, 'cheque_demand_unclear')?.status).toBe('warn')
    expect(item(m, 'cheque_demand_missing')?.status).toBe('pass')
  })
})

describe('the section 138 notice amount: one marked figure, the app blank paragraph, and a soft note', () => {
  const clearBody = (amount: string): string =>
    `You are hereby called upon to pay the amount of the cheque, ${amount}, to my client within 15 days of the receipt of this notice.`

  it('compares the single marked figure with the amount entered', () => {
    const m = withAnswers(paras([clearBody('Rs. 5,00,000')]), { cheque_amount: '₹ 5,00,000',
      filed_under: 'Section 138 of the Negotiable Instruments Act' })
    expect(item(m, 'cheque_demand_amount')).toEqual({ id: 'cheque_demand_amount', status: 'pass', detail: [] })
    const other = withAnswers(paras([clearBody('Rs. 5,00,000')]), { cheque_amount: '5,00,000',
      filed_under: 'Section 138 of the Negotiable Instruments Act' })
    expect(item(other, 'cheque_demand_amount')?.status).toBe('pass')
  })

  it('reads the body when both answers agree, and stops on another marked figure', () => {
    const m = withAnswers(paras([clearBody('Rs. 9,00,000')]), { cheque_amount: '5,00,000', demand_amount: '5,00,000',
      filed_under: 'Section 138 of the Negotiable Instruments Act' })
    expect(item(m, 'cheque_demand_amount')).toEqual({ id: 'cheque_demand_amount', status: 'block',
      detail: ['5,00,000', '9,00,000'] })
  })

  it('reads Hindi रु. and the 1, 25, 000 form by value', () => {
    const hi = withAnswers(paras([clearBody('रु. 9,00,000')]), { cheque_amount: '5,00,000',
      filed_under: 'Section 138 of the Negotiable Instruments Act' })
    expect(item(hi, 'cheque_demand_amount')).toEqual({ id: 'cheque_demand_amount', status: 'block',
      detail: ['5,00,000', '9,00,000'] })
    const spaced = withAnswers(paras([clearBody('Rs. 1, 25, 000')]), { cheque_amount: '1,25,000',
      filed_under: 'Section 138 of the Negotiable Instruments Act' })
    expect(item(spaced, 'cheque_demand_amount')?.status).toBe('pass')
  })

  // Decision (gf535): a figure outside the demand no longer decides; only the figure in the demand itself counts.
  it('passes on the one figure in the demand even when a loan figure stands elsewhere', () => {
    const m = withAnswers(paras(['The loan of Rs. 9,00,000 remains outstanding.', clearBody('Rs. 1,25,000')]),
      { cheque_amount: '1,25,000', filed_under: 'Section 138 of the Negotiable Instruments Act' })
    expect(item(m, 'cheque_demand_amount')).toEqual({ id: 'cheque_demand_amount', status: 'pass', detail: [] })
  })

  // Decision: in a new section 138 notice a recognized demand whose amount is still a blank blocks the
  // download, whatever its wording. An empty cheque box is stopped once, by the required answer naming the
  // amount of the cheque, and the amount check says nothing was entered (never Pass, no second line).
  it('stops once through the required answer for an empty cheque box, and blocks a blank sum in the demand', () => {
    const blankBox = withAnswers(paras([clearBody('Rs. 1,25,000')]), { cheque_amount: '',
      filed_under: 'Section 138 of the Negotiable Instruments Act' })
    expect(item(blankBox, 'cheque_demand_amount')).toEqual({ id: 'cheque_demand_amount', status: 'empty', detail: [] })
    expect(gate(blankBox).blockedBy).not.toContain('cheque_demand_amount')
    expect(item(blankBox, 'required_answer_missing')).toEqual({ id: 'required_answer_missing', status: 'block',
      detail: ['The amount of the cheque'] })
    expect(gate(blankBox).blockedBy).toContain('required_answer_missing')
    const blankBody = withAnswers(paras([clearBody('Rs. __________')]), { cheque_amount: '1,25,000',
      filed_under: 'Section 138 of the Negotiable Instruments Act' })
    expect(item(blankBody, 'cheque_demand_amount')).toEqual({ id: 'cheque_demand_amount', status: 'block',
      detail: ['demand_amount_blank'] })
    expect(gate(blankBody).blockedBy).toContain('cheque_demand_amount')
  })

  it('never takes the end of an ordinary word for a blank sum', () => {
    for (const words of ['manufacturers of textiles', 'suppliers of spare parts', 'partners and dealers in yarn']) {
      const m = withAnswers(paras([`You are hereby called upon to pay ₹50,000 for goods supplied by my clients, who are ${words}, within 15 days of receipt of this notice.`]),
        { cheque_amount: '50,000', filed_under: 'Section 138 of the Negotiable Instruments Act' })
      expect(gate(m).blockedBy, words).not.toContain('cheque_demand_amount')
    }
  })
  it('blocks every blank that can be seen after the currency mark', () => {
    for (const sum of ['₹____', '₹ __________', 'Rs. ____', 'Rs. [amount]', 'INR ____', '₹ --', '₹ ....', 'रु. ____']) {
      const m = withAnswers(paras([`You are hereby called upon to pay ${sum} within 15 days of receipt of this notice.`]),
        { cheque_amount: '50,000', filed_under: 'Section 138 of the Negotiable Instruments Act' })
      expect(gate(m).blockedBy, sum).toContain('cheque_demand_amount')
    }
  })

  // Reviewer input: a new notice whose strict demand still holds a blank sum blocks; the filled demand passes.
  it('blocks a new notice whose demand leaves its sum blank, whatever the wording', () => {
    const answers = { cheque_amount: '1,25,000', filed_under: 'Section 138 of the Negotiable Instruments Act' }
    const blank = withAnswers(paras(['You are hereby called upon to pay ₹____ within 15 days of receipt of this notice.']), answers)
    expect(item(blank, 'cheque_demand_amount')).toEqual({ id: 'cheque_demand_amount', status: 'block',
      detail: ['demand_amount_blank'] })
    expect(gate(blank).blockedBy).toContain('cheque_demand_amount')
    const filled = withAnswers(paras(['You are hereby called upon to pay ₹ 1,25,000 within 15 days of receipt of this notice.']), answers)
    expect(item(filled, 'cheque_demand_amount')).toEqual({ id: 'cheque_demand_amount', status: 'pass', detail: [] })
  })

  it('keeps an old draft with a blank sum as live', () => {
    const old = { ...withAnswers(paras([clearBody('Rs. __________')]), { cheque_amount: '1,25,000',
      filed_under: 'Section 138 of the Negotiable Instruments Act' }), paperLayout: undefined }
    expect(item(old, 'cheque_demand_amount')?.status).toBe('warn')
    expect(gate(old).blockedBy).not.toContain('cheque_demand_amount')
  })

  it('blocks only the app own demand paragraph, word for word, with underscores in the sum place', () => {
    const blank = demandParagraph({})
    const m = withAnswers(paras([blank]), { cheque_amount: '1,25,000',
      filed_under: 'Section 138 of the Negotiable Instruments Act' })
    expect(item(m, 'cheque_demand_amount')).toEqual({ id: 'cheque_demand_amount', status: 'block',
      detail: ['demand_amount_blank'] })
    expect(gate(m).blockedBy).toContain('cheque_demand_amount')
    const hi = withAnswers(paras([demandParagraph({ draftLanguage: 'hi' })]), { cheque_amount: '1,25,000',
      filed_under: 'Section 138 of the Negotiable Instruments Act' })
    expect(item(hi, 'cheque_demand_amount')?.status).toBe('block')
    const filled = withAnswers(paras([demandParagraph({ docAnswers: { cheque_amount: '1,25,000' } })]),
      { cheque_amount: '1,25,000', filed_under: 'Section 138 of the Negotiable Instruments Act' })
    expect(item(filled, 'cheque_demand_amount')?.status).toBe('pass')
  })

  it('blocks the app blank paragraph in the advocate voice too, and never blocks a demand in words', () => {
    const named = { caseDetails: { advocateName: 'Invented Advocate' } }
    const answers = { cheque_amount: '1,25,000', filed_under: 'Section 138 of the Negotiable Instruments Act' }
    const blank = withAnswers(paras([demandParagraph(named)]), answers)
    expect(item(blank, 'cheque_demand_amount')).toEqual({ id: 'cheque_demand_amount', status: 'block',
      detail: ['demand_amount_blank'] })
    const words = withAnswers(paras([demandParagraph({ ...named, docAnswers: { cheque_amount: 'Rupees one lakh only' } })]),
      { cheque_amount: 'Rupees one lakh only', filed_under: 'Section 138 of the Negotiable Instruments Act' })
    expect(item(words, 'cheque_demand_amount')?.status).not.toBe('block')
    expect(gate(words).blockedBy).not.toContain('cheque_demand_amount')
  })

  it('compares marked figures only; words and scale forms give the soft note', () => {
    const soft = (bodyText: string, cheque = '1,25,000'): void => {
      const m = withAnswers(paras([clearBody(bodyText)]), { cheque_amount: cheque,
        filed_under: 'Section 138 of the Negotiable Instruments Act' })
      expect(item(m, 'cheque_demand_amount'), bodyText).toEqual({ id: 'cheque_demand_amount', status: 'warn', detail: [SOFT] })
    }
    soft('Rs. 1.1 lakh', '1,10,000')
    soft('Rs. 5 lakh 50 thousand', '5,50,000')
    soft('Rupees 9,00,000')
    soft('9,00,000 rupees')
    const deva = withAnswers(paras([clearBody('₹९,००,०००')]), { cheque_amount: '1,25,000',
      filed_under: 'Section 138 of the Negotiable Instruments Act' })
    expect(item(deva, 'cheque_demand_amount')).toEqual({ id: 'cheque_demand_amount', status: 'block',
      detail: ['1,25,000', '9,00,000'] })
    const pass = withAnswers(paras([clearBody('Rs. 1,25,000 kindly')]), { cheque_amount: '1,25,000',
      filed_under: 'Section 138 of the Negotiable Instruments Act' })
    expect(item(pass, 'cheque_demand_amount')?.status).toBe('pass')
  })

  // Decision: a demand in the body without a marked figure keeps the soft note even when both answers agree.
  it('gives the soft note for a demand without a marked figure even when both answers agree', () => {
    const m = withAnswers(paras(['You are called upon to pay 4,50,000 within fifteen days of receipt of this notice.']),
      { cheque_amount: '5,00,000', demand_amount: '5,00,000', filed_under: 'Section 138 of the Negotiable Instruments Act' })
    expect(item(m, 'cheque_demand_amount')).toEqual({ id: 'cheque_demand_amount', status: 'warn', detail: [SOFT] })
    const marked = withAnswers(paras(['You are called upon to pay Rs. 5,00,000 within 15 days of receipt of this notice.']),
      { cheque_amount: '5,00,000', demand_amount: '5,00,000', filed_under: 'Section 138 of the Negotiable Instruments Act' })
    expect(item(marked, 'cheque_demand_amount')).toEqual({ id: 'cheque_demand_amount', status: 'pass', detail: [] })
  })

  it('stops on a second marked figure until the advocate says what it is: cheque parts and costs stated apart', () => {
    const first = withAnswers(paras(['You are called upon to pay Rs. 2,50,000 (two cheques of Rs. 1,25,000 each) within 15 days of receipt of this notice.']),
      { cheque_amount: '2,50,000', demand_amount: '2,50,000', filed_under: 'Section 138 of the Negotiable Instruments Act' })
    expect(item(first, 'cheque_demand_amount')).toMatchObject({ status: 'block', detail: ['2,50,000', '2,50,000 + 1,25,000'] })
    const costs = withAnswers(paras(['You are hereby called upon to pay the amount of the cheque, Rs. 1,25,000, to my client within 15 days of the receipt of this notice, together with costs of Rs. 5,500.']),
      { cheque_amount: '1,25,000', filed_under: 'Section 138 of the Negotiable Instruments Act' })
    expect(item(costs, 'cheque_demand_amount')).toMatchObject({ status: 'block', detail: ['1,25,000', '1,25,000 + 5,500'] })
  })

  it('stops on a ₹ sign straight after a letter as a second sum', () => {
    const m = withAnswers(paras(['You are hereby called upon to pay the amount of the cheque, Rs. 1,25,000, to my client within 15 days of the receipt of this notice, and postage₹90,000.']),
      { cheque_amount: '1,25,000', filed_under: 'Section 138 of the Negotiable Instruments Act' })
    expect(item(m, 'cheque_demand_amount')).toEqual({ id: 'cheque_demand_amount', status: 'block',
      detail: ['1,25,000', '1,25,000 + 90,000'] })
  })

  it('gives the soft note on an unclear demand, never comparing a figure that is not a strict demand', () => {
    const m = withAnswers(paras(['You are requested to pay Rs. 50,000 within 15 days of receipt of this notice.']),
      { cheque_amount: '1,25,000', demand_amount: '1,25,000', filed_under: 'Section 138 of the Negotiable Instruments Act' })
    expect(item(m, 'cheque_demand_amount')).toEqual({ id: 'cheque_demand_amount', status: 'warn',
      detail: [SOFT] })
    expect(item(m, 'cheque_demand_unclear')?.status).toBe('warn')
    expect(gate(m).blockedBy).not.toContain('cheque_demand_missing')
  })

  it('gives the soft note when nothing was entered and the body holds no marked figure', () => {
    const m = withAnswers(paras(['You are called upon to pay the cheque amount within 15 days of receipt of this notice.']),
      { cheque_amount: '1,25,000', demand_amount: '', filed_under: 'Section 138 of the Negotiable Instruments Act' })
    expect(item(m, 'cheque_demand_amount')).toEqual({ id: 'cheque_demand_amount', status: 'warn', detail: [SOFT] })
  })
})
