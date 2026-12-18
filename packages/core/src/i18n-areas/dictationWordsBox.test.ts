// Words of the personal words box in both languages.
import { describe, expect, it } from 'vitest'
import { AREA_WORDS } from './index'
import { dictationWordsBoxWords } from './dictationWordsBox'
import { translate } from '../i18n'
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

  it('says the words are kept in this browser for this account and sent with each dictated piece in English and Hindi', () => {
    const en = translate('en', 'dictation_words_box.help')
    const hi = translate('hi', 'dictation_words_box.help')
    expect(en).toContain(
      'Kept in this browser for this account and sent with each dictated piece to help the speech service in English and Hindi.',
    )
    expect(en).not.toContain('Kept on this device only')
    expect(hi).toContain('इसी ब्राउज़र में इस खाते के लिए')
    expect(hi).toContain('अंग्रेज़ी और हिंदी में')
    expect(hi).not.toContain('केवल इसी डिवाइस पर')
  })
})
