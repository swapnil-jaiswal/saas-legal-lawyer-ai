// The one line "what to do next": a table of 20 states over petition, application, notice, vakalatnama and old
// drafts, each read in English and in Hindi. Only invented names and data.
import { describe, expect, it } from 'vitest'
import { nextStep, nextSummary, savedCardLine, type NextDocKind, type NextState, type NextStep } from './nextStep'
import { translate } from './i18n'

const base = (docKind: NextDocKind): NextState => ({
  docKind,
  petitioners: 1,
  respondents: 1,
  orderAndFactsGiven: true,
  factsUnconfirmed: 0,
  datesUnconfirmed: 0,
  stoppingQuestions: 0,
  sections: { total: 3, drafted: 3, nextName: null },
  sectionsToReview: [],
  basisParagraphs: [],
  downloadBlockers: 0,
  downloaded: false,
  lastDownloaded: null,
  nextSectionTakesAuthorities: false,
})

interface Row {
  name: string
  docKind: NextDocKind
  patch: Partial<NextState>
  en: string
  place: NextStep['place']
  stage: NextStep['stage']
  count: number
}

const rows: Row[] = [
  { name: 'petition, no petitioner named', docKind: 'petition', patch: { petitioners: 0 },
    en: 'Next: name the petitioner', place: 'parties', stage: 'brief', count: 1 },
  { name: 'petition, no respondent named', docKind: 'petition', patch: { respondents: 0 },
    en: 'Next: name the respondent', place: 'parties', stage: 'brief', count: 1 },
  { name: 'application, order and facts not given', docKind: 'application', patch: { orderAndFactsGiven: false },
    en: 'Next: give the order and the facts', place: 'order', stage: 'brief', count: 1 },
  { name: 'notice, one fact to check', docKind: 'notice', patch: { factsUnconfirmed: 1 },
    en: 'Next: check 1 fact', place: 'facts', stage: 'brief', count: 1 },
  { name: 'petition, three facts to check', docKind: 'petition', patch: { factsUnconfirmed: 3 },
    en: 'Next: check 3 facts', place: 'facts', stage: 'brief', count: 3 },
  { name: 'application, one date to check', docKind: 'application', patch: { datesUnconfirmed: 1 },
    en: 'Next: check 1 date', place: 'dates', stage: 'brief', count: 1 },
  { name: 'notice, three dates to check', docKind: 'notice', patch: { datesUnconfirmed: 3 },
    en: 'Next: check 3 dates', place: 'dates', stage: 'brief', count: 3 },
  { name: 'vakalatnama, earlier fact changed, Grounds to look at again', docKind: 'vakalatnama',
    patch: { sectionsToReview: ['Grounds'] },
    en: 'Next: look again at Grounds', place: 'review', stage: 'draft', count: 1 },
  { name: 'petition, earlier fact changed, two sections to look at again', docKind: 'petition',
    patch: { sectionsToReview: ['Facts', 'Grounds'] },
    en: 'Next: look again at Facts', place: 'review', stage: 'draft', count: 2 },
  { name: 'application, one question stops the paper', docKind: 'application', patch: { stoppingQuestions: 1 },
    en: 'Next: answer 1 question that stops the paper', place: 'questions', stage: 'brief', count: 1 },
  { name: 'notice, two questions stop the paper', docKind: 'notice', patch: { stoppingQuestions: 2 },
    en: 'Next: answer 2 questions that stop the paper', place: 'questions', stage: 'brief', count: 2 },
  { name: 'petition, Grounds not drafted', docKind: 'petition',
    patch: { sections: { total: 3, drafted: 2, nextName: 'Grounds' } },
    en: 'Next: draft the Grounds', place: 'section', stage: 'draft', count: 1 },
  { name: 'vakalatnama, two sections not drafted', docKind: 'vakalatnama',
    patch: { sections: { total: 4, drafted: 2, nextName: 'Prayer' } },
    en: 'Next: draft the Prayer', place: 'section', stage: 'draft', count: 2 },
  { name: 'petition, basis for paragraphs 6 and 8', docKind: 'petition',
    patch: { basisParagraphs: ['6', '8'] },
    en: 'Next: choose the basis for paragraphs 6 and 8', place: 'basis', stage: 'draft', count: 2 },
  { name: 'application, basis for paragraph 6', docKind: 'application',
    patch: { basisParagraphs: ['6'] },
    en: 'Next: choose the basis for paragraph 6', place: 'basis', stage: 'draft', count: 1 },
  { name: 'notice, one thing stops the download', docKind: 'notice', patch: { downloadBlockers: 1 },
    en: 'Next: fix 1 thing that stops the download', place: 'download', stage: 'check', count: 1 },
  { name: 'vakalatnama, three things stop the download', docKind: 'vakalatnama', patch: { downloadBlockers: 3 },
    en: 'Next: fix 3 things that stop the download', place: 'download', stage: 'check', count: 3 },
  { name: 'petition, ready to download', docKind: 'petition', patch: {},
    en: 'Next: download the Word file', place: 'download', stage: 'check', count: 1 },
  { name: 'old petition draft, downloaded on 5 Dec 1984', docKind: 'petition',
    patch: { downloaded: true, lastDownloaded: '5 Dec 1984' },
    en: 'Nothing left to do. Last download 5 Dec 1984', place: 'done', stage: 'check', count: 0 },
  { name: 'old application draft, downloaded, date not known', docKind: 'application',
    patch: { downloaded: true, lastDownloaded: null },
    en: 'Nothing left to do.', place: 'done', stage: 'check', count: 0 },
]

describe('nextStep', () => {
  it('holds a table of exactly 20 states', () => {
    expect(rows).toHaveLength(20)
  })

  it.each(rows.map((row) => [row.name, row] as const))('%s', (_name, row) => {
    const step = nextStep({ ...base(row.docKind), ...row.patch })
    expect(translate('en', step.key, step.params)).toBe(row.en)
    expect(step.place).toBe(row.place)
    expect(step.stage).toBe(row.stage)
    expect(step.count).toBe(row.count)
    // Hindi: the same key fills in Devanagari, never the English words and never the key itself.
    const hi = translate('hi', step.key, step.params)
    expect(hi).not.toBe('')
    expect(hi).not.toBe(step.key)
    expect(hi).not.toBe(row.en)
    expect(hi).toMatch(/[\u0900-\u097F]/)
  })

  it('gives the start card the same count, kind and next words for a saved draft', () => {
    const state = { ...base('petition'), datesUnconfirmed: 3 }
    const summary = nextSummary(state)
    expect(summary).toMatchObject({ docKind: 'petition', count: 3, place: 'dates',
      key: 'next_step.dates_many', params: { n: 3 } })
    const saved = savedCardLine('today', '8:31 pm', '')
    expect(translate('en', saved.key, saved.params)).toBe('Saved today, 8:31 pm.')
    expect(translate('en', summary.key, summary.params)).toBe('Next: check 3 dates')
    expect(translate('hi', saved.key, saved.params)).toMatch(/[\u0900-\u097F]/)
  })

  it('never claims the download on the start card, and carries the stage and focus its line names', () => {
    const ready = nextSummary(base('petition'))
    expect(ready.place).toBe('download')
    expect(ready.key).toBe('next_step.check_before_download')
    expect(ready.stage).toBe('check')
    expect(ready.focus).toBe('download')
    expect(translate('en', ready.key, ready.params)).toBe('Next: check before download')
    expect(translate('hi', ready.key, ready.params)).toMatch(/[\u0900-\u097F]/)
    const dates = nextSummary({ ...base('petition'), datesUnconfirmed: 2 })
    expect(dates).toMatchObject({ stage: 'brief', focus: 'dates' })
  })

  it('says yesterday and an earlier date on the start card in both languages', () => {
    const yesterday = savedCardLine('yesterday', '9:05 am', '5 Dec 1984')
    expect(translate('en', yesterday.key, yesterday.params)).toBe('Saved yesterday, 9:05 am.')
    const earlier = savedCardLine('earlier', '9:05 am', '5 Dec 1984')
    expect(translate('en', earlier.key, earlier.params)).toBe('Saved on 5 Dec 1984, 9:05 am.')
    for (const saved of [yesterday, earlier]) {
      const en = translate('en', saved.key, saved.params)
      const hi = translate('hi', saved.key, saved.params)
      expect(en).toContain('9:05 am')
      expect(hi).not.toBe(en)
      expect(hi).toMatch(/[\u0900-\u097F]/)
    }
  })
})
