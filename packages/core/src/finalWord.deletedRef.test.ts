// A reference to a paragraph that was deleted is still reported. Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

const paragraphs = [
  'The shop was sealed.',
  'The deed was signed.',
  'The fee was paid.',
  'The owner was heard.',
  'The clerk kept the file.',
  'As stated in para 9, the fee was paid.',
  'The gate was shut.',
  'The keys were kept.',
  'The board met at noon.',
]
const numbered = (list: string[]): string => list.map((line, at) => `${at + 1}. ${line}`).join('\n')

describe('a reference to a deleted paragraph', () => {
  it('reports para 9 when the last paragraph is deleted', () => {
    const draft = numbered(paragraphs)
    const edited = numbered(paragraphs.slice(0, 8))
    expect(checkFinalWordFull(draft, edited).findings).toEqual([
      { kind: 'reference', words: 'para 9', line: '6. As stated in para 9, the fee was paid.' },
    ])
  })
})