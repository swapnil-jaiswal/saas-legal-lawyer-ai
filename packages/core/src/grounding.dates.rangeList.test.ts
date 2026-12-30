// An extracted date row is kept when the quote names its day in a range, a list or another month with the same year.
import { describe, expect, it } from 'vitest'
import { groundExtraction } from './grounding'

const NOW = '2030-02-01T10:00:00Z'
const ids = () => { let n = 0; return () => `id-${++n}` }
const run = (quote: string, dateText: string, event = 'Hearings held') =>
  groundExtraction({ facts: [], questions: [], chronology: [{ dateText, event, quote }] }, `${quote}.`, NOW, ids())

describe('a date row held by a range, a list or a shared year in its quote', () => {
  const kept: [string, string][] = [
    ['hearings were held from 3rd to 7th March 2031', '3 March 2031'],
    ['hearings were held from 3rd to 7th March 2031', '7 March 2031'],
    ['hearings were held on 3rd and 7th March 2031', '3 March 2031'],
    ['hearings were held on 3rd and 7th March 2031', '7 March 2031'],
    ['hearings were held on 3, 5 and 7 March 2031', '3 March 2031'],
    ['hearings were held on 3, 5 and 7 March 2031', '5 March 2031'],
    ['hearings were held on 3, 5 and 7 March 2031', '7 March 2031'],
    ['hearings were held from 3 March to 7 April 2031', '3 March 2031'],
    ['hearings were held from 3 March to 7 April 2031', '7 April 2031'],
    ['hearings were held on March 3 and 5, 2031', '3 March 2031'],
    ['hearings were held on March 3 and 5, 2031', '5 March 2031'],
    ['hearings were held from March 3 to 7, 2031', '3 March 2031'],
    ['hearings were held from March 3 to 7, 2031', '7 March 2031'],
    ['the order was filed on 5 March and allowed on 7 April 2031', '5 March'],
  ]
  it.each(kept)('keeps %s with "%s"', (quote, dateText) => {
    const r = run(quote, dateText)
    expect(r.chronology).toHaveLength(1)
    expect(r.questions).toEqual([])
  })

  it('still asks about a day the quote never names', () => {
    for (const [quote, dateText] of [
      ['hearings were held from 3rd to 7th March 2031', '5 March 2031'],
      ['hearings were held on 3, 5 and 7 March 2031', '4 March 2031'],
      ['hearings were held on March 3 and 5, 2031', '4 March 2031'],
      ['hearings were held from March 3 to 7, 2031', '5 March 2031'],
      ['the order was filed on 5 March and allowed on 7 April 2031', '6 March'],
      ['the order was filed on 5 March and allowed on 7 April 2031', '5 March 2030'],
    ] as [string, string][]) {
      const r = run(quote, dateText)
      expect({ quote, dateText, chronology: r.chronology.length }).toEqual({ quote, dateText, chronology: 0 })
      expect(r.questions).toHaveLength(1)
    }
  })
})
