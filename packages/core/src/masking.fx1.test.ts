// FX1: alias tokens, numeric hidden words. Invented names only.
import { describe, expect, it } from 'vitest'
import type { Party } from './matter'
import type { MaskMap } from './masking'
import {
  buildMaskMap, buildMaskMapFromParties, findPrintedTokens, findUnknownTokens, findUnmasked, mask, maskDeep,
  previewMask, unmask, unmaskDeep,
} from './masking'

type P = Pick<Party, 'id' | 'name' | 'aliases' | 'order' | 'hidden'>

const TAVRIN: P = { id: 'a', name: 'Tavrin Qoshelle', aliases: ['Qoshelle'], order: 1 }

describe('A: an alias that is a proper part of its party main name', () => {
  const map = () => buildMaskMapFromParties([TAVRIN])
  const ALT = '[[PARTY_2]]'

  it('gives the alias a second token numbered after every party and relative and before the hidden word', () => {
    const m = buildMaskMapFromParties([
      { ...TAVRIN },
      { id: 'b', name: 'Rovan Selk s/o Joran Selk', aliases: [], order: 2 },
      { id: 'c', name: 'Zentapur Vidyalaya', aliases: [], order: 3, hidden: true },
    ])
    const main = m.entries.find((e) => e.original === 'Tavrin Qoshelle')
    const alias = m.entries.find((e) => e.original === 'Qoshelle')
    const relative = m.entries.find((e) => e.original === 'Joran Selk')
    const hidden = m.entries.find((e) => e.original === 'Zentapur Vidyalaya')
    const alt = m.entries.filter((e) => e.original === 'Qoshelle')[1]
    expect(main?.token).toBe('[[PARTY_1]]')
    expect(alias?.token).toBe('[[PARTY_1]]')
    expect(relative?.token).toBe('[[PARTY_3]]')
    expect(hidden?.token).toBe('[[PARTY_5]]')
    expect(alt?.token).toBe('[[PARTY_4]]')
  })

  it('leaves a map without such an alias byte for byte as before', () => {
    const m = buildMaskMapFromParties([
      { id: 'a', name: 'Zorvan Quillfeather', aliases: ['Z. Quillfeather'], order: 1 },
      { id: 'b', name: 'Mirel Tandakar', aliases: [], order: 2 },
    ])
    expect(m.entries).toEqual([
      { original: 'Zorvan Quillfeather', token: '[[PARTY_1]]' },
      { original: 'Mirel Tandakar', token: '[[PARTY_2]]' },
      { original: 'Z. Quillfeather', token: '[[PARTY_1]]' },
    ])
  })

  it('masks the father surname with the alias token so unmask gives the words typed', () => {
    const text = 'Tavrin Qoshelle, S/o Balmir Qoshelle. Mr Qoshelle protested.'
    const masked = mask(text, map())
    expect(masked).toBe(`[[PARTY_1]], S/o Balmir ${ALT}. Mr [[PARTY_1]] protested.`)
    expect(unmask(masked, map())).toBe('Tavrin Qoshelle, S/o Balmir Qoshelle. Mr Tavrin Qoshelle protested.')
    expect(findUnmasked(masked, map())).toEqual([])
  })

  it('keeps the normal token for the alias standing alone, before an honorific or a relation, and after the', () => {
    expect(mask('Qoshelle filed', map())).toBe('[[PARTY_1]] filed')
    expect(mask('Mr Qoshelle protested', map())).toBe('Mr [[PARTY_1]] protested')
    expect(mask('Shri Qoshelle came', map())).toBe('Shri [[PARTY_1]] came')
    expect(mask('The Qoshelle order', map())).toBe('The [[PARTY_1]] order')
    expect(mask('Son Qoshelle came', map())).toBe('Son [[PARTY_1]] came')
  })

  it('uses the alias token before another given name, with capitals, a possessive and over one line break', () => {
    expect(mask('Qoshelle Balmir signed', map())).toBe(`${ALT} Balmir signed`)
    expect(unmask(mask('Qoshelle Balmir signed', map()), map())).toBe('Qoshelle Balmir signed')
    expect(mask('BALMIR QOSHELLE signed', map())).toBe(`BALMIR ${ALT} signed`)
    expect(mask("Balmir Qoshelle's land", map())).toBe(`Balmir ${ALT}'s land`)
    expect(unmask(mask("Balmir Qoshelle's land", map()), map())).toBe("Balmir Qoshelle's land")
    // One line break is only where a line of pasted text ended; an empty line parts two things.
    expect(mask('Balmir\nQoshelle signed', map())).toBe(`Balmir\n${ALT} signed`)
    expect(mask('Balmir\n\nQoshelle signed', map())).toBe('Balmir\n\n[[PARTY_1]] signed')
    // Punctuation breaks directness.
    expect(mask('Balmir, Qoshelle signed', map())).toBe('Balmir, [[PARTY_1]] signed')
  })

  it('works between two parties sharing one surname, and when the father is a party', () => {
    const m = buildMaskMapFromParties([
      { ...TAVRIN },
      { id: 'b', name: 'Balmir Qoshelle', aliases: [], order: 2 },
    ])
    expect(mask('Balmir Qoshelle appeared', m)).toBe('[[PARTY_2]] appeared')
    expect(mask('Tavrin Qoshelle and Qoshelle', m)).toBe('[[PARTY_1]] and [[PARTY_1]]')
    expect(unmask(mask('S/o Balmir Qoshelle', m), m)).toBe('S/o Balmir Qoshelle')
  })

  it('works in Devanagari, excluding honorifics, relations and common words', () => {
    const m = buildMaskMapFromParties([{ id: 'a', name: 'टवरिन कोसेल', aliases: ['कोसेल'], order: 1 }])
    const alt = '[[PARTY_2]]'
    expect(mask('टवरिन कोसेल, पुत्र बलमीर कोसेल।', m)).toBe(`[[PARTY_1]], पुत्र बलमीर ${alt}।`)
    expect(unmask(mask('बलमीर कोसेल', m), m)).toBe('बलमीर कोसेल')
    expect(mask('कोसेल बलमीर', m)).toBe('[[PARTY_1]] बलमीर')
    expect(mask('श्री कोसेल को', m)).toBe('श्री [[PARTY_1]] को')
    expect(mask('पुत्र कोसेल ने', m)).toBe('पुत्र [[PARTY_1]] ने')
    expect(mask('कोसेल ने कहा', m)).toBe('[[PARTY_1]] ने कहा')
  })

  it('keeps a hidden word over the same place whole and still restores the alias', () => {
    const m = buildMaskMapFromParties([
      { ...TAVRIN },
      { id: 'h', name: 'Balmir', aliases: [], order: 2, hidden: true },
    ])
    const masked = mask('Balmir Qoshelle', m)
    expect(masked).toBe('[[PARTY_3]] [[PARTY_2]]')
    expect(unmask(masked, m)).toBe('Balmir Qoshelle')
    expect(findUnmasked(masked, m)).toEqual([])
  })

  it('knows the alias tokens in unmaskDeep, findUnknownTokens, findPrintedTokens, spans and doc numbering', () => {
    const m = map()
    expect(unmaskDeep(maskDeep({ note: 'Balmir Qoshelle' }, m), m)).toEqual({ note: 'Balmir Qoshelle' })
    expect(findUnknownTokens(`Balmir ${ALT}`, m)).toEqual([])
    expect(findPrintedTokens(`Balmir ${ALT}`)).toEqual([ALT])
    const preview = previewMask('Balmir Qoshelle', m)
    expect(preview.masked).toBe(`Balmir ${ALT}`)
    expect(preview.spans.map((s) => preview.masked.slice(s.start, s.end))).toEqual([ALT])
    expect(preview.unmaskedHits).toEqual([])
  })
})

describe('C: a hidden number of six digits or more', () => {
  const map = (): MaskMap => buildMaskMapFromParties([
    { id: 'h', name: '24110 12345', aliases: [], order: 1, hidden: true },
  ])
  const TOKEN = '[[PARTY_1]]'

  it.each(['24110 12345', '24110-12345', '24110.12345', '24110/12345', '2411012345',
    '2 4 1 1 0 1 2 3 4 5', '24110--12345'])('masks %s in the masker and finds it in the guard', (typed) => {
    expect(mask(`Call ${typed} now.`, map())).toBe(`Call ${TOKEN} now.`)
    expect(findUnmasked(`Call ${typed} now.`, map())).toEqual(['24110 12345'])
  })

  it('does not match next to another digit, or four separators between two digits', () => {
    expect(mask('Call 124110 123459 now.', map())).toBe('Call 124110 123459 now.')
    expect(mask('Call 24110----12345 now.', map())).toBe('Call 24110----12345 now.')
  })

  it('still masks an ordinary hidden word as before', () => {
    const ordinary = buildMaskMap(['Zentapur Quillfeather'])
    expect(mask('At Zentapur Quillfeather.', ordinary)).toBe('At [[PARTY_1]].')
  })
})

describe('A: map entries for short two-word alias check', () => {
  it('does not add an alias token for an alias that is not a proper part', () => {
    expect(buildMaskMapFromParties([{ id: 'a', name: 'Tavrin Qoshelle', aliases: ['T. Q.'], order: 1 }]).entries
      .filter((e) => e.original === 'T. Q.')).toHaveLength(1)
  })
})
