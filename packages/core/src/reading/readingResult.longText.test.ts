// A point too long to keep is cut at a whole word and says so: it never reads as the whole answer. Invented text only.
import { describe, expect, it } from 'vitest'
import { parseReadingOutput } from './readingResult'

describe('a very long answer', () => {
  it('ends at a whole word with a mark that more was there', () => {
    const word = 'किरायेदार '
    const [point] = parseReadingOutput('followup',
      { points: [{ heading: 'answer', text: word.repeat(400), page: 1, quote: 'the tenant denied the claim' }] }) ?? []
    expect(point?.text.length).toBeLessThanOrEqual(2000)
    expect(point?.text.endsWith('किरायेदार …')).toBe(true)
  })
})
