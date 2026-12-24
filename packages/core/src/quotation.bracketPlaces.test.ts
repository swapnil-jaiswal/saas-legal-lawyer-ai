import { describe, expect, it } from 'vitest'
import { compareQuotation } from './quotation'

const exact = (quote: string, source: string): boolean => compareQuotation(quote, source).exact

describe('brackets in a quotation: every place of its words is tried', () => {
  it.each([
    ['The accused [A-1] was [then] arrested', 'The accused was seen near the shop and was arrested.'],
    ['The appellant [...] is [therefore] liable', 'The appellant, which is a company with its registered office at one place and a branch at another far away, is liable to pay.'],
    ['[Not] every breach is fatal', 'It is settled that not every breach is fatal.'],
    ['[No] person shall be deprived', 'It says: no person shall be deprived of his life.'],
    ['[Civil Appeal No.] 45 is allowed', 'Civil Appeal No. 45 is allowed.'],
    ['possession of [the suit property] was handed over', 'possession of Plot No. A-12 was handed over'],
    ['that [n]o person may', 'He held that no person may.'],
    ['The rent [underlining not in original] was paid', 'The rent was paid.'],
    ['The rent was paid [translation not official]', 'The rent was paid.'],
    ['the act was [un]lawful', 'the act was unlawful'],
    ['the act [...] was void', 'the act, though not registered, was void'],
    ['he was [found] guilty', 'he was guilty'],
  ])('takes "%s"', (quote, source) => { expect(exact(quote, source)).toBe(true) })

  it.each([
    ['the accused is [found] guilty', 'the accused is not guilty'],
    ['shall [not ...] be liable', 'shall be liable'],
    ['the accused is [clearly...] guilty', 'the accused is not guilty'],
    ['the act was [un]lawful', 'the act was lawful'],
    ['[un]lawful act', 'a lawful act'],
    ['he can[not] go', 'he can go'],
    ['he can[] go', 'he cannot go'],
    ['he does[n\'t] know', 'he does know'],
    ['[no] offence is made out', 'an offence is made out'],
    ['guilty [of no offence, emphasis added]', 'guilty of an offence'],
    ['the court [did not rely on the citation and] convicted him', 'the court relied on the citation and convicted him'],
    ['found [something] wrong', 'found nothing wrong'],
  ])('refuses "%s"', (quote, source) => { expect(exact(quote, source)).toBe(false) })

  it('reads a very long judgment once for each piece', () => {
    const began = Date.now()
    expect(exact('the [...] theft [...] court [x] held', `${'the thing there '.repeat(20000)}theft court did not held`)).toBe(false)
    expect(exact('the [...] alpha [x] beta [may] gamma',
      `${'the court '.repeat(8000)}${'that an appeal against a law '.repeat(10000)}the alpha beta shall not gamma end`)).toBe(false)
    expect(Date.now() - began).toBeLessThan(2000)
  })
})
