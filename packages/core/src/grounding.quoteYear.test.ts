// An extracted date row that gives a day and month without a year takes the one year its quote gives, and the written
// date reads whole; the Date box gets the calendar date. A quote that may mean two years fills nothing.
import { describe, expect, it } from 'vitest'
import { extractedDate, groundExtraction } from './grounding'

const NOW = '2030-02-01T10:00:00Z'
const ids = () => { let n = 0; return () => `id-${++n}` }
const run = (quote: string, dateText: string, input = `${quote}.`) =>
  groundExtraction({ facts: [], questions: [], chronology: [{ dateText, event: 'A made-up event', quote }] },
    input, NOW, ids())

describe('an extracted date row takes its year from the same quote', () => {
  it('fills the written date and the Date box from a day and month with one year in the quote', () => {
    const r = run('The order was passed on 3 March 2031', '3 March')
    expect(r.chronology).toHaveLength(1)
    expect(r.chronology[0]).toMatchObject({ dateText: '3 March 2031', date: '2031-03-03' })
  })

  it('leaves the year out when it stands before the day and month, not after them', () => {
    const r = run('In 2031, on 17 June the post was abolished', 'In 2031, on 17 June')
    expect(r.chronology).toHaveLength(1)
    expect(r.chronology[0]).toMatchObject({ dateText: 'In 2031, on 17 June', date: null })
  })

  it('lends the one year a range in the quote gives', () => {
    const r = run('hearings were held from 3rd to 7th March 2031', '3 March')
    expect(r.chronology[0]).toMatchObject({ dateText: '3 March 2031', date: '2031-03-03' })
  })

  it('writes the Hindi date with its month name and digits', () => {
    const r = run('आदेश दिनांक ३ मार्च २०३१ को पारित हुआ', '३ मार्च')
    expect(r.chronology[0]).toMatchObject({ dateText: '३ मार्च २०३१', date: '2031-03-03' })
  })

  it('lends the year of a Hindi quote to a day and month written without one', () => {
    const r = run('वर्ष २०३१ में १७ जून को पद समाप्त किया गया', '१७ जून')
    expect(r.chronology[0]).toMatchObject({ dateText: '१७ जून २०३१', date: '2031-06-17' })
  })

  it('fills nothing when the quote could mean two years', () => {
    const r = run('The order was passed on 3 March 2030 and the appeal on 7 April 2031', '3 March')
    expect(r.chronology).toHaveLength(1)
    expect(r.chronology[0]).toMatchObject({ dateText: '3 March', date: null })
  })

  it('fills nothing when the quote gives no year', () => {
    const r = run('The order was passed in March', '3 March')
    expect(r.chronology[0]).toMatchObject({ dateText: '3 March', date: null })
  })

  it('fills the Date box from a written date that already reads whole, keeping its words', () => {
    const r = run('sealed the shop on 2026-01-09', '9 January 2026')
    expect(r.chronology[0]).toMatchObject({ dateText: '9 January 2026', date: '2026-01-09' })
  })

  it('fills the Date box from a dotted written date, keeping its words', () => {
    const r = run('The order dated 15.01.2030', '15.01.2030')
    expect(r.chronology[0]).toMatchObject({ dateText: '15.01.2030', date: '2030-01-15' })
  })

  it('leaves a date no calendar holds unread', () => {
    const r = run('sealed the shop on 2026-01-09', '31 February 2031')
    expect(r.chronology[0]).toMatchObject({ dateText: '31 February 2031', date: null })
  })

  it('takes no year from another sentence of a Hindi quote, as the danda ends a sentence', () => {
    const r = run('चेक ज़ोरवन कंपनी को १ फरवरी २०३१ को जारी हुआ। नोटिस ३ मार्च को दिया गया।', '३ मार्च',
      'चेक ज़ोरवन कंपनी को १ फरवरी २०३१ को जारी हुआ। नोटिस ३ मार्च को दिया गया।')
    expect(r.chronology[0]).toMatchObject({ dateText: '३ मार्च', date: null })
  })

  it('takes no year that stands with another date in another sentence', () => {
    expect(extractedDate('3 March', 'The cheque was issued on 1 February 2031. The notice was served on 3 March.'))
      .toEqual({ dateText: '3 March', date: null })
  })

  it('takes the year of a full date in another sentence that names the same day and month', () => {
    expect(extractedDate('7 April', 'The appeal was filed on 7 April. The order of 7 April 2031 was passed.'))
      .toEqual({ dateText: '7 April 2031', date: '2031-04-07' })
  })

  it('takes the year of the year marker standing in the same sentence', () => {
    expect(extractedDate('3 March', 'The cheque was issued on 1 February 2031. The notice on 3 March of the year 2031 was served.'))
      .toEqual({ dateText: '3 March 2031', date: '2031-03-03' })
  })
})
