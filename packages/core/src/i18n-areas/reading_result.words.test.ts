// The few-left warning of the reading result reads correctly for one question and for several, in both languages.
import { describe, expect, it } from 'vitest'
import { translate } from '../i18n'

describe('reading_result.few_left wording', () => {
  it('does not say "1 questions" in English', () => {
    const one = translate('en', 'reading_result.few_left', { count: 1 })
    expect(one).toBe('Only 1 left for this document. Ask what matters most.')
    expect(one).not.toMatch(/\b1 questions\b/)
  })

  it('reads the same way for many in English', () => {
    expect(translate('en', 'reading_result.few_left', { count: 3 }))
      .toBe('Only 3 left for this document. Ask what matters most.')
  })

  it('agrees with the count in Hindi for one and for many', () => {
    expect(translate('hi', 'reading_result.few_left', { count: 1 }))
      .toBe('इस दस्तावेज़ के लिए सिर्फ़ 1 और सवाल पूछ सकते हैं। जो सबसे ज़रूरी हो वही पूछें।')
    expect(translate('hi', 'reading_result.few_left', { count: 3 }))
      .toBe('इस दस्तावेज़ के लिए सिर्फ़ 3 और सवाल पूछ सकते हैं। जो सबसे ज़रूरी हो वही पूछें।')
  })
})
