// The exporter's bare paragraph label ("2 ") is a paragraph number like any other. Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWord } from './finalWord'

describe('the bare paragraph label of the exporter', () => {
  it('knows the paragraphs numbered with a bare label and leaves their cross-references alone', () => {
    const text = ['1. The shop was sealed.', '2. The deed was signed.', '3. The fee was paid.',
      '4 The owner was heard.', '5 The notice was served.', '6 See para 4 and para 5.'].join('\n')
    expect(checkFinalWord(text, text).findings.filter((one) => one.kind === 'reference')).toEqual([])
    expect(checkFinalWord(text, `${text}\n7 The order was passed.`).findings.filter((one) => one.kind === 'reference')).toEqual([])
  })
})
