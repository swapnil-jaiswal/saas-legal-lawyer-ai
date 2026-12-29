// A count standing after an ordinary word is no year of a date: a number after 'to', 'of' or 'by' stays a count, and
// the row keeps its day and month with no year and no calendar date. The examples given in the fault report.
import { describe, expect, it } from 'vitest'
import { groundExtraction } from './grounding'

const NOW = '2030-02-01T10:00:00Z'
const ids = () => { let n = 0; return () => `id-${++n}` }
const run = (quote: string, dateText: string, input = `${quote}.`) =>
  groundExtraction({ facts: [], questions: [], chronology: [{ dateText, event: 'A made-up event', quote }] },
    input, NOW, ids())

describe('a count is never the year of a date', () => {
  it('does not lend a count after "to" to a day and month', () => {
    const r = run('The order was passed on 3 March and the notice went to 2031 applicants', '3 March')
    expect(r.chronology).toHaveLength(1)
    expect(r.chronology[0]).toMatchObject({ dateText: '3 March', date: null })
  })

  it('does not lend a count after "of" to a day and month', () => {
    const r = run('The order was passed on 3 March and a fine of 2031 rupees', '3 March')
    expect(r.chronology[0]).toMatchObject({ dateText: '3 March', date: null })
  })

  it('does not lend a count after "by" to a day and month', () => {
    const r = run('The order was passed on 3 March and it was done by 2031 officers', '3 March')
    expect(r.chronology[0]).toMatchObject({ dateText: '3 March', date: null })
  })

  it('takes the year the quote writes right after the same day and month', () => {
    const r = run('The order was passed on 3 March 2031', '3 March')
    expect(r.chronology[0]).toMatchObject({ dateText: '3 March 2031', date: '2031-03-03' })
  })

  it('takes a year the quote writes after "the year"', () => {
    const r = run('The order was passed on 3 March and the year 2031 was named in it', '3 March')
    expect(r.chronology[0]).toMatchObject({ dateText: '3 March 2031', date: '2031-03-03' })
  })
})
