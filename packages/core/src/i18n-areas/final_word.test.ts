// The limits and empty-result notes of the final Word check in plain Hindi. Invented data only.
import { describe, expect, it } from 'vitest'
import { translate } from '../i18n'

describe('final_word Hindi wording', () => {
  it('says in plain words that the draft and the file are compared paragraph by paragraph', () => {
    const hi = translate('hi', 'final_word.limits')
    expect(hi).not.toContain('पुनर्संख्यन')
    expect(hi).toContain('अनुच्छेद-दर-अनुच्छेद')
    expect(hi).toContain('हैडर और फ़ुटर नहीं पढ़े जाते।')
    expect(hi).toMatch(/[\u0900-\u097F]/)
    const en = translate('en', 'final_word.limits')
    expect(en).toContain('paragraph by paragraph')
    expect(en).toContain('not word by word')
  })

  it('names the folded page group in English and Hindi', () => {
    expect(translate('en', 'final_word.diff_page_folded', { count: 2 })).toBe('May be page lines (2)')
    expect(translate('hi', 'final_word.diff_page_folded', { count: 2 })).toBe('शायद पृष्ठ पंक्तियाँ (2)')
  })

  it('names the file choice Choose the Word file in English and Hindi', () => {
    expect(translate('en', 'final_word.file')).toBe('Choose the Word file')
    expect(translate('hi', 'final_word.file')).toBe('Word फ़ाइल चुनें')
  })

  it('says sums written in words are compared, in Hindi and in English', () => {
    for (const lang of ['hi', 'en'] as const) {
      const text = translate(lang, 'final_word.limits')
      expect(text).not.toContain(lang === 'hi' ? 'शब्दों में लिखी संख्याएँ नहीं पढ़ी जाती हैं' : 'Numbers written in words are not read')
    }
  })
})
