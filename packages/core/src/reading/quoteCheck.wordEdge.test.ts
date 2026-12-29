import { describe, expect, it } from 'vitest'
import { quoteIsOnPage } from './quoteCheck'

const on = (text: string, quote: string): boolean => quoteIsOnPage(
  { name: 'a.pdf', source: 'pdf', pages: [{ ref: { kind: 'page', n: 1 }, status: 'read', text }] },
  { kind: 'page', n: 1 }, quote)

describe('a quotation does not cut a word or a number of the page', () => {
  it.each([
    ['The defendant is in unlawful possession of the suit house.', 'lawful possession of the suit house'],
    ['प्रतिवादी का मकान पर अवैध कब्जा बना हुआ है।', 'वैध कब्जा बना हुआ है'],
    ['The claim of the plaintiff is inadmissible.', 'claim of the plaintiff is in'],
    ['He paid a sum of Rs. 50,00,000 to the seller.', 'paid a sum of Rs. 50,00'],
    ['He paid a sum of Rs. 2500 to the seller.', 'paid a sum of Rs. 250'],
    ['The notice was served on 112.03.2019 as claimed.', '12.03.2019 as claimed'],
    ['A decree for Rs. 1,25,000 was passed by the court.', '25,000 was passed by the court'],
    ['The interest was fixed at 7.5 per cent a year.', 'the interest was fixed at 7'],
  ])('%s does not hold "%s"', (text, quote) => expect(on(text, quote)).toBe(false))

  it.each([
    ['The tenant is in possession of the house.3 He has not left.', 'possession of the house'],
    ['The tenant is in possession of the house3 and has not left.', 'possession of the house'],
    ['The offence alleged is non-bailable in its nature.', 'bailable in its nature'],
    ['He paid Rs. 5000, and no receipt was given to him.', 'He paid Rs. 5000'],
    ['unlawful entry was made. The lawful entry was denied.', 'lawful entry was'],
  ])('%s holds "%s"', (text, quote) => expect(on(text, quote)).toBe(true))
})
