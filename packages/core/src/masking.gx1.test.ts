// GX1: the alias token beside another name, the speed of mask(), hidden numbers and dates, Hindi words beside an
// alias and the numbering of the second token. Every name, number and date here is invented.
import { describe, expect, it } from 'vitest'
import type { Party } from './matter'
import type { MaskMap } from './masking'
import { buildMaskMapFromParties, findUnmasked, mask, unmask } from './masking'

type P = Pick<Party, 'id' | 'name' | 'aliases' | 'order' | 'hidden'>

const TAVRIN: P = { id: 'a', name: 'Tavrin Qoshelle', aliases: ['Qoshelle'], order: 1 }
const map = (): MaskMap => buildMaskMapFromParties([TAVRIN])
const ALT = '[[PARTY_2]]'
const TOKEN_REF = /\[\[PARTY_\d+\]\]/g

const aliasBeside = (text: string): void => {
  const masked = mask(text, map())
  expect(masked).toContain(ALT)
  expect(findUnmasked(masked, map())).toEqual([])
  expect(unmask(masked, map())).toBe(text)
}

describe('A: the gap between another given name and the alias', () => {
  it.each([
    'S/o Balmir Qoshelle',
    'S/o Balmir\u202fQoshelle',
    'S/o Balmir\u2002Qoshelle',
    'S/o Balmir\u3000Qoshelle',
    'S/o Balmir\u00a0Qoshelle',
    'S/o Balmir\u200bQoshelle',
    'S/o Balmir\tQoshelle',
    'S/o Balmir\nQoshelle',
    'S/o Balmir\r\nQoshelle',
    'S/o Balmir \r\n  Qoshelle',
  ])('one white gap, also a no-break or wide space and a zero-width space: %j', (text) => {
    aliasBeside(text)
  })

  it('ends directness at an empty line or a sentence stop after a longer word', () => {
    expect(mask('Balmir\n\nQoshelle came.', map())).toBe('Balmir\n\n[[PARTY_1]] came.')
    expect(mask('Balmir\r\n\r\nQoshelle came.', map())).toBe('Balmir\r\n\r\n[[PARTY_1]] came.')
    expect(mask('Paid to Balmir. Qoshelle came.', map())).toBe('Paid to Balmir. [[PARTY_1]] came.')
    expect(mask('Balmir, Qoshelle came.', map())).toBe('Balmir, [[PARTY_1]] came.')
  })

  it.each([
    'S/o B. Qoshelle',
    'S/o B.Qoshelle',
    'S/o B.K. Qoshelle',
    'S/o B.K.Qoshelle',
    'S/o B. K. Qoshelle',
    'S/o b.k. Qoshelle',
    'S/o Mohd. Qoshelle',
  ])('reads initials with dots: %j', (text) => {
    aliasBeside(text)
  })

  it.each([
    'S/o "Balmir" Qoshelle',
    "S/o 'Balmir' Qoshelle",
    'S/o \u201cBalmir\u201d Qoshelle',
    'S/o (Balmir) Qoshelle',
    'S/o [Balmir] Qoshelle',
    'S/o {Balmir} Qoshelle',
    'S/o ( Balmir ) Qoshelle',
  ])('reads a given name in quotes or brackets: %j', (text) => {
    aliasBeside(text)
  })

  it.each([
    'S/o balmir Qoshelle',
    'W/o balmir Qoshelle',
    'D/o balmir Qoshelle',
    'C/o balmir Qoshelle',
    's/o balmir Qoshelle',
    'S/o. balmir Qoshelle',
    'Son of balmir Qoshelle',
    'Wife of balmir Qoshelle',
    'पुत्र balmir Qoshelle',
  ])('reads a given name in small letters directly after a relation mark: %j', (text) => {
    aliasBeside(text)
  })

  it('leaves a small letter word before a comma or an ordinary word alone', () => {
    expect(mask('paid to balmir Qoshelle', map())).toBe('paid to balmir [[PARTY_1]]')
    expect(mask('signed by balmir Qoshelle', map())).toBe('signed by balmir [[PARTY_1]]')
  })

  it('reads the surname first with a comma, but the client own name or an ordinary word means the client', () => {
    aliasBeside('Qoshelle, Balmir')
    aliasBeside('Qoshelle,Balmir')
    aliasBeside('Qoshelle, Balmir signed')
    expect(mask('Qoshelle, Tavrin signed', map())).toBe('[[PARTY_1]], Tavrin signed')
    expect(mask('Qoshelle, The order', map())).toBe('[[PARTY_1]], The order')
    expect(mask('Qoshelle. Balmir signed', map())).toBe('[[PARTY_1]]. Balmir signed')
  })

  it('reads Hindi over one line break, and never gives the second token to a word after it in Devanagari', () => {
    const hindi = (): MaskMap => buildMaskMapFromParties([
      { id: 'a', name: 'तवरिन कोसेल', aliases: ['कोसेल'], order: 1 },
    ])
    const text = 'बलमीर\nकोसेल आया।'
    const masked = mask(text, hindi())
    expect(masked).toBe('बलमीर\n[[PARTY_2]] आया।')
    expect(unmask(masked, hindi())).toBe(text)
    expect(mask('कोसेल बलमीर', hindi())).toBe('[[PARTY_1]] बलमीर')
    expect(mask('कोसेल\nबलमीर', hindi())).toBe('[[PARTY_1]]\nबलमीर')
  })

  it.each(['जी', 'द्वारा', 'एवं', 'तथा', 'या', 'अधिवक्ता', 'साहब', 'साहिब', 'बनाम', 'नामक', 'पर', 'में', 'तक', 'भी',
    'ही', 'है', 'था', 'थी', 'थे', 'हैं', 'डॉ', 'मो'])('a Hindi word beside the alias is no name: %s', (word) => {
    const hindi = (): MaskMap => buildMaskMapFromParties([
      { id: 'a', name: 'तवरिन कोसेल', aliases: ['कोसेल'], order: 1 },
    ])
    expect(mask(`${word} कोसेल`, hindi())).toBe(`${word} [[PARTY_1]]`)
  })
})

describe('C: mask() stays quick on a document-sized text', () => {
  it('masks 900 KB with 3,000 hits well under 3 seconds', () => {
    const hits = 3000
    const phrase = 'S/o Balmir Qoshelle came. '
    const target = 900_000
    const filler = 'the record was filed in court and the matter was adjourned. '
    const padTotal = target - phrase.length * hits
    const perUnit = Math.floor(padTotal / hits)
    const block = filler.repeat(Math.ceil(perUnit / filler.length)).slice(0, perUnit)
    const remainder = target - (phrase.length + perUnit) * hits
    const text = (phrase + block).repeat(hits)
      + filler.repeat(Math.ceil(remainder / filler.length)).slice(0, remainder)
    expect(text.length).toBeGreaterThanOrEqual(target)
    expect([...text.matchAll(/Qoshelle/g)].length).toBe(hits)

    const started = performance.now()
    const masked = mask(text, map())
    const elapsed = performance.now() - started

    expect([...masked.matchAll(TOKEN_REF)].length).toBe(hits)
    expect(elapsed).toBeLessThan(3000)
  }, 30_000)
})

describe('F: token numbering with the second token before the hidden words', () => {
  it('numbers a party, a relative, the second token and then a hidden word', () => {
    const m = buildMaskMapFromParties([
      TAVRIN,
      { id: 'b', name: 'Rovan Selk s/o Joran Selk', aliases: [], order: 2 },
      { id: 'h', name: 'Zentapur Vidyalaya', aliases: [], order: 3, hidden: true },
    ])
    expect(m.entries.find((e) => e.original === 'Rovan Selk')?.token).toBe('[[PARTY_2]]')
    expect(m.entries.find((e) => e.original === 'Joran Selk')?.token).toBe('[[PARTY_3]]')
    expect(m.entries.filter((e) => e.original === 'Qoshelle').map((e) => e.token)).toEqual(['[[PARTY_1]]', '[[PARTY_4]]'])
    expect(m.entries.find((e) => e.original === 'Zentapur Vidyalaya')?.token).toBe('[[PARTY_5]]')
  })

  it('keeps the party, relative and alias tokens when one more hidden word is hidden', () => {
    const before = buildMaskMapFromParties([
      TAVRIN,
      { id: 'h1', name: 'Zentapur Vidyalaya', aliases: [], order: 2, hidden: true },
    ])
    const after = buildMaskMapFromParties([
      TAVRIN,
      { id: 'h1', name: 'Zentapur Vidyalaya', aliases: [], order: 2, hidden: true },
      { id: 'h2', name: 'Naya Bazar', aliases: [], order: 3, hidden: true },
    ])
    const tokensOf = (m: MaskMap): string[] => m.entries.map((e) => `${e.original}=${e.token}`)
    expect(tokensOf(before)).toEqual(['Tavrin Qoshelle=[[PARTY_1]]', 'Qoshelle=[[PARTY_1]]',
      'Qoshelle=[[PARTY_2]]', 'Zentapur Vidyalaya=[[PARTY_3]]'])
    expect(tokensOf(after).slice(0, 4)).toEqual(tokensOf(before))
    expect(after.entries.find((e) => e.original === 'Naya Bazar')?.token).toBe('[[PARTY_4]]')
  })
})
