// A stored date (2026-10-13) in words for the screen, so a day and a month swapped in a date box are seen at once.
// It repeats the one date given: no period, no last day. Pure: no clock.
import type { UiLang } from './signaturesNext'
import { isIsoDate } from './drafts'
import { translate } from './i18n'

// The month names live in the catalogue (i18n-areas/facts.ts), in calendar order, so the line reads in the
// interface language like every other word on the screen.
const MONTH_KEYS: readonly string[] = [
  'facts.month.january', 'facts.month.february', 'facts.month.march', 'facts.month.april',
  'facts.month.may', 'facts.month.june', 'facts.month.july', 'facts.month.august',
  'facts.month.september', 'facts.month.october', 'facts.month.november', 'facts.month.december',
]

/**
 * "13 October 2026" in English, "13 अक्टूबर 2026" in Hindi; null for anything that is not a real calendar date.
 * The day is written as a person says it (no leading zero) and the year as it is stored, both in Latin digits.
 */
export const dateInWords = (iso: string, lang: UiLang): string | null => dateInWordsBy(iso, (key) => translate(lang, key))

/** The same line for a screen that is given its words by a function and not the language. */
export const dateInWordsBy = (iso: string, word: (key: string) => string): string | null => {
  // The same check the drafts use: 2026-02-31 and 2026-02-29 are not dates, so they get no words.
  // A date box holds 0002-01-01 for a moment while a year is typed: no words until the year has four digits.
  if (!isIsoDate(iso) || iso.startsWith('0')) return null
  const month = MONTH_KEYS[Number(iso.slice(5, 7)) - 1] ?? ''
  return `${Number(iso.slice(8, 10))} ${word(month)} ${iso.slice(0, 4)}`
}
