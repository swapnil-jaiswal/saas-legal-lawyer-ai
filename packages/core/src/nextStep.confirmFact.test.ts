// The one line before the first send when nothing is drafted and no fact is confirmed yet, for the paper's next
// section that needs a confirmed fact. A fact left out on purpose never counts as waiting. Only invented data.
import { describe, expect, it } from 'vitest'
import { nextStep, type NextState } from './nextStep'
import { translate } from './i18n'

const base = (over: Partial<NextState> = {}): NextState => ({
  docKind: 'petition',
  petitioners: 1,
  respondents: 1,
  hasTwoSides: true,
  partyFirst: 'petitioner',
  partySecond: 'respondent',
  extraRemedies: true,
  orderAndFactsGiven: true,
  factsUnconfirmed: 0,
  datesUnconfirmed: 0,
  stoppingQuestions: 0,
  sections: { total: 3, drafted: 0, nextName: 'Facts', nextKey: 'facts' },
  sectionsToReview: [],
  sectionsAwaiting: [],
  basisParagraphs: [],
  downloadBlockers: 0,
  downloaded: false,
  lastDownloaded: null,
  ...over,
})

const draftedSections = (drafted: 0 | 1): NextState['sections'] => drafted === 0
  ? { total: 3, drafted: 0, nextName: 'Facts', nextKey: 'facts' }
  : { total: 3, drafted: 1, nextName: 'Grounds', nextKey: 'grounds' }

interface Row {
  factsConfirmed: 0 | 1
  factsUnconfirmed: 0 | 2
  nextNeedsFact: true | false | undefined
  drafted: 0 | 1
  key: string
  button: string
  count: number
}

const rows: Row[] = [
  { factsConfirmed: 0, factsUnconfirmed: 0, nextNeedsFact: true, drafted: 0,
    key: 'next_step.confirm_one_fact', button: 'next_step.btn_check_facts', count: 1 },
  { factsConfirmed: 0, factsUnconfirmed: 0, nextNeedsFact: true, drafted: 1,
    key: 'next_step.confirm_one_fact', button: 'next_step.btn_check_facts', count: 1 },
  { factsConfirmed: 0, factsUnconfirmed: 2, nextNeedsFact: true, drafted: 0,
    key: 'next_step.confirm_one_fact', button: 'next_step.btn_check_facts', count: 2 },
  { factsConfirmed: 0, factsUnconfirmed: 2, nextNeedsFact: true, drafted: 1,
    key: 'next_step.confirm_one_fact', button: 'next_step.btn_check_facts', count: 2 },
  { factsConfirmed: 0, factsUnconfirmed: 0, nextNeedsFact: false, drafted: 0,
    key: 'next_step.before_send', button: 'next_step.btn_review_sending', count: 1 },
  { factsConfirmed: 0, factsUnconfirmed: 0, nextNeedsFact: false, drafted: 1,
    key: 'next_step.section', button: 'next_step.btn_draft_section', count: 2 },
  { factsConfirmed: 0, factsUnconfirmed: 2, nextNeedsFact: false, drafted: 0,
    key: 'next_step.before_send', button: 'next_step.btn_review_sending', count: 1 },
  { factsConfirmed: 0, factsUnconfirmed: 2, nextNeedsFact: false, drafted: 1,
    key: 'next_step.facts_many', button: 'next_step.btn_review_facts_many', count: 2 },
  { factsConfirmed: 0, factsUnconfirmed: 0, nextNeedsFact: undefined, drafted: 0,
    key: 'next_step.before_send', button: 'next_step.btn_review_sending', count: 1 },
  { factsConfirmed: 0, factsUnconfirmed: 0, nextNeedsFact: undefined, drafted: 1,
    key: 'next_step.section', button: 'next_step.btn_draft_section', count: 2 },
  { factsConfirmed: 0, factsUnconfirmed: 2, nextNeedsFact: undefined, drafted: 0,
    key: 'next_step.before_send', button: 'next_step.btn_review_sending', count: 1 },
  { factsConfirmed: 0, factsUnconfirmed: 2, nextNeedsFact: undefined, drafted: 1,
    key: 'next_step.facts_many', button: 'next_step.btn_review_facts_many', count: 2 },
  { factsConfirmed: 1, factsUnconfirmed: 0, nextNeedsFact: true, drafted: 0,
    key: 'next_step.before_send', button: 'next_step.btn_review_sending', count: 1 },
  { factsConfirmed: 1, factsUnconfirmed: 0, nextNeedsFact: true, drafted: 1,
    key: 'next_step.section', button: 'next_step.btn_draft_section', count: 2 },
  { factsConfirmed: 1, factsUnconfirmed: 2, nextNeedsFact: true, drafted: 0,
    key: 'next_step.before_send', button: 'next_step.btn_review_sending', count: 1 },
  { factsConfirmed: 1, factsUnconfirmed: 2, nextNeedsFact: true, drafted: 1,
    key: 'next_step.facts_many', button: 'next_step.btn_review_facts_many', count: 2 },
  { factsConfirmed: 1, factsUnconfirmed: 0, nextNeedsFact: false, drafted: 0,
    key: 'next_step.before_send', button: 'next_step.btn_review_sending', count: 1 },
  { factsConfirmed: 1, factsUnconfirmed: 0, nextNeedsFact: false, drafted: 1,
    key: 'next_step.section', button: 'next_step.btn_draft_section', count: 2 },
  { factsConfirmed: 1, factsUnconfirmed: 2, nextNeedsFact: false, drafted: 0,
    key: 'next_step.before_send', button: 'next_step.btn_review_sending', count: 1 },
  { factsConfirmed: 1, factsUnconfirmed: 2, nextNeedsFact: false, drafted: 1,
    key: 'next_step.facts_many', button: 'next_step.btn_review_facts_many', count: 2 },
  { factsConfirmed: 1, factsUnconfirmed: 0, nextNeedsFact: undefined, drafted: 0,
    key: 'next_step.before_send', button: 'next_step.btn_review_sending', count: 1 },
  { factsConfirmed: 1, factsUnconfirmed: 0, nextNeedsFact: undefined, drafted: 1,
    key: 'next_step.section', button: 'next_step.btn_draft_section', count: 2 },
  { factsConfirmed: 1, factsUnconfirmed: 2, nextNeedsFact: undefined, drafted: 0,
    key: 'next_step.before_send', button: 'next_step.btn_review_sending', count: 1 },
  { factsConfirmed: 1, factsUnconfirmed: 2, nextNeedsFact: undefined, drafted: 1,
    key: 'next_step.facts_many', button: 'next_step.btn_review_facts_many', count: 2 },
]

describe('nextStep: confirm at least one fact before the first send', () => {
  it.each(rows)('confirmed=$factsConfirmed unconfirmed=$factsUnconfirmed needsFact=$nextNeedsFact drafted=$drafted',
    (row) => {
      const step = nextStep(base({
        factsConfirmed: row.factsConfirmed,
        factsUnconfirmed: row.factsUnconfirmed,
        nextNeedsFact: row.nextNeedsFact,
        sections: draftedSections(row.drafted),
      }))
      expect(step.key).toBe(row.key)
      expect(step.button).toBe(row.button)
      expect(step.count).toBe(row.count)
      if (row.key === 'next_step.confirm_one_fact') {
        expect(step.place).toBe('facts')
        expect(step.stage).toBe('brief')
        expect(step.focus).toBe('facts')
        expect(step.params).toEqual({})
      }
    })

  it('old callers with both new fields undefined get today\'s answer', () => {
    const step = nextStep(base({ factsUnconfirmed: 2 }))
    expect(step.key).toBe('next_step.before_send')
    expect(step.button).toBe('next_step.btn_review_sending')
    const later = nextStep(base({ factsUnconfirmed: 2, sections: draftedSections(1) }))
    expect(later.key).toBe('next_step.facts_many')
    expect(later.button).toBe('next_step.btn_review_facts_many')
  })

  it('earlier rules stay first even when the new fields are set', () => {
    const firstVisit = nextStep(base({ orderAndFactsGiven: false, factsConfirmed: 0, nextNeedsFact: true }))
    expect(firstVisit.key).toBe('next_step.first_visit')
    const parties = nextStep(base({ petitioners: 0, respondents: 0, factsConfirmed: 0, nextNeedsFact: true }))
    expect(parties.key).toBe('next_step.both_sides')
    const typed = nextStep(base({ typedAwaitingSend: true, factsConfirmed: 0, nextNeedsFact: true }))
    expect(typed.key).toBe('next_step.before_send')
    expect(typed.button).toBe('polish_entry.check_sent')
  })

  it('names the English line and button exactly', () => {
    expect(translate('en', 'next_step.confirm_one_fact'))
      .toBe('Confirm at least one fact in the "Check facts and dates" step.')
    expect(translate('en', 'next_step.btn_check_facts')).toBe('Check facts and dates')
  })

  it('names the Hindi line and button in Devanagari, with the Brief step\'s own words', () => {
    const line = translate('hi', 'next_step.confirm_one_fact')
    const button = translate('hi', 'next_step.btn_check_facts')
    const stepWords = translate('hi', 'polish_entry.step.facts')
    expect(stepWords).toBe('तथ्य और तारीखें जाँचें')
    expect(line).toBe(`कम से कम एक तथ्य की पुष्टि "${stepWords}" चरण में करें।`)
    expect(button).toBe(stepWords)
    for (const words of [line, button]) {
      expect(words).toMatch(/[\u0900-\u097F]/)
      expect(words.replace(/AI/g, '')).not.toMatch(/[A-Za-z]/)
    }
  })
})
