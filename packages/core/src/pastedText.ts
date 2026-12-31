// One place for text pasted from Word, WhatsApp, a PDF or an e-mail: the marks that print nothing are taken out,
// the quotes and spaces of word processors are folded to plain signs, and the words themselves are never changed. A zero-width
// joiner or non-joiner between Devanagari letters is part of the spelling and stays.
//
// The same reading is used by the printed paper, the checks and the masker, so a pasted value is read one way
// everywhere and the stored text is never rewritten by a check.

const DEVANAGARI = /\p{Script_Extensions=Devanagari}/u;

// Only the joiners that shape a Devanagari letter are kept; a joiner in Latin text or beside a space draws nothing
// and is dropped with the other invisible signs.
const INVISIBLE_CHAR = /^[\p{Cf}\p{Default_Ignorable_Code_Point}\u2800]$/u;
const keepJoiners = (text: string): string => {
  const chars = Array.from(text);
  return chars.map((char, at) => {
    if (char === '\u200c' || char === '\u200d') {
      const before = chars[at - 1] ?? '';
      const after = chars[at + 1] ?? '';
      return DEVANAGARI.test(before) && DEVANAGARI.test(after) ? char : '';
    }
    return INVISIBLE_CHAR.test(char) ? '' : char;
  }).join('');
};

const SPACES = /[\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/g;
const QUOTES = /[\u2018\u2019\u201a\u201b\u02bc\u2032`\u00b4]/g;
const DOUBLE_QUOTES = /[\u201c\u201d\u201e\u201f\u00ab\u00bb]/g;
// Bullets of Word's Symbol and Wingdings lists: private-use codes that only those fonts draw.
const WORD_BULLET = /[\uf076\uf0a7\uf0b7\uf0d8\uf0fc]/g;
const WORD_BULLET_REPLACEMENT = '\u2022';

/**
 * Text as a pasted field keeps it: one line-ending form, the smart quotes of a word processor folded to plain signs,
 * non-breaking and other special spaces made ordinary spaces, and every invisible sign dropped except the
 * Devanagari joiners. Every visible letter, digit, mark, bullet, list number, table cell and line break stays;
 * the words themselves never change.
 */
export const cleanPastedText = (text: string): string => {
  if (typeof text !== 'string' || text === '') return text ?? '';
  return keepJoiners(text
    // eslint-disable-next-line no-control-regex -- a vertical tab and a form feed are line breaks of a paste
    .replace(/\r\n?|[\u000b\u000c\u0085\u2028\u2029]/gu, '\n')
    .replace(WORD_BULLET, WORD_BULLET_REPLACEMENT)
    .replace(SPACES, ' ')
    .replace(QUOTES, "'")
    .replace(DOUBLE_QUOTES, '"'));
};

/** The same text for a check that compares words: cleaned and with runs of space folded to one space. */
export const readablePastedText = (text: string): string =>
  cleanPastedText(text).replace(/\s+/gu, ' ').trim();

/** The typography of a pasted text folded, with the characters and layout otherwise left as stored. */
export const foldPastedPunctuation = (text: string): string =>
  typeof text !== 'string' || text === '' ? (text ?? '')
    : text.replace(QUOTES, "'").replace(DOUBLE_QUOTES, '"');
