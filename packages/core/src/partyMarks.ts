// A party's stand-in mark in stored or shown text. The app's own tokens are exactly '[[PARTY_<n>]]', but a mark that
// came back from the model (or was typed by hand) may stand in another case, with spaces around the underscore or the
// number, with a Devanagari digit, with zero-width joiners, or with one bracket missing. A mark that names a party of
// the map comes back as that party's name; a mark that belongs to nobody becomes the app's blank to fill
// (parts.BLANK_DETAIL, the run of underscores the blank-left note before the download names), never raw code.
import { BLANK_DETAIL } from './parts';
import type { MaskMap } from './masking';

// 'PARTY', optional joiners/spaces, '_', optional joiners/spaces, digits (Latin or Devanagari), optional brackets.
// The mark stands on its own: no letter or digit directly beside it.
const GAP = '[ \\t\\u00a0\\u200b-\\u200d\\u2060\\u00ad]*';
const PARTY_MARK = new RegExp(
  `(?<![\\p{L}\\p{N}{])\\[{0,2}${GAP}PARTY${GAP}_${GAP}([0-9\\u0966-\\u096f]+)${GAP}\\]{0,2}(?![\\p{L}\\p{N}])`,
  'giu',
);

const digitsToLatin = (digits: string): string =>
  digits.replace(/[\u0966-\u096f]/gu, (digit) => String(digit.charCodeAt(0) - 0x0966));

export interface SettledMarks {
  readonly text: string;
  /** The marks that belonged to nobody, as they stood in the text. */
  readonly gaps: readonly string[];
}

/** The token number a map entry stands for, or null for an entry that is not a party token. */
const numberOfToken = (token: string): number | null => {
  const match = /^\[\[PARTY_(\d+)\]\]$/.exec(token);
  return match === null ? null : Number(match[1]);
};

/**
 * Every party stand-in mark in one text: a mark whose number a map entry holds is replaced by that entry's name, and
 * any other mark by the app's blank. One pass; the result has no party mark left in it.
 */
export const settlePartyMarks = (text: string, map: MaskMap): SettledMarks => {
  if (typeof text !== 'string' || text === '') return { text: text ?? '', gaps: [] };
  const names = new Map<number, string>();
  for (const entry of map.entries) {
    const number = numberOfToken(entry.token);
    if (number !== null && !names.has(number)) names.set(number, entry.original);
  }
  const gaps: string[] = [];
  const settled = text.replace(PARTY_MARK, (mark: string, digits: string) => {
    const name = names.get(Number(digitsToLatin(digits)));
    if (name !== undefined) return name;
    if (!gaps.includes(mark)) gaps.push(mark);
    return BLANK_DETAIL;
  });
  return { text: settled, gaps };
};
