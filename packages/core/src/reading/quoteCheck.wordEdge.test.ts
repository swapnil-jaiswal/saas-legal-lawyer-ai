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
    ['The order was passed on 12.03.2019 in his absence.', 'order was passed on 12.03'],
    ['He paid Rs. 5.50. The receipt was given to him.', 'He paid Rs. 5'],
    ['He paid Rs. 5.50. The receipt was given to him.', 'He paid Rs. 5.'],
    ['He paid INR 5.50. The receipt was given to him.', 'He paid INR 5'],
    ['The buyer paid ₹ 5.50. The receipt was given to him.', 'The buyer paid ₹ 5'],
    ['He paid Rs 5.50. The receipt was given to him.', 'He paid Rs 5'],
    ['He paid रु. 5.50. The receipt was given to him.', 'He paid रु. 5'],
    ['He paid Rs. 2020.50 to him.', 'He paid Rs. 2020.'],
    ['He paid Rs 2020.50 to him.', 'He paid Rs 2020.'],
    ['He paid ₹2020.50 to him.', 'He paid ₹2020.'],
    ['The buyer paid INR 1999.50 for it.', 'The buyer paid INR 1999.'],
    ['He paid रु. 2021.50 to him.', 'He paid रु. 2021.'],
    ['The amount was 2020.50 and he paid.', 'The amount was 2020.'],
    ['The rate was 2019.75 percent per annum.', 'The rate was 2019.'],
    ['The rate was 5.50 Percent per annum.', 'The rate was 5.'],
    ['The suit land measures 1.25 Acres in area.', 'The suit land measures 1.'],
    ['The amount was 1.25 Lakhs in total.', 'The amount was 1.'],
    ['He paid Rs. 5.50 He was given a receipt.', 'He paid Rs. 5.'],
    ['He paid Rs. 500.30 He signed it.', 'He paid Rs. 500.'],
    ['He paid Rs. 500.3 He signed.', 'He paid Rs. 500.'],
    ['The order under Rule 5.2 applies to him.', 'The order under Rule 5.'],
    ['The rate was 5.50 only in that year.', 'The rate was 5.'],
    ['The rate was 5.50 per annum that year.', 'The rate was 5.'],
    ['The parcel weighed 500.250 grams in all.', 'The parcel weighed 500.'],
    ['The cable measured 12.345 in length.', 'The cable measured 12.'],
    ['Section 125.3 The paragraph follows here.', 'Section 125.'],
    ['The award came to 1000.25 He signed the receipt.', 'The award came to 1000.'],
    ['He paid Rs. 2000.50 to the seller.', 'He paid Rs. 2000.'],
    ['The plot was 1950.25 acres in area.', 'The plot was 1950.'],
    ['The house was built in 1950.25 He recalled it.', 'The house was built in 1950.'],
    ['It was so entered in the ledger at folio 1461.12 The clerk went on.', 'ledger at folio 1461'],
  ])('%s does not hold "%s"', (text, quote) => expect(on(text, quote)).toBe(false))

  it.each([
    ['Charges under Section 302-A were framed against him.', 'Charges under Section 302'],
    ['Charges under Section 302-A were framed against him.', 'A were framed against him'],
    ['Charges under Section 125(1)(a) were framed against him.', 'Charges under Section 125'],
    ['Charges under Section 125(1)(a) were framed against him.', '(1)(a) were framed'],
  ])('%s does not hold "%s"', (text, quote) => expect(on(text, quote)).toBe(false))

  it.each([
    ['Charges under Sections 302A and 307 were framed.', 'Charges under Sections 302'],
    ['The order under Rule 5.2 applies to him.', 'The order under Rule 5'],
    ['The order under Rule 5.2 applies to him.', '2 applies to him'],
    ['He cited Section 125G of the Act.', 'He cited Section 125'],
    ['Charges under Sections 302A and 307 were framed.', 'A and 307 were framed'],
    ['धारा १२५क के अंतर्गत आदेश पारित हुआ।', 'धारा १२५ के अंतर्गत आदेश'],
  ])('%s does not hold "%s"', (text, quote) => expect(on(text, quote)).toBe(false))

  it.each([
    ['He cited Section 125. The next paragraph follows.', 'He cited Section 125.'],
    ['The order under Section 125-A was passed by him.', 'The order under Section 125-A'],
    ['धारा १२५ के अंतर्गत आदेश पारित हुआ।', 'आदेश पारित हुआ।'],
    ['धारा १२५ के अंतर्गत आदेश पारित हुआ।', 'धारा १२५ के अंतर्गत'],
    ['The order under Section 125) was passed by him.', 'The order under Section 125)'],
    ['The order under Section 125, as passed by him.', 'The order under Section 125,'],
  ])('%s holds "%s"', (text, quote) => expect(on(text, quote)).toBe(true))

  it.each([
    ['The tenant is in possession of the house.3 He has not left.', 'possession of the house'],
    ['The tenant is in possession of the house.3 He has not left.', 'possession of the house.'],
    ['The tenant is in possession of the house.3 He has not left.', 'in possession of the house.'],
    ['The notice was served in May 2020.3 He did not reply.', 'served in May 2020.'],
    ['The house was his.3 He has not left.', 'The house was his.'],
    ['The order was passed in 1990(approximately) by the court.', 'passed in 1990'],
    ['The order was passed in 1990(approximately) by the court.', '(approximately) by the court'],
    ['The tenant is in possession of the house3 and has not left.', 'possession of the house'],
    ['The tenant is in possession of the house.3He has not left.', 'He has not left'],
    ['Charges under Section 302-A were framed against him.', 'Section 302-A were framed'],
    ['Charges under Section 125(1)(a) were framed against him.', 'Section 125(1)(a) were framed'],
    ['Charges under Section 125(1)(a) were framed against him.', 'under Section 125(1)(a)'],
    ['The offence alleged is non-bailable in its nature.', 'bailable in its nature'],
    ['He paid Rs. 5000, and no receipt was given to him.', 'He paid Rs. 5000'],
    ['unlawful entry was made. The lawful entry was denied.', 'lawful entry was'],
    ['The notice was served on 5 May 2020.3 He did not reply.', 'served on 5 May 2020'],
    ['The notice was served on 5 May 2020\u00b2 and he did not reply.', 'served on 5 May 2020'],
    ['The notice was served on 5 May 20203 and he did not reply.', 'served on 5 May 2020'],
    ['Charges under Sections 302,307 and 34 were framed.', 'Charges under Sections 302'],
    ['An order under Order 39 Rule 1,2 was sought by him.', 'under Order 39 Rule 1'],
    ['He came in 2019,3 plots were sold in that year.', '3 plots were sold in that year'],
    ['The notice was served in May 2020.3 वादी ने उत्तर नहीं दिया।', 'served in May 2020.'],
    ['The notice was served in May 2020.3 he did not reply.', 'served in May 2020.'],
    ['The notice was served in May 2020.3 He did not reply.', 'served in May 2020.'],
    ['The notice was served in May 2020.3He did not reply.', 'served in May 2020.'],
    ['The notice was served on मई 2020.3 वादी ने उत्तर नहीं दिया।', 'served on मई 2020.'],
    ['The order came in 2020.3He appealed to the court.', 'The order came in 2020.'],
    ['The notice was served on 12.03.2020.3 He did not reply.', 'served on 12.03.2020.'],
  ])('%s holds "%s"', (text, quote) => expect(on(text, quote)).toBe(true))
})

describe('known refusals (accepted: a cut number is worse than a quote checked by hand)', () => {
  it.each([
    ['The suit was decreed for 1000.2 The defendant appealed.', 'The suit was decreed for 1000.'],
    ['The amount was 500.3 He paid it.', 'The amount was 500.'],
    ['वादी को 1000.2 वादी ने अपील की।', 'वादी को 1000.'],
    ['The fine was 250.13 He paid.', 'The fine was 250.'],
    ['The suit was decreed for 1000.25 He appealed.', 'The suit was decreed for 1000.'],
    ['The suit was decreed for 1000.2 वादी ने अपील की।', 'The suit was decreed for 1000.'],
    ['The suit was decreed for 1000.2 the defendant appealed.', 'The suit was decreed for 1000.'],
    ['İzmir The suit was decreed for 1000.2 The defendant appealed.', 'The suit was decreed for 1000.'],
  ])('%s does not hold "%s"', (text, quote) => expect(on(text, quote)).toBe(false))
})
