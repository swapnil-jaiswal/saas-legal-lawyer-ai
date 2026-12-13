// The language and the numerals one draft asks for, read from the draft itself. Every name and every value here is
// made up for the test.
import { describe, expect, it } from 'vitest'
import { HINDI_SETTINGS_DATA, draftNumerals, languageSettingsFor, parseLanguageSettings } from './draftLanguage'

describe('the numerals of one draft', () => {
  it('are Latin for a Hindi draft that did not ask for Devanagari, as the shipped settings say', () => {
    // The shipped Hindi settings file asks for Latin numerals: the language alone never decides.
    const shipped = parseLanguageSettings(HINDI_SETTINGS_DATA)
    expect(shipped.ok ? shipped.settings.numeralScript : 'unreadable').toBe('latin')
    expect(draftNumerals({ draftLanguage: 'hi' })).toBe('latin')
  })

  it('are Devanagari when the draft is Hindi and asked for them', () => {
    expect(draftNumerals({ draftLanguage: 'hi', draftNumerals: 'devanagari' })).toBe('devanagari')
  })

  it('are Latin for an English draft, however its numerals flag was stored', () => {
    expect(draftNumerals({ draftLanguage: 'en', draftNumerals: 'devanagari' })).toBe('latin')
    expect(draftNumerals({ draftNumerals: 'devanagari' })).toBe('latin')
  })

  it('are Latin for a version 1 matter, which names neither', () => {
    expect(draftNumerals({})).toBe('latin')
  })

  it('are Latin for a stored value this build does not know', () => {
    const stored: unknown = { draftLanguage: 'hi', draftNumerals: 'roman' }
    expect(draftNumerals(stored as { draftLanguage: 'hi'; draftNumerals: 'devanagari' })).toBe('latin')
  })
})

describe('the language settings of one draft', () => {
  it('are none for an English draft and for every version 1 matter', () => {
    expect(languageSettingsFor({})).toBeNull()
    expect(languageSettingsFor({ draftLanguage: 'en' })).toBeNull()
    // The flag alone is not enough: without the language there is no Hindi file.
    expect(languageSettingsFor({ draftNumerals: 'devanagari' })).toBeNull()
  })

  it('are the shipped Hindi settings, carrying the numerals the draft chose', () => {
    const settings = languageSettingsFor({ draftLanguage: 'hi', draftNumerals: 'devanagari' })
    expect(settings?.language).toBe('hi')
    expect(settings?.numeralScript).toBe('devanagari')
    // The fonts are the shipped file's own, so an edit of that file needs no code change.
    const shipped = parseLanguageSettings(HINDI_SETTINGS_DATA)
    expect(settings?.complexScriptFont).toBe(shipped.ok ? shipped.settings.complexScriptFont : 'unreadable')
  })

  it('keep the shipped numerals when the draft asked for nothing else', () => {
    expect(languageSettingsFor({ draftLanguage: 'hi' })?.numeralScript).toBe('latin')
  })

  it('are a fresh object every time, so one draft can never change another', () => {
    const first = languageSettingsFor({ draftLanguage: 'hi' })
    const second = languageSettingsFor({ draftLanguage: 'hi' })
    expect(first).not.toBe(second)
    expect(first).toEqual(second)
  })
})
