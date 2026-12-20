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
      // Brand names stay in Latin letters in Hindi; every other word is Devanagari.
      expect(entry.hi.replace(/(Arzi|Cloudflare)/g, '').replace(PARAM, ''), `${key}.hi`).not.toMatch(/[A-Za-z]/)
      expect(entry.en, key).not.toMatch(DEVANAGARI)
      // Hindi sentences end with the danda, never with a Latin full stop.
      expect(entry.hi, `${key}.hi`).not.toContain('.')
      expect(entry.hi, key).not.toBe(entry.en)
      expect(params(entry.hi), key).toEqual(params(entry.en))
    }
  })

  it('keeps the first-use notice word for word', () => {
    expect(translate('en', 'dictation.notice.text')).toBe(
      'Your speech is sent in short parts through Arzi\'s server to Cloudflare\'s speech service to be turned into text. '
      + 'Arzi does not store the sound. Names you speak are not masked in the sound. '
      + 'Personal words you save for dictation are kept in this browser for this account and sent with each dictated piece to help the speech service in English and Hindi. '
      + 'Arzi\'s server counts the seconds used each day. Cloudflare handles the sound under its own terms for that service. '
      + 'Please check the text.',
    )
  })

  it('says personal words are kept in this browser for this account and sent with each piece in English and Hindi', () => {
    const en = translate('en', 'dictation.notice.text')
    const hi = translate('hi', 'dictation.notice.text')
    expect(en).toContain(
      'Personal words you save for dictation are kept in this browser for this account and sent with each dictated piece to help the speech service in English and Hindi.',
    )
    expect(hi).toContain('इसी ब्राउज़र में इस खाते के लिए रखे जाते हैं')
    expect(hi).toContain('अंग्रेज़ी और हिंदी में')
    expect(hi).toContain('हर हिस्से के साथ')
  })

  it('names Cloudflare, warns that spoken names are not masked, and states storing as the privacy page does', () => {
    const en = translate('en', 'dictation.notice.text')
    const hi = translate('hi', 'dictation.notice.text')
    for (const claim of [
      "Cloudflare's speech service",
      'Arzi does not store the sound.',
      'Names you speak are not masked in the sound.',
      'Cloudflare handles the sound under its own terms for that service.',
    ]) expect(en, `${claim} is missing`).toContain(claim)
    // "It is not stored" spoke for Cloudflare too, which Arzi cannot do.
    expect(en).not.toContain('It is not stored')
    expect(hi).toContain('Cloudflare')
    expect(hi).toContain('संग्रहीत नहीं')
    expect(hi).toContain('छिपाए नहीं जाते')
    expect(hi).not.toContain('संग्रहीत नहीं किया जाता।')
  })

  it('uses the screen term for dictation in every Hindi word, never डिक्टेशन', () => {
    for (const [key, entry] of Object.entries(dictationWords)) {
      expect(entry.hi, key).not.toContain('डिक्टेशन')
    }
  })

  it('names the foot Undo for the box it undoes in both languages', () => {
    expect(translate('en', 'dictation.bar.undo_insert_into')).toBe('Undo insert into {label}')
    expect(translate('hi', 'dictation.bar.undo_insert_into')).toBe('{label} में जोड़ना वापस लें')
  })

  it('tells the advocate to stop first for a retry or drop while the microphone is still on, in both languages', () => {
    expect(translate('en', 'dictation.error.still_recording')).toBe('Stop first, then try that part again.')
    expect(translate('hi', 'dictation.error.still_recording')).toBe('पहले रोकें, फिर उस हिस्से पर फिर कोशिश करें।')
  })

  it('names the three language choices', () => {
    expect(translate('en', 'dictation.language.en')).toBe('English')
    expect(translate('en', 'dictation.language.hi')).toBe('Hindi (beta)')
    expect(translate('en', 'dictation.language.mix')).toBe('Mixed')
    expect(translate('hi', 'dictation.language.hi')).toBe('हिंदी (बीटा)')
  })
})
