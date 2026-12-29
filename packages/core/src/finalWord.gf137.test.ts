// Repairs to the eight faults of the value check: every value of a paragraph is compared with its partner paragraph,
// ranges and words count as sums, closing and court fee lines are narrow, ordinal and dotted-list dates are read.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull, checkFinalWord } from './finalWord'

const kinds = (draft: string, edited: string): string[] =>
  checkFinalWordFull(draft, edited).findings.map((one) => `${one.kind}:${'change' in one ? one.change : ''}:${one.words}`)

const lite = (draft: string, edited: string): string[] =>
  checkFinalWord(draft, edited).findings.map((one) => `${one.kind}:${'change' in one ? one.change : ''}:${one.words}`)

describe('1. values reused line by line are listed on every changed line', () => {
  it('lists each changed date of three lines', () => {
    const draft = '1. Notice dated 12.03.2030.\n2. Reply dated 13.03.2030.\n3. Order dated 14.03.2030.'
    const edited = '1. Notice dated 13.03.2030.\n2. Reply dated 14.03.2030.\n3. Order dated 15.03.2030.'
    expect(kinds(draft, edited)).toEqual([
      'date:gone:12.03.2030', 'date:added:13.03.2030',
      'date:gone:13.03.2030', 'date:added:14.03.2030',
      'date:gone:14.03.2030', 'date:added:15.03.2030',
    ])
  })
  it('lists each changed sum of three lines', () => {
    const draft = '1. Rent Rs. 5,000.\n2. Deposit Rs. 6,000.\n3. Repair Rs. 6,000.'
    const edited = '1. Rent Rs. 6,000.\n2. Deposit Rs. 5,000.\n3. Repair Rs. 7,000.'
    expect(kinds(draft, edited)).toEqual([
      'amount:gone:Rs. 5,000', 'amount:added:Rs. 6,000',
      'amount:gone:Rs. 6,000', 'amount:added:Rs. 5,000',
      'amount:gone:Rs. 6,000', 'amount:added:Rs. 7,000',
    ])
  })
})

describe('2. a second sum in words is a sum', () => {
  it('lists fifty changed to ninety', () => {
    expect(kinds('He paid Rs. 5,00,000 and fifty towards rent', 'He paid Rs. 5,00,000 and ninety towards rent'))
      .toEqual(['amount:gone:Rs. 5,00,000 and fifty', 'amount:added:Rs. 5,00,000 and ninety'])
    expect(lite('He paid Rs. 5,00,000 and fifty towards rent', 'He paid Rs. 5,00,000 and ninety towards rent'))
      .toEqual(['amount:gone:Rs. 5,00,000 and fifty', 'amount:added:Rs. 5,00,000 and ninety'])
  })
  it('lists twenty five changed to thirty five', () => {
    const found = kinds('He paid Rs. 500 and twenty five to her', 'He paid Rs. 500 and thirty five to her')
    expect(found).toHaveLength(2)
    expect(found.every((one) => one.startsWith('amount:'))).toBe(true)
  })
})

describe('3. the end of a to or से range is a sum', () => {
  it('lists the changed end with a word after it', () => {
    expect(kinds('The rent was Rs. 10,000 to 15,000 monthly', 'The rent was Rs. 10,000 to 18,000 monthly'))
      .toEqual(['amount:gone:15,000', 'amount:added:18,000'])
    expect(kinds('रु. 10,000 से 15,000 मासिक', 'रु. 10,000 से 18,000 मासिक'))
      .toEqual(['amount:gone:15,000', 'amount:added:18,000'])
    expect(kinds('The fee was Rs. 5 to 7 lakh', 'The fee was Rs. 5 to 8 lakh'))
      .toEqual(['amount:gone:7 lakh', 'amount:added:8 lakh'])
  })
})

describe('4. only a closing line of Place or Dated and its value is finishing', () => {
  it('lists a date added to a sentence that begins with Place', () => {
    expect(kinds('Place of the sealing was inspected by the officer', 'Place of the sealing was inspected by the officer on 12.03.2030'))
      .toEqual(['date:added:12.03.2030'])
  })
  it('lists a date on a new line that is no closing line', () => {
    expect(kinds('1. The shop was sealed.', '1. The shop was sealed.\nDated 12.03.2030, a notice was served on Harun'))
      .toEqual(['date:added:12.03.2030'])
  })
})

describe('5. only a wholly new court fee line is finishing', () => {
  it('lists a sum in a sentence naming a court fee', () => {
    expect(kinds('1. The shop was sealed.', '1. The shop was sealed.\nThe court fee is paid on a claim of Rs. 9,00,000 against Harun'))
      .toEqual(['amount:added:Rs. 9,00,000'])
  })
})

describe('6. an exchange between heavily reworded lines is listed', () => {
  it('lists the sums that left and came on both lines', () => {
    const draft = '1. The first instalment of Rs. 50,000 was paid on 14.03.2030.\n2. The second instalment of Rs. 60,000 was paid on 15.03.2030.'
    const edited = '1. Towards the earnest sum of Rs. 60,000 was given on 14.03.2030.\n2. Towards the balance sum of Rs. 50,000 was given on 15.03.2030.'
    const found = kinds(draft, edited)
    expect(found.filter((one) => one.startsWith('amount:'))).toHaveLength(4)
  })
})

describe('7. dates with English ordinal words are compared', () => {
  it('lists twelfth changed to thirteenth', () => {
    const found = kinds('The deed was signed on this twelfth day of March 2030', 'The deed was signed on this thirteenth day of March 2030')
    expect(found).toHaveLength(2)
    expect(found.every((one) => one.startsWith('date:gone:') || one.startsWith('date:added:'))).toBe(true)
  })
})

describe('8. a dotted date list is read as dates', () => {
  it('lists the changed day 13 to 14 as a date', () => {
    expect(kinds('The hearing was on 12, 13 and 15.03.2030', 'The hearing was on 12, 14 and 15.03.2030'))
      .toEqual(['date:gone:13', 'date:added:14'])
  })
})
