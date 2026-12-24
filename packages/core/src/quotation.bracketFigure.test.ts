import { describe, expect, it } from 'vitest'
import { compareQuotation } from './quotation'

describe('a figure in a bracket does not stand for another figure', () => {
  it.each<[string, string, boolean]>([
    ['stated in section [41] of the Act', 'stated in section 14 of the Act', false],
    ['section 1[5] of the Act', 'section 14 of the Act', false],
    ['a claim of Rs. [51,000] made', 'a claim of Rs. 15,000 made', false],
    ['the deed of 12 March [2018] was void', 'the deed of 12 March 2019 was void', false],
    ['[14] The court held so', 'In 2019, the court held so. On page 15 The court held so', true],
    ['the Act [1] was passed', 'the Act 1955 was passed', true],
    ['stated in section [14] of the Act', 'stated in section 14 of the Act', true],
    ['a claim of Rs. 1[5],000 made', 'a claim of Rs. 15,000 made', true],
    ['[12] March 2019 is the date', '12 March 2019 is the date', true],
    ['[Accused No. 2] fled the spot', 'He fled the spot', true],
    ['the deed of 12 March [2019] was void', 'the deed of 12 March was void', true],
    ['paid [...] on [2] May', 'paid Rs. 40 to him on 2 May', true],
  ])('%s in: %s', (quote, source, exact) => {
    expect(compareQuotation(quote, source).exact).toBe(exact)
  })
})
