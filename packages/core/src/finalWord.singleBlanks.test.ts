// More blank forms inside a sentence: a single ellipsis, four spaced dots, three signs and named brackets.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

const base = ['1. The shop was sealed on 12.03.2030.', '2. The deed was sealed.', '3. The fee was paid.'].join('\n')

describe('more blanks inside a sentence', () => {
  it.each(['…', '. . . .', 'XXX', '***', '[name]', '[amount]', '[place]', '[insert name]'])(
    'reports %s inside a sentence', (blank) => {
      const line = `5. The order numbered ${blank} was passed.`
      expect(checkFinalWordFull(base, `${base}\n${line}`).findings).toContainEqual({ kind: 'blank', words: blank, line })
    })
})

describe('an ellipsis inside a quotation', () => {
  it.each([
    "'the court waited ... for a reply'",
    '‘the court waited ... for a reply’',
    '"the court waited .... for a reply"',
    '"the court waited . . . . . for a reply"',
  ])('leaves %s alone', (line) => {
    expect(checkFinalWordFull(base, `${base}\n${line}`).findings).toEqual([])
  })
  it('leaves an ellipsis alone in a quotation opened on the line before', () => {
    const opened = 'The witness said, "the court waited'
    const line = 'for a reply ... and left."'
    expect(checkFinalWordFull(base, `${base}\n${opened}\n${line}`).findings).toEqual([])
  })
  it('still reports an ellipsis outside a quotation in an ordinary sentence', () => {
    const line = 'The court waited ... for a reply.'
    expect(checkFinalWordFull(base, `${base}\n${line}`).findings).toContainEqual({ kind: 'blank', words: '...', line })
  })
})
