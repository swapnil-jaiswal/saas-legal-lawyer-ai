// A row of the list of dates that names a day and a month without a year matches that day in any year. Invented text only.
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

describe('a row of the list of dates without a year', () => {
  it.each(['5th June', '5 June', 'June 5th', '५ जून'])('supports the same day and month in any year: %s', (dateText) => {
    expect(kinds(dateText, 'The order was passed on 5 June 2026.')).toEqual([])
    expect(kinds(dateText, 'The order was passed on 5 June 2049.')).toEqual([])
  })

  it('still reports another day', () => {
    expect(kinds('5th June', 'The order was passed on 6 June 2026.')).toEqual(['date_not_in_chronology'])
  })

  it('matches every day of a list or range before the month', () => {
    for (const dateText of ['3 and 5 June', '3 to 5 June']) {
      expect(kinds(dateText, 'The order was passed on 3 June 2026.'), dateText).toEqual([])
      expect(kinds(dateText, 'The order was passed on 5 June 2026.'), dateText).toEqual([])
    }
    expect(kinds('3 and 5 June', 'The order was passed on 4 June 2026.')).toEqual(['date_not_in_chronology'])
  })

  it('matches every day of a range written with ordinals', () => {
    expect(kinds('5th to 7th June', 'The order was passed on 6 June 2026.')).toEqual([])
  })

  it('matches every day of a month-first list', () => {
    expect(kinds('June 3 and 5', 'The order was passed on 3 June 2026.')).toEqual([])
    expect(kinds('June 3 and 5', 'The order was passed on 5 June 2026.')).toEqual([])
    expect(kinds('June 3 and 5', 'The order was passed on 4 June 2026.')).toEqual(['date_not_in_chronology'])
  })

  it('reads a two-digit year in the row as a year, not as no year', () => {
    expect(kinds('5 June 26', 'The order was passed on 5 June 2030.')).toEqual(['date_not_in_chronology'])
    expect(kinds('5 June 26', 'The order was passed on 5 June 2026.')).toEqual([])
  })

  it('does not match another year when the row names its year', () => {
    expect(kinds('5th June 2024', 'The order was passed on 5 June 2026.')).toEqual(['date_not_in_chronology'])
  })
})
