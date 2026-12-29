// A written date that no calendar holds (31.02.2020), for the quiet note beside a row of the list of dates. It speaks
// only of a box that is one clear full date and nothing else: a day, a month and a four-digit year. A short year, a
// date among other words and a half-typed date are left alone. It stops nothing and changes no word.
import { asciiDigits } from './printedTexts';
import { MONTH_NAMES, MONTH_NAMES_HI } from './monthNames';
import { withoutDateLead } from './dateLeadIn';
import { HINDI_ERA, HINDI_ERA_WORD } from './hindiEra';

const MONTHS = MONTH_NAMES.map((names, at) => [...names, ...MONTH_NAMES_HI[at] ?? []].map((name) => name.normalize('NFD')));
const WORD = `(${MONTHS.flat().join('|')})\\.?`;
const DAY = '(\\d{1,2})(?:st|nd|rd|th)?';
const YEAR = `${HINDI_ERA}((?:18|19|20|21)\\d{2})(?:\\s*${HINDI_ERA_WORD})?`;
const whole = (source: string): RegExp => new RegExp(`^${source}[.,;।]?$`, 'iu');

const NUMBERS = whole(`(\\d{1,2})([./-])(\\d{1,2})\\2${YEAR}`);
const YEAR_FIRST = whole('((?:18|19|20|21)\\d{2})-(\\d{1,2})-(\\d{1,2})');
const DAY_FIRST = whole(`${DAY}(?:\\s+(?:day\\s+of\\s+|of\\s+)?|-)${WORD}(?:[\\s,]+|-)${YEAR}`);
const MONTH_FIRST = whole(`${WORD}\\s+${DAY}[\\s,]+${YEAR}`);

const monthOf = (word = ''): number => MONTHS.findIndex((names) => names.includes(word.toLowerCase().normalize('NFC'))
  || names.includes(word.toLowerCase())) + 1;

const exists = (year: number, month: number, day: number): boolean =>
  month >= 1 && month <= 12 && day >= 1 && day <= new Date(Date.UTC(year, month, 0)).getUTCDate();

/** True when the whole text is a clear full date and the calendar holds no such day. */
export const noSuchDate = (text: string): boolean => {
  // Pasted text carries soft hyphens, zero-width marks and non-breaking spaces; none of them is part of the date.
  const t = withoutDateLead(asciiDigits(text).normalize('NFD').replace(/[\u00AD\u200B-\u200F\u2060\uFEFF]/gu, ''));
  let m = NUMBERS.exec(t);
  // Either order of day and month that makes a day is a day, as the reader of written dates takes it.
  if (m) return !exists(Number(m[4]), Number(m[3]), Number(m[1])) && !exists(Number(m[4]), Number(m[1]), Number(m[3]));
  m = YEAR_FIRST.exec(t);
  if (m) return !exists(Number(m[1]), Number(m[2]), Number(m[3]));
  m = DAY_FIRST.exec(t);
  if (m) return !exists(Number(m[3]), monthOf(m[2]), Number(m[1]));
  m = MONTH_FIRST.exec(t);
  return m !== null && !exists(Number(m[3]), monthOf(m[1]), Number(m[2]));
};
