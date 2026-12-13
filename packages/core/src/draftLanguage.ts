// Draft language settings as template data and the style fonts they give (piece N-10-hindi-document). Pure.
import type { DraftLanguageSettings, NumeralScript, ParseLanguageSettingsFn, StyleFontsFn } from './signaturesNext'
import hindiSettings from './templateData/language-hi.v1.json'

/** The shipped Hindi settings as raw data, read from the template data file so an edit needs no code change. */
export const HINDI_SETTINGS_DATA: unknown = hindiSettings

const PREFIX = 'invalid language settings'
const err = (path: string, why: string): string => `${PREFIX}: ${path} (${why})`

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

// A font name is what Word accepts in w:rFonts: letters, digits, spaces and the punctuation real font families use.
// An empty name, a control character or an XML metacharacter outside that set is refused here, before it can reach
// the XML writer.
const FONT_NAME = /^[\p{L}\p{N} .&'"()_+-]{1,64}$/u
const isFontName = (value: unknown): value is string => typeof value === 'string' && FONT_NAME.test(value)

const LANGUAGES = ['en', 'hi'] as const
const NUMERAL_SCRIPTS = ['latin', 'devanagari'] as const
const LEGACY_NAME = 'Shusha'
const LEGACY_WARNING_KEY = 'settings.legacy_font_warning'

export const parseLanguageSettings: ParseLanguageSettingsFn = (raw) => {
  if (!isObject(raw)) return { ok: false, errors: [err('root', 'not an object')] }

  const errors: string[] = []

  if (raw.kind !== 'arzi-language') errors.push(err('kind', 'unexpected value'))
  if (raw.version !== 1) errors.push(err('version', 'unexpected value'))

  const language = raw.language
  if (!LANGUAGES.includes(language as (typeof LANGUAGES)[number])) errors.push(err('language', 'unexpected value'))

  if (!isFontName(raw.fontFamily)) errors.push(err('fontFamily', 'not a font name'))
  if (!isFontName(raw.complexScriptFont)) errors.push(err('complexScriptFont', 'not a font name'))

  const numeralScript = raw.numeralScript
  if (!NUMERAL_SCRIPTS.includes(numeralScript as (typeof NUMERAL_SCRIPTS)[number])) {
    errors.push(err('numeralScript', 'unexpected value'))
  }

  const legacy = raw.legacyFont
  if (!isObject(legacy)) {
    errors.push(err('legacyFont', 'not an object'))
  } else {
    if (legacy.name !== LEGACY_NAME) errors.push(err('legacyFont.name', 'unexpected value'))
    if (legacy.enabled === true) errors.push(err('legacyFont.enabled', 'legacy fonts are not supported'))
    else if (legacy.enabled !== false) errors.push(err('legacyFont.enabled', 'not a boolean'))
    if (legacy.warningKey !== LEGACY_WARNING_KEY) errors.push(err('legacyFont.warningKey', 'unexpected value'))
  }

  if (typeof raw.confirmed !== 'boolean') errors.push(err('confirmed', 'not a boolean'))

  if (errors.length > 0) return { ok: false, errors }

  // A fresh object every call: the caller may edit what it gets back without touching the shipped file or a
  // previous result.
  const settings: DraftLanguageSettings = {
    kind: 'arzi-language',
    version: 1,
    language: language as DraftLanguageSettings['language'],
    fontFamily: raw.fontFamily as string,
    complexScriptFont: raw.complexScriptFont as string,
    numeralScript: numeralScript as DraftLanguageSettings['numeralScript'],
    legacyFont: { name: LEGACY_NAME, enabled: false, warningKey: LEGACY_WARNING_KEY },
    confirmed: raw.confirmed === true,
  }
  return { ok: true, settings }
}

export const styleFonts: StyleFontsFn = (settings, latinFont) => {
  const ltr = { ascii: latinFont, hAnsi: latinFont, eastAsia: latinFont }
  if (settings === null || settings.language === 'en') return { ...ltr, cs: latinFont, bidiLang: null }
  return { ...ltr, cs: settings.complexScriptFont, bidiLang: 'hi-IN' }
}

/**
 * The numerals one draft asks for, read from the draft itself and never from the settings screen: Devanagari only when
 * the draft is Hindi and its own stored choice says so. A version 1 matter names neither, so it keeps the digits its
 * labels already hold, and a draft made in Hindi with Latin numerals prints Latin numerals however the settings change.
 */
export const draftNumerals = (m: { draftLanguage?: 'en' | 'hi'; draftNumerals?: NumeralScript }): NumeralScript =>
  (m.draftLanguage === 'hi' && m.draftNumerals === 'devanagari' ? 'devanagari' : 'latin')

/**
 * The language settings one draft's file is written with: the shipped Hindi settings when the draft is Hindi, carrying
 * the numerals that draft chose. None for an English draft and for every version 1 matter, whose file is written
 * exactly as before. A settings file that does not parse gives none as well: no font is ever guessed.
 */
export const languageSettingsFor = (m: { draftLanguage?: 'en' | 'hi'; draftNumerals?: NumeralScript }): DraftLanguageSettings | null => {
  if (m.draftLanguage !== 'hi') return null
  const parsed = parseLanguageSettings(HINDI_SETTINGS_DATA)
  return parsed.ok ? { ...parsed.settings, numeralScript: draftNumerals(m) } : null
}
