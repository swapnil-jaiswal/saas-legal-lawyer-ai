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
    ['No person shall be deprived of [...] liberty', 'No person shall be deprived of his life or personal liberty'],
    ['the tenant [Ram] did not', 'the tenant did not'],
    ['[he] did nothing', 'Ram did nothing'],
    ['वादी [राम] उपस्थित नहीं', 'वादी उपस्थित नहीं था'],
    ['बिना [किसी] सूचना के', 'उसने बिना सूचना के घर छोड़ा'],
    ['न्यायालय [का विचार] है', 'न्यायालय का मत है'],
    ['the court [. . .] held that', 'the court, which had not heard the parties, held that'],
    ['the court [* * *] held that', 'the court, which had not heard the parties, held that'],
    ['the appellant [who ...] is liable', 'the appellant who did not appear is liable'],
    ['the witness [name not disclosed] stated that', 'the witness Ram stated that'],
    ['Section 5 [not reproduced] applies', 'Section 5 applies'],
    ['The rule [no citation given] applies', 'The rule applies'],
    ['the offence is [non-]bailable', 'the offence is non-bailable'],
    ['he is no[t]', 'he is not guilty'],
    ['No[thing] done', 'Nothing done'],
    ['is not[sic] guilty', 'is not guilty'],
    ['whether he had signed the deed or not[.]', 'whether he had signed the deed or not, the suit fails'],
    ['he is not[...] guilty', 'he is not in any way guilty'],
    ['he is [...]not guilty', 'he is clearly not guilty'],
    ['he is not[1] guilty', 'he is not guilty'],
    ['[t]he court did not[, however,] hold', 'the court did not hold'],
    ['ऐसा नहीं[।]', 'ऐसा नहीं, और'],
    ['the names were [not disclosed] to him', 'the names were not disclosed to him'],
    ['the text was [text not supplied] to him', 'the text was not supplied to him'],
    ['the word [not in the original] stood', 'the word stood'],
    ['the [sic: not plaintif] plaintiff', 'the plaintiff'],
    ['here[in]after referred to as', 'hereinafter referred to as'],
    ['the offence is [non-]bailable', 'the offence is non bailable'],
    ['the end [b] now', 'the end, one two three four five six seven eight nine ten eleven twelve now'],
  ])('takes "%s"', (quote, source) => { expect(exact(quote, source)).toBe(true) })

  it.each([
    ['the accused is [found] guilty', 'the accused is not guilty'],
    ['shall [not ...] be liable', 'shall be liable'],
    ['was [not; emphasis added] guilty', 'was guilty'],
    ['the offence is [non-]bailable', 'the offence is bailable'],
    ['[अ]वैध आदेश', 'वैध आदेश'],
    ['the end [b] now', 'the end one two three four five six seven eight nine ten eleven twelve thirteen now'],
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
    expect(exact('a[x]a[y]a', `not ${'a'.repeat(30000)}`)).toBe(true)
    expect(exact(`was [${'and '.repeat(60)}x] zebra`, 'was the zebra')).toBe(true)
    expect(Date.now() - began).toBeLessThan(2000)
  })
})
