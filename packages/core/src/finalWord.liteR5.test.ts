// A changed sum word before a common verb whose next word is not one of the predicate words: the sum word is
// written in words beside a figure, and the paired line carries the same verb. Every name, date and sentence is
// invented.
import { describe, expect, it } from 'vitest'
import { checkFinalWord } from './finalWord'

describe('a changed sum word before a common verb and another word is reported', () => {
  it.each([
    ['goes towards the rent', 'goes towards the rent'],
    ['takes effect', 'takes effect'],
    ['makes up the fee', 'makes up the fee'],
    ['gives way', 'gives way'],
  ])('reports a changed sum word before %s', (tail) => {
    const draft = `Rs. 500 and fifty ${tail}`
    const edited = `Rs. 500 and sixty ${tail}`
    expect(checkFinalWord(draft, edited).findings).toEqual([
      { kind: 'amount', change: 'gone', words: 'Rs. 500 and fifty', line: draft, elsewhere: false },
      { kind: 'amount', change: 'added', words: 'Rs. 500 and sixty', line: edited, elsewhere: false },
    ])
  })
})
