// A changed sub-paragraph letter of this paper's own reference is reported. Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

describe('a changed sub-paragraph part of an own reference', () => {
  it('reports para 2(a) changed to para 2(b) and stays silent on the same text', () => {
    const draft = ['1. The shop was sealed.', '2. The deed was signed.', '3. See para 2(a) above.'].join('\n')
    const edited = draft.replace('para 2(a)', 'para 2(b)')
    expect(checkFinalWordFull(draft, edited).findings.filter((one) => one.kind === 'reference').map((one) => one.words))
      .toEqual(['para 2(b)'])
    expect(checkFinalWordFull(draft, draft).findings.filter((one) => one.kind === 'reference')).toEqual([])
  })
})
