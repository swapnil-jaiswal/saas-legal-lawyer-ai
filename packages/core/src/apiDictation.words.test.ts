// Rules of the personal words field: at most 40 words and 400 characters, letters, digits, spaces, dots and
// hyphens in any script only. Made-up words only.
import { describe, expect, it } from 'vitest'
import {
  DICTATION_WORDS_MAX_CHARS,
  DICTATION_WORDS_MAX_COUNT,
  isDictationWords,
} from './apiDictation'

describe('isDictationWords', () => {
  it('accepts plain words in Latin and Devanagari, digits, dots and hyphens', () => {
    expect(isDictationWords('District Court Meerut')).toBe(true)
    expect(isDictationWords('O Brien')).toBe(true)
    expect(isDictationWords('कानपुर नगर न्यायालय')).toBe(true)
    expect(isDictationWords('Court No. 4')).toBe(true)
    expect(isDictationWords('Shri-Ram 2026')).toBe(true)
  })

  it('accepts exactly 40 words and refuses 41', () => {
    const forty = Array.from({ length: DICTATION_WORDS_MAX_COUNT }, () => 'w').join(' ')
    expect(isDictationWords(forty)).toBe(true)
    expect(isDictationWords(`${forty} w`)).toBe(false)
  })

  it('accepts exactly 400 characters and refuses 401', () => {
    const ok = 'a'.repeat(DICTATION_WORDS_MAX_CHARS)
    expect(ok.length).toBe(DICTATION_WORDS_MAX_CHARS)
    expect(isDictationWords(ok)).toBe(true)
    expect(isDictationWords(`${ok}a`)).toBe(false)
  })

  it.each([
    ['empty', ''],
    ['comma', 'Court, Meerut'],
    ['newline', 'Court\nMeerut'],
    ['apostrophe', "O'Brien"],
    ['at sign', 'a@b'],
    ['underscore', 'a_b'],
    ['slash', 'a/b'],
    ['semicolon', 'a;b'],
    ['tab', 'Court\tMeerut'],
    ['emoji', 'Court 🙂'],
    ['non-string number', 12],
    ['non-string null', null],
    ['non-string object', { words: 'x' }],
  ])('refuses %s', (_name, value) => {
    expect(isDictationWords(value)).toBe(false)
  })

  it('counts a word once and ignores repeated spaces', () => {
    expect(isDictationWords('  Court   Meerut  ')).toBe(true)
    expect(isDictationWords(' '.repeat(500))).toBe(false)
  })
})
