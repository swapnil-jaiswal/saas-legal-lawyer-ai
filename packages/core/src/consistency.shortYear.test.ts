// A row of the list of dates typed with a two-figure year ("1.2.24") names the same day as "1 February 2024" in the
// facts: the facts are not called wrong for it. Invented text only.
import { describe, expect, it } from 'vitest'
import { findContradictions } from './consistency'
import type { MatterBodyV1 } from './matter'
import { emptyMatter } from './matterOps'
import { DEFAULT_TEMPLATE } from './template'

const kinds = (dateText: string, text: string): string[] => findContradictions({
  ...emptyMatter(),
  chronology: [{ id: 'c1', date: null, dateText, event: 'An order.', factIds: [], annexureId: null, status: 'confirmed' }],
  sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null, revisions: [{ rev: 1,
    createdAt: '2030-01-15T12:00:00Z', instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'f1', text, factIds: [], basis: 'records' }] }] } },
} as unknown as MatterBodyV1, DEFAULT_TEMPLATE, () => 'x').map((one) => one.kind)

describe('a two-figure year in the list of dates', () => {
  it.each(['1.2.24', '01/02/24', '१.२.२४', 'Dated 1.2.24'])('supports the written date: %s', (dateText) => {
    expect(kinds(dateText, 'The order was passed on 1 February 2024.')).toEqual([])
  })

  it.each([['5 and 6 June 26', '5 June 2026'], ['5 and 6 June 26', '6 June 2026'],
    ['5 to 7 June 26', '6 June 2026'], ['June 5 and 6 26', '5 June 2026'], ['June 5 and 6 26', '6 June 2026']])(
    'a day list or range beside one month with a two-digit year: %s / %s', (dateText, said) => {
      expect(kinds(dateText, `The order was passed on ${said}.`)).toEqual([])
    })

  it('reads an ordinal range beside a two-digit year', () => {
    expect(kinds('5th to 7th June 26', 'The order was passed on 6 June 2026.')).toEqual([])
  })

  it('reads a comma before the two-digit year as part of the date', () => {
    expect(kinds('5 June, 26', 'The order was passed on 5 June 2030.')).toEqual(['date_not_in_chronology'])
    expect(kinds('5 June, 26', 'The order was passed on 5 June 2026.')).toEqual([])
  })

  it('still reports another day', () => {
    expect(kinds('1.2.24', 'The order was passed on 2 February 2024.')).toEqual(['date_not_in_chronology'])
  })

  it.each([['1.2.24', '1 February 1924'], ['Order in Case No. 5/12/23', '5 December 2023'], ['Rs. 1.5.20 lakh paid', '1 May 2020']])(
    'takes no date from another century or from other figures: %s', (dateText, said) => {
      expect(kinds(dateText, `The order was passed on ${said}.`)).toEqual(['date_not_in_chronology'])
    })
})
