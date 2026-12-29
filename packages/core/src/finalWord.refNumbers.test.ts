// Paragraph references are compared by their numbers, not by the words around them. Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

const text = (...lines: string[]): string => lines.join('\n')

describe('paragraph references compared by number', () => {
  it('leaves a retyped list of paragraph numbers alone', () => {
    const draft = text('1. The shop was sealed.', '2. The deed was signed.', '3. The fee was paid.',
      '4. See para 2 and para 3.', '5. The owner was heard.')
    expect(checkFinalWordFull(draft, draft.replace('See para 2 and para 3.', 'See paras 2 and 3.')).findings).toEqual([])
    const other = text('1. The shop was sealed.', '2. The deed was signed.', '3. The fee was paid.',
      '4. See paras 1 and 2.', '5. The owner was heard.')
    expect(checkFinalWordFull(other, other.replace('See paras 1 and 2.', 'See para 1 and para 2.')).findings).toEqual([])
    expect(checkFinalWordFull(other, other.replace('See paras 1 and 2.', 'See paras 2 and 1.')).findings).toEqual([])
  })
  it('leaves a correct renumbering alone', () => {
    const draft = text('1. The shop was sealed.', '2. The deed was signed.', '3. See para 2.', '4. The fee was paid.')
    const edited = text('1. The shop was sealed.', '2. A new paragraph.', '3. The deed was signed.', '4. See para 3.', '5. The fee was paid.')
    expect(checkFinalWordFull(draft, edited).findings).toEqual([])
  })
  it('leaves a new reference to an existing paragraph alone', () => {
    const draft = text('1. The shop was sealed.', '2. The deed was signed.', '3. The fee was paid.', '4. The owner was heard.')
    const edited = text(draft, '5. See para 4.')
    expect(checkFinalWordFull(draft, edited).findings).toEqual([])
  })
  it('leaves a paragraph of another paper alone', () => {
    const draft = text('1. The shop was sealed.', '2. The deed was signed.', '3. The fee was paid.', '4. The owner was heard.')
    const edited = text(draft, '5. The statement in para 9 of the charge sheet is denied.')
    expect(checkFinalWordFull(draft, edited).findings.filter((one) => one.kind === 'reference')).toEqual([])
  })
})
