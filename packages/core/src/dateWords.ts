// A stored date (2026-10-13) in words for the screen, so a day and a month swapped in a date box are seen at once.
// It repeats the one date given: no period, no last day. Pure: no clock.
import type { UiLang } from './signaturesNext'

/** "13 October 2026" in English, "13 अक्टूबर 2026" in Hindi; null for anything that is not a real calendar date. */
export const dateInWords = (_iso: string, _lang: UiLang): string | null => { throw new Error('not built yet') }
