// Hindi writes a nasal before its own group of consonants two ways, संबंध and सम्बन्ध, and पांच and पाँच. A draft
// spelt one way is found by a search typed the other way.
import { describe, expect, it } from 'vitest'
import { draftSearchText, searchDraftIds } from './draftSearch'

const found = (title: string, query: string): boolean =>
  searchDraftIds([{ id: 'd1', searchText: draftSearchText({ title }) }], query, {}, '2026-12-24').length === 1

describe('the two spellings of a Hindi nasal', () => {
  it.each([
    ['सम्बन्ध विच्छेद', 'संबंध'],
    ['संबंध विच्छेद', 'सम्बन्ध'],
    ['अन्तरिम आवेदन', 'अंतरिम'],
    ['अंतरिम आवेदन', 'अन्तरिम'],
    ['दण्ड के विरुद्ध', 'दंड'],
    ['पाँच लाख की वसूली', 'पांच'],
    ['पञ्चायत चुनाव', 'पंचायत'],
    ['सङ्घ बनाम राज्य', 'संघ'],
  ])('finds "%s" by "%s"', (title, query) => {
    expect(found(title, query)).toBe(true)
  })

  it('still finds a word while it is half typed', () => {
    for (const query of ['अन', 'अन्', 'अन्त', 'न्तरिम']) expect(found('अन्तरिम आवेदन', query)).toBe(true)
  })

  it('keeps a nasal before another group of consonants apart', () => {
    expect(found('जन्म प्रमाण पत्र', 'जंम')).toBe(false)
    expect(found('अन्न भंडार', 'अंन')).toBe(false)
    expect(found('कन्या धन', 'कंया')).toBe(false)
  })
})
