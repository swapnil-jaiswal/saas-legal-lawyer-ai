// The section 138 notice demands the cheque amount: two amount questions and the gate check before download.
import { describe, expect, it } from 'vitest'
import { translate } from '../i18n'
import { questionRequired } from '../docAnswers'
import { NOTICE_DEFINITIONS } from './notices'
import { exportGate } from '../exportGate'
import { COURT_TEMPLATE_DATA } from '../templateData'
import { emptyMatter } from '../matterOps'
import type { CourtTemplateV1 } from '../courtFormat'
import type { MatterBodyV1 } from '../matter'

const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const notice = (docAnswers: Record<string, string | boolean>,
  bodyText = 'You are hereby called upon to pay the cheque amount to my client within 15 days of the receipt of this notice.'): MatterBodyV1 => ({
  ...emptyMatter(),
  docTypeId: 'notice_ni_138',
  docAnswers,
  parties: [
    { id: 's1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', address: 'Invented Address One',
      aliases: [], description: '' },
    { id: 'a1', role: 'respondent', order: 2, name: 'Mirel Tandakar', address: 'Invented Address Two',
      aliases: [], description: '' },
  ],
  dateValues: { cheque_date: '2031-01-01', return_memo_date: '2031-01-02', notice_date: '2031-01-03' },
  interview: [{ key: 'filed_under', answer: 'Section 138 of the Negotiable Instruments Act',
    notApplicable: false, answeredAt: '2031-01-01T00:00:00.000Z' }],
  sections: {
    notice_subject: { sectionId: 'notice_subject', status: 'approved', currentRev: 1, staleBecause: null, revisions: [{
      rev: 1, createdAt: '2031-01-01T00:00:00.000Z', instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'ns-1', text: 'Invented subject.', factIds: [], basis: null }] }] },
    notice_body: { sectionId: 'notice_body', status: 'approved', currentRev: 1, staleBecause: null, revisions: [{
      rev: 1, createdAt: '2031-01-01T00:00:00.000Z', instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'nb-1', text: bodyText, factIds: [], basis: null }] }] },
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

  const BODY = 'You are hereby called upon to pay Rs. 1,25,000 within 15 days of receipt of this notice.'
  const SOFT = 'Check the amount in the demand yourself'
  const newNotice = (docAnswers: Record<string, string | boolean>, bodyText?: string): MatterBodyV1 =>
    ({ ...notice(docAnswers, bodyText), paperLayout: 2 })

  it('marks the cheque amount required for a new notice only, and the demand amount optional', () => {
    const definition = NOTICE_DEFINITIONS.find((d) => d.id === 'notice_ni_138')
    const cheque = definition?.questions.find((q) => q.key === 'cheque_amount')
    const demand = definition?.questions.find((q) => q.key === 'demand_amount')
    expect(cheque?.required).toBe(true)
    expect(cheque?.requiredInNewDraftsOnly).toBe(true)
    expect(demand?.required).not.toBe(true)
    expect(questionRequired(cheque!, { paperLayout: 2 })).toBe(true)
    expect(questionRequired(cheque!, {})).toBe(false)
  })

  it('stops a new notice with an empty cheque box once, naming the amount of the cheque, and leaves the amount check empty', () => {
    const both = gate(newNotice({}))
    expect(both.items.find((one) => one.id === 'required_answer_missing')).toEqual({
      id: 'required_answer_missing', status: 'block', detail: ['The amount of the cheque'] })
    expect(both.blockedBy).toContain('required_answer_missing')
    expect(both.items.find((one) => one.id === 'cheque_demand_amount')).toEqual({
      id: 'cheque_demand_amount', status: 'empty', detail: ['cheque_compare'] })
    expect(both.blockedBy).not.toContain('cheque_demand_amount')
  })

  it('stops a new notice that types only the demanded amount the same one way', () => {
    const demandedOnly = gate(newNotice({ demand_amount: '1,25,000' }, BODY))
    expect(demandedOnly.items.find((one) => one.id === 'required_answer_missing')).toEqual({
      id: 'required_answer_missing', status: 'block', detail: ['The amount of the cheque'] })
    expect(demandedOnly.blockedBy).toContain('required_answer_missing')
    expect(demandedOnly.items.find((one) => one.id === 'cheque_demand_amount')).toEqual({
      id: 'cheque_demand_amount', status: 'empty', detail: ['cheque_compare'] })
    expect(demandedOnly.blockedBy).not.toContain('cheque_demand_amount')
  })

  it('waits for the advocate when the cheque amount is typed, the demand box is empty and the demand carries the same figure', () => {
    const typed = gate(newNotice({ cheque_amount: '1,25,000' }, BODY))
    expect(typed.items.find((one) => one.id === 'cheque_demand_amount')).toEqual({
      id: 'cheque_demand_amount', status: 'block', detail: ['cheque_compare', '1,25,000'] })
    expect(typed.items.find((one) => one.id === 'required_answer_missing')?.status).toBe('pass')
    expect(typed.blockedBy).not.toContain('required_answer_missing')
  })

  it('passes when the single marked figure in the demand equals the cheque amount', () => {
    expect(gate(notice({ cheque_amount: '1,25,000', demand_amount: '125000' }, BODY))
      .items.find((one) => one.id === 'cheque_demand_amount')?.status).toBe('pass')
  })

  it('warns with both figures when the demand figure differs from the cheque amount', () => {
    const other = gate(notice({ cheque_amount: '1,25,000' },
      'You are hereby called upon to pay Rs. 1,30,000 within 15 days of receipt of this notice.'))
    expect(other.items.find((one) => one.id === 'cheque_demand_amount')).toEqual({
      id: 'cheque_demand_amount', status: 'warn', detail: ['1,25,000', '1,30,000'] })
    expect(other.blockedBy).not.toContain('cheque_demand_amount')
  })

  it('reads the usual Indian amount forms for the cheque and the demand alike', () => {
    const forms: readonly [string, string, string][] = [
      ['1,25,000/-', '1,25,000/-', '1,30,000/-'],
      ['Rs 1,25,000', 'Rs 1,25,000', 'Rs 1,30,000'],
      ['Rs. 1,25,000', 'Rs. 1,25,000', 'Rs. 1,30,000'],
      ['₹ 1,25,000', '₹ 1,25,000', '₹ 1,30,000'],
      ['INR 1,25,000', 'INR 1,25,000', 'INR 1,30,000'],
      ['रु. 1,25,000', 'रु. 1,25,000', 'रु. 1,30,000'],
      ['Rupees 1,25,000', 'Rupees 1,25,000', 'Rupees 1,30,000'],
      ['1,25,000/-', '1,25,000/-', 'Rs 1,30,000'],
    ]
    for (const [cheque, same, other] of forms) {
      const equal = gate(notice({ cheque_amount: cheque, demand_amount: same }))
      expect(equal.items.find((one) => one.id === 'cheque_demand_amount')?.status, cheque).toBe('pass')
      expect(equal.blockedBy, cheque).not.toContain('cheque_demand_amount')
      const differs = gate(notice({ cheque_amount: cheque, demand_amount: other }))
      expect(differs.items.find((one) => one.id === 'cheque_demand_amount')?.status, cheque).toBe('warn')
      expect(differs.blockedBy, cheque).not.toContain('cheque_demand_amount')
    }
  })

  it('passes when the demanded figure equals the cheque amount', () => {
    expect(gate(notice({ cheque_amount: '1,25,000', demand_amount: '125000' }))
      .items.find((one) => one.id === 'cheque_demand_amount')?.status).toBe('pass')
  })

  it('warns when the demanded figure differs from the cheque amount', () => {
    const result = gate(notice({ cheque_amount: '1,25,000', demand_amount: '1,30,000' }))
    expect(result.items.find((one) => one.id === 'cheque_demand_amount')?.status).toBe('warn')
    expect(result.blockedBy).not.toContain('cheque_demand_amount')
  })

  it('gives the soft note when the body holds no figure, words only, or more than one marked figure', () => {
    const cases = [
      notice({ cheque_amount: '1,25,000', demand_amount: '1,30,000' }),
      notice({ cheque_amount: '1,25,000' }, 'You are called upon to pay Rupees one lakh within 15 days of receipt of this notice.'),
      notice({ cheque_amount: '1,25,000' }, 'You are called upon to pay Rs. 1,25,000 and costs of Rs. 5,500 within 15 days of receipt of this notice.'),
      notice({ cheque_amount: '1,25,000' }, 'You are called upon to pay Rs. 1.1 lakh within 15 days of receipt of this notice.'),
    ]
    for (const m of cases) {
      const item = gate(m).items.find((one) => one.id === 'cheque_demand_amount')
      expect(item?.status).toBe('warn')
      expect(item?.detail).toEqual([SOFT])
    }
  })

  it('pre-fills the section 138 filed under answer from the type and never asks the advocate', () => {
    const definition = NOTICE_DEFINITIONS.find((d) => d.id === 'notice_ni_138')
    const question = definition?.questions.find((q) => q.key === 'filed_under')
    expect(question?.defaultAnswer).toMatch(/Section 138/)
    const bare = gate(notice({ cheque_amount: '1,25,000' }))
    expect(bare.items.find((one) => one.id === 'filed_under_missing')?.status).toBe('pass')
    expect(bare.blockedBy).not.toContain('filed_under_missing')
  })

  it('warns when the demanded figure is followed by words and differs', () => {
    const result = gate(notice({ cheque_amount: '1,25,000',
      demand_amount: '1,30,000/- (Rupees one lakh thirty thousand only)' }))
    expect(result.items.find((one) => one.id === 'cheque_demand_amount')?.status).toBe('warn')
    expect(result.blockedBy).not.toContain('cheque_demand_amount')
  })

  it('passes on Indian and plain grouping of one figure', () => {
    const pairs: readonly [string, string][] = [
      ['1,25,000', '125000'],
      ['1,500,000', '15,00,000'],
      ['5,00,000.00', '500000'],
    ]
    for (const [cheque, demand] of pairs) {
      const result = gate(notice({ cheque_amount: cheque, demand_amount: demand }))
      expect(result.items.find((one) => one.id === 'cheque_demand_amount')?.status, cheque).toBe('pass')
      expect(result.blockedBy, cheque).not.toContain('cheque_demand_amount')
    }
  })

  it('shows the same-amount note when either amount cannot be read', () => {
    const cases: readonly (readonly [string, string])[] = [['many', '1,00,000'], ['1,00,000', 'many'], ['many', 'more']]
    for (const [cheque, demand] of cases) {
      const result = gate(notice({ cheque_amount: cheque, demand_amount: demand }))
      const item = result.items.find((one) => one.id === 'cheque_demand_amount')
      expect(item?.status, cheque).toBe('warn')
      expect(item?.detail, cheque).toEqual(['Check that both amounts are the same'])
    }
  })

  it('warns when both amounts are written only in words', () => {
    const result = gate(notice({ cheque_amount: 'Rupees one lakh', demand_amount: 'Rupees two lakh' }))
    expect(result.items.find((one) => one.id === 'cheque_demand_amount')?.status).toBe('warn')
  })

  it('warns when the demand is written only in words beside a cheque figure', () => {
    const result = gate(notice({ cheque_amount: '1,25,000',
      demand_amount: 'Rupees one lakh thirty thousand only' }))
    expect(result.items.find((one) => one.id === 'cheque_demand_amount')?.status).toBe('warn')
    expect(result.blockedBy).not.toContain('cheque_demand_amount')
  })

  it('says nothing to compare when no amount is entered, rather than passing', () => {
    const result = gate(notice({}))
    expect(result.items.find((one) => one.id === 'cheque_demand_amount')?.status).toBe('empty')
    expect(result.blockedBy).not.toContain('cheque_demand_amount')
  })

  it('states the 15-day period in both languages', () => {
    expect(translate('en', 'doctype.guidance.notice_ni_138.demand_amount')).toContain('15 days')
    expect(translate('hi', 'doctype.guidance.notice_ni_138.demand_amount')).toContain('15 दिन')
  })

  it('names the guidance of both amount questions in Hindi as well as English', () => {
    const definition = NOTICE_DEFINITIONS.find((d) => d.id === 'notice_ni_138')
    for (const key of ['cheque_amount', 'demand_amount']) {
      const question = definition?.questions.find((q) => q.key === key)
      const guide = `doctype.guidance.notice_ni_138.${key}`
      expect(question?.guidance, key).toBeDefined()
      // The definition text carries no period; the catalogue's screen guidance adds the period sentence.
      expect(translate('en', guide), guide).toBe(key === 'demand_amount'
        ? `${question?.guidance} The notice asks the drawer to pay within 15 days of receiving it.`
        : question?.guidance)
      expect(translate('hi', guide), guide).toMatch(/[\u0900-\u097F]/)
      expect(translate('hi', guide), guide).not.toBe(translate('en', guide))
    }
  })
})
