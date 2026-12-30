// What the draft already holds for the questions of the impleadment and stay vacation applications. Invented data only.
import { describe, expect, it } from 'vitest'
import { definitionFor } from './buildDocument'
import type { DocTypeDefinition } from './doctype'
import type { Fact, MatterBodyV1 } from './matter'
import { docAnswerHints } from './doctypeAnswerHints'

const NOW = '2031-04-05T09:00:00.000Z'
const IDS = ['other_party_application', 'interim_order_application'] as const
const def = (id: string): DocTypeDefinition => {
  const found = definitionFor(id)
  if (found === null) throw new Error(`no definition ${id}`)
  return found
}
const fact = (text: string, status: Fact['status'], source: Fact['source'] = 'advocate'): Fact =>
  ({ id: `f-${text.length}`, text, source, status, quote: null, createdAt: NOW })
type HintMatter = Pick<MatterBodyV1, 'facts' | 'impugnedOrder' | 'caseDetails' | 'docAnswers'>
const matter = (over: Partial<HintMatter> = {}): HintMatter => ({ facts: [], impugnedOrder: null, caseDetails: {}, ...over })

describe('docAnswerHints', () => {
  it('names only the questions of the two applications and none for another paper', () => {
    const hints = docAnswerHints(def('interim_order_application'), matter({
      caseDetails: { caseNumber: 'Writ 7 of 2031', counselFor: 'Petitioner' },
      impugnedOrder: { text: 'The sale is stayed.', date: null, authority: '', reference: 'R-1' },
      facts: [fact('The order was passed without hearing the applicant.', 'confirmed')],
    }))
    expect(hints.map((one) => one.key).sort()).toEqual(['interim_order', 'main_case'])
    expect(docAnswerHints(def('misc_application'), matter({ caseDetails: { caseNumber: 'X 1' } }))).toEqual([])
    for (const id of IDS) {
      const known = new Set(def(id).questions.map((q) => q.key))
      for (const one of docAnswerHints(def(id), matter({ caseDetails: { caseNumber: 'A 1', counselFor: 'Respondent' },
        impugnedOrder: { text: 'T', date: null, authority: '', reference: 'R' },
        facts: [fact('The order was made without notice.', 'confirmed')] }))) {
        expect(known.has(one.key), `${id}: ${one.key}`).toBe(true)
      }
    }
  })

  it('holds the case number of the case details for main_case and only offers the order reference', () => {
    const fromDetails = docAnswerHints(def('other_party_application'), matter({ caseDetails: { caseNumber: '  Writ 7 of 2031 ' } }))
    expect(fromDetails.find((one) => one.key === 'main_case'))
      .toEqual({ key: 'main_case', answer: 'Writ 7 of 2031', origin: 'case_details', confidence: 'held' })
    const both = docAnswerHints(def('other_party_application'), matter({ caseDetails: { caseNumber: 'Writ 7 of 2031' },
      impugnedOrder: { text: '', date: null, authority: '', reference: 'Older 2 of 2030' } }))
    expect(both.find((one) => one.key === 'main_case')?.answer).toBe('Writ 7 of 2031')
    const onlyReference = docAnswerHints(def('interim_order_application'), matter({
      impugnedOrder: { text: '', date: null, authority: '', reference: 'Older 2 of 2030' } }))
    expect(onlyReference.find((one) => one.key === 'main_case'))
      .toEqual({ key: 'main_case', answer: 'Older 2 of 2030', origin: 'order', confidence: 'likely' })
    expect(docAnswerHints(def('interim_order_application'), matter()).find((one) => one.key === 'main_case')).toBeUndefined()
  })

  it('holds what the order says from the order text, else from confirmed facts read from the order', () => {
    const fromOrder = docAnswerHints(def('interim_order_application'), matter({
      impugnedOrder: { text: ' The sale is stayed. ', date: null, authority: '', reference: '' } }))
    expect(fromOrder.find((one) => one.key === 'interim_order'))
      .toEqual({ key: 'interim_order', answer: 'The sale is stayed.', origin: 'order', confidence: 'held' })
    const fromFacts = docAnswerHints(def('interim_order_application'), matter({
      facts: [fact('The sale is stayed.', 'confirmed', 'impugned_order'),
        fact('A proposed order fact.', 'proposed', 'impugned_order')] }))
    expect(fromFacts.find((one) => one.key === 'interim_order'))
      .toEqual({ key: 'interim_order', answer: 'The sale is stayed.', origin: 'facts', confidence: 'held' })
    expect(docAnswerHints(def('interim_order_application'), matter({ facts: [fact('A proposed order fact.', 'proposed', 'impugned_order')] }))
      .find((one) => one.key === 'interim_order')).toBeUndefined()
  })

  it('never offers a ground for vacating from a fact, however the fact is worded', () => {
    const ground = (text: string, status: Fact['status'] = 'confirmed') =>
      docAnswerHints(def('interim_order_application'), matter({ facts: [fact(text, status)] }))
        .find((one) => one.key === 'grounds_to_vacate')
    for (const text of [
      'The order was passed without hearing the applicant.',
      'The order was made ex parte.',
      'The order was made without notice to the applicant.',
      'The interim order was passed without hearing the applicant.',
      'There is no material to show that the order was passed without notice to the applicant.',
      'The tenant, in order to avoid payment, left the shop without notice to the landlord.',
      'The tenant left the shop without notice; the order of the High Court stays eviction.',
      'आदेश बिना सुनवाई पारित हुआ।',
      'The order dt. 5 May 2099 was passed without notice to the applicant.',
    ]) {
      expect(ground(text), text).toBeUndefined()
      expect(ground(text, 'proposed'), text).toBeUndefined()
    }
  })

  it('offers the side of the person to be added only from the answer to who makes the application, never from counsel', () => {
    const side = (over: Partial<HintMatter>) => docAnswerHints(def('other_party_application'), matter(over))
      .find((one) => one.key === 'added_as')
    expect(side({ caseDetails: { counselFor: 'Petitioner' } })).toBeUndefined()
    expect(side({ caseDetails: { counselFor: 'Counsel for the Respondents' } })).toBeUndefined()
    expect(side({ caseDetails: { counselFor: 'Opposite party' } })).toBeUndefined()
    expect(side({ docAnswers: { made_by_new_party: true } }))
      .toEqual({ key: 'added_as', answer: 'petitioner', origin: 'answers', confidence: 'likely' })
    expect(side({ docAnswers: { made_by_new_party: false } }))
      .toEqual({ key: 'added_as', answer: 'respondent', origin: 'answers', confidence: 'likely' })
    expect(side({ docAnswers: { 'made_by_new_party': 'yes' } })?.answer).toBe('petitioner')
    // A stored answer to the side itself is the advocate's own and is never replaced by an offer.
    expect(docAnswerHints(def('other_party_application'), matter({ docAnswers: { made_by_new_party: true, added_as: 'respondent' } }))
      .find((one) => one.key === 'added_as')).toBeUndefined()
    // The stay vacation application never asks about a side.
    expect(docAnswerHints(def('interim_order_application'), matter({ caseDetails: { counselFor: 'Petitioner' }, docAnswers: { made_by_new_party: true } }))
      .find((one) => one.key === 'added_as')).toBeUndefined()
  })
})
