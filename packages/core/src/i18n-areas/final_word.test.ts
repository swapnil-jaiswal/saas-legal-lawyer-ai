// The limits and empty-result notes of the final Word check in plain Hindi. Invented data only.
import { describe, expect, it } from 'vitest'
import { translate } from '../i18n'

describe('final_word Hindi wording', () => {
  it('says in plain words that a reference left after paragraph numbers change is not found', () => {
    const hi = translate('hi', 'final_word.limits')
    expect(hi).not.toContain('पुनर्संख्यन')
    expect(hi).toContain('पैरा संख्या बदलने के बाद')
    expect(hi).toMatch(/[\u0900-\u097F]/)
  })

  it('says sums written in words are compared, in Hindi and in English', () => {
    for (const lang of ['hi', 'en'] as const) {
      for (const key of ['final_word.limits', 'final_word.none']) {
        const text = translate(lang, key)
        expect(text).not.toContain(lang === 'hi' ? 'शब्दों में लिखी संख्याएँ नहीं पढ़ी जाती हैं' : 'Numbers written in words are not read')
      }
    }
  })

  it('says what the smaller check found and not that the paper is all correct', () => {
    expect(translate('en', 'final_word.none')).toBe('No difference found in citations, dates and amounts')
    expect(translate('hi', 'final_word.none')).toBe('उद्धरण, तारीखों और राशियों में कोई अंतर नहीं मिला')
    expect(translate('en', 'final_word.none').toLowerCase()).not.toContain('all correct')
    expect(translate('hi', 'final_word.none')).not.toContain('सही')
  })

  it('says in two lines what it checks and what it does not, in English and Hindi', () => {
    expect(translate('en', 'final_word.checks')).toBe('Checks: citations, dates, amounts and leftover name codes. Does not check: names, paragraph numbers, references, blanks or missing paragraphs. Read the paper once more yourself.')
    expect(translate('hi', 'final_word.checks')).toMatch(/[\u0900-\u097F]/)
    expect(translate('hi', 'final_word.checks')).toContain('जाँचता है')
    expect(translate('hi', 'final_word.checks')).toContain('जाँचता नहीं')
  })

  it('words a leftover name code plainly in both languages', () => {
    expect(translate('en', 'final_word.namecode_added', { words: '[[PARTY_3]]' })).toBe('A name code is left in the text: [[PARTY_3]]')
    expect(translate('hi', 'final_word.namecode_added', { words: '[[PARTY_3]]' })).toContain('नाम कोड')
  })
})
