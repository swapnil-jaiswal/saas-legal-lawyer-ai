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
  it('a judgment listed with no passage marked asks for a mark before the undrafted section, with a way on', () => {
    const step = nextStep({ ...base, authoritiesListed: 2, authoritiesMarked: 0 })
    expect(translate('en', step.key, step.params))
      .toBe('Next: mark the passage you rely on in 2 judgments, then draft the Grounds.')
    expect(step.place).toBe('authorities')
    expect(translate('en', step.button ?? '', step.buttonParams ?? {})).toBe('Open judgment')
    expect(step.alt).toBe('draft_without_judgments')
  })

  it('with no judgment listed the next section is drafted when the advocate chose to go on without them', () => {
    const step = nextStep({ ...base, draftWithoutJudgments: true })
    expect(step.place).toBe('section')
    expect(translate('en', step.key, step.params)).toBe('Next: draft the Grounds')
    expect(step.button).toBe('next_step.btn_draft_section')
  })

  it('with no judgment listed a section that takes authorities asks to add them, with a way on', () => {
    const step = nextStep({ ...base, authoritiesListed: 0, authoritiesMarked: 0, draftWithoutJudgments: false })
    expect(translate('en', step.key, step.params))
      .toBe('Next: add the judgments you rely on, then draft the Grounds.')
    expect(step.place).toBe('authorities')
    expect(translate('en', step.button ?? '', step.buttonParams ?? {})).toBe('Go to Authorities')
    expect(step.alt).toBe('draft_without_judgments')
  })

  it('when no section is left to draft a listed judgment asks nothing and the paper goes on to download', () => {
    const step = nextStep({ ...base, sections: { total: 3, drafted: 3, nextName: null },
      authoritiesListed: 1, authoritiesMarked: 0 })
    expect(step.place).toBe('download')
    expect(step.stage).toBe('check')
    expect(translate('en', step.key, step.params)).toBe('Next: download the Word file')
  })

  it('a next section that does not take authorities asks nothing and is simply the next step', () => {
    const step = nextStep({ ...base, nextSectionTakesAuthorities: false, authoritiesListed: 2, authoritiesMarked: 0 })
    expect(step.place).toBe('section')
    expect(translate('en', step.key, step.params)).toBe('Next: draft the Grounds')
    expect(step.alt).toBeUndefined()
  })

  it('a state that does not say the section cites judgments asks nothing for them', () => {
    const { nextSectionTakesAuthorities: _unused, ...rest } = base
    const step = nextStep({ ...rest, authoritiesListed: 0, authoritiesMarked: 0 })
    expect(step.place).toBe('section')
    expect(translate('en', step.key, step.params)).toBe('Next: draft the Grounds')
    expect(step.alt).toBeUndefined()
  })

  it('the section jump names the section key, never its words', () => {
    const step = nextStep({ ...base, sections: { total: 3, drafted: 2, nextName: 'तथ्य', nextKey: 'facts' },
      authoritiesListed: 0, authoritiesMarked: 0, nextSectionTakesAuthorities: false })
    expect(step.place).toBe('section')
    expect(step.focus).toBe('facts')
    expect(translate('hi', step.key, step.params)).toBe('आगे: तथ्य तैयार करें')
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
      'next_step.revise_grounds_instruction', 'next_step.authorities_add', 'next_step.authorities_mark_one',
      'next_step.authorities_mark_many']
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
