// Shusha review fixes: numbers and dates, existing Devanagari, and leading full stops.
// All strings here are invented.
import { describe, expect, it } from 'vitest'
import { shushaCommit, shushaEdit, shushaToUnicode } from './hindiShusha'

describe('Shusha fix: numbers and punctuation stay typed', () => {
  it('keeps hyphen, slash, dot and comma in digit-led tokens', () => {
    expect(shushaToUnicode('01-04-2031')).toBe('01-04-2031')
    expect(shushaToUnicode('2020-21')).toBe('2020-21')
    expect(shushaToUnicode('1/2/2024')).toBe('1/2/2024')
    expect(shushaToUnicode('1.5')).toBe('1.5')
    expect(shushaToUnicode('1,00,000')).toBe('1,00,000')
    expect(shushaToUnicode('12/A')).toBe('12/A')
    expect(shushaToUnicode('5-B')).toBe('5-B')
    // The same rules in Devanagari digits.
    expect(shushaToUnicode('०१-०४-२०३१')).toBe('०१-०४-२०३१')
    expect(shushaToUnicode('१/२/२०२४')).toBe('१/२/२०२४')
    expect(shushaToUnicode('१.५')).toBe('१.५')
    expect(shushaToUnicode('१,००,०००')).toBe('१,००,०००')
    // The typing step keeps a date whole too.
    expect(shushaCommit('01-04-2031 ', '', 11).text).toBe('01-04-2031 ')
    expect(shushaEdit('01-04-2031', 10)).toEqual({ text: '01-04-2031', caret: 10, changed: false })
  })

  it('still reads the reph and slash keys inside a Shusha word that is not a number', () => {
    expect(shushaToUnicode('kma-')).toBe('कर्म')
    expect(shushaToUnicode('k/')).toBe('क्र')
    // A digit-led token is left alone except for its danda.
    expect(shushaToUnicode('12A.')).toBe('12A।')
    expect(shushaToUnicode('1.5')).toBe('1.5')
  })

  it('keeps a leading full stop plain', () => {
    expect(shushaToUnicode('.')).toBe('.')
    expect(shushaToUnicode('.5')).toBe('.5')
    expect(shushaToUnicode('...')).toBe('...')
    expect(shushaToUnicode('..')).toBe('..')
    expect(shushaToUnicode('k..')).toBe('क.')
    expect(shushaToUnicode('क..')).toBe('क.')
  })
})

describe('Shusha fix: existing Devanagari is never rewritten', () => {
  it('leaves Devanagari with hyphen, comma and nukta alone', () => {
    expect(shushaToUnicode('राम-सीता')).toBe('राम-सीता')
    expect(shushaToUnicode('राम-सीता ')).toBe('राम-सीता ')
    expect(shushaToUnicode('क,')).toBe('क,')
    expect(shushaToUnicode('क़,')).toBe('क़,')
    expect(shushaToUnicode('क\u093C,')).toBe('क\u093C,')
  })

  it('converts only the Shusha keys typed next to existing Devanagari', () => {
    expect(shushaToUnicode('राम iktaba')).toBe('राम किताब')
    expect(shushaToUnicode('राk')).toBe('राक')
    // Freshly typed Shusha keys keep the nukta and comma rule.
    expect(shushaToUnicode('k,')).toBe('\u0958')
    expect(shushaToUnicode('k,,')).toBe('क,')
  })
})
