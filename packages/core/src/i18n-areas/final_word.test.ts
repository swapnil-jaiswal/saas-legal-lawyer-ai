// The limits and empty-result notes of the final Word check in plain Hindi. Invented data only.
import { describe, expect, it } from 'vitest'
import { translate } from '../i18n'

describe('final_word Hindi wording', () => {
  it('says in plain words that a reference left after paragraph numbers change is not found', () => {
    for (const key of ['final_word.limits', 'final_word.none']) {
      const hi = translate('hi', key)
      expect(hi).not.toContain('पुनर्संख्यन')
      expect(hi).toContain('पैरा संख्या बदलने के बाद')
      expect(hi).toMatch(/[\u0900-\u097F]/)
    }
  })

  it('says sums written in words are compared, in Hindi and in English', () => {
    for (const lang of ['hi', 'en'] as const) {
      for (const key of ['final_word.limits', 'final_word.none']) {
        const text = translate(lang, key)
        expect(text).not.toContain(lang === 'hi' ? 'शब्दों में लिखी संख्याएँ नहीं पढ़ी जाती हैं' : 'Numbers written in words are not read')
      }
    }
  })
})
