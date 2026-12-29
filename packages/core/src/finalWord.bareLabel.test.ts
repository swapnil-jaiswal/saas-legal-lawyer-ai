// The exporter's bare paragraph label ("2 ") is a paragraph number like any other. Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

describe('the bare paragraph label of the exporter', () => {
  it('knows the paragraphs numbered with a bare label and leaves their cross-references alone', () => {
    const text = ['1. The shop was sealed.', '2. The deed was signed.', '3. The fee was paid.',
      '4 The owner was heard.', '5 The notice was served.', '6 See para 4 and para 5.'].join('\n')
    expect(checkFinalWordFull(text, text).findings.filter((one) => one.kind === 'reference')).toEqual([])
    expect(checkFinalWordFull(text, `${text}\n7 The order was passed.`).findings.filter((one) => one.kind === 'reference')).toEqual([])
  })

  it('reads the bare labels once from the draft, so an added unnumbered line does not break the run', () => {
    const draft = ['1 The authority was heard.', '2 The order was passed.', '3 The fee was paid.'].join('\n')
    const edited = ['1 The authority was heard.', 'The stamp paper is on record.', '2 The order was passed.', '3 The fee was paid.'].join('\n')
    expect(checkFinalWordFull(draft, edited).findings).toEqual([])
  })

  it('does not read a day before a month name as a paragraph label', () => {
    const draft = ['1. The shop was sealed.', '2 The deed was signed.', '3. The fee was paid.', '2 May 2099 was the date.'].join('\n')
    const edited = draft.replace('2 May 2099', '3 May 2099')
    expect(checkFinalWordFull(draft, edited).findings.map((one) => one.kind)).toContain('date')
  })
})
