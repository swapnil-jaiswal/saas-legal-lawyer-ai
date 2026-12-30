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

describe('a day without a year takes no year from another sentence (joined rule: same sentence only)', () => {
  it('asks about 5 March when the quote states a year only in another sentence', () => {
    const quote = 'On 5 March he applied. On 7 April 2031 it was refused.'
    for (const dateText of ['5 March 2031', '5 March']) {
      const r = run(quote, dateText)
      expect({ dateText, chronology: r.chronology.length, questions: r.questions.length })
        .toEqual({ dateText, chronology: 0, questions: 1 })
    }
  })

  it('keeps the Hindi counterpart', () => {
    const quote = '५ मार्च को उसने आवेदन किया। ७ अप्रैल २०३१ को अस्वीकार किया गया।'
    for (const dateText of ['५ मार्च २०३१', '५ मार्च']) {
      const r = run(quote, dateText)
      expect({ dateText, chronology: r.chronology.length, questions: r.questions.length })
        .toEqual({ dateText, chronology: 1, questions: 0 })
    }
  })

  it('guesses no year for 7 April when the quote states two different years', () => {
    const quote = 'On 5 March 2030 he applied. On 7 April it was refused. On 9 May 2031 he appealed.'
    expect(run(quote, '5 March 2030').chronology).toHaveLength(1)
    expect(run(quote, '9 May 2031').chronology).toHaveLength(1)
    for (const dateText of ['7 April', '7 April 2030', '7 April 2031']) {
      const r = run(quote, dateText)
      expect({ dateText, chronology: r.chronology.length, questions: r.questions.length })
        .toEqual({ dateText, chronology: 0, questions: 1 })
    }
  })

  it('reads both full dates of "15 Sept. 2031 ... 20 October 2031" and lends no year across sentences', () => {
    const quote = 'On 5 March he applied. The order was passed on 15 Sept. 2031 and served on 20 October 2031.'
    for (const dateText of ['15 September 2031', '20 October 2031']) {
      const r = run(quote, dateText)
      expect({ dateText, chronology: r.chronology.length, questions: r.questions.length })
        .toEqual({ dateText, chronology: 1, questions: 0 })
    }
    const r = run(quote, '5 March 2031')
    expect({ dateText: '5 March 2031', chronology: r.chronology.length, questions: r.questions.length })
      .toEqual({ dateText: '5 March 2031', chronology: 0, questions: 1 })
  })

  it('reads no day in "No. 5 March past" or "Sec. 5 March past"', () => {
    for (const head of ['No. 5 March past', 'Sec. 5 March past']) {
      const quote = `${head} was noted. The order was passed on 16 April 2031.`
      expect(run(quote, '16 April 2031').chronology).toHaveLength(1)
      const r = run(quote, '5 March 2031')
      expect({ head, chronology: r.chronology.length, questions: r.questions.length })
        .toEqual({ head, chronology: 0, questions: 1 })
    }
  })
})

it('reads no date in list numbers that end in a short figure', () => {
  const quote = 'Items 1. 2. 30 bags were seized on 16 April 2031'
  expect(run(quote, '16 April 2031').chronology).toHaveLength(1)
  expect(run(quote, '1 February 2030').chronology).toEqual([])
})
