import { describe, expect, it } from 'vitest'
import { compareQuotation } from './quotation'

describe('spaced dots and stars mark words left out', () => {
  it.each<[string, string, boolean]>([
    ['the tenant . . . on the grounds', 'Here the tenant shall not be evicted except on the grounds stated.', true],
    ['the tenant * * * on the grounds', 'Here the tenant shall not be evicted except on the grounds stated.', true],
    ['the tenant *** on the grounds', 'Here the tenant shall not be evicted except on the grounds stated.', true],
    ['* * * shall not be evicted * * *', 'Here the tenant shall not be evicted except on the grounds stated.', true],
    ['the tenant . . . . on the grounds', 'Here the tenant shall not be evicted except on the grounds stated.', true],
    ['the grounds * * * the tenant', 'Here the tenant shall not be evicted except on the grounds stated.', false],
    ['the tenant * * * on the ground', 'Here the tenant shall not be evicted except on the grounds stated.', false],
    ['the tenant * * on the grounds', 'Here the tenant shall not be evicted except on the grounds stated.', false],
    ['* * *', 'Here the tenant shall not be evicted except on the grounds stated.', false],
  ])('%s in: %s', (quote, source, exact) => {
    expect(compareQuotation(quote, source).exact).toBe(exact)
  })
})
