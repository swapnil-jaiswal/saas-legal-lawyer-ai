// The one line "what to do next" and its one button (gf100): the whole order in one table, state of a draft ->
// line, button and where it leads, read for a writ petition, a cheque notice, an application and a plaint, in
// English and in Hindi. Only invented names and data.
import { describe, expect, it } from 'vitest'
import { nextStep, nextSummary, savedCardLine, type NextDocKind, type NextState } from './nextStep'
import { translate } from './i18n'

interface Paper {
  docKind: NextDocKind
  first: string
  second: string
  remedies: boolean
}

const papers: Paper[] = [
  { docKind: 'petition', first: 'petitioner', second: 'respondent', remedies: true },
  { docKind: 'notice', first: 'complainant', second: 'accused', remedies: false },
  { docKind: 'application', first: 'applicant', second: 'opposite party', remedies: false },
  { docKind: 'plaint', first: 'plaintiff', second: 'defendant', remedies: false },
]

const base = (paper: Paper): NextState => ({
  docKind: paper.docKind,
  petitioners: 2,
  respondents: 2,
  hasTwoSides: true,
  partyFirst: paper.first,
  partySecond: paper.second,
  extraRemedies: paper.remedies,
  orderAndFactsGiven: true,
  factsUnconfirmed: 0,
  datesUnconfirmed: 0,
  stoppingQuestions: 0,
  sections: { total: 3, drafted: 3, nextName: null },
  sectionsToReview: [],
  sectionsAwaiting: [],
  basisParagraphs: [],
  downloadBlockers: 0,
  downloaded: false,
  lastDownloaded: null,
  nextSectionTakesAuthorities: false,
})

interface Row {
  name: string
  patch: Partial<NextState>
  line: (paper: Paper) => string
  button: (paper: Paper) => string | null
  place: string
  stage: string
  focus?: string
  count: number
}

const rows: Row[] = [
  { name: 'first visit, no order or facts', patch: { orderAndFactsGiven: false, petitioners: 0, respondents: 0,
      sections: { total: 3, drafted: 0, nextName: 'Facts' } },
    line: () => 'Start with the order, notice or papers your case is about.',
    button: () => 'Start your first draft', place: 'order', stage: 'brief', count: 1 },
  { name: 'order and facts, no party', patch: { petitioners: 0, respondents: 0 },
    line: () => 'Add both sides first, so that their names are hidden before anything is sent.',
    button: () => 'Add parties', place: 'parties', stage: 'brief', count: 2 },
  { name: 'one side only', patch: { petitioners: 1, respondents: 0 },
    line: () => 'Only one side added. The cause title needs both.',
    button: (paper) => `Add ${paper.second}`, place: 'parties', stage: 'brief', count: 1 },
  { name: 'before the first send', patch: { sections: { total: 3, drafted: 0, nextName: 'Facts' } },
    line: () => 'Check exactly what the AI will receive, including any names still visible.',
    button: () => 'Review before sending', place: 'send', stage: 'draft', count: 1 },
  { name: 'six facts not confirmed', patch: { factsUnconfirmed: 6 },
    line: () => '6 facts are not confirmed and will be left out of the draft.',
    button: () => 'Review the 6 facts', place: 'facts', stage: 'brief', count: 6 },
  { name: 'one fact not confirmed', patch: { factsUnconfirmed: 1 },
    line: () => '1 fact is not confirmed and will be left out of the draft.',
    button: () => 'Review the fact', place: 'facts', stage: 'brief', count: 1 },
  { name: 'questions open', patch: { stoppingQuestions: 2 },
    line: (paper) => paper.remedies
      ? 'You can draft without these. Check delay and other remedies before filing.'
      : 'You can draft without these. Check them before filing.',
    button: () => 'Answer now', place: 'questions', stage: 'brief', count: 2 },
  { name: 'a section drafted, not approved',
    patch: { sections: { total: 3, drafted: 1, nextName: 'Grounds' }, sectionsAwaiting: ['Facts'] },
    line: () => 'Read this section, then approve it or ask for changes.',
    button: () => 'Read and approve', place: 'review', stage: 'draft', focus: 'Facts', count: 1 },
  { name: 'a judgment added, no passage marked, before a section that takes authorities',
    patch: { sections: { total: 3, drafted: 1, nextName: 'Grounds' }, nextSectionTakesAuthorities: true,
      authoritiesListed: 2, authoritiesMarked: 0 },
    line: () => 'Next: mark the passage you rely on in 2 judgments, then draft the Grounds.',
    button: () => 'Open judgment', place: 'authorities', stage: 'draft', count: 2 },
  { name: 'no judgment listed before a section that takes authorities',
    patch: { sections: { total: 3, drafted: 2, nextName: 'Grounds' }, nextSectionTakesAuthorities: true,
      authoritiesListed: 0, authoritiesMarked: 0 },
    line: () => 'Next: add the judgments you rely on, then draft the Grounds.',
    button: () => 'Go to Authorities', place: 'authorities', stage: 'draft', count: 1 },
  { name: 'a judgment added with nothing left to draft goes on to download',
    patch: { authoritiesListed: 1, authoritiesMarked: 0 },
    line: () => 'Next: download the Word file',
    button: () => 'Go to check and download', place: 'download', stage: 'check', count: 1 },
  { name: 'a judgment added before a section that does not take authorities goes to the section',
    patch: { sections: { total: 3, drafted: 1, nextName: 'Grounds' }, nextSectionTakesAuthorities: false,
      authoritiesListed: 2, authoritiesMarked: 0 },
    line: () => 'Next: draft the Grounds',
    button: () => 'Draft the Grounds', place: 'section', stage: 'draft', focus: 'Grounds', count: 2 },
  { name: 'a passage marked, Grounds not drafted',
    patch: { sections: { total: 3, drafted: 1, nextName: 'Grounds' }, authoritiesListed: 1, authoritiesMarked: 1 },
    line: () => 'Marked. It is used only when you next draft or revise a section.',
    button: () => 'Draft Grounds', place: 'section', stage: 'draft', focus: 'Grounds', count: 1 },
  { name: 'a passage marked after the Grounds was drafted',
    patch: { authoritiesListed: 1, authoritiesMarked: 1,
      markedUnused: { title: 'Sample Judgment', authorityId: 'a1' } },
    line: () => 'Marked. It is used only when you next draft or revise a section.',
    button: () => 'Revise Grounds', place: 'revise_grounds', stage: 'draft', focus: 'Grounds', count: 1 },
  { name: 'a passage marked, a paper without Grounds',
    patch: { sections: { total: 3, drafted: 1, nextName: 'Prayer' }, authoritiesListed: 1, authoritiesMarked: 1 },
    line: () => 'Marked. It is used only when you next draft or revise a section.',
    button: () => 'Go to Draft', place: 'section', stage: 'draft', focus: 'Prayer', count: 2 },
  { name: 'a sworn paragraph without a basis', patch: { basisParagraphs: ['6', '8'] },
    line: () => 'Choose how the deponent knows each paragraph: own knowledge, records or legal advice.',
    button: () => 'Choose the basis', place: 'basis', stage: 'draft', count: 2 },
  { name: 'check and download, two sections not approved',
    patch: { sectionsAwaiting: ['Facts', 'Grounds'] },
    line: () => '2 sections are not approved. Read them before you download.',
    button: () => 'Go to section', place: 'review', stage: 'check', count: 2 },
  { name: 'check and download, one section not approved',
    patch: { sectionsAwaiting: ['Facts'] },
    line: () => '1 section is not approved. Read it before you download.',
    button: () => 'Go to section', place: 'review', stage: 'check', count: 1 },
  { name: 'after the download, Word check off', patch: { downloaded: true, lastDownloaded: '5 Dec 1984' },
    line: () => 'In Word, press Ctrl+A, then F9 to update page numbers. Then read it through.',
    button: () => null, place: 'done', stage: 'check', count: 0 },
  { name: 'after the download, Word check on',
    patch: { downloaded: true, lastDownloaded: '5 Dec 1984', wordCheckOn: true },
    line: () => 'In Word, press Ctrl+A, then F9 to update page numbers. Then read it through.',
    button: () => 'Check my final Word file', place: 'word_check', stage: 'check', count: 0 },
]

describe('nextStep: the whole order in one table', () => {
  it.each(rows.map((row) => [row.name, row] as const))('%s', (_name, row) => {
    for (const paper of papers) {
      const step = nextStep({ ...base(paper), ...row.patch })
      expect(translate('en', step.key, step.params), `${paper.docKind} line`).toBe(row.line(paper))
      expect(step.button === null ? null : translate('en', step.button, step.buttonParams ?? {}),
        `${paper.docKind} button`).toBe(row.button(paper))
      expect(step.place).toBe(row.place)
      expect(step.stage).toBe(row.stage)
      if (row.focus !== undefined) expect(step.focus).toBe(row.focus)
      expect(step.count).toBe(row.count)
      // Hindi: the same key fills in Devanagari, never the English words and never the key itself.
      const hi = translate('hi', step.key, step.params)
      expect(hi).not.toBe('')
      expect(hi).not.toBe(step.key)
      expect(hi).not.toBe(row.line(paper))
      expect(hi).toMatch(/[\u0900-\u097F]/)
      if (step.button !== null) {
        const hiButton = translate('hi', step.button, step.buttonParams ?? {})
        expect(hiButton).toMatch(/[\u0900-\u097F]/)
      }
    }
  })

  it('gives the start card the same count, kind and next words for a saved draft', () => {
    const state = { ...base(papers[0] as Paper), factsUnconfirmed: 3 }
    const summary = nextSummary(state)
    expect(summary).toMatchObject({ docKind: 'petition', count: 3, place: 'facts',
      key: 'next_step.facts_many', params: { n: 3 } })
    const saved = savedCardLine('today', '8:31 pm', '')
    expect(translate('en', saved.key, saved.params)).toBe('Saved today, 8:31 pm.')
    expect(translate('en', summary.key, summary.params))
      .toBe('3 facts are not confirmed and will be left out of the draft.')
    expect(translate('hi', saved.key, saved.params)).toMatch(/[\u0900-\u097F]/)
  })

  // rx87: the saved summary holds the section's title in both languages, from the paper's own definition.
  it('saves the section title in both languages, not the key, so the start card can name it in either language', () => {
    const state = { ...base(papers[0] as Paper),
      sections: { total: 3, drafted: 1, nextName: 'Facts', nextKey: 'facts',
        nextTitles: { en: 'Facts', hi: 'तथ्य' } } }
    const summary = nextSummary(state)
    expect(summary).toMatchObject({ key: 'next_step.section', params: { name: 'Facts', nameHi: 'तथ्य' }, focus: 'facts' })
    expect(summary.params.name).not.toBe('facts')
  })

  it('saves the next section title in both languages too when the judgments are asked for before it', () => {
    const state = { ...base(papers[0] as Paper), nextSectionTakesAuthorities: true,
      sections: { total: 3, drafted: 1, nextName: 'Grounds', nextKey: 'grounds',
        nextTitles: { en: 'Grounds', hi: 'आधार' } } }
    const summary = nextSummary(state)
    expect(summary.key).toBe('next_step.authorities_add')
    expect(summary.params).toMatchObject({ name: 'Grounds', nameHi: 'आधार' })
  })

  it('never claims the download on the start card, and carries the stage and focus its line names', () => {
    const ready = nextSummary(base(papers[0] as Paper))
    expect(ready.place).toBe('download')
    expect(ready.key).toBe('next_step.check_before_download')
    expect(ready.stage).toBe('check')
    expect(ready.focus).toBe('download')
    expect(translate('en', ready.key, ready.params)).toBe('Next: check before download')
    expect(translate('hi', ready.key, ready.params)).toMatch(/[\u0900-\u097F]/)
    const facts = nextSummary({ ...base(papers[0] as Paper), factsUnconfirmed: 2 })
    expect(facts).toMatchObject({ stage: 'brief', focus: 'facts' })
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
