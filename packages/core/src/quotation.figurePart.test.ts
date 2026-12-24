import { describe, expect, it } from 'vitest'
import { compareQuotation } from './quotation'

describe('a figure is not quoted by a part of it', () => {
  it.each<[string, string, boolean]>([
    ['He paid Rs. 15', 'He paid Rs. 15,000 in cash.', false],
    ['interest at 7', 'The bank charged interest at 7.5 per cent.', false],
    ['5 lakhs was paid', 'A sum of 2.5 lakhs was paid.', false],
    ['under section 13', 'He is liable under section 13(1) of the Act.', false],
    ['under section 13', 'He is liable under section 13-A of the Act.', false],
    ['dated 12.03', 'The deed dated 12.03.2019 stands.', false],
    ['the deed [of sale] dated 12.03', 'The deed dated 12.03.2019 stands.', false],
    ['He paid Rs. 15,000', 'He paid Rs. 15,000, and left.', true],
    ['under section 13', 'He is liable under section 13. It is clear.', true],
    ['under section 13(1)', 'He is liable under section 13(1) of the Act.', true],
    ['in the year 1950', 'It came into force in the year 1950.3 The State denies it.', true],
    ['under Article 21', 'He has a right under Article 21.5 "The State" is wide.', true],
    ['under Article 21', 'He has a right under Article 21.5', true],
    ['He paid Rs. 7', 'He paid Rs. 7.50 The bank agreed.', false],
    ['a loan of 7', 'He took a loan of 7.5 Lakhs from the bank.', false],
    ['a period of 90', 'Within a period of 90-day notice.', true],
  ])('%s in: %s', (quote, source, exact) => {
    expect(compareQuotation(quote, source).exact).toBe(exact)
  })
})
