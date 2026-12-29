// A blank in an ordinary sentence is reported even when a signing word stands beside it. Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

const base = ['1. The shop was sealed on 12.03.2030.', '2. The deed was sealed.', '3. The fee was paid.'].join('\n')

describe('blanks in ordinary sentences', () => {
  it.each(['On ____ the board shut the gate.', '6. ____ took the keys.', 'The respondent ____ took the keys.',
    'दिनांक ____ को नोटिस मिला।'])('reports the blank in %s', (line) => {
    const found = checkFinalWordFull(base, `${base}\n${line}`).findings
    expect(found).toContainEqual({ kind: 'blank', words: '____', line })
  })
  it('reports a typed number before a bracketed blank', () => {
    const line = '10. [●]'
    expect(checkFinalWordFull(base, `${base}\n${line}`).findings).toContainEqual({ kind: 'blank', words: '[●]', line })
  })
  it('reports a typed number before a run of X', () => {
    const line = '10. XXXX paid'
    expect(checkFinalWordFull(base, `${base}\n${line}`).findings).toContainEqual({ kind: 'blank', words: 'XXXX', line })
  })
  it.each(['Deponent ______', 'Place: ____ Date: ____', 'Advocate for the Petitioner ________'])(
    'leaves the signing line %s alone', (line) => {
      expect(checkFinalWordFull(base, `${base}\n${line}`).findings).toEqual([])
    })
})