import { describe, expect, it } from 'vitest'
import { compareQuotation } from './quotation'

describe('the printed hyphens are a hyphen', () => {
  it.each<[string, string, boolean]>([
    ['a well-settled rule', 'It is a well\u2010settled rule.', true],
    ['a sub-tenant has no right', 'a sub\u2011tenant has no right', true],
    ['a well settled rule', 'It is a well\u2010settled rule.', false],
  ])('%s in: %s', (quote, source, exact) => {
    expect(compareQuotation(quote, source).exact).toBe(exact)
  })
})
