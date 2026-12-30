// The section 138 notice demands the cheque amount: two amount questions and the gate check before download.
import { describe, expect, it } from 'vitest'
import { translate } from '../i18n'
import { NOTICE_DEFINITIONS } from './notices'
import { exportGate } from '../exportGate'
import { COURT_TEMPLATE_DATA } from '../templateData'
import { emptyMatter } from '../matterOps'
import type { CourtTemplateV1 } from '../courtFormat'
import type { MatterBodyV1 } from '../matter'

const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const notice = (docAnswers: Record<string, string | boolean>,
  bodyText = 'You are hereby called upon to pay the cheque amount to my client within 15 days of the receipt of this notice.'): MatterBodyV1 => ({
  ...emptyMatter(), paperLayout: 2,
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
      expect(translate('en', guide), guide).toBe(question?.guidance)
      expect(translate('hi', guide), guide).toMatch(/[\u0900-\u097F]/)
      expect(translate('hi', guide), guide).not.toBe(translate('en', guide))
    }
  })
})
