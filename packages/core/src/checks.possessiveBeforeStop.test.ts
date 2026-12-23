// A possessive inside a quotation, followed by a full stop and the closing mark, stays inside the quotation.
import { expect, it } from 'vitest'
import { indexDraftQuotations, quotationCandidates, evaluateQuotations } from './checks'
import { compareQuotation } from './quotation'

it('a removed "not" after a possessive is reported when the stop is inside the closing quote', () => {
  const draft = "It was held that 'the claims of the tenants' under the Act are barred.' {{cite:a1#p1}}"
  const index = indexDraftQuotations(draft)
  const found = quotationCandidates(index, draft.indexOf('{{'))
  const verdict = evaluateQuotations(found, ["the claims of the tenants' under the Act are not barred."], false,
    compareQuotation, [], ['a1#p1'])
  expect(verdict.quotation).toBe('differs')
})

it('a second quotation that begins with a two-digit figure does not run into the first', () => {
  const draft = "He pleads 'no notice to the tenants' under the Act and that the order gave only '15 days.' {{cite:a1#p1}}"
  const index = indexDraftQuotations(draft)
  const found = quotationCandidates(index, draft.indexOf('{{'))
  const verdict = evaluateQuotations(found, ['There was no notice to the tenants before the order.', 'It gave only 15 days.'], false,
    compareQuotation, [], ['a1#p1'])
  expect(verdict.quotation).toBe('exact')
})
