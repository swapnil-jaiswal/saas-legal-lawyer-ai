// One normalisation of a text for party marks, so the export gate, the save-time settling and the readable views read
// a mark the same way. NFKC folds compatibility forms (fullwidth brackets and the fullwidth underscore among them),
// every Unicode decimal digit reads as 0-9, and inside brackets the spaces and invisible signs drop out. Invisible
// signs and spaces between two underscores drop out before runs of underscore fold to one. A mark is only a mark when
// the word before the number is one of the words the app itself writes for a mark and an underscore stands between
// the word and the number.

// The words the app itself writes for a mark. Another word before a number ("[[SECTION १]]") is ordinary text.
export const MARK_WORD = 'PARTY|RESPONDENT';

// Every character that prints nothing or as a blank: format characters, default-ignorable code points and the
// braille blank. One definition for every place a mark is read, stripped or matched.
export const INVISIBLE_CLASS = '\\p{Cf}\\p{Default_Ignorable_Code_Point}\\u2800';
const INVISIBLE = new RegExp(`[${INVISIBLE_CLASS}]`, 'gu');

// Brackets, ASCII or fullwidth (NFKC folds the fullwidth forms). An invisible sign may stand between the two halves
// of a pair, so "[[PARTY_1]\u200b]" and "[\u200b[PARTY_1]]" are still one bracket span.
const INV = `[${INVISIBLE_CLASS}]`;
const OPEN = '(?:\\[|［)';
const CLOSE = '(?:\\]|］)';
const OPEN_PAIR = `${OPEN}${INV}*${OPEN}`;
const CLOSE_PAIR = `${CLOSE}${INV}*${CLOSE}`;
// Every letter of a mark word may be split from the next by an invisible sign: "PAR\u200bTY_1" reads as PARTY_1.
// The mark words are matched in any letter case, and in capitals alone inside double brackets without an underscore.
const MARK_WORDS = `(?:${MARK_WORD.split('|').map((word) => word.split('').map((ch) => `[${ch.toLowerCase()}${ch.toUpperCase()}]`).join(`${INV}*`)).join('|')})`;
const CAPS_MARK_WORDS = `(?:${MARK_WORD})`;
// Between the word and its number: underscores (ASCII or fullwidth), invisible signs and spaces, with at least one
// underscore on the way, and at most five underscores so a long run cannot be slow; the underscore is required in
// every shape, so "[[Respondent 1]]" is ordinary text. A number followed by a letter is no mark.
const SEP = `[${INVISIBLE_CLASS}\\s]`;
const RUNS = `(?:(?:_|＿)${SEP}*){1,5}`;
const MARK_TAIL = `${SEP}*${RUNS}[\\p{Nd}]+(?!${INV}*(?!${INV})\\p{L})`;
const DOUBLE_MARK_SPAN = `${OPEN_PAIR}[${INVISIBLE_CLASS}\\s]*${MARK_WORDS}${MARK_TAIL}[${INVISIBLE_CLASS}\\s]*${CLOSE_PAIR}`;
// Capitals PARTY or RESPONDENT and a number inside double brackets, with a space or with nothing in place of the underscore.
const CAPS_DOUBLE_MARK_SPAN = `${OPEN_PAIR}[${INVISIBLE_CLASS}\\s]*${CAPS_MARK_WORDS}[${INVISIBLE_CLASS}\\s]*[\\p{Nd}]+(?!${INV}*(?!${INV})\\p{L})[${INVISIBLE_CLASS}\\s]*${CLOSE_PAIR}`;
const SINGLE_MARK_SPAN = `${OPEN}[${INVISIBLE_CLASS}\\s]*${MARK_WORDS}${MARK_TAIL}[${INVISIBLE_CLASS}\\s]*${CLOSE}`;
const BARE_MARK_SPAN = `(?<![\\p{L}\\p{N}_＿])${MARK_WORDS}${MARK_TAIL}`;
// One mark on the page: a double-bracket mark, a single-bracket mark, or a bare mark, never a bracket span that is not
// itself a mark (so a mark inside "[[Note: PARTY_1]]" is found on its own).
export const MARK_SPAN = new RegExp(`${DOUBLE_MARK_SPAN}|${CAPS_DOUBLE_MARK_SPAN}|${SINGLE_MARK_SPAN}|${BARE_MARK_SPAN}`, 'gu');
// A bracket span, for normalisation and for save-time settling of a mark inside one.
const DOUBLE_SPAN = new RegExp(`${OPEN_PAIR}[\\s\\S]{0,60}?${CLOSE_PAIR}`, 'gu');
const SINGLE_SPAN = new RegExp(`${OPEN}[^\\[\\]［］]{0,60}?${CLOSE}`, 'gu');
// A pair of double brackets in either width, for the save-time replacement.
export const DOUBLE_BRACKETS = new RegExp(`${OPEN_PAIR}[\\s\\S]{0,60}?${CLOSE_PAIR}`, 'gu');

// A mark after normalisation: double brackets, one pair of brackets or bare. The app writes PARTY_<n>; the underscore
// before the number is required in every shape, so ordinary text in brackets ("[Respondent 1]", "[Party 1]",
// "[[Respondent 1]]", "[[ Party 1 ]]") is not a mark. In double brackets alone, capitals PARTY or RESPONDENT and a
// number with a space or nothing in place of the underscore are a mark; in mixed case they are not.
const DOUBLE_MARK = /^\[\[(?:PARTY|RESPONDENT)_([0-9]+)\]\]$/i;
const DOUBLE_CAPS_MARK = /^\[\[(?:PARTY|RESPONDENT)([0-9]+)\]\]$/;
const SINGLE_MARK = /^\[(?:PARTY|RESPONDENT)_([0-9]+)\]$/i;
const BARE_MARK = /^(?:PARTY|RESPONDENT)_([0-9]+)$/i;

// The zero of the Unicode decimal digit of this character: its block is the run of decimal digits it stands in.
const digitValue = (char: string): string => {
  const code = char.codePointAt(0) ?? 0;
  let zero = code;
  while (zero > 0 && /\p{Nd}/u.test(String.fromCodePoint(zero - 1))) zero -= 1;
  return String(code - zero);
};

/** The text as marks are read: NFKC, every decimal digit as 0-9, and repeated underscores folded to one. */
export const normaliseMarks = (text: string): string => {
  if (typeof text !== 'string' || text === '') return text ?? '';
  const folded = text.normalize('NFKC').replace(/\p{Nd}/gu, digitValue);
  // Inside brackets only: every Unicode space and invisible sign drops out.
  const unwrapped = folded
    .replace(DOUBLE_SPAN, (mark) => mark.replace(INVISIBLE, '').replace(/\s+/gu, ''))
    .replace(SINGLE_SPAN, (mark) => mark.replace(INVISIBLE, '').replace(/\s+/gu, ''));
  // Invisible signs and spaces between two underscores drop out before the run folds to one underscore.
  return unwrapped
    .replace(new RegExp(`(?<=_)[\\s${INVISIBLE_CLASS}]+(?=_)`, 'gu'), '')
    .replace(/_+/g, '_');
};

/** The number of the mark in `raw`, or null when the text is not a mark. */
export const markDigits = (raw: string): string | null => {
  const normalised = normaliseMarks(raw);
  const match = DOUBLE_MARK.exec(normalised) ?? DOUBLE_CAPS_MARK.exec(normalised) ?? SINGLE_MARK.exec(normalised)
    ?? BARE_MARK.exec(normalised.replace(INVISIBLE, '').replace(/\s+/gu, ''));
  return match?.[1] ?? null;
};
