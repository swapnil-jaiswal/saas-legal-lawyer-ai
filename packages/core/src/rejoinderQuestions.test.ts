// The reply papers ask only what applies to a paper filed in a case already before the court. Invented words only.
import { describe, expect, it } from 'vitest'
import { definitionFor } from './buildDocument'
import { interviewAsksStay, interviewAsksTopic } from './interviewTopics'
import { translate } from './i18n'
import type { InterviewKey } from './matter'

const PAPERS = ['replication', 'rejoinder', 'writ_rejoinder_affidavit'] as const
const HIDDEN: readonly InterviewKey[] = ['territorial_jurisdiction', 'maintainability_alternative_remedy',
  'earlier_proceedings', 'necessary_parties', 'urgency']
const DELAY_EN = 'Is this reply being filed late? If so, why?'
const DELAY_HI = 'क्या यह जवाब देर से दाख़िल हो रहा है? यदि हाँ, तो क्यों?'
const NEW_FACTS_EN = 'Which new facts in the reply must be answered?'
const NEW_FACTS_GUIDANCE = 'Explain or deny them. Do not start a new case here.'
const LEAVE_EN = 'Has the court allowed this paper? Give the order and its date.'
const LEAVE_GUIDANCE = "The court's leave is needed, except to answer a set-off or counter-claim."

describe('the interview of the reply papers', () => {
  it.each(PAPERS)('%s hides the questions of a case not yet before the court and keeps delay', (paper) => {
    for (const topic of HIDDEN) expect(interviewAsksTopic(paper, topic), topic).toBe(false)
    expect(interviewAsksTopic(paper, 'delay')).toBe(true)
    expect(interviewAsksStay(paper)).toBe(false)
  })

  it('asks no deponent authority of a replication, which has no affidavit', () => {
    expect(interviewAsksTopic('replication', 'deponent_authority')).toBe(false)
    expect(interviewAsksTopic('rejoinder', 'deponent_authority')).toBe(true)
    expect(interviewAsksTopic('writ_rejoinder_affidavit', 'deponent_authority')).toBe(true)
  })

  it.each(PAPERS)('%s asks its delay question in English and Hindi', (paper) => {
    const question = definitionFor(paper)?.questions.find((q) => q.interviewKey === 'delay')
    expect(question?.label).toBe(DELAY_EN)
    expect(translate('en', `doctype.question.${paper}.delay`)).toBe(DELAY_EN)
    expect(translate('hi', `doctype.question.${paper}.delay`)).toBe(DELAY_HI)
  })

  it.each(['replication', 'rejoinder'] as const)('%s adds optional new facts and leave questions with guidance', (paper) => {
    const definition = definitionFor(paper)!
    const newFacts = definition.questions.find((q) => q.key === 'new_facts')
    const leave = definition.questions.find((q) => q.key === 'leave_of_court')
    expect(newFacts).toMatchObject({ label: NEW_FACTS_EN, guidance: NEW_FACTS_GUIDANCE })
    expect(leave).toMatchObject({ label: LEAVE_EN, guidance: LEAVE_GUIDANCE })
    expect(newFacts?.required ?? false).toBe(false)
    expect(leave?.required ?? false).toBe(false)
    expect(translate('en', `doctype.question.${paper}.new_facts`)).toBe(NEW_FACTS_EN)
    expect(translate('hi', `doctype.question.${paper}.new_facts`)).toMatch(/[\u0900-\u097F]/)
    expect(translate('en', `doctype.guidance.${paper}.new_facts`)).toBe(NEW_FACTS_GUIDANCE)
    expect(translate('hi', `doctype.guidance.${paper}.new_facts`)).toMatch(/[\u0900-\u097F]/)
    expect(translate('en', `doctype.question.${paper}.leave_of_court`)).toBe(LEAVE_EN)
    expect(translate('hi', `doctype.question.${paper}.leave_of_court`)).toMatch(/[\u0900-\u097F]/)
    expect(translate('en', `doctype.guidance.${paper}.leave_of_court`)).toBe(LEAVE_GUIDANCE)
    expect(translate('hi', `doctype.guidance.${paper}.leave_of_court`)).toMatch(/[\u0900-\u097F]/)
  })

  it('leaves the writ rejoinder with its own new facts question and no leave question', () => {
    const definition = definitionFor('writ_rejoinder_affidavit')!
    expect(definition.questions.find((q) => q.key === 'new_facts')?.label)
      .toBe('Does the counter affidavit raise any new fact that must be answered?')
    expect(definition.questions.some((q) => q.key === 'leave_of_court')).toBe(false)
  })

  it.each(['petition', 'first_appeal', 'substitution_application', 'condonation_application'] as const)(
    'leaves %s asking every topic and the stay boxes', (paper) => {
      for (const topic of [...HIDDEN, 'delay', 'deponent_authority'] as const) {
        expect(interviewAsksTopic(paper, topic), topic).toBe(true)
      }
      expect(interviewAsksStay(paper)).toBe(true)
    })
})

describe('an empty new reply question', () => {
  it.each(['replication', 'rejoinder'] as const)('%s never blocks the download', async (paper) => {
    const { exportGate } = await import('./exportGate')
    const { emptyMatter } = await import('./matterOps')
    const matter = { ...emptyMatter(), docTypeId: paper, docAnswers: { new_facts: '', leave_of_court: '   ' } }
    const gate = exportGate({ matter, template: null, unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
      annexures: { items: [], complete: true }, importPending: false, defects: [] })
    expect(gate.items.find((item) => item.id === 'required_answer_missing')?.status).toBe('pass')
    expect(gate.blockedBy).not.toContain('required_answer_missing')
  })
})
