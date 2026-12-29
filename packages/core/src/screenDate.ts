// One date as the SCREEN shows it: 5 Dec 1984 (Hindi: 5 दिसम्बर 1984). Stored values, date inputs and the printed
// paper are never changed by this file; only a screen line that holds a stored ISO date reads through it.
import { isIsoDate } from './drafts';
import type { UiLang } from './signaturesNext';
import { translate } from './i18n';

// The month names of the screen line, in calendar order (i18n-areas/screen_date.ts).
const MONTH_KEYS: readonly string[] = [
  'screen_date.month.jan', 'screen_date.month.feb', 'screen_date.month.mar', 'screen_date.month.apr',
  'screen_date.month.may', 'screen_date.month.jun', 'screen_date.month.jul', 'screen_date.month.aug',
  'screen_date.month.sep', 'screen_date.month.oct', 'screen_date.month.nov', 'screen_date.month.dec',
];

/**
 * The date written for reading: the day without a leading zero, the month in the screen's language, the year as
 * stored. A stored value that is not a real calendar date is shown as it stands, and an empty one as nothing.
 */
export const screenDateBy = (iso: string | null | undefined, word: (key: string) => string): string => {
  const text = typeof iso === 'string' ? iso.trim() : '';
  if (text === '') return '';
  if (!isIsoDate(text) || text.startsWith('0')) return text;
  const month = word(MONTH_KEYS[Number(text.slice(5, 7)) - 1] ?? '');
  return `${Number(text.slice(8, 10))} ${month} ${text.slice(0, 4)}`;
};

/** The same line with the interface language as the only argument. */
export const screenDate = (iso: string | null | undefined, lang: UiLang): string =>
  screenDateBy(iso, (key) => translate(lang, key));
