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
    ['reported in AIR 1973 SC', 'reported in AIR 1973 SC 1461,1465', true],
    ['under Section 13 ... of the Act', 'under Section 13(1)(ia) of the Act', true],
    ['under Section 14', 'under Section 14\u2014A Magistrate may act.', true],
    ['He paid Rs. 15,000', 'He paid Rs. 15,000.5 The bank agreed.', true],
    ['decided in 1987', 'It was decided in 1987,12 and later followed.', true],
    ['under Article 21', 'under Article 21.5 [The] State', true],
    ['5,000 as rent', 'He paid Rs. 15,000 as rent.', false],
    ['000 as rent', 'He paid 15,000 as rent.', false],
    ['charge of the police station', 'He was in-charge of the police station.', true],
  ])('%s in: %s', (quote, source, exact) => {
    expect(compareQuotation(quote, source).exact).toBe(exact)
  })
})
