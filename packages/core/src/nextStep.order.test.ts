// The one next-step line and its one button (gf100) in their order: facts not confirmed; questions open; a drafted
// section not yet read and approved; a sworn paragraph without a basis; the next section. One button only.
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
  sectionsAwaiting: [],
  basisParagraphs: [],
  downloadBlockers: 0,
  downloaded: false,
  lastDownloaded: null,
  nextSectionTakesAuthorities: false,
  openQuestions: 0,
}

describe('nextStep order', () => {
  it('a drafted section not yet read and approved comes before the next section', () => {
    const step = nextStep({ ...base, sectionsAwaiting: ['Facts'] })
    expect(translate('en', step.key, step.params)).toBe('Read this section, then approve it or ask for changes.')
    expect(step.place).toBe('review')
    expect(step.stage).toBe('draft')
    expect(step.focus).toBe('Facts')
    expect(step.button).toBe('next_step.btn_read_approve')
    const hi = translate('hi', step.key, step.params)
    expect(hi).toMatch(/[\u0900-\u097F]/)
    expect(hi).not.toBe(translate('en', step.key, step.params))
  })

  it('what stops drafting comes before reading a drafted section', () => {
    const step = nextStep({ ...base, stoppingQuestions: 1, sectionsAwaiting: ['Facts'] })
    expect(step.place).toBe('questions')
    const facts = nextStep({ ...base, factsUnconfirmed: 1, sectionsAwaiting: ['Facts'] })
    expect(facts.place).toBe('facts')
  })

  it('a sworn paragraph without a basis comes before the next section', () => {
    const step = nextStep({ ...base, basisParagraphs: ['4', '6'] })
    expect(translate('en', step.key, step.params))
      .toBe('Choose how the deponent knows each paragraph: own knowledge, records or legal advice.')
    expect(step.place).toBe('basis')
    expect(step.button).toBe('next_step.btn_choose_basis')
  })

  it('reading a drafted section comes before a sworn paragraph without a basis', () => {
    const step = nextStep({ ...base, sectionsAwaiting: ['Facts'], basisParagraphs: ['4'] })
    expect(step.place).toBe('review')
    expect(step.focus).toBe('Facts')
  })

  it('open optional questions are the main step, with one button, when nothing else is to do first', () => {
    const step = nextStep({ ...base, openQuestions: 2 })
    expect(step.place).toBe('questions')
    expect(translate('en', step.key, step.params))
      .toBe('You can draft without these. Check delay and other remedies before filing.')
    expect(step.button).toBe('next_step.btn_answer_now')
    const next = nextStep({ ...base, openQuestions: 0 })
    expect(next.place).toBe('section')
    expect(next.button).toBe('next_step.btn_draft_section')
  })

  it('one button only: no second quiet choice beside it', () => {
    const state: NextState = {
      ...base,
      nextSectionTakesAuthorities: true,
      authoritiesListed: 0,
      authoritiesMarked: 0,
      draftWithoutJudgments: false,
      openQuestions: 2,
    }
    const step = nextStep(state)
    expect(step.button).toBe('next_step.btn_answer_now')
    expect(step).not.toHaveProperty('alt')
  })
})
