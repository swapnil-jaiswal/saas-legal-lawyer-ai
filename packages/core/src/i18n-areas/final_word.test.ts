// The limits and empty-result notes of the final Word check in plain Hindi. Invented data only.
import { describe, expect, it } from 'vitest'
import { translate } from '../i18n'

describe('final_word Hindi wording', () => {
  it('says in plain words that the draft and the file are compared word by word', () => {
    const hi = translate('hi', 'final_word.limits')
    expect(hi).not.toContain('पुनर्संख्यन')
    expect(hi).toContain('शब्द-दर-शब्द')
    expect(hi).toMatch(/[\u0900-\u097F]/)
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
