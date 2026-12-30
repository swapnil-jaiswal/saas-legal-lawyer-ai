// A party's stand-in mark in saved or shown text. The app writes its own marks as exactly '[[PARTY_<n>]]'. A mark is
// put back as a name only when a section is saved, and only from the very mask map of that request: a mark written
// as the app writes it, in another letter case, with spaces or zero-width signs inside the brackets, in any script's
// digits, or with repeated underscores, becomes the name the map gives for that number. Everything else — a bare
// 'party_2', an underscore-joined word, ordinary text, a mark in another shape or for a number no party has — stays
// exactly as written. On screen a mark is shown as the app's words for a hidden name ("Hidden name 3"), never as raw
// code. The one normalisation of a text for marks is normaliseMarks (markText.ts).
import type { MaskMap } from './masking';
import { DOUBLE_BRACKETS, MARK_SPAN, markDigits, normaliseMarks } from './markText';

// Save-time and pre-check reading: only what the one shared pattern (markText.ts) reads as the whole
// double-bracketed text, as one mark whose word is PARTY and never RESPONDENT. Digits split by a space, a line
// break or an invisible sign, and a word split by spaces, are therefore no mark for saving either.
const partyDigits = (raw: string): string | null => {
  const whole = raw.match(MARK_SPAN);
  if (whole === null || whole.length !== 1 || whole[0] !== raw) return null;
  return /^\[\[PARTY/i.test(normaliseMarks(raw)) ? markDigits(raw) : null;
};

/** Replaces each double-bracketed party mark through `write`, which returns null to leave the mark as written. */
const replacePartyMarks = (text: string, write: (digits: string) => string | null): string =>
  text.replace(DOUBLE_BRACKETS, (raw: string) => {
    const digits = partyDigits(raw);
    if (digits === null) return raw;
    return write(digits) ?? raw;
  });

/** The token number a map entry stands for, or null for an entry that is not a party token. */
const numberOfToken = (token: string): number | null => {
  const match = /^\[\[PARTY_([0-9]+)\]\]$/.exec(normaliseMarks(token));
  return match === null ? null : Number(match[1] ?? '');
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
 * Before the checks: a double-bracketed party mark in another case, spacing or digits is written as the very token
 * the request's map holds for its number, so grounding reads the mask it knows; every other word stays as written.
 * The name is never put in before the checks.
 */
export const canonicalPartyMarks = (text: string, map: MaskMap): string => {
  if (typeof text !== 'string' || text === '') return text ?? '';
  const tokens = tokensByNumber(map);
  return replacePartyMarks(text, (digits) => tokens.get(Number(digits)) ?? null);
};

/**
 * Save-time: a double-bracketed party mark in another case, spacing or digits becomes the name the request's own map
 * gives for its number; every other word stays as written.
 */
export const settlePartyMarks = (text: string, map: MaskMap): string => {
  if (typeof text !== 'string' || text === '') return text ?? '';
  const names = new Map<number, string>();
  for (const entry of map.entries) {
    const number = numberOfToken(entry.token);
    if (number !== null && !names.has(number)) names.set(number, entry.original);
  }
  // Only a whole double-bracketed PARTY mark whose number the map holds is settled: nothing inside a longer bracket,
  // never RESPONDENT, and a number followed by a letter is no mark.
  return replacePartyMarks(text, (digits) => names.get(Number(digits)) ?? null);
};

/**
 * Screen-time: a party mark that is still in brackets in a stored text is shown as the app's words for a hidden
 * name, never as raw code. `hiddenName` gives those words for one number in the reader's language.
 */
export const hiddenPartyMarks = (text: string, hiddenName: (number: string) => string): string => {
  if (typeof text !== 'string' || text === '') return text ?? '';
  return text.replace(MARK_SPAN, (raw: string) => {
    const digits = markDigits(raw);
    return digits === null ? raw : hiddenName(digits);
  });
};
