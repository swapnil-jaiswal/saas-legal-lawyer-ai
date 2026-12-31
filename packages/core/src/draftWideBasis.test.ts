// The basis chosen once for the whole draft counts wherever a paragraph's own basis would, and questions that became
// required later are asked of new drafts only.
import { describe, expect, it } from 'vitest'
import { verificationClauseByRule, verificationRuleStamp } from './buildDocument'
import { ALL_DEFINITIONS } from './doctypes/index'
import { requiredQuestionGaps } from './exportGate'
import { translate } from './i18n'
import { emptyMatter } from './matterOps'
import type { MatterBodyV1, SectionDraft } from './matter'

const definitionOf = (id: string) => ALL_DEFINITIONS.find((one) => one.id === id)!
const section = (sectionId: string, text: string): SectionDraft => ({ sectionId, status: 'approved', currentRev: 1,
  staleBecause: null, revisions: [{ rev: 1, createdAt: '2026-12-31T00:00:00.000Z', instruction: null, model: null,
    promptVersion: null, paragraphs: [{ id: `${sectionId}-1`, text, factIds: [], basis: null }] }] }) as unknown as SectionDraft

describe('the basis chosen once for the draft', () => {
  const petition = ALL_DEFINITIONS.find((one) => one.sections.some((s) => s.key === 'verification' && s.contextFrom.includes('facts'))
    && one.sections.some((s) => s.key === 'affidavit'))!
  const m = (oneBasis: 'records' | 'personal_knowledge' | undefined): MatterBodyV1 => ({ ...emptyMatter(), docTypeId: petition.id,
    paperLayout: 2, ...(oneBasis === undefined ? {} : { oneBasis }),
    sections: { facts: section('facts', 'An invented fact.'), affidavit: section('affidavit', 'An invented statement.') } }) as MatterBodyV1
  const label = (_key: string, _p: unknown, at: number): string => String(at + 1)

  it('lets the rule write the verification', () => {
    const found = verificationClauseByRule(m('records'), petition, label)
    expect(found.missing).toEqual([])
    expect(found.clause).toMatch(/record/i)
  })
  it('still names each paragraph when nothing states a basis', () => {
    expect(verificationClauseByRule(m(undefined), petition, label).missing.length).toBeGreaterThan(0)
  })
  it('notices a later change of the choice', () => {
    expect(verificationRuleStamp(m('records'), petition)).not.toBe(verificationRuleStamp(m('personal_knowledge'), petition))
  })
})

describe('questions that became required later', () => {
  const injunction = ALL_DEFINITIONS.find((one) => one.questions.some((q) => q.key === 'act_restrained'))!
  const answers = { court: 'Invented Court', suit_number: 'Suit 1', ex_parte_ad_interim: true }
  it('are asked of a new draft and not of an old one', () => {
    const old = { ...emptyMatter(), docTypeId: injunction.id, docAnswers: answers } as MatterBodyV1
    expect(requiredQuestionGaps(old, definitionOf(injunction.id))).toEqual([])
    expect(requiredQuestionGaps({ ...old, paperLayout: 2 }, definitionOf(injunction.id))).toHaveLength(3)
  })
})

describe('the button of the dates step', () => {
  it('has words in both languages', () => {
    for (const key of ['next_step.btn_review_dates_one', 'next_step.btn_review_dates_many'] as const) {
      for (const lang of ['en', 'hi'] as const) expect(translate(lang, key, { n: 2 })).not.toContain('next_step')
    }
  })
})
