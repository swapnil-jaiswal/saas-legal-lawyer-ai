import { describe, expect, it } from 'vitest'
import { compareQuotation } from './quotation'
import { citeOccurrences, evaluateQuotations, indexDraftQuotations, quotationCandidates } from './checks'

const SOURCE = 'So the tenant shall not be evicted except on grounds.'
const verdict = (quoted: string): string => {
  const draft = `Held “${quoted}” {{cite:a1#p1}}.`
  const marker = citeOccurrences([{ id: 'p', text: draft }] as never)[0]!
  const found = quotationCandidates(indexDraftQuotations(draft), marker.start)
  return evaluateQuotations(found, [SOURCE], false, compareQuotation, [], ['a1#p1']).quotation
}

describe('a quotation that ends in three dots', () => {
  it.each(['the tenant shall not be evicted ...', 'the tenant shall . . .', '... the tenant shall not ...',
    'the tenant shall not be evicted....'])('is exact: %s', (quoted) => expect(verdict(quoted)).toBe('exact'))
  it('still differs for a wrong word', () => expect(verdict('the tenant will not ...')).toBe('differs'))
})
