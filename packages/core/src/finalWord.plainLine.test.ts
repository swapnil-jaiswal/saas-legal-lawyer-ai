// A line that holds only a figure with a full stop is a value, not a paragraph number. Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

const base = ['1. The shop was sealed on 12.03.2030.', '2. The deed was sealed.', '3. The fee was paid.'].join('\n')

describe('a line with only a figure and a full stop', () => {
  it('reads the figure as a value when it changes', () => {
    expect(checkFinalWordFull(`${base}\n65000.`, `${base}\n64000.`).findings).toEqual([
      { kind: 'number', change: 'gone', words: '65000', line: '65000.', elsewhere: false },
      { kind: 'number', change: 'added', words: '64000', line: '64000.', elsewhere: false },
    ])
  })
})
