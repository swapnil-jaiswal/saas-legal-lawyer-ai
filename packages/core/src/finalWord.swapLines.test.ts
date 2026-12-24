// Values swapped between two paragraphs or two table rows. Every name, case and figure is invented.
import { describe, expect, it } from 'vitest'
import { checkFinalWord } from './finalWord'

const text = (...lines: string[]): string => lines.join('\n')

describe('values swapped between two lines', () => {
  it('names sums swapped between two numbered paragraphs', () => {
    const draft = text('1. The claim was recorded.', '2. The deed was sealed.', '3. The fee was paid.',
      '4. Rs. 5,00,000 was paid to A.', '5. Rs. 2,00,000 was paid to B.')
    const edited = text('1. The claim was recorded.', '2. The deed was sealed.', '3. The fee was paid.',
      '4. Rs. 2,00,000 was paid to A.', '5. Rs. 5,00,000 was paid to B.')
    const found = checkFinalWord(draft, edited).findings
    expect(found.map((one) => [one.kind, 'change' in one ? one.change : '', one.words])).toEqual([
      ['amount', 'gone', 'Rs. 5,00,000'],
      ['amount', 'added', 'Rs. 2,00,000'],
      ['amount', 'gone', 'Rs. 2,00,000'],
      ['amount', 'added', 'Rs. 5,00,000'],
    ])
  })
  it('names dates swapped between two table rows', () => {
    const draft = text('1. The record was kept.', '2. The deed was sealed.', '3. The fee was paid.',
      'Row\tName\tDate', 'A\tFirst\t12.03.2030', 'B\tSecond\t15.06.2031')
    const edited = text('1. The record was kept.', '2. The deed was sealed.', '3. The fee was paid.',
      'Row\tName\tDate', 'A\tFirst\t15.06.2031', 'B\tSecond\t12.03.2030')
    const found = checkFinalWord(draft, edited).findings
    expect(found.map((one) => [one.kind, 'change' in one ? one.change : '', one.words])).toEqual([
      ['date', 'gone', '12.03.2030'],
      ['date', 'added', '15.06.2031'],
      ['date', 'gone', '15.06.2031'],
      ['date', 'added', '12.03.2030'],
    ])
  })
  it('names dates swapped between two pipe table rows', () => {
    const draft = text('1. The record was kept.', '2. The deed was sealed.', '3. The fee was paid.',
      '| A | 12.03.2030 |', '| B | 15.06.2031 |')
    const edited = text('1. The record was kept.', '2. The deed was sealed.', '3. The fee was paid.',
      '| A | 15.06.2031 |', '| B | 12.03.2030 |')
    expect(checkFinalWord(draft, edited).findings.map((one) => one.kind)).toEqual(['date', 'date', 'date', 'date'])
  })
})
