// Values swapped between two paragraphs or two table rows. Every name, case and figure is invented.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

const text = (...lines: string[]): string => lines.join('\n')

describe('values swapped between two lines', () => {
  it('names sums swapped between two numbered paragraphs', () => {
    const draft = text('1. The claim was recorded.', '2. The deed was sealed.', '3. The fee was paid.',
      '4. Rs. 5,00,000 was paid to A.', '5. Rs. 2,00,000 was paid to B.')
    const edited = text('1. The claim was recorded.', '2. The deed was sealed.', '3. The fee was paid.',
      '4. Rs. 2,00,000 was paid to A.', '5. Rs. 5,00,000 was paid to B.')
    const found = checkFinalWordFull(draft, edited).findings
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
    const found = checkFinalWordFull(draft, edited).findings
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
    expect(checkFinalWordFull(draft, edited).findings.map((one) => one.kind)).toEqual(['date', 'date', 'date', 'date'])
  })
  it('names amounts swapped between two paragraphs with the same other words', () => {
    const draft = text('4. The fee was Rs. 5,000.', '5. The fee was Rs. 2,000.')
    const edited = text('4. The fee was Rs. 2,000.', '5. The fee was Rs. 5,000.')
    expect(checkFinalWordFull(draft, edited).findings.map((one) => [one.kind, 'change' in one ? one.change : ''])).toEqual([
      ['amount', 'gone'], ['amount', 'added'], ['amount', 'gone'], ['amount', 'added'],
    ])
  })
  it('names dates swapped between two table rows with the same other words', () => {
    const draft = text('A\t12.03.2030', 'A\t15.06.2031')
    const edited = text('A\t15.06.2031', 'A\t12.03.2030')
    expect(checkFinalWordFull(draft, edited).findings.map((one) => [one.kind, 'change' in one ? one.change : ''])).toEqual([
      ['date', 'gone'], ['date', 'added'], ['date', 'gone'], ['date', 'added'],
    ])
  })
  it('names numbers swapped between two paragraphs with the same other words', () => {
    const draft = text('4. The fee was 500 units.', '5. The fee was 900 units.')
    const edited = text('4. The fee was 900 units.', '5. The fee was 500 units.')
    expect(checkFinalWordFull(draft, edited).findings.map((one) => [one.kind, 'change' in one ? one.change : ''])).toEqual([
      ['number', 'gone'], ['number', 'added'], ['number', 'gone'], ['number', 'added'],
    ])
  })
})