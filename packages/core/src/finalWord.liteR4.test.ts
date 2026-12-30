// Four faults in the smaller final Word check: a sum word before a common verb, a count word before a plural noun
// that is also a verb, and a moved date hidden beside an unchanged paired line. Every name, date and sentence is
// invented.
import { describe, expect, it } from 'vitest'
import { checkFinalWord } from './finalWord'

const text = (...lines: string[]): string => lines.join('\n')

describe('a sum word before a common verb is read as a sum', () => {
  it.each([
    ['falls due', 'falls due'],
    ['becomes due', 'becomes due'],
    ['remains due', 'remains due'],
    ['seems due', 'seems due'],
    ['appears due', 'appears due'],
    ['costs more', 'costs more'],
    ['stands due', 'stands due'],
  ])('reports a changed sum word before %s', (tail) => {
    const draft = `Rs. 500 and fifty ${tail}`
    const edited = `Rs. 500 and sixty ${tail}`
    expect(checkFinalWord(draft, edited).findings).toEqual([
      { kind: 'amount', change: 'gone', words: 'Rs. 500 and fifty', line: draft, elsewhere: false },
      { kind: 'amount', change: 'added', words: 'Rs. 500 and sixty', line: edited, elsewhere: false },
    ])
  })
})

describe('a changed number word beside a figure is reported whatever word follows it', () => {
  it.each([
    ['uses of the hall', 'uses of the hall'],
    ['runs', 'runs'],
    ['goes at it', 'goes at it'],
  ])('reports a changed number word before %s', (tail) => {
    const draft = `Rs. 500 and two ${tail}`
    const edited = `Rs. 500 and three ${tail}`
    expect(checkFinalWord(draft, edited).findings).toEqual([
      { kind: 'amount', change: 'gone', words: 'Rs. 500 and two', line: draft, elsewhere: false },
      { kind: 'amount', change: 'added', words: 'Rs. 500 and three', line: edited, elsewhere: false },
    ])
  })
})

describe('a date gone from an unpaired draft line beside an unchanged paired line', () => {
  it('reports the gone date', () => {
    const draft = text('1. The bond was signed on 12.03.2030.', '2. The bond was kept on 12.03.2030.')
    const edited = text('1. The bond was kept on 12.03.2030.')
    expect(checkFinalWord(draft, edited).findings).toEqual([
      { kind: 'date', change: 'gone', words: '12.03.2030', line: '1. The bond was signed on 12.03.2030.', elsewhere: true },
    ])
  })
})

describe('a date added on a new line beside a paired line that already held it', () => {
  it('reports the added date', () => {
    const draft = text('1. The bond was signed on 12.03.2030.', '2. The receipt was kept.')
    const edited = text('1. The memo was signed on 12.03.2030.', '2. The bond was signed on 12.03.2030.', '3. The receipt was kept.')
    expect(checkFinalWord(draft, edited).findings).toEqual([
      { kind: 'date', change: 'added', words: '12.03.2030', line: '1. The memo was signed on 12.03.2030.', elsewhere: true },
    ])
  })
})
