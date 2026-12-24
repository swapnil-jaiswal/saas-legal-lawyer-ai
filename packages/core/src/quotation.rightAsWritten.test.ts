// Right quotations as advocates write them stay right, and a finished sentence never hides a condition. Invented text.
import { describe, expect, it } from 'vitest'
import { compareQuotation } from './quotation'

const LAW = 'The tenant is not liable if he pays the rent. The suit fails.'

describe('a quotation as an advocate writes it', () => {
  it.each<[string, string, boolean]>([
    ['The tenant is not liable. ... The suit fails.', LAW, false],
    ['The tenant is not liable. . . . The suit fails.', LAW, false],
    ['The tenant is not liable . . . The suit fails.', LAW, true],
    ['The tenant left. .... The landlord sued.', 'The tenant left. He took the key. The landlord sued.', true],
    ['The tenant left. * * * * * The landlord sued.', 'The tenant left. He took the key. The landlord sued.', true],
    ['the appeal is ***allowed*** with costs', 'the appeal is not to be allowed lightly and ends with costs', false],
    ['He paid Rs. [15,000] in cash', 'He paid Rs. 15000 in cash.', true],
    ['On [12 March 2019] the tenant left', 'On 12.03.2019 the tenant left.', true],
    ['On [12/3/2019] the tenant left', 'On 12.03.2019 the tenant left.', true],
    ['under section [\u0967\u096a] of the Act', 'under section 14 of the Act', true],
    ['under [Section 302 IPC] and not otherwise', 'under Section 302 of the Indian Penal Code, 1860 and not otherwise', true],
    ['aggrieved under Section 14', 'He is aggrieved under Section 14\u2014A person may appeal.', true],
    ['aggrieved under Section 14', 'He is aggrieved under Section 14-A of the Act.', false],
    ['offences under Sections 302', 'offences under Sections 302,307 and 34 of the Code', true],
    ['307 and 34 of the Code', 'offences under Sections 302,307 and 34 of the Code', true],
    ['He paid Rs. 15,', 'He paid Rs. 15,000 in cash.', false],
    ['He paid Rs. [15,000] in cash', 'He paid Rs. 15,000/- in cash.', true],
    ['He paid Rs. [16,000] in cash', 'He paid Rs. 15,000/- in cash.', false],
    ['the lease of [1990-91] ended', 'the lease of 1990-1991 ended', true],
    ['He paid Rs. 15,000', 'He paid Rs. 15,000.00 in cash.', true],
    ['charged u/s 147', 'He is charged u/s 147,148,149 IPC.', true],
    ['148,149 IPC', 'He is charged u/s 147,148,149 IPC.', true],
    ['See pages 45', 'See pages 45,46 of the record.', true],
    ['violative of Article 14', 'It is violative of Article 14,19 and 21.', true],
    ['under Section 13 ... of the Act', 'under Section 13(1)(ia) of the Act', true],
    ['under Section 14', 'under Section 14\u2014A Magistrate may act.', true],
    ['He paid Rs. 15,000', 'He paid Rs. 15,000.5 The bank agreed.', true],
    ['decided in 1987', 'It was decided in 1987,12 and later followed.', true],
    ['under Article 21', 'under Article 21.5 [The] State', true],
    ['5,000 as rent', 'He paid Rs. 15,000 as rent.', false],
    ['000 as rent', 'He paid 15,000 as rent.', false],
    ['with effect from 1.4.2005', 'with effect from 1.4.2005.3 The State denies it.', true],
    ['orders dated 12.5.2010', 'orders dated 12.5.2010,14.6.2011 and 3.7.2012 stand', true],
    ['14.6.2011 and 3.7.2012', 'orders dated 12.5.2010,14.6.2011 and 3.7.2012 stand', true],
    ['a fine of Rs. 5,000', 'a fine of Rs. 5,000.12 The State appealed.', true],
    ['fines of Rs. 500', 'fines of Rs. 500,600 and 700 each', true],
    ['Rs. 5,000', 'fines of Rs. 5,000,10,000 and 20,000 each', true],
    ['10,000 and', 'fines of Rs. 5,000,10,000 and 20,000 each', true],
    ['Rs. 500', 'Rs. 500,1000 and 2000 each', true],
    ['since 2005', 'since 2005.3 Years passed.', true],
    ['under rule 5', 'under rule 5\u2014A, B and C were parties', true],
    ['under section 482', 'under section 482\u2014I was not told', true],
    ['under Section 302', 'under Section 302-I, P, C', true],
    ['the Corruption Bureau', 'the Anti-Corruption Bureau', false],
    ['Corruption Bureau', 'the Anti-Corruption Bureau', true],
    ['resident of India', 'He is a non-resident of India.', false],
    ['charge of the police station', 'He was in-charge of the police station.', true],
  ])('%s in: %s', (quote, source, exact) => {
    expect(compareQuotation(quote, source).exact).toBe(exact)
  })
})
