// A bracket the model wrote in a fact, a date or an event is left exactly as it came.
import { describe, expect, it } from 'vitest'
import { parseExtractOutput } from './grounding'

const read = (event: string): string => {
  const out = parseExtractOutput({ facts: [], chronology: [{ dateText: '3 March 2031', event, quote: 'passed on 3 March 2031' }], questions: [] })
  return out?.chronology[0]?.event ?? ''
}

describe('a bracket in a fact, a date or an event stays as the model wrote it', () => {
  const kept = [
    'The order was passed (year taken from the order)',
    'The order was passed (2031 stated in the order dated 3 March 2031).',
    'The petition was dismissed (2031 mentioned in the order dismissing the petition).',
    'The cheque was returned (2031 given in the letter enclosing the cheque).',
    'The order was passed (year 2031 stated in the order)',
    'आदेश पारित हुआ (वर्ष आदेश से लिया गया)',
    'आदेश पारित हुआ (वर्ष २०३१ नोटिस में दिया गया है)',
    'The shop was sealed (Annexure 2)',
  ]
  it.each(kept)('keeps "%s" in the event', (event) => {
    expect(read(event)).toBe(event)
  })

  it('keeps the bracket in a fact, a date and the event together', () => {
    const fact = 'The cheque was issued (2031 stated in the notice).'
    const dateText = '3 March 2031 (year taken from the order)'
    const event = '(2031 stated in the notice)'
    const out = parseExtractOutput({ facts: [{ text: fact, quote: 'q' }], chronology: [{ dateText, event, quote: 'q' }], questions: [] })
    expect(out?.facts[0]?.text).toBe(fact)
    expect(out?.chronology[0]?.dateText).toBe(dateText)
    expect(out?.chronology[0]?.event).toBe(event)
  })
})
