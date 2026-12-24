import { describe, expect, it } from 'vitest'
import { compareQuotation } from './quotation'

describe('half of a hyphenated negative is not the quoted word', () => {
  it.each<[string, string, boolean]>([
    ['lawful termination of service', 'It was a non-lawful termination of service.', false],
    ['social conduct', 'This is anti-social conduct.', false],
    ['lawful [act] of the officer', 'an un-lawful act of the officer', false],
    ['क़ानूनी काम', 'यह ग़ैर काम नहीं, गैर-क़ानूनी काम है', false],
    ['non-lawful termination', 'It was a non-lawful termination.', true],
    ['settled law', 'It is well-settled law.', true],
    ['lawful termination', 'It is a lawful termination.', true],
  ])('%s in: %s', (quote, source, exact) => {
    expect(compareQuotation(quote, source).exact).toBe(exact)
  })
})
