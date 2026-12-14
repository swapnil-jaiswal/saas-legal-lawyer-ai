// Piece S4B-1: the rule table and one word of it. Fails today: hindiSound.ts is a stub and the scheme is empty.
import { describe, expect, it } from 'vitest'
import { HINDI_SOUND_SCHEME, hindiSoundWord } from './hindiSound'

const DEVANAGARI = /[\u0900-\u097F]/

describe('one word by sound', () => {
  // The word of the brief, and the words a Hindi speaker types most often in a draft. Every word here is made up.
  const WORDS: readonly (readonly [string, string])[] = [
    ['nyayalaya', 'न्यायालय'],
    ['namaste', 'नमस्ते'],
    ['yatra', 'यात्रा'],
    ['prayas', 'प्रयास'],
    ['laya', 'लय'],
    ['kal', 'कल'],
    ['ghar', 'घर'],
    ['raam', 'राम'],
    ['sharma', 'शर्म'],
    ['jhalak', 'झलक'],
    ['chhah', 'छह'],
    ['khel', 'खेल'],
    ['dukh', 'दुख'],
    ['seva', 'सेव'],
    ['nadee', 'नदी'],
    ['kitaab', 'किताब'],
    ['pustak', 'पुस्तक'],
    ['kshetra', 'क्षेत्र'],
    ['gyaan', 'ज्ञान'],
    ['shri', 'श्री'],
    ['vidyalaya', 'विद्यालय'],
    ['madad', 'मदद'],
  ]

  it('gives the Devanagari of a word typed in English letters', () => {
    for (const [roman, devanagari] of WORDS) expect(hindiSoundWord(roman), roman).toBe(devanagari)
  })

  it('keeps the long and the short vowel apart', () => {
    expect(hindiSoundWord('raam')).toBe('राम')
    expect(hindiSoundWord('ram')).toBe('रम')
    expect(hindiSoundWord('kaam')).toBe('काम')
    expect(hindiSoundWord('kam')).toBe('कम')
    expect(hindiSoundWord('gita')).not.toBe(hindiSoundWord('geeta'))
  })

  it('joins two consonants with a halant and writes a conjunct', () => {
    expect(hindiSoundWord('stri')).toBe('स्त्रि')
    expect(hindiSoundWord('tra')).toBe('त्र')
    expect(hindiSoundWord('ksha')).toBe('क्ष')
    expect(hindiSoundWord('shra')).toBe('श्र')
    expect(hindiSoundWord('gya')).toBe('ज्ञ')
    // A halant is a joining mark, never a letter of its own.
    expect(hindiSoundWord('stri')).toContain('\u094D')
  })

  it('writes every vowel sign once and in the right place', () => {
    expect(hindiSoundWord('ki')).toBe('कि')
    expect(hindiSoundWord('kee')).toBe('की')
    expect(hindiSoundWord('ku')).toBe('कु')
    expect(hindiSoundWord('koo')).toBe('कू')
    expect(hindiSoundWord('ke')).toBe('के')
    expect(hindiSoundWord('kai')).toBe('कै')
    expect(hindiSoundWord('ko')).toBe('को')
    expect(hindiSoundWord('kau')).toBe('कौ')
  })

  it('writes the danda for a typed bar and nothing else', () => {
    expect(hindiSoundWord('|')).toBe('।')
    expect(hindiSoundWord('||')).toBe('।।')
  })

  it('returns an English run exactly as it came', () => {
    // A word with a capital letter, a digit, an address mark or a file name is never turned into Devanagari.
    const untouched = [
      'SHARMA', 'Sharma', 'IPC', 'Section', 'advocate@example.com', 'https://example.com/a', 'orders.docx',
      '2026', 'writ123', '[[PARTY_1]]', '[PARTY_1]', '{name}', 'PARTY_1', 'U.P.', 'r/w', 'a_b',
    ]
    for (const text of untouched) expect(hindiSoundWord(text), text).toBe(text)
  })

  it('never throws on hostile input', () => {
    const hostile = ['', ' ', '\u0000', '\u094D', 'क', 'न्याय', 'a'.repeat(2000), '[[]]', '\\\\', '%s', '<script>']
    for (const text of hostile) expect(() => hindiSoundWord(text), JSON.stringify(text.slice(0, 20))).not.toThrow()
    expect(hindiSoundWord('')).toBe('')
    expect(hindiSoundWord(' ')).toBe(' ')
    expect(hindiSoundWord('क')).toBe('क')
    expect(hindiSoundWord('न्याय')).toBe('न्याय')
  })

  it('gives Devanagari for Devanagari-free input and never for a word it left alone', () => {
    for (const [roman] of WORDS) expect(hindiSoundWord(roman), roman).toMatch(DEVANAGARI)
    expect(hindiSoundWord('CRICKET')).not.toMatch(DEVANAGARI)
  })
})

describe('the scheme in plain words', () => {
  it('names itself and says which rules it explains', () => {
    expect(HINDI_SOUND_SCHEME.id).toBe('arzi-sound-v1')
    expect(HINDI_SOUND_SCHEME.name.trim()).not.toBe('')
    expect(HINDI_SOUND_SCHEME.about.length).toBeGreaterThanOrEqual(3)
    // The two things that stay in English and the danda are explained beside the sounds.
    expect(HINDI_SOUND_SCHEME.about).toContain('english')
    expect(HINDI_SOUND_SCHEME.about).toContain('danda')
    expect(new Set(HINDI_SOUND_SCHEME.about).size).toBe(HINDI_SOUND_SCHEME.about.length)
  })

  it('shows rows that really are what the scheme gives', () => {
    expect(HINDI_SOUND_SCHEME.rows.length).toBeGreaterThanOrEqual(8)
    const types = HINDI_SOUND_SCHEME.rows.map((row) => row.typed)
    expect(types).toContain('nyayalaya')
    expect(types).toContain('kal')
    for (const row of HINDI_SOUND_SCHEME.rows) {
      expect(hindiSoundWord(row.typed), row.typed).toBe(row.result)
      // A row whose typed word is left as it came (the capital letter row below) holds no Devanagari by design: only a
      // row that really reads a word has to show the letters it became.
      if (row.typed.toLowerCase() !== row.result.toLowerCase()) expect(row.result, row.typed).toMatch(DEVANAGARI)
    }
    // Every sound of the table is taught: the conjuncts of the brief are all in the help rows.
    const showed = HINDI_SOUND_SCHEME.rows.map((row) => row.result).join(' ')
    for (const conjunct of ['क्ष', 'त्र', 'ज्ञ', 'श्र']) expect(showed, conjunct).toContain(conjunct)
  })

  it('teaches the two things that stay in English and the danda', () => {
    const all = HINDI_SOUND_SCHEME.rows.map((row) => row.typed).join(' ')
    expect(all).toContain('|')
    // A word with a capital letter stays English, and the help says so in one of its rules.
    expect(HINDI_SOUND_SCHEME.rows.some((row) => row.typed === 'Kal' && row.result === 'Kal')).toBe(true)
  })
})
