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
    expect(translate('hi', 'final_word.none')).toBe('निर्णय-संदर्भ (रिपोर्ट), तारीखों और राशियों में कोई अंतर नहीं मिला')
    expect(translate('en', 'final_word.none').toLowerCase()).not.toContain('all correct')
    expect(translate('hi', 'final_word.none')).not.toContain('सही')
  })

  it('says in two lines what it checks and what it does not, in English and Hindi', () => {
    expect(translate('en', 'final_word.checks')).toBe('Checks: citations of law reports, dates and amounts written with figures or common number words, and leftover name codes. Figures without Rs. or ₹ are not checked, for example in a table. Dates exchanged between table rows are not checked. It does not check: case numbers, case names, quotations, names, sections, footnotes, headers, or anything else. Read the paper once more yourself.')
    expect(translate('hi', 'final_word.checks')).toMatch(/[\u0900-\u097F]/)
    expect(translate('hi', 'final_word.checks')).toContain('जाँचता है')
    expect(translate('hi', 'final_word.checks')).toContain('जाँचता नहीं')
  })

  it('says in both languages that lost paragraphs, names and sections were not listed', () => {
    expect(translate('en', 'final_word.limits')).toContain('Lost paragraphs, changed names, changed sections and other changed words are not listed.')
    expect(translate('hi', 'final_word.limits')).toContain('खोए हुए पैरा, बदले हुए नाम, बदली हुई धाराएँ')
  })

  it('words a leftover name code plainly in both languages', () => {
    expect(translate('en', 'final_word.namecode_added', { words: '[[PARTY_3]]' })).toBe('A name code is left in the text: [[PARTY_3]]')
    expect(translate('hi', 'final_word.namecode_added', { words: '[[PARTY_3]]' })).toContain('नाम कोड')
  })
})

describe('final_word Hindi for citations and the unread parts', () => {
  it('uses निर्णय-संदर्भ (रिपोर्ट) for a citation, not उद्धरण, in every line that names one', () => {
    for (const key of ['final_word.checks', 'final_word.none', 'final_word.citation_added', 'final_word.citation_gone']) {
      expect(translate('hi', key), key).toContain('निर्णय-संदर्भ (रिपोर्ट)')
    }
    for (const key of ['final_word.none', 'final_word.citation_added', 'final_word.citation_gone']) {
      expect(translate('hi', key), key).not.toContain('उद्धरण')
    }
  })
  it('says in both languages that footnotes and the page header were not checked', () => {
    expect(translate('en', 'final_word.notes_unchecked')).toBe('The footnotes and the page header of this file were not checked.')
    expect(translate('hi', 'final_word.notes_unchecked')).toContain('फ़ुटनोट')
  })
})

describe('the screen says plainly what is not checked', () => {
  it('says figures without Rs. or ₹ are not checked, for example in a table, in English and Hindi', () => {
    expect(translate('en', 'final_word.checks')).toContain('Figures without Rs. or ₹ are not checked, for example in a table.')
    expect(translate('hi', 'final_word.checks')).toContain('बिना Rs. या ₹ वाले अंक नहीं जाँचे जाते, जैसे टेबल में।')
  })
})

describe('the screen lists name codes and the table-row limit, in both languages', () => {
  it('names leftover name codes among the checks', () => {
    expect(translate('en', 'final_word.checks')).toContain('and leftover name codes')
    expect(translate('hi', 'final_word.checks')).toContain('बचे हुए नाम कोड')
  })
  it('says dates exchanged between table rows are not checked', () => {
    expect(translate('en', 'final_word.checks')).toContain('Dates exchanged between table rows are not checked.')
    expect(translate('hi', 'final_word.checks')).toContain('टेबल की पंक्तियों के बीच आपस में बदली तारीखें नहीं जाँची जाती हैं।')
  })
  it('words the Hindi list without a double negative', () => {
    expect(translate('hi', 'final_word.checks')).not.toContain('या कुछ और भी नहीं')
    expect(translate('hi', 'final_word.checks')).toContain('जाँचता नहीं')
  })
})
