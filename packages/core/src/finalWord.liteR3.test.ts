// Two faults in the smaller final Word check: a sum word before "is due", and a date moved to a new neighbouring
// line while the old line's date also changed. Every name, date, amount and sentence here is invented.
import { describe, expect, it } from 'vitest'
import { checkFinalWord } from './finalWord'

const text = (...lines: string[]): string => lines.join('\n')

describe('a sum word before "is due" is read as a sum', () => {
  it('reports a changed sum word before is due', () => {
    const draft = 'Rs. 500 and fifty is due'
    const edited = 'Rs. 500 and sixty is due'
    expect(checkFinalWord(draft, edited).findings).toEqual([
      { kind: 'amount', change: 'gone', words: 'Rs. 500 and fifty', line: draft, elsewhere: false },
      { kind: 'amount', change: 'added', words: 'Rs. 500 and sixty', line: edited, elsewhere: false },
    ])
  })
})

describe('a date moved to a new neighbouring line while the old line date changed', () => {
  it('reports the old date as gone', () => {
    const draft = text('1. The bond was signed on 12.03.2030.', '2. The receipt was kept.')
    const edited = text('1. The memo was signed on 12.03.2030.', '2. The bond was signed on 14.03.2030.', '3. The receipt was kept.')
    expect(checkFinalWord(draft, edited).findings).toEqual([
      { kind: 'date', change: 'gone', words: '12.03.2030', line: '1. The bond was signed on 12.03.2030.', elsewhere: true },
      { kind: 'date', change: 'added', words: '14.03.2030', line: '2. The bond was signed on 14.03.2030.', elsewhere: false },
    ])
  })
})
