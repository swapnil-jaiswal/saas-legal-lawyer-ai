// A party's stand-in mark in saved or shown text. The app writes its own marks as exactly '[[PARTY_<n>]]'. A mark is
// put back as a name only when a section is saved, and only from the very mask map of that request: a mark written
// exactly as the app writes it but in another letter case or with spaces inside the double brackets becomes the name
// the map gives for that number. Everything else — a bare 'party_2', an underscore-joined word, ordinary text, a mark
// in another shape or for a number no party has — stays exactly as written. On screen a mark that is still in double
// brackets is shown as the app's words for a hidden name ("Hidden name 3"), never as raw code.
import type { MaskMap } from './masking';

// 'PARTY', optional spaces inside the double brackets and around the underscore, Latin digits, in double brackets.
const DOUBLE_MARK = /\[\[[ \t\u00a0]*PARTY[ \t\u00a0]*_[ \t\u00a0]*(\d+)[ \t\u00a0]*\]\]/gi;

/** The token number a map entry stands for, or null for an entry that is not a party token. */
const numberOfToken = (token: string): number | null => {
  const match = /^\[\[PARTY_(\d+)\]\]$/.exec(token);
  return match === null ? null : Number(match[1]);
};

/** The tokens the map holds, by the number each names; the first entry of a number answers. */
const tokensByNumber = (map: MaskMap): Map<number, string> => {
  const tokens = new Map<number, string>();
  for (const entry of map.entries) {
    const number = numberOfToken(entry.token);
    if (number !== null && !tokens.has(number)) tokens.set(number, entry.token);
  }
  return tokens;
};

/**
 * Before the checks: a double-bracketed party mark in another case or with spaces inside the brackets is written as
 * the very token the request's map holds for its number, so grounding reads the mask it knows; every other word stays
 * as written. The name is never put in before the checks.
 */
export const canonicalPartyMarks = (text: string, map: MaskMap): string => {
  if (typeof text !== 'string' || text === '') return text ?? '';
  const tokens = tokensByNumber(map);
  return text.replace(DOUBLE_MARK, (mark: string, digits: string) => tokens.get(Number(digits)) ?? mark);
};

/**
 * Save-time: a double-bracketed party mark in another case or with spaces inside the brackets becomes the name the
 * request's own map gives for its number; every other word stays as written.
 */
export const settlePartyMarks = (text: string, map: MaskMap): string => {
  if (typeof text !== 'string' || text === '') return text ?? '';
  const names = new Map<number, string>();
  for (const entry of map.entries) {
    const number = numberOfToken(entry.token);
    if (number !== null && !names.has(number)) names.set(number, entry.original);
  }
  return text.replace(DOUBLE_MARK, (mark: string, digits: string) => names.get(Number(digits)) ?? mark);
};

/**
 * Screen-time: a party mark that is still in double brackets in a stored text is shown as the app's words for a
 * hidden name, never as raw code. `hiddenName` gives those words for one number in the reader's language.
 */
export const hiddenPartyMarks = (text: string, hiddenName: (number: string) => string): string => {
  if (typeof text !== 'string' || text === '') return text ?? '';
  return text.replace(DOUBLE_MARK, (_mark: string, digits: string) => hiddenName(digits));
};
