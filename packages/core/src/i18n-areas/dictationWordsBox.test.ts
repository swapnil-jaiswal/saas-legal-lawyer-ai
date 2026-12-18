// Words of the personal words box in both languages.
import { describe, expect, it } from 'vitest'
import { AREA_WORDS } from './index'
import { dictationWordsBoxWords } from './dictationWordsBox'
import { UI_LANGS } from '../signaturesNext'

const DEVANAGARI = /[\u0900-\u097F]/

describe('dictation words box', () => {
  it('is wired into the area catalogue under its own prefix', () => {
    expect(AREA_WORDS['dictation_words_box']).toBe(dictationWordsBoxWords)
    for (const key of Object.keys(dictationWordsBoxWords)) {
      expect(key.startsWith('dictation_words_box.')).toBe(true)
    }
  })

  it('holds both languages, Hindi in Devanagari and English without it', () => {
    for (const [key, entry] of Object.entries(dictationWordsBoxWords)) {
      for (const lang of UI_LANGS) expect(entry[lang].trim(), `${key}.${lang}`).not.toBe('')
      expect(entry.hi, key).toMatch(DEVANAGARI)
      expect(entry.hi.replace(/\{([a-z_]+)\}/g, ''), key).not.toMatch(/[A-Za-z]/)
      expect(entry.en, key).not.toMatch(DEVANAGARI)
      expect(entry.hi, key).not.toBe(entry.en)
    }
  })
})
