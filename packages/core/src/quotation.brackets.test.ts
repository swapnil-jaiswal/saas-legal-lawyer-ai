import { describe, expect, it } from 'vitest'
import { compareQuotation } from './quotation'

describe('compareQuotation: what a square bracket may stand for', () => {
  const exact = (quote: string, source: string): boolean => compareQuotation(quote, source).exact

  it('never drops or adds a negation', () => {
    expect(exact('the tenant shall [be] liable', 'the tenant shall not be liable')).toBe(false)
    expect(exact('the tenant shall [not] be liable', 'the tenant shall be liable')).toBe(false)
    expect(exact('[never] liable to pay', 'the tenant is liable to pay')).toBe(false)
    expect(exact('किरायेदार [किराया] देगा', 'किरायेदार किराया नहीं देगा')).toBe(false)
    expect(exact('the tenant shall [cannot] be liable', 'the tenant shall not be liable')).toBe(true)
  })

  it('never stands for a long stretch of the judgment', () => {
    const source = 'the appeal filed by the State against the acquittal of the first accused is dismissed. '
      + 'The connected appeal of the complainant on the question of sentence is allowed.'
    expect(exact('the appeal [is] allowed', source)).toBe(false)
    expect(exact('the appeal [...] allowed', source)).toBe(true)
  })

  it('still finds a later place where the bracket is a short one', () => {
    const source = 'the court was closed for a long vacation and the parties could not appear on any of the dates '
      + 'then fixed; later the court below allowed it'
    expect(exact('the court [there] allowed it', source)).toBe(true)
  })
  it('does not read the "No." of a number as a negation', () => {
    expect(compareQuotation('the duty under [the Act] is absolute', 'the duty under Act No. 45 of 1860 is absolute').exact).toBe(true)
  })
})
