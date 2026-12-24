// A case number typed with a colon after its label is a case number all the same. Invented numbers only.
import { describe, expect, it } from 'vitest'
import { caseNumberOf } from './caseReference'

describe('caseNumberOf with a colon after the label', () => {
  it.each(['Case No: 1234/2026', 'Writ Petition No. : 123 of 2026', 'रिट याचिका संख्या: १२३४/२०२६', 'Case No 1234/2026'])('%s', (typed) => {
    expect(caseNumberOf(typed)).toBe(typed)
  })
  it('still gives nothing without a kind of case', () => {
    expect(caseNumberOf('No: 1234/2026')).toBeNull()
  })
})
