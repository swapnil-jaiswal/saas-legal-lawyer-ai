// Piece N-10-hindi-document. Fails today: every function is a stub and the settings data is null.
import { describe, expect, it } from 'vitest'
import { applyNumeralScript, hasDevanagari, toDevanagariDigits } from './devanagari'
import { HINDI_SETTINGS_DATA, parseLanguageSettings, styleFonts } from './draftLanguage'
import type { DraftLanguageSettings } from './signaturesNext'

const hindi = (): DraftLanguageSettings => {
  const r = parseLanguageSettings(HINDI_SETTINGS_DATA)
  if (!r.ok) throw new Error(r.errors.join('; '))
  return r.settings
}

describe('Devanagari numerals', () => {
  it.each([
    ['0123456789', '०१२३४५६७८९'], ['12', '१२'], ['10.', '१०.'], ['(a)', '(a)'], ['iv.', 'iv.'], ['A.', 'A.'],
    ['Para 3(b)', 'Para ३(b)'], ['५', '५'], ['', ''], ['१2', '१२'], ['٣', '٣'],
  ])('%s becomes %s', (input, out) => expect(toDevanagariDigits(input)).toBe(out))

  it('applies only for the devanagari script', () => {
    expect(applyNumeralScript('12.', 'latin')).toBe('12.')
    expect(applyNumeralScript('12.', 'devanagari')).toBe('१२.')
    expect(applyNumeralScript('(xii)', 'devanagari')).toBe('(xii)')
  })

  it('finds Devanagari text', () => {
    expect(hasDevanagari('याचिका')).toBe(true)
    expect(hasDevanagari('Writ petition ॐ')).toBe(true)
    expect(hasDevanagari('Writ petition')).toBe(false)
    expect(hasDevanagari('')).toBe(false)
    expect(hasDevanagari('१')).toBe(true)
  })
})

describe('draft language settings', () => {
  it('ships Hindi settings: Unicode, Mangal for Devanagari, Latin numerals by default, unconfirmed, legacy font off', () => {
    expect(hindi()).toEqual({
      kind: 'arzi-language', version: 1, language: 'hi', fontFamily: 'Times New Roman', complexScriptFont: 'Mangal',
      numeralScript: 'latin', legacyFont: { name: 'Shusha', enabled: false, warningKey: 'settings.legacy_font_warning' },
      confirmed: false,
    })
  })

  it('refuses a legacy font switched on, whatever else is right', () => {
    const raw = { ...hindi(), legacyFont: { name: 'Shusha', enabled: true, warningKey: 'settings.legacy_font_warning' } }
    expect(parseLanguageSettings(raw)).toEqual({ ok: false,
      errors: ['invalid language settings: legacyFont.enabled (legacy fonts are not supported)'] })
  })

  it.each([
    [null, 'invalid language settings: root (not an object)'],
    ['hi', 'invalid language settings: root (not an object)'],
  ])('refuses %s', (raw, error) => expect(parseLanguageSettings(raw)).toEqual({ ok: false, errors: [error] }))

  it('names each bad field', () => {
    const r = parseLanguageSettings({ ...hindi(), language: 'fr', numeralScript: 'roman', complexScriptFont: '',
      legacyFont: { name: 'Kruti', enabled: false, warningKey: 'settings.legacy_font_warning' } })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.errors).toEqual(expect.arrayContaining([
      'invalid language settings: language (unexpected value)',
      'invalid language settings: numeralScript (unexpected value)',
      'invalid language settings: complexScriptFont (not a font name)',
      'invalid language settings: legacyFont.name (unexpected value)',
    ]))
  })

  it('returns a copy, so editing the result never edits the shipped data', () => {
    const a = hindi()
    a.legacyFont.name = 'Shusha'
    ;(a as { complexScriptFont: string }).complexScriptFont = 'Other'
    expect(hindi().complexScriptFont).toBe('Mangal')
  })
})

describe('styleFonts', () => {
  it('keeps exactly the v1 fonts with no settings or English settings', () => {
    const v1 = { ascii: 'Times New Roman', hAnsi: 'Times New Roman', cs: 'Times New Roman', eastAsia: 'Times New Roman', bidiLang: null }
    expect(styleFonts(null, 'Times New Roman')).toEqual(v1)
    expect(styleFonts({ ...hindi(), language: 'en' }, 'Times New Roman')).toEqual(v1)
  })

  it('sets Devanagari in the complex-script font and marks the language for Hindi', () => {
    expect(styleFonts(hindi(), 'Times New Roman')).toEqual({ ascii: 'Times New Roman', hAnsi: 'Times New Roman',
      cs: 'Mangal', eastAsia: 'Times New Roman', bidiLang: 'hi-IN' })
    expect(styleFonts(hindi(), 'Book Face').ascii).toBe('Book Face')
  })
})
