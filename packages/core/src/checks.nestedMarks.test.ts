import { describe, expect, it } from 'vitest'
import { evaluateQuotations, indexDraftQuotations, quotationCandidates } from './checks'
import { compareQuotation } from './quotation'

const verdict = (quoted: string, passage: string): string => {
  const draft = `It held “${quoted}” {{cite:a1#p1}}.`
  return evaluateQuotations(quotationCandidates(indexDraftQuotations(draft), draft.indexOf('{{')), passage, false,
    compareQuotation, [], ['a1#p1']).quotation
}

describe('evaluateQuotations: the marks of a quotation inside a quotation', () => {
  const passage = 'The word "shall" in this section is mandatory.'

  it('reads the single marks of the draft as the double marks of the judgment', () => {
    expect(verdict('The word ‘shall’ in this section is mandatory', passage)).toBe('exact')
    expect(verdict("The word 'shall' in this section is mandatory", 'The word “shall” in this section is mandatory.'))
      .toBe('exact')
  })

  it('reads the closing mark behind a figure, but keeps inches apart from feet', () => {
    expect(verdict('convicted under ‘Section 302’ of the Code', 'convicted under "Section 302" of the Code')).toBe('exact')
    expect(verdict("pay 'Rs. 500' and leave", 'he said pay “Rs. 500” and leave')).toBe('exact')
    expect(verdict("a wall of 6' in height", 'a wall of 6" in height')).toBe('differs')
    expect(verdict("a wall of 6' in height", 'a wall of 6” in height')).toBe('differs')
    expect(verdict("the wall was 6' in height", 'The witness said "the wall was 6" in height')).toBe('differs')
    expect(verdict("a wall of 6' stood", 'he said "a wall of 6" stood')).toBe('differs')
  })

  it('still reports a changed word', () => {
    expect(verdict('The word ‘may’ in this section is mandatory', passage)).toBe('differs')
  })
})
