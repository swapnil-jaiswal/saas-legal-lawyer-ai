// A quote is read whole for its full dates: a full stop inside a date, or after a short form, never tears a date
// away from the second date beside it. Invented dates and events only.
import { describe, expect, it } from 'vitest'
import { groundExtraction } from './grounding'

const NOW = '2030-02-01T10:00:00Z'
const ids = () => { let n = 0; return () => `id-${++n}` }
const run = (quote: string, dateText: string) =>
  groundExtraction({ facts: [], questions: [], chronology: [{ dateText, event: 'Order passed', quote }] }, quote, NOW, ids())

const OTHER = '16 April 2031'

// Twelve ways to write one full date, each beside a second full date in the same quote.
const WAYS: [string, string, string][] = [
  ['full month name', '15 March 2031', '2031-03-15'],
  ['ordinal day', '15th March 2031', '2031-03-15'],
  ['short month with a full stop', '15 Mar. 2031', '2031-03-15'],
  ['ordinal with a short month and a full stop', '15th Mar. 2031', '2031-03-15'],
  ['abbreviated September', '15 Sept. 2031', '2031-09-15'],
  ['comma before the year', '15 March, 2031', '2031-03-15'],
  ['month before the day', 'March 15, 2031', '2031-03-15'],
  ['dotted triple', '15.03.2031', '2031-03-15'],
  ['dotted triple with spaces', '15. 03. 2031', '2031-03-15'],
  ['slashed triple', '15/03/2031', '2031-03-15'],
  ['month name between hyphens', '15-March-2031', '2031-03-15'],
  ['year first', '2031-03-15', '2031-03-15'],
]

describe('a date quote is read whole, not cut at a full stop among its dates', () => {
  it.each(WAYS)('keeps a row naming the date written as %s', (_, written, iso) => {
    const quote = `The order was passed on ${written} and served on ${OTHER}`
    const named = written === '15 Sept. 2031' ? '15 September 2031' : '15 March 2031'
    for (const dateText of [named, iso, OTHER]) {
      const r = run(quote, dateText)
      expect({ written, dateText, chronology: r.chronology.length, questions: r.questions.length })
        .toEqual({ written, dateText, chronology: 1, questions: 0 })
    }
  })

  it.each(WAYS)('asks about a row naming neither date written as %s', (_, written) => {
    const quote = `The order was passed on ${written} and served on ${OTHER}`
    const r = run(quote, '17 May 2031')
    expect({ written, chronology: r.chronology.length, questions: r.questions.length })
      .toEqual({ written, chronology: 0, questions: 1 })
  })
})

describe('dates beside a full stop that is no sentence end', () => {
  it('keeps an ISO dateText for "15.03.2031 and 16 March 2031"', () => {
    const quote = '15.03.2031 and 16 March 2031'
    for (const dateText of ['2031-03-15', '2031-03-16']) {
      const r = run(quote, dateText)
      expect({ dateText, chronology: r.chronology.length, questions: r.questions.length })
        .toEqual({ dateText, chronology: 1, questions: 0 })
    }
  })

  it('keeps either date of "The order dated 15.03.2031 was served on the petitioner on 5 April 2031"', () => {
    const quote = 'The order dated 15.03.2031 was served on the petitioner on 5 April 2031'
    for (const dateText of ['2031-03-15', '15 March 2031', '5 April 2031']) {
      const r = run(quote, dateText)
      expect({ dateText, chronology: r.chronology.length, questions: r.questions.length })
        .toEqual({ dateText, chronology: 1, questions: 0 })
    }
    expect(run(quote, '6 April 2031').chronology).toEqual([])
  })

  it('keeps either date of "Order dated 15/03/2031 was served on 05.04.2031"', () => {
    const quote = 'Order dated 15/03/2031 was served on 05.04.2031'
    for (const dateText of ['2031-03-15', '15 March 2031', '5 April 2031', '2031-04-05']) {
      const r = run(quote, dateText)
      expect({ dateText, chronology: r.chronology.length, questions: r.questions.length })
        .toEqual({ dateText, chronology: 1, questions: 0 })
    }
    expect(run(quote, '6 April 2031').chronology).toEqual([])
  })

  it('lends the year to a day list whose month is abbreviated beside a second date', () => {
    const quote = 'hearings were held on 3 and 5 Sept. 2031 and the order followed on 16 April 2031'
    for (const dateText of ['3 September 2031', '5 September 2031', '16 April 2031']) {
      const r = run(quote, dateText)
      expect({ dateText, chronology: r.chronology.length, questions: r.questions.length })
        .toEqual({ dateText, chronology: 1, questions: 0 })
    }
  })

  it('keeps a dotted date written after "dt." beside a second date', () => {
    const quote = 'The order dt. 15.03.2031 was served on the petitioner on 5 April 2031'
    for (const dateText of ['15 March 2031', '5 April 2031']) {
      const r = run(quote, dateText)
      expect({ dateText, chronology: r.chronology.length, questions: r.questions.length })
        .toEqual({ dateText, chronology: 1, questions: 0 })
    }
  })
})

it('reads no date in list numbers that end in a short figure', () => {
  const quote = 'Items 1. 2. 30 bags were seized on 16 April 2031'
  expect(run(quote, '16 April 2031').chronology).toHaveLength(1)
  expect(run(quote, '1 February 2030').chronology).toEqual([])
})
