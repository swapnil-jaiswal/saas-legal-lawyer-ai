// Judgments and marked passages on the one next-step line (gf100): only marked passages are used; a mark is used
// when a section is next drafted or revised. One line and one button.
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
  it('a judgment listed with no passage marked asks for a mark, with its one button', () => {
    const step = nextStep({ ...base, authoritiesListed: 2, authoritiesMarked: 0 })
    expect(translate('en', step.key, step.params))
      .toBe('Only passages you mark are used. Select the words, then press Mark passage.')
    expect(step.place).toBe('authorities')
    expect(translate('en', step.button ?? '', step.buttonParams ?? {})).toBe('Open judgment')
  })

  it('with no judgment listed the next section is simply the next step', () => {
    const step = nextStep(base)
    expect(step.place).toBe('section')
    expect(translate('en', step.key, step.params)).toBe('Next: draft the Grounds')
    expect(step.button).toBe('next_step.btn_draft_section')
  })

  it('a passage marked before Grounds was drafted leads to Draft Grounds', () => {
    const step = nextStep({ ...base, authoritiesListed: 1, authoritiesMarked: 1 })
    expect(translate('en', step.key, step.params))
      .toBe('Marked. It is used only when you next draft or revise a section.')
    expect(step.place).toBe('section')
    expect(translate('en', step.button ?? '', step.buttonParams ?? {})).toBe('Draft Grounds')
  })

  it('a passage marked after Grounds was drafted leads to Revise Grounds', () => {
    const state: NextState = {
      ...base,
      sections: { total: 3, drafted: 3, nextName: null },
      authoritiesListed: 1, authoritiesMarked: 1,
      markedUnused: { title: 'Anil Rao v. State of Example', authorityId: 'a1' },
    }
    const step = nextStep(state)
    expect(translate('en', step.key, step.params))
      .toBe('Marked. It is used only when you next draft or revise a section.')
    expect(step.place).toBe('revise_grounds')
    expect(translate('en', step.button ?? '', step.buttonParams ?? {})).toBe('Revise Grounds')
  })

  it('a paper without Grounds says Marked, with Go to Draft', () => {
    const step = nextStep({ ...base, sections: { total: 3, drafted: 1, nextName: 'Prayer' },
      authoritiesListed: 1, authoritiesMarked: 1 })
    expect(translate('en', step.key, step.params))
      .toBe('Marked. It is used only when you next draft or revise a section.')
    expect(translate('en', step.button ?? '', step.buttonParams ?? {})).toBe('Go to Draft')
  })

  it('in both languages for every key in play', () => {
    const keys = ['next_step.mark_passage', 'next_step.marked_passage', 'next_step.btn_open_judgment',
      'next_step.btn_draft_grounds', 'next_step.btn_revise_grounds', 'next_step.btn_go_to_draft',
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
