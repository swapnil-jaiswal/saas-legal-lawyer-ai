import { describe, expect, it } from 'vitest'
import { AREA_WORDS } from './index'
import { dictationMeterWords } from './dictationMeter'
import { translate } from '../i18n'
import { UI_LANGS } from '../signaturesNext'

const DEVANAGARI = /[\u0900-\u097F]/
const PARAM = /\{([a-z_]+)\}/g
const params = (text: string): string[] => [...text.matchAll(PARAM)].map((match) => match[1]!).sort()

describe('dictation meter words', () => {
  it('is wired into the area catalogue', () => {
    expect(AREA_WORDS['dictation_meter']).toBe(dictationMeterWords)
  })

  it('holds both languages, Hindi in Devanagari and English without it, and never the same text twice', () => {
    for (const [key, entry] of Object.entries(dictationMeterWords)) {
      expect(key).toMatch(/^dictation_meter\./)
      for (const lang of UI_LANGS) expect(entry[lang].trim(), `${key}.${lang}`).not.toBe('')
      expect(entry.hi, key).toMatch(DEVANAGARI)
      expect(entry.hi.replace(/Arzi/g, '').replace(PARAM, ''), `${key}.hi`).not.toMatch(/[A-Za-z]/)
      expect(entry.en, key).not.toMatch(DEVANAGARI)
      expect(entry.hi, key).not.toBe(entry.en)
      expect(params(entry.hi), key).toEqual(params(entry.en))
    }
  })

  it('says the whole minutes in both languages', () => {
    expect(translate('en', 'dictation_meter.minutes_left', { minutes: 5 })).toBe('5 minutes left today')
    expect(translate('en', 'dictation_meter.minute_left', { minutes: 1 })).toBe('1 minute left today')
    expect(translate('hi', 'dictation_meter.minutes_left', { minutes: 5 })).toMatch(DEVANAGARI)
  })

  it('has plain words for less than a minute, with no number in them', () => {
    expect(translate('en', 'dictation_meter.less_than_a_minute')).toBe('Less than a minute left today')
    expect(translate('hi', 'dictation_meter.less_than_a_minute')).toMatch(DEVANAGARI)
    expect(translate('en', 'dictation_meter.less_than_a_minute')).not.toMatch(/\d/)
  })
})
