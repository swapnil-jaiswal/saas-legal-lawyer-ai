// A double space inside a value does not hide a swap. Every name, case and figure is invented.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

const text = (...lines: string[]): string => lines.join('\n')

describe('a double space inside a sum', () => {
  it('still names the two sums swapped on the line', () => {
    const draft = text('1. The claim was recorded.', '2. The deed was sealed.', '3. The fee was paid.',
      '1. Rs.  5,00,000 to A and Rs.  2,00,000 to B.')
    const edited = text('1. The claim was recorded.', '2. The deed was sealed.', '3. The fee was paid.',
      '1. Rs.  2,00,000 to A and Rs.  5,00,000 to B.')
    expect(checkFinalWordFull(draft, edited).findings.map((one) => one.kind)).toContain('amount')
  })
})