// One blank finding per line, and a placeholder shown whole. Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWord } from './finalWord'

const base = ['1. The shop was sealed on 12.03.2030.', '2. The deed was sealed.', '3. The fee was paid.'].join('\n')

describe('at most one blank finding per line', () => {
  it('reports one blank for a line with two blanks', () => {
    const line = '5. The order numbered ____ was sealed on ____.'
    expect(checkFinalWord(base, `${base}\n${line}`).findings)
      .toEqual([{ kind: 'blank', words: '____', line }])
  })
})
