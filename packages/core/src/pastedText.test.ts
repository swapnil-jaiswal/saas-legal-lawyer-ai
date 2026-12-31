// Text pasted from Word, WhatsApp, a PDF or an e-mail: one clean-up for the paper and the checks.
// Every name and word here is invented for the test.
import { describe, expect, it } from 'vitest'
import { cleanPastedText, foldPastedPunctuation, readablePastedText } from './pastedText'
import { wordsChanged } from './paragraphEdit'
import { buildMaskMapFromParties, findUnmasked, mask } from './masking'
import { detailGaps } from './factDetails'

const PASTED = 'The \u201Corder\u201D of 15\u00A0March\u200B 2031\u00AD reads:\n\u2022 first point\n1. second point\n'
  + '\u0928\u094D\u092F\u093E\u092F\u093E\u0932\u092F \u0915\u094D\u200D\u0937\u0947\u0924\u094D\u0930\n\uF0B7 last'

describe('cleanPastedText', () => {
  it('drops invisible signs and folds smart typography without changing a word', () => {
    expect(cleanPastedText(PASTED)).toBe(
      'The "order" of 15 March 2031 reads:\n\u2022 first point\n1. second point\n'
      + '\u0928\u094D\u092F\u093E\u092F\u093E\u0932\u092F \u0915\u094D\u200D\u0937\u0947\u0924\u094D\u0930\n\u2022 last')
  })

  it('keeps the zero-width joiner Hindi needs and drops one in Latin text', () => {
    expect(cleanPastedText('\u0915\u094D\u200D\u0937')).toBe('\u0915\u094D\u200D\u0937')
    expect(cleanPastedText('co\u200Doperate')).toBe('cooperate')
  })

  it('keeps bullets, list numbers, tables, line breaks and words as pasted', () => {
    const table = '\u2022 a\tb\n1. c\td\n\nsecond line'
    expect(cleanPastedText(table)).toBe(table)
    expect(readablePastedText('  a\u00A0\u200B b  ')).toBe('a b')
    expect(foldPastedPunctuation('\u201Cno\u201D \u2013 yes')).toBe('"no" \u2013 yes')
  })

  it('reads words the same across the typography of a paste', () => {
    expect(wordsChanged('He said "no" on 15 March.', 'He said \u201Cno\u201D on 15\u00A0March.')).toBe(false)
    expect(wordsChanged('The cheque was paid.', 'The cheque\u00AD was paid.')).toBe(false)
  })

  it('holds a fact pasted with smart quotes and a non-breaking space', () => {
    const gaps = detailGaps({
      facts: [{ id: 'f1', text: 'He said \u201Cthe sum of Rs\u00A01,20,000 was paid\u201D.', status: 'confirmed' }],
      draft: 'He said "the sum of Rs 1,20,000 was paid".',
    })
    expect(gaps).toEqual([])
  })
})

describe('party names in pasted text', () => {
  const map = buildMaskMapFromParties([{ id: 'p1', name: 'Mirel Tandakar', aliases: [], order: 1 }])
  it('reads the name with a sign before its space', () => {
    for (const split of ['Mirel\u00AD Tandakar', 'Mirel\u200D Tandakar', 'Mirel\u00AD\nTandakar']) {
      expect(mask(`The ${split} signed.`, map), JSON.stringify(split)).toBe('The [[PARTY_1]] signed.')
    }
  })

  it('reads the name with a sign for its space', () => {
    for (const split of ['Mirel\u200DTandakar', 'Mirel\u200CTandakar', 'Mirel\u2060Tandakar', 'Mirel\u00ADTandakar']) {
      const text = `The ${split} signed.`
      expect(mask(text, map), JSON.stringify(split)).toBe('The [[PARTY_1]] signed.')
      expect(findUnmasked(mask(text, map), map), JSON.stringify(split)).toEqual([])
    }
  })

  it('reads the name with a sign inside a word', () => {
    for (const split of ['Mirel Tanda\u200Bkar', 'Mire\u200Bl Tandakar']) {
      const text = `The ${split} signed.`
      expect(mask(text, map), JSON.stringify(split)).toBe('The [[PARTY_1]] signed.')
      expect(findUnmasked(mask(text, map), map), JSON.stringify(split)).toEqual([])
    }
    const one = buildMaskMapFromParties([{ id: 'p2', name: 'Tandakar', aliases: [], order: 1 }])
    const text = 'The Tanda\u200Bkar signed.'
    expect(mask(text, one)).toBe('The [[PARTY_1]] signed.')
    expect(findUnmasked(mask(text, one), one)).toEqual([])
  })
})

describe('line breaks of a paste', () => {
  it('folds a vertical tab, a form feed and the Unicode line and paragraph separators to a line break', () => {
    for (const brk of ['\u000B', '\u000C', '\u2028', '\u2029']) {
      expect(cleanPastedText(`alpha${brk}beta`), JSON.stringify(brk)).toBe('alpha\nbeta')
    }
  })
})
