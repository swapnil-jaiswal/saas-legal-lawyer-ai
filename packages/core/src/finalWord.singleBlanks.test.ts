// More blank forms inside a sentence: a single ellipsis, four spaced dots, three signs and named brackets.
import { describe, expect, it } from 'vitest'
import { checkFinalWord } from './finalWord'

const base = ['1. The shop was sealed on 12.03.2030.', '2. The deed was sealed.', '3. The fee was paid.'].join('\n')

describe('more blanks inside a sentence', () => {
  it.each(['…', '. . . .', 'XXX', '***', '[name]', '[amount]', '[place]', '[insert name]'])(
    'reports %s inside a sentence', (blank) => {
      const line = `5. The order numbered ${blank} was passed.`
      expect(checkFinalWord(base, `${base}\n${line}`).findings).toContainEqual({ kind: 'blank', words: blank, line })
    })
})
