// An ellipsis behind a speech verb is silent only when a quotation mark or colon follows the verb. Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

const base = ['1. The shop was sealed on 12.03.2030.', '2. The deed was sealed.', '3. The fee was paid.'].join('\n')

describe('an ellipsis beside a speech verb', () => {
  it('reports a blank after an ordinary stated clause', () => {
    const line = 'The petitioner stated that he left on ... at noon.'
    expect(checkFinalWordFull(base, `${base}\n${line}`).findings).toContainEqual({ kind: 'blank', words: '...', line })
  })
  it.each(['The court said: ... and dismissed it', 'He stated, "... the gate"'])('leaves %s alone', (line) => {
    expect(checkFinalWordFull(base, `${base}\n${line}`).findings).toEqual([])
  })
})
