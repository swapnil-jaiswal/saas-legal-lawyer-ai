// Judgments before the draft: a section that takes authorities asks for them first; nothing is stopped.
import { describe, expect, it } from 'vitest'
import { nextStep, type NextState } from './nextStep'
import { translate } from './i18n'

const base: NextState = {
  docKind: 'petition',
  petitioners: 1,
  respondents: 1,
  orderAndFactsGiven: true,
  factsUnconfirmed: 0,
  datesUnconfirmed: 0,
  stoppingQuestions: 0,
  sections: { total: 3, drafted: 2, nextName: 'Grounds' },
  sectionsToReview: [],
  basisParagraphs: [],
  downloadBlockers: 0,
  downloaded: false,
  lastDownloaded: null,
  nextSectionTakesAuthorities: true,
  authoritiesListed: 0,
  authoritiesMarked: 0,
  draftWithoutJudgments: false,
  markedUnused: null,
}

describe('nextStep authorities', () => {
  it('asks for judgments when the next section takes authorities and none is listed', () => {
    const step = nextStep(base)
    expect(translate('en', step.key, step.params)).toBe('Next: add the judgments you rely on, then draft the Grounds.')
    expect(step.place).toBe('authorities')
    expect(step.alt).toBe('draft_without_judgments')
    expect(translate('en', 'next_step.go_authorities', {})).toBe('Go to Authorities')
    expect(translate('en', 'next_step.draft_without_judgments', {})).toBe('Draft without judgments')
  })

  it('does not ask again once the advocate chose to draft without judgments', () => {
    const step = nextStep({ ...base, draftWithoutJudgments: true })
    expect(translate('en', step.key, step.params)).toBe('Next: draft the Grounds')
    expect(step.place).toBe('section')
    expect(step.alt).toBeUndefined()
  })

  it('asks to mark a passage when judgments are listed but none has one marked', () => {
    const step = nextStep({ ...base, authoritiesListed: 2, authoritiesMarked: 0 })
    expect(translate('en', step.key, step.params)).toBe('Next: mark the passage you rely on in 2 judgments.')
    expect(step.place).toBe('authorities')
    const one = nextStep({ ...base, authoritiesListed: 1, authoritiesMarked: 0 })
    expect(translate('en', one.key, one.params)).toBe('Next: mark the passage you rely on in 1 judgment.')
  })

  it('leads back to the Grounds once a passage is marked', () => {
    const step = nextStep({ ...base, authoritiesListed: 1, authoritiesMarked: 1 })
    expect(translate('en', step.key, step.params)).toBe('Next: draft the Grounds')
    expect(step.place).toBe('section')
  })

  it('never shows for a type whose next section takes no authorities', () => {
    const step = nextStep({ ...base, nextSectionTakesAuthorities: false, docKind: 'notice' })
    expect(translate('en', step.key, step.params)).toBe('Next: draft the Grounds')
  })

  it('offers to revise Grounds using a marked passage when Grounds was drafted before the mark', () => {
    const state: NextState = {
      ...base,
      sections: { total: 3, drafted: 3, nextName: null },
      authoritiesListed: 1, authoritiesMarked: 1,
      markedUnused: { title: 'Anil Rao v. State of Example', authorityId: 'a1' },
    }
    const step = nextStep(state)
    expect(translate('en', step.key, step.params)).toBe('Revise Grounds using this passage')
    expect(step.place).toBe('revise_grounds')
    expect(step.params).toEqual({ title: 'Anil Rao v. State of Example', authorityId: 'a1' })
  })

  it('in both languages for every new key', () => {
    const keys = ['next_step.authorities_add', 'next_step.authorities_mark_one', 'next_step.authorities_mark_many',
      'next_step.go_authorities', 'next_step.draft_without_judgments', 'next_step.revise_grounds',
      'next_step.revise_grounds_instruction']
    for (const key of keys) {
      const en = translate('en', key, { name: 'Grounds', n: 2, title: 'Anil Rao v. State of Example' })
      const hi = translate('hi', key, { name: 'Grounds', n: 2, title: 'Anil Rao v. State of Example' })
      expect(en).not.toBe(key)
      expect(hi).not.toBe(key)
      expect(hi).not.toBe(en)
      expect(hi).toMatch(/[\u0900-\u097F]/)
    }
    expect(translate('en', 'next_step.revise_grounds_instruction', { title: 'Anil Rao v. State of Example' }))
      .toBe('Use the marked passage from Anil Rao v. State of Example.')
  })
})
