// The one next-step line carries the hints that used to stand as separate pieces, in one order: what stops
// drafting; a drafted section not yet read and approved; a sworn paragraph without a basis; the next section;
// the check before download. Optional questions are never the main step: they stand as the quiet second choice.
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
    expect(translate('en', step.key, step.params)).toBe('Next: read and approve Facts')
    expect(step.place).toBe('review')
    expect(step.stage).toBe('draft')
    expect(step.focus).toBe('Facts')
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
    expect(translate('en', step.key, step.params)).toBe('Next: choose the basis for paragraphs 4 and 6')
    expect(step.place).toBe('basis')
  })

  it('reading a drafted section comes before a sworn paragraph without a basis', () => {
    const step = nextStep({ ...base, sectionsAwaiting: ['Facts'], basisParagraphs: ['4'] })
    expect(step.place).toBe('review')
    expect(step.focus).toBe('Facts')
  })

  it('optional questions stand as the quiet second choice beside the main step, never as the main step', () => {
    const step = nextStep({ ...base, openQuestions: 2 })
    expect(step.place).toBe('section')
    expect(step.alt).toBe('questions')
    expect(translate('en', 'stagesix_brief.step.questions', {})).toBe('Questions about the case')
    expect(nextStep({ ...base, openQuestions: 0 }).alt).toBeUndefined()
  })

  it('the quiet choice of drafting without judgments wins over optional questions', () => {
    const state: NextState = {
      ...base,
      nextSectionTakesAuthorities: true,
      authoritiesListed: 0,
      authoritiesMarked: 0,
      draftWithoutJudgments: false,
      openQuestions: 2,
    }
    expect(nextStep(state).alt).toBe('draft_without_judgments')
  })
})
