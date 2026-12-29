// A paragraph of only control characters that the Word file drops prints nothing, in English and in Hindi.
import { describe, expect, it } from 'vitest'
import { paragraphPrints, printsAfterCleanup } from './paragraphPrints'

describe('a paragraph of only control characters Word drops prints nothing', () => {
  it.each(['\u0000', '\u0001', '\u0007', '\u0008', '\u000E', '\u001F', ' \u0000\t\n\u001F ', '\uFFFE', '\uFFFF', '\uD800'])(
    'is empty for %j', (text) => {
      expect(printsAfterCleanup(text), JSON.stringify(text)).toBe(false)
      expect(paragraphPrints({ text }), JSON.stringify(text)).toBe(false)
    })

  it('still prints one visible letter or a Hindi word beside a control character', () => {
    expect(paragraphPrints({ text: '\u0001A\u0002' })).toBe(true)
    expect(paragraphPrints({ text: '\u0001धारा 151\u0002' })).toBe(true)
    expect(paragraphPrints({ text: '\u0001न्यायालय क्\u200Dषेत्र\u0002' })).toBe(true)
  })
})
