// The section 138 notice asks only what a cheque notice needs; a question it stops asking keeps any stored answer
// and leaves the printed notice as it was. Invented facts only.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument, definitionFor } from '../buildDocument'
import { docAnswerLines } from '../docAnswers'
import { translate } from '../i18n'
import { emptyMatter, parseMatterBody } from '../matterOps'
import { buildIndexPlan } from '../indexPlan'
import { buildPart } from '../parts'
import { resolveExportRefs } from '../exportRefs'
import { COURT_TEMPLATE_DATA } from '../templateData'
import type { CourtTemplateV1 } from '../courtFormat'
import type { MatterBodyV1 } from '../matter'

const NOW = '2031-04-05T09:00:00.000Z'
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const values = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null }
const notice = (docAnswers?: Record<string, string | boolean>): MatterBodyV1 => ({
  ...emptyMatter(),
  // A new draft prints the fixed opening block the stored answer is read into.
  paperLayout: 2,
  docTypeId: 'notice_ni_138',
  docAnswers,
  sections: {
    notice_subject: { sectionId: 'notice_subject', status: 'approved', currentRev: 1, staleBecause: null, revisions: [{
      rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'p1', text: 'Invented notice subject.', factIds: [], basis: null }] }] },
    notice_body: { sectionId: 'notice_body', status: 'approved', currentRev: 1, staleBecause: null, revisions: [{
      rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'p2', text: 'Invented notice body.', factIds: [], basis: null }] }] },
  } as never,
})
const printed = (m: MatterBodyV1): string => {
  let n = 0
  const doc = buildCaseDocument({
    matter: m, document: 'notice_ni_138', template: template(), usedFallback: false, unconfirmed: [],
    paperSize: 'A4', title: 'Invented notice', labels: new Map(), values, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
  return JSON.stringify(doc.sections)
}

describe('the section 138 notice questions', () => {
  it('stops asking how the notice is sent, keeps an old answer and prints the same notice', () => {
    const definition = definitionFor('notice_ni_138')!
    const question = definition.questions.find((one) => one.key === 'notice_mode')
    expect(question?.hidden).toBe(true)
    expect(question?.required).toBeUndefined()
    expect(docAnswerLines(definition, { notice_mode: 'Invented by registered post' }))
      .toContainEqual({ question: 'How the notice is sent', answer: 'Invented by registered post' })
    const plain = printed(notice())
    expect(plain).not.toContain('Invented by registered post')
    // The join prints a stored notice mode in the fixed opening block, as before; the body stays the same.
    expect(printed(notice({ notice_mode: 'Invented by registered post' }))).toContain('Sent by: Invented by registered post')
  })

  it('sends a typed demand, fills one from the cheque amount when none is typed, and omits a cleared demand', () => {
    const definition = definitionFor('notice_ni_138')!
    const filled = docAnswerLines(definition, { cheque_amount: '1,25,000' })
    expect(filled).toContainEqual({ question: 'The amount demanded in the notice', answer: '1,25,000' })
    expect(docAnswerLines(definition, { cheque_amount: '1,25,000', demand_amount: '1,30,000' }))
      .toContainEqual({ question: 'The amount demanded in the notice', answer: '1,30,000' })
    expect(docAnswerLines(definition, { cheque_amount: '1,25,000', demand_amount: '' })
      .some((line) => line.question === 'The amount demanded in the notice')).toBe(false)
  })

  it('keeps an old draft Filed under out of the request and follows the cheque amount for its demand', () => {
    const definition = definitionFor('notice_ni_138')!
    const lines = docAnswerLines(definition, { cheque_amount: '1,25,000' })
    expect(lines.some((line) => line.question === 'Filed under (section, order or rule, and the Act)')).toBe(false)
    expect(lines).toContainEqual({ question: 'The amount demanded in the notice', answer: '1,25,000' })
  })

  it('asks an optional return reason with Funds insufficient as an example, not a chosen answer', () => {
    const definition = definitionFor('notice_ni_138')!
    const question = definition.questions.find((one) => one.key === 'return_reason')
    expect(question).toBeDefined()
    expect(question?.required).toBeUndefined()
    expect(question?.defaultAnswer).toBeUndefined()
    expect(question?.guidance).toContain('Funds insufficient')
    expect(docAnswerLines(definition, {})).not.toContainEqual({ question: 'Why the cheque was returned', answer: '' })
    expect(docAnswerLines(definition, { return_reason: 'Invented reason' }))
      .toContainEqual({ question: 'Why the cheque was returned', answer: 'Invented reason' })
    expect(translate('hi', 'doctype.question.return_reason')).toMatch(/[ऀ-ॿ]/)
    expect(translate('hi', 'doctype.guidance.notice_ni_138.return_reason')).toMatch(/[ऀ-ॿ]/)
  })

  it('asks for the cheque number, bank and branch, and keeps and sends an old draft particulars answer', () => {
    const definition = definitionFor('notice_ni_138')!
    const keys = definition.questions.map((question) => question.key)
    expect(keys).toContain('cheque_number')
    expect(keys).toContain('cheque_bank')
    expect(keys).toContain('cheque_branch')
    const old = definition.questions.find((question) => question.key === 'cheque_particulars')
    expect(old?.hidden).toBe(true)
    expect(old?.showStored).toBe(true)
    expect(docAnswerLines(definition, { cheque_particulars: 'Invented old particulars' }))
      .toContainEqual({ question: 'The particulars of the cheque', answer: 'Invented old particulars' })
    expect(docAnswerLines(definition, { cheque_number: 'Invented 45', cheque_bank: 'Invented Bank',
      cheque_branch: 'Invented Branch' })).toEqual(expect.arrayContaining([
      { question: 'The cheque number', answer: 'Invented 45' },
      { question: 'The bank the cheque is drawn on', answer: 'Invented Bank' },
      { question: 'The branch of the bank', answer: 'Invented Branch' },
    ]))
    const body = { ...emptyMatter(), docTypeId: 'notice_ni_138',
      docAnswers: { cheque_particulars: 'Invented old particulars' } }
    const parsed = parseMatterBody(JSON.parse(JSON.stringify(body)) as Record<string, unknown>)
    expect(parsed.ok).toBe(true)
    if (parsed.ok) expect(parsed.matter.docAnswers).toEqual({ cheque_particulars: 'Invented old particulars' })
  })
})
