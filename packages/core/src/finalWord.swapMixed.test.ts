// One changed date on another line does not turn off the swap check for dates. Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

const text = (...lines: string[]): string => lines.join('\n')

describe('a changed date beside a swapped pair of dates', () => {
  it('still names the swapped dates on line 5', () => {
    const draftLine5 = '5. The loan was given on 01.01.2031 and repaid on 02.02.2032.'
    const line5 = '5. The loan was given on 02.02.2032 and repaid on 01.01.2031.'
    const draft = text('1. The record was kept on 12.03.2030.', '2. The notice was issued on 12.03.2030.',
      '3. The deed was sealed.', '4. The fee was paid.', draftLine5)
    const edited = text('1. The record was kept on 12.03.2030.', '2. The notice was issued on 13.03.2030.',
      '3. The deed was sealed.', '4. The fee was paid.', line5)
    const found = checkFinalWordFull(draft, edited).findings
      .filter((one) => one.line === line5 || one.line === draftLine5)
    expect(found).toEqual([
      { kind: 'date', change: 'gone', words: '01.01.2031', line: draftLine5, elsewhere: true },
      { kind: 'date', change: 'added', words: '02.02.2032', line: line5, elsewhere: true },
      { kind: 'date', change: 'gone', words: '02.02.2032', line: draftLine5, elsewhere: true },
      { kind: 'date', change: 'added', words: '01.01.2031', line: line5, elsewhere: true },
    ])
  })
})