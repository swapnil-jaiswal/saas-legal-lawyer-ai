// A double-brace placeholder is shown whole. Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

const base = ['1. The shop was sealed on 12.03.2030.', '2. The deed was sealed.', '3. The fee was paid.'].join('\n')

describe('a placeholder blank', () => {
  it('shows the whole placeholder of {{place}}', () => {
    const line = '5. Signed at {{place}}.'
    expect(checkFinalWordFull(base, `${base}\n${line}`).findings)
      .toContainEqual({ kind: 'blank', words: '{{place}}', line })
  })
})
