import { describe, expect, it } from 'vitest'
import { AREA_WORDS } from './index'
import { dictationWords } from './dictation'
import { translate } from '../i18n'
import { UI_LANGS } from '../signaturesNext'

const DEVANAGARI = /[\u0900-\u097F]/
const PARAM = /\{([a-z_]+)\}/g
const params = (text: string): string[] => [...text.matchAll(PARAM)].map((match) => match[1]!).sort()

describe('dictation words', () => {
  it('is wired into the area catalogue', () => {
    expect(AREA_WORDS['dictation']).toBe(dictationWords)
  })

  it('holds both languages, Hindi in Devanagari and English without it, and never the same text twice', () => {
    for (const [key, entry] of Object.entries(dictationWords)) {
      expect(key).toMatch(/^dictation\./)
      for (const lang of UI_LANGS) expect(entry[lang].trim(), `${key}.${lang}`).not.toBe('')
      expect(entry.hi, key).toMatch(DEVANAGARI)
      expect(entry.hi.replace(/Arzi/g, '').replace(PARAM, ''), `${key}.hi`).not.toMatch(/[A-Za-z]/)
      expect(entry.en, key).not.toMatch(DEVANAGARI)
      expect(entry.hi, key).not.toBe(entry.en)
      expect(params(entry.hi), key).toEqual(params(entry.en))
    }
  })

  it('keeps the first-use notice word for word', () => {
    expect(translate('en', 'dictation.notice.text')).toBe(
      'Your speech is sent to Arzi and on to its speech service to be turned into text. It is not stored. Please check the text.',
    )
  })

  it('has words for the waiting microphone in both languages', () => {
    expect(translate('en', 'dictation.live.waiting_mic')).toBe('Waiting for the microphone')
    expect(translate('hi', 'dictation.live.waiting_mic')).toMatch(DEVANAGARI)
  })

  it('names the three language choices', () => {
    expect(translate('en', 'dictation.language.en')).toBe('English')
    expect(translate('en', 'dictation.language.hi')).toBe('Hindi (beta)')
    expect(translate('en', 'dictation.language.mix')).toBe('Mixed')
    expect(translate('hi', 'dictation.language.hi')).toBe('हिंदी (बीटा)')
  })
})
