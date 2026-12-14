// Piece S4B-1, my own checks: the places where a table like this usually breaks, beside the planner's test.
import { describe, expect, it } from 'vitest'
import { HINDI_SOUND_SCHEME, hindiSoundWord } from './hindiSound'

const DEVANAGARI = /[\u0900-\u097F]/
const HALANT = '\u094D'

describe('the longest sound wins', () => {
  it('reads chh before ch, kh before k, aa before a', () => {
    expect(hindiSoundWord('chha')).toBe('\u091B')
    expect(hindiSoundWord('cha')).toBe('\u091A')
    expect(hindiSoundWord('kha')).toBe('\u0916')
    expect(hindiSoundWord('ka')).toBe('\u0915')
    expect(hindiSoundWord('kaa')).toBe('\u0915\u093E')
  })

  it('reads ai and au before a, and ee and oo before e and o', () => {
    expect(hindiSoundWord('kai')).toBe('\u0915\u0948')
    expect(hindiSoundWord('kau')).toBe('\u0915\u094C')
    expect(hindiSoundWord('kee')).toBe('\u0915\u0940')
    expect(hindiSoundWord('koo')).toBe('\u0915\u0942')
    expect(hindiSoundWord('ke')).toBe('\u0915\u0947')
    expect(hindiSoundWord('ko')).toBe('\u0915\u094B')
  })
})

describe('joining and the end of a word', () => {
  it('joins two consonants with a halant and never before a vowel', () => {
    expect(hindiSoundWord('kla')).toBe('\u0915' + HALANT + '\u0932')
    expect(hindiSoundWord('kal')).not.toContain(HALANT)
    expect(hindiSoundWord('kaa')).not.toContain(HALANT)
  })

  it('keeps the short a at the end of a word', () => {
    expect(hindiSoundWord('kam')).toBe('\u0915\u092E')
    expect(hindiSoundWord('ghar')).toBe('\u0918\u0930')
  })

  it('writes a ya inside a word long and a ya at the end short', () => {
    expect(hindiSoundWord('nyaya')).toBe('\u0928\u094D\u092F\u093E\u092F')
    expect(hindiSoundWord('laya')).toBe('\u0932\u092F')
    expect(hindiSoundWord('prayas')).toBe('\u092A\u094D\u0930\u092F\u093E\u0938')
    // The long aa of a word that opens with ya reaches the bare a that closes it.
    expect(hindiSoundWord('yatra')).toBe('\u092F\u093E\u0924\u094D\u0930\u093E')
  })

  it('writes the four conjuncts of the brief as one piece', () => {
    expect(hindiSoundWord('ksh')).toBe('\u0915\u094D\u0937')
    expect(hindiSoundWord('tr')).toBe('\u0924\u094D\u0930')
    expect(hindiSoundWord('gy')).toBe('\u091C\u094D\u091E')
    expect(hindiSoundWord('shr')).toBe('\u0936\u094D\u0930')
  })
})

describe('what stays as it was typed', () => {
  it('returns every word that holds anything but a small letter or a bar', () => {
    const untouched = [
      'Kal', 'KAL', 'a1', '1a', 'a.b', 'a@b', 'a/b', 'a_b', 'a-b', 'a b', 'a\tb', 'a\nb', 'a\u0000b',
      'a\u093Cb', '\u0915a', 'a]b', 'a[b', 'a{b', '(a)', 'a*', 'a#', 'a%', 'a?', 'a=b', 'a+b', 'a&b',
      'a\u00A0b', '\u00E9', 'a"b', "a'b", 'a\\b', 'a;b', 'a:b', 'a,b', 'a!b', 'a$b', 'a<b>',
    ]
    for (const text of untouched) expect(hindiSoundWord(text), JSON.stringify(text)).toBe(text)
  })

  it('leaves every character outside the small letters alone, one code point at a time', () => {
    // Every code point of the two blocks that matter, plus the ASCII range, inside a word.
    const ranges: readonly (readonly [number, number])[] = [[0, 0x7f], [0x0900, 0x097f], [0x0100, 0x017f]]
    for (const [from, to] of ranges) {
      for (let code = from; code <= to; code += 1) {
        const character = String.fromCharCode(code)
        const text = `a${character}a`
        const read = (code >= 0x61 && code <= 0x7a) || code === 0x7c
        if (read) expect(hindiSoundWord(text), JSON.stringify(text)).toMatch(DEVANAGARI)
        else expect(hindiSoundWord(text), JSON.stringify(text)).toBe(text)
      }
    }
  })

  it('never throws and never trims', () => {
    const hostile = ['', ' ', '  ', '|', '|||', '||a||', '\u094D', 'a'.repeat(2000), 'chh'.repeat(700)]
    for (const text of hostile) expect(() => hindiSoundWord(text), JSON.stringify(text.slice(0, 12))).not.toThrow()
    expect(hindiSoundWord('')).toBe('')
    expect(hindiSoundWord(' ')).toBe(' ')
    expect(hindiSoundWord('\u0915\u093F')).toBe('\u0915\u093F')
  })
})

describe('a long word costs one pass', () => {
  it('converts two thousand letters without losing one', () => {
    // aa is one long vowel, so two thousand a run as one thousand aa.
    expect(hindiSoundWord('a'.repeat(2000))).toBe('\u0906'.repeat(1000))
    // ka is one consonant with its short a, so a thousand ka keep a thousand letters.
    expect(hindiSoundWord('ka'.repeat(1000)).length).toBe(1000)
    expect(hindiSoundWord('ka'.repeat(1000))).toBe('\u0915'.repeat(1000))
  })
})

describe('every small letter is read', () => {
  it('gives Devanagari for each letter of the alphabet on its own', () => {
    for (let code = 0x61; code <= 0x7a; code += 1) {
      const letter = String.fromCharCode(code)
      expect(hindiSoundWord(letter), letter).toMatch(DEVANAGARI)
    }
  })

  it('keeps the plain letter of a nukta sound, so the choice menu can add the nukta', () => {
    // kagaz is कगज, and a form with U+093C is a different form for the menu of S4B-2 to offer.
    expect(hindiSoundWord('kagaz')).toBe('\u0915\u0917\u091C')
    expect(hindiSoundWord('kagaz')).not.toContain('\u093C')
  })
})

describe('the help rows', () => {
  it('teaches every consonant sound the table can write', () => {
    const taught = HINDI_SOUND_SCHEME.rows.map((row) => row.result).join('')
    const sounds = [
      '\u0915', '\u0916', '\u0917', '\u0918', '\u091A', '\u091B', '\u091C', '\u091D',
      '\u0924', '\u0925', '\u0926', '\u0927', '\u0928', '\u092A', '\u092B', '\u092C',
      '\u092D', '\u092E', '\u092F', '\u0930', '\u0932', '\u0935', '\u0936', '\u0938', '\u0939',
    ]
    for (const sound of sounds) expect(taught, sound).toContain(sound)
    for (const conjunct of ['\u0915\u094D\u0937', '\u0924\u094D\u0930', '\u091C\u094D\u091E', '\u0936\u094D\u0930']) {
      expect(taught, conjunct).toContain(conjunct)
    }
  })

  it('names each rule once and shows each typed word once', () => {
    expect(new Set(HINDI_SOUND_SCHEME.about).size).toBe(HINDI_SOUND_SCHEME.about.length)
    const types = HINDI_SOUND_SCHEME.rows.map((row) => row.typed)
    expect(new Set(types).size).toBe(types.length)
    for (const rule of HINDI_SOUND_SCHEME.about) expect(rule.trim()).not.toBe('')
    expect(HINDI_SOUND_SCHEME.rows.length).toBeGreaterThanOrEqual(8)
  })

  it('gives for every row exactly what the word rule gives', () => {
    for (const row of HINDI_SOUND_SCHEME.rows) expect(hindiSoundWord(row.typed), row.typed).toBe(row.result)
  })

  it('keeps the row of a word that stays English, which the help panel needs', () => {
    const english = HINDI_SOUND_SCHEME.rows.find((row) => row.typed === 'Kal')
    expect(english).toEqual({ typed: 'Kal', result: 'Kal' })
    expect(HINDI_SOUND_SCHEME.rows.some((row) => row.typed === '|')).toBe(true)
  })
})
