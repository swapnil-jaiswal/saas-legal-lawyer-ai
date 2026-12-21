// Piece p8-shusha: typing Hindi with the Shusha keyboard layout as pure keystroke -> Unicode mapping.
// Every expected Devanagari word here was produced by the cited Shusha converter (sanskrit-coders mirror
// of the Shusha-to-Unicode-to-Shusha converter) and checked against the Shusha font's own key glyphs.
import { describe, expect, it } from 'vitest'
import {
  SHUSHA_HELP_ROWS,
  SHUSHA_KEYS,
  SHUSHA_SCHEME,
  SHUSHA_SOURCES,
  shushaCommit,
  shushaEdit,
  shushaToUnicode,
} from './hindiShusha'

describe('Shusha sources', () => {
  it('records the public sources of the mapping', () => {
    expect(SHUSHA_SOURCES).toContain(
      'https://github.com/sanskrit-coders/tech_hindi_font_converters/blob/master/Shusha-to-Unicode-to-Shusha%20Converter13.html',
    )
    expect(SHUSHA_SOURCES).toContain('https://techwelkin.com/tools/shusha-unicode-shusha-font-converter/')
    expect(SHUSHA_SOURCES).toContain('https://indiatyping.com/font/font/Shusha.zip')
    expect(SHUSHA_SCHEME.id).toBe('arzi-shusha-v1')
    expect(SHUSHA_HELP_ROWS.length).toBeGreaterThan(0)
  })
})

describe('Shusha keys: letters, shift keys and matras', () => {
  it('reads base keys as full or half letters', () => {
    const table: readonly (readonly [string, string])[] = [
      ['k', 'क'],
      ['K', 'ख'],
      ['g', 'ग्'],
      ['ga', 'ग'],
      ['G', 'घ्'],
      ['Ga', 'घ'],
      ['c', 'च्'],
      ['ca', 'च'],
      ['C', 'छ'],
      ['j', 'ज्'],
      ['ja', 'ज'],
      ['T', 'ट'],
      ['z', 'ठ'],
      ['D', 'ड'],
      ['Z', 'ढ'],
      ['t', 'त'],
      ['q', 'थ्'],
      ['qa', 'थ'],
      ['d', 'द'],
      ['Q', 'ध्'],
      ['Qa', 'ध'],
      ['n', 'न्'],
      ['na', 'न'],
      ['p', 'प'],
      ['f', 'फ'],
      ['b', 'ब्'],
      ['ba', 'ब'],
      ['B', 'भ्'],
      ['Ba', 'भ'],
      ['m', 'म्'],
      ['ma', 'म'],
      ['y', 'य्'],
      ['ya', 'य'],
      ['r', 'र'],
      ['l', 'ल्'],
      ['la', 'ल'],
      ['v', 'व्'],
      ['va', 'व'],
      ['S', 'श्'],
      ['Sa', 'श'],
      ['s', 'स्'],
      ['sa', 'स'],
      ['h', 'ह'],
      ['@', 'क्'],
      ['#', 'ख्'],
      ['%', 'त्'],
    ]
    for (const [keys, result] of table) expect(shushaToUnicode(keys), keys).toBe(result)
  })

  it('reads the vowels and vowel signs', () => {
    const table: readonly (readonly [string, string])[] = [
      ['A', 'अ'],
      ['Aa', 'आ'],
      ['[', 'इ'],
      ['[-', 'ई'],
      [']', 'उ'],
      ['}', 'ऊ'],
      ['?', 'ऋ'],
      ['e', 'ए'],
      ['eo', 'ऐ'],
      ['Aao', 'ओ'],
      ['AaO', 'औ'],
      ['a', 'ा'],
      ['I', 'ी'],
      ['u', 'ु'],
      ['U', 'ू'],
      ['R', 'ृ'],
      ['o', 'े'],
      ['O', 'ै'],
      ['ao', 'ो'],
      ['aO', 'ौ'],
      ['M', 'ं'],
      ['Ð', 'ँ'],
      ['^', 'ॅ'],
    ]
    for (const [keys, result] of table) expect(shushaToUnicode(keys), keys).toBe(result)
  })

  it('reads the conjuncts, the half letters and the danda', () => {
    const table: readonly (readonly [string, string])[] = [
      ['&', 'ज्ञ'],
      ['x', 'क्ष्'],
      ['xa', 'क्ष'],
      ['~', 'त्र'],
      ['Ea', 'श्र'],
      ['EaI', 'श्री'],
      ['>', 'क्त'],
      ['w', 'द्ध'],
      ['V', 'द्य'],
      ['W', 'द्व'],
      ['{', 'ठ्ठ'],
      ['$', 'रू'],
      ['+', 'ट्ट'],
      ['\\', '्'],
      // Changed by the Shusha review fix: a leading full stop has no preceding letter, so it stays '.'.
      ['.', '.'],
      ['?', 'ऋ'],
      [':', 'ः'],
      ['!', 'ॐ'],
    ]
    for (const [keys, result] of table) expect(shushaToUnicode(keys), keys).toBe(result)
  })
})

describe('Shusha reordering', () => {
  it('moves the short i matra typed before the consonant to after it', () => {
    expect(shushaToUnicode('ik')).toBe('कि')
    expect(shushaToUnicode('iktaba')).toBe('किताब')
    expect(shushaToUnicode('ihndI')).toBe('हिन्दी')
    expect(shushaToUnicode('ist')).toBe('स्ति')
    expect(shushaToUnicode('dRiYT')).toBe('दृष्टि')
  })

  it('turns a lone short i into the matra and handles precomposed nukta letters', () => {
    expect(shushaToUnicode('i')).toBe('ि')
    // Nukta letters are emitted as precomposed U+0958-U+095F; short i and reph must still reorder past them.
    expect(shushaToUnicode('ij,')).toBe('\u095B\u093F\u094D')
    expect(shushaToUnicode('k,a-')).toBe('\u0930\u094D\u0958\u093E')
  })

  it('moves the reph typed after a syllable to the front of it', () => {
    expect(shushaToUnicode('kma-')).toBe('कर्म')
    expect(shushaToUnicode('Praqa-naa')).toBe('प्रार्थना')
    expect(shushaToUnicode('kIit-')).toBe('कीर्ति')
  })

  it('reads the three words of the brief against the cited mapping', () => {
    // kitab = किताब: i is typed before k (kitab keystrokes iktaba)
    expect(shushaToUnicode('iktaba')).toBe('किताब')
    // nyayalaya = न्यायालय: n + ya + a + ya + a + la + ya
    expect(shushaToUnicode('nyaayaalaya')).toBe('न्यायालय')
    // prarthana patra = प्रार्थना पत्र: P r a q a - n a a [space] p ~
    expect(shushaToUnicode('Praqa-naa p~')).toBe('प्रार्थना पत्र')
  })

  it('keeps words apart and converts a whole field', () => {
    expect(shushaToUnicode('rama iktaba')).toBe('राम किताब')
    expect(shushaToUnicode('EaI &ana xao~')).toBe('श्री ज्ञान क्षेत्र')
    expect(shushaToUnicode('Eawa s~I')).toBe('श्रद्धा स्त्री')
    expect(shushaToUnicode('d`va Baart kla')).toBe('द्रव भारत कल')
  })
})

describe('Shusha mapping robustness', () => {
  it('returns the empty string for the empty string', () => {
    expect(shushaToUnicode('')).toBe('')
  })

  it('passes digits, spaces and Devanagari through as typed', () => {
    expect(shushaToUnicode('123 45')).toBe('123 45')
    expect(shushaToUnicode('राम')).toBe('राम')
    expect(shushaToUnicode('rama 2026')).toBe('राम 2026')
  })

  it('steps by whole code points and never splits an astral character', () => {
    expect(shushaToUnicode('🙂ik')).toBe('🙂कि')
    expect(shushaToUnicode('ik🙂')).toBe('कि🙂')
    expect(Array.from(shushaToUnicode('🙂')).length).toBe(1)
  })

  it('maps every key the help table shows to its hardcoded result', () => {
    const expected: readonly (readonly [string, string])[] = [
      ['kitab', 'किताब'],
      ['nyayalaya', 'न्यायालय'],
      ['prarthana patra', 'प्रार्थना पत्र'],
      ['rama', 'राम'],
      ['karma', 'कर्म'],
      ['kshetra', 'क्षेत्र'],
    ]
    expect(SHUSHA_HELP_ROWS.map((row) => row.reading)).toEqual(expected.map(([reading]) => reading))
    for (const [reading, result] of expected) {
      const row = SHUSHA_HELP_ROWS.find((item) => item.reading === reading)
      expect(row?.result, reading).toBe(result)
    }
    expect(Object.keys(SHUSHA_KEYS).length).toBeGreaterThan(100)
  })

  it('never throws on odd input', () => {
    expect(shushaToUnicode('\\')).toBe('्')
    expect(shushaToUnicode('gg')).toBe('ग्ग्')
  })
})

describe('Shusha typing step', () => {
  it('leaves the word the caret touches as typed until it ends', () => {
    const pending = shushaCommit('iktaba', '', 6)
    expect(pending.text).toBe('iktaba')
    expect(pending.changed).toBe(false)
    const ended = shushaCommit('iktaba ', '', 7)
    expect(ended.text).toBe('किताब ')
    expect(ended.caret).toBe(6)
    expect(ended.changed).toBe(true)
  })

  it('converts the touched word when the advocate leaves the field', () => {
    const done = shushaCommit('Praqa-naa p~', '', 12, { final: true })
    expect(done.text).toBe('प्रार्थना पत्र')
    expect(done.caret).toBe(done.text.length)
  })

  it('reads only the text typed since the base', () => {
    const step = shushaCommit('राम iktaba ', 'राम ', 11)
    expect(step.text).toBe('राम किताब ')
  })

  it('converts the whole field on request and keeps the caret before the same text', () => {
    const edit = shushaEdit('iktaba', 2)
    expect(edit.text).toBe('किताब')
    expect(edit.caret).toBe(2)
    const whole = shushaEdit('rama iktaba', 11)
    expect(whole.text).toBe('राम किताब')
    expect(whole.caret).toBe(whole.text.length)
  })
})
