// Repairs to ordinary finishing: a changed value is listed; only a filled draft blank, a date newly written in a
// closing Dated or Place line, and a wholly new court fee line are finishing. Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull, checkFinalWord } from './finalWord'

const kinds = (draft: string, edited: string): string[] =>
  checkFinalWordFull(draft, edited).findings.map((one) => `${one.kind}:${'change' in one ? one.change : ''}:${one.words}`)

const lite = (draft: string, edited: string): string[] =>
  checkFinalWord(draft, edited).findings.map((one) => `${one.kind}:${'change' in one ? one.change : ''}:${one.words}`)

describe('1. a date after dated outside a closing line', () => {
  it('lists a date changed after the word dated in a sentence', () => {
    expect(kinds('The impugned order dated 12.03.2030 is illegal', 'The impugned order dated 13.03.2030 is illegal'))
      .toEqual(['date:gone:12.03.2030', 'date:added:13.03.2030'])
    expect(kinds('The sale deed dated 5 March 2030', 'The sale deed dated 5 March 2031'))
      .toEqual(['date:gone:5 March 2030', 'date:added:5 March 2031'])
  })
  it('skips a date newly written in a closing Dated or Place line absent from the draft', () => {
    expect(kinds('1. The shop was sealed.', '1. The shop was sealed.\nDated: 20.04.2030')).toEqual([])
    expect(kinds('1. The shop was sealed.', '1. The shop was sealed.\nPlace: Meerpur Date: 20.04.2030')).toEqual([])
  })
  it('lists a changed date in a closing Dated line that already had a date', () => {
    expect(kinds('1. The shop was sealed.\nDated: 12.03.2030', '1. The shop was sealed.\nDated: 13.03.2030'))
      .toEqual(['date:gone:12.03.2030', 'date:added:13.03.2030'])
  })
  it('stays silent in the smaller check as well', () => {
    expect(lite('The impugned order dated 12.03.2030 is illegal', 'The impugned order dated 13.03.2030 is illegal')).toHaveLength(2)
  })
})

describe('2. a date on a line that says verified', () => {
  it('lists a changed date on a line containing verified', () => {
    expect(kinds('The bank verified the cheque on 12.03.2030', 'The bank verified the cheque on 13.03.2030'))
      .toEqual(['date:gone:12.03.2030', 'date:added:13.03.2030'])
  })
})

describe('3. a line naming a court fee', () => {
  it('lists a changed sum on an existing court fee line', () => {
    expect(kinds('The court fee of Rs. 5,000 was paid on a claim of Rs. 9,00,000',
      'The court fee of Rs. 5,000 was paid on a claim of Rs. 8,00,000'))
      .toEqual(['amount:gone:Rs. 9,00,000', 'amount:added:Rs. 8,00,000'])
    expect(kinds('The court fee of Rs. 5,000 was paid', 'The court fee of Rs. 6,000 was paid'))
      .toEqual(['amount:gone:Rs. 5,000', 'amount:added:Rs. 6,000'])
  })
  it('stays silent for a wholly new court fee line', () => {
    expect(kinds('1. The shop was sealed.', '1. The shop was sealed.\nCourt fee of Rs. 250 affixed.')).toEqual([])
  })
})

describe('4. a later sum in a list', () => {
  it.each([
    ['Rs. 500 and 700 respectively', 'Rs. 500 and 800 respectively', '700', '800'],
    ['Rs. 10,000 and 15,000 paid in May', 'Rs. 10,000 and 16,000 paid in May', '15,000', '16,000'],
    ['Rs. 500, 700 and 900 paid by him', 'Rs. 500, 700 and 950 paid by him', '900', '950'],
  ])('lists the later sum %s whatever word follows', (draft, edited, gone, added) => {
    expect(kinds(draft, edited)).toEqual([`amount:gone:${gone}`, `amount:added:${added}`])
    expect(lite(draft, edited)).toEqual([`amount:gone:${gone}`, `amount:added:${added}`])
  })
})

describe('5. values exchanged between two paragraphs with words added', () => {
  const draft = '25. The first instalment of Rs. 50,000 was paid on 14.03.2030.\n'
    + '26. The second instalment of Rs. 60,000 was paid on 15.03.2030.'
  const edited = '25. The first instalment of Rs. 60,000 was duly paid on 14.03.2030.\n'
    + '26. The second instalment of Rs. 50,000 was duly paid on 15.03.2030.'
  it('lists the exchange also when a word was added to both lines', () => {
    const found = kinds(draft, edited)
    expect(found).toHaveLength(4)
    expect(found.every((one) => one.startsWith('amount:'))).toBe(true)
    expect(lite(draft, edited)).toHaveLength(4)
  })
})

describe('6. a filled blank of the draft gives no alarm', () => {
  it.each([
    ['He paid Rs. ____ to her', 'He paid Rs. 5,000 to her'],
    ['He paid ____ on ____', 'He paid Rs. 5,000 on 12.03.2030'],
    ['Place: ____ Date: ____', 'Place: Meerpur Date: 12.03.2030'],
  ])('stays silent when the blank in %s is filled', (draft, edited) => {
    expect(kinds(draft, edited)).toEqual([])
    expect(lite(draft, edited)).toEqual([])
  })
})

describe('7. paise after a sum', () => {
  it('lists fifty paise changed to sixty paise', () => {
    expect(kinds('Rs. 500 and fifty paise', 'Rs. 500 and sixty paise'))
      .toEqual(['amount:gone:fifty paise', 'amount:added:sixty paise'])
    expect(lite('Rs. 500 and fifty paise', 'Rs. 500 and sixty paise'))
      .toEqual(['amount:gone:fifty paise', 'amount:added:sixty paise'])
  })
})

describe('8. a blank elsewhere in the draft', () => {
  it('does not hide a changed date on another line', () => {
    const draft = 'Paid on ____.\nPaid on 12.03.2030.'
    const edited = 'Paid on ____.\nPaid on 13.03.2030.'
    expect(kinds(draft, edited).filter((one) => one.startsWith('date:')))
      .toEqual(['date:gone:12.03.2030', 'date:added:13.03.2030'])
    expect(lite(draft, edited)).toEqual(['date:gone:12.03.2030', 'date:added:13.03.2030'])
  })
})
