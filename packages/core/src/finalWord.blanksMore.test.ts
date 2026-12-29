// Blanks inside a sentence, and the ellipsis and rule that stay silent. Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

const base = ['1. The shop was sealed on 12.03.2030.', '2. The deed was sealed.', '3. The fee was paid.'].join('\n')

describe('more blanks inside a sentence', () => {
  it.each(['__', '----', '...', '[      ]', '(     )', '[date]', '[insert date]', '<date>', 'xxxx', '[*]'])(
    'reports %s inside a sentence', (blank) => {
      const line = blank.startsWith('-')
        ? `5. The sum of ${blank} was paid.`
        : `5. The order numbered ${blank} was passed.`
      expect(checkFinalWordFull(base, `${base}\n${line}`).findings).toContainEqual({ kind: 'blank', words: blank, line })
    })
  it('leaves an ellipsis in a quotation alone', () => {
    const line = '5. He said "the court said ... and dismissed it" to them.'
    expect(checkFinalWordFull(base, `${base}\n${line}`).findings).toEqual([])
  })
  it('leaves a rule line of ten or more signs alone', () => {
    for (const line of ['----------', '------------------------']) {
      expect(checkFinalWordFull(base, `${base}\n${line}`).findings).toEqual([])
    }
  })
})