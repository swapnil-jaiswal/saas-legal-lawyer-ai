// A number word changed beside a figure is shown whatever word stands around it, and a sentence whose numbers
// stay the same in the same order stays silent. Every name, date, amount and sentence here is invented.
import { describe, expect, it } from 'vitest'
import { checkFinalWord } from './finalWord'

describe('a changed number word beside a figure is shown whatever stands around it', () => {
  it.each([
    ['is due', 'is due'],
    ['costs more than the fee', 'costs more than the fee'],
    ['goes towards the rent', 'goes towards the rent'],
    ['falls on 12.03.2030', 'falls on 12.03.2030'],
  ])('reports a changed word before %s', (tail) => {
    const draft = `Rs. 500 and fifty ${tail}`
    const edited = `Rs. 500 and sixty ${tail}`
    expect(checkFinalWord(draft, edited).findings).toEqual([
      { kind: 'amount', change: 'gone', words: 'Rs. 500 and fifty', line: draft, elsewhere: false },
      { kind: 'amount', change: 'added', words: 'Rs. 500 and sixty', line: edited, elsewhere: false },
    ])
  })

  it('reports two changed to three before a word that is also a plural noun', () => {
    const draft = 'Rs. 500 and two costs more than the fee'
    const edited = 'Rs. 500 and three costs more than the fee'
    expect(checkFinalWord(draft, edited).findings).toEqual([
      { kind: 'amount', change: 'gone', words: 'Rs. 500 and two', line: draft, elsewhere: false },
      { kind: 'amount', change: 'added', words: 'Rs. 500 and three', line: edited, elsewhere: false },
    ])
  })
})

describe('a sentence whose numbers stay the same in the same order stays silent', () => {
  it.each([
    ['the same sentence', 'Rs. 500 and fifty goes towards the rent'],
    ['other words around the same numbers', 'The sum of Rs. 500 and fifty goes towards the rent'],
    ['the same number written in words', 'Rs. 500 and sixty falls on 12.03.2030'],
  ])('gives nothing for %s', (_name, line) => {
    expect(checkFinalWord(line, line).findings).toEqual([])
  })

  it('gives nothing when only the words around the numbers change', () => {
    expect(checkFinalWord('Rs. 500 is due', 'The sum of Rs. 500 falls due').findings).toEqual([])
  })
})
