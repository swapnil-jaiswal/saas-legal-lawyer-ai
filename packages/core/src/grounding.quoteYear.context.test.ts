// A number standing alone in a quote is the quote's year only when it can be a year and the quote says it is one:
// an amount or a count written after 'and' is neither, and a year outside 1900-2200 is a slip of the keyboard.
import { describe, expect, it } from 'vitest'
import { groundExtraction } from './grounding'

const NOW = '2030-02-01T10:00:00Z'
const ids = () => { let n = 0; return () => `id-${++n}` }
const run = (quote: string, dateText: string, input = `${quote}.`) =>
  groundExtraction({ facts: [], questions: [], chronology: [{ dateText, event: 'A made-up event', quote }] },
    input, NOW, ids())

describe('a standalone number is the quote year only in a date context', () => {
  it('takes no year from a count after a date without one', () => {
    const r = run('The order dated 5 January was passed and 5000 posts were abolished', '5 January')
    expect(r.chronology).toHaveLength(1)
    expect(r.chronology[0]).toMatchObject({ dateText: '5 January', date: null })
  })

  it('takes no year from a plausible looking count standing outside a date context', () => {
    const r = run('The order dated 5 January was passed and 2031 posts were abolished', '5 January')
    expect(r.chronology[0]).toMatchObject({ dateText: '5 January', date: null })
  })

  it('takes no year from a number outside the plausible years even in a date context', () => {
    const r = run('In 5000 the order dated 5 January was passed', '5 January')
    expect(r.chronology[0]).toMatchObject({ dateText: '5 January', date: null })
  })

  it('does not lend a year that merely stands before the day and month', () => {
    const r = run('In 1999, on 17 June the post was abolished', 'In 1999, on 17 June')
    expect(r.chronology[0]).toMatchObject({ dateText: 'In 1999, on 17 June', date: null })
  })

  it('still lends a plausible year written after a Hindi year word', () => {
    const r = run('सन् २०३१ में १७ जून को पद समाप्त किया गया', '१७ जून')
    expect(r.chronology[0]).toMatchObject({ dateText: '१७ जून २०३१', date: '2031-06-17' })
  })
})
