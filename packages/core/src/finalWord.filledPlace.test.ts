// A filled-in town is allowed only in fixed signing shapes; ordinary labelled blanks stay reported. Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

const base = ['1. The shop was sealed on 12.03.2030.', '2. The deed was sealed.', '3. The fee was paid.'].join('\n')

describe('filled-in town in fixed signing shapes', () => {
  it.each([
    'Place: Meerpur Date: ____',
    'Place: Lucknow Date: ____',
    'VERIFICATION\nVerified at Meerpur on this ____ day of ____',
    'सत्यापन\nमीरपुर में ____ दिनांक ____ को सत्यापित किया गया',
  ])('leaves %s alone', (line) => {
    expect(checkFinalWordFull(base, `${base}\n${line}`).findings).toEqual([])
  })
})

describe('ordinary lines stay reported', () => {
  it.each([
    'On ____ the board shut the gate.',
    'The respondent ____ took the keys.',
    'दिनांक ____ को नोटिस मिला।',
    'Sum claimed: ____',
    'Rs. ____ only',
    'WRIT PETITION NO. ____ OF 2026',
  ])('reports %s', (line) => {
    expect(checkFinalWordFull(base, `${base}\n${line}`).findings)
      .toContainEqual({ kind: 'blank', words: /_{2,}/.exec(line)![0], line })
  })
})
