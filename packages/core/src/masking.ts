import type { Party } from './matter';
import { MARK_SPAN, markDigits } from './markText';
import { replacePageLines } from './pageLines';
import { allPublicBodyWords, isReadablePhrase, publicBodyAnchor, PUBLIC_BODY_ALSO_NAMES } from './publicBodies';
// Stage-2 stubs. Each contract line is kept word for word as an overload signature.
// token format: [[PARTY_<n>]]; hidden: a word the advocate hid (hiddenWords.ts); guard: a hidden word added
// explicitly by addGuardEntries, kept beside a visible party's name or alias of the same key; typed: one more spelling
// of a number that another entry of the map hides, exactly as it stands in a text. A typed entry is never searched
// for: it only decides which token stands at a place that is hidden already, so the place comes back as typed.
export interface MaskEntry { original: string; token: string; hidden?: true; guard?: true; typed?: true }
export interface MaskMap {
  entries: MaskEntry[];
  // The app's own codes (citations, paragraph references). Masking never rewrites a span inside one of them.
  keepIds?: string[];
  // Exact words the guard keeps as left out: masking leaves them as typed and findUnmasked does not report them.
  // Only the guard writes this list.
  skip?: string[];
}

const KEEP_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const keepIdsOf = (map: MaskMap): string[] =>
  (Array.isArray(map.keepIds) ? map.keepIds : []).filter((id) => typeof id === 'string' && KEEP_ID.test(id));
const insideBraces = (text: string, at: number): boolean => {
  const open = text.lastIndexOf('{{', at);
  return open !== -1 && open > text.lastIndexOf('}}', at);
};
const TOKEN_PREFIX = '[[PARTY_';
const TOKEN_SUFFIX = ']]';
const TOKEN_EXACT = /^\[\[PARTY_[0-9\u0966-\u096f]+\]\]$/;
const TOKEN_REFERENCE = /\[\[PARTY_[0-9\u0966-\u096f]+\]\]/g;
const TOKEN_NAME = /PARTY_([0-9\u0966-\u096f]+)/gi;
const POSSESSIVE_TAIL = /['’]s$/i;
// One ending of the closed list may follow a hidden word written against it, and stays outside the token:
// "सागरने कहा" becomes "[[PARTY_2]]ने कहा" and comes back exactly. Only a hidden word takes one.
const HIDDEN_ENDINGS = 'ने|को|का|के|की|से|में|पर|तक|द्वारा|भी|ही';
// One or two of them, as caseNameForms.ts reads them: what that file takes as an ending must be one here too.
const HIDDEN_ENDING = `(?:['’]?(?:${HIDDEN_ENDINGS}|जी|ji|(?<=['’])s)){1,2}`;
const WHITESPACE_RUN = /\s+/gu;
const MARK = /^\p{M}$/u;
// A vowel sign, a virama or a nukta belongs to the word it follows, so a word never ends or starts at one.
const WORD_EDGE = '[\\p{L}\\p{M}\\p{N}]';
const WORD_START = /^[\p{L}\p{M}\p{N}]/u;
const WORD_END = /[\p{L}\p{M}\p{N}]$/u;
// A mark belongs to the word it follows, here too: a decomposed word is one word.
const LETTER_WORD = /[\p{L}][\p{L}\p{M}'’./-]*/gu;
// Zero-width characters that may sit inside a word: a conjunct joiner in Devanagari (ZWJ, ZWNJ), a word joiner
// (U+2060) and a soft hyphen. They are ignored when comparing and never removed from the advocate's text.
const JOINER = /[\u200c-\u200d\u2060\u00ad]/gu;
const JOINER_OPTIONAL = '[\u200c-\u200d\u2060\u00ad]*';
// The signs that draw nothing inside a word. A byte-order mark stays a separator.
const IN_WORD_OPTIONAL = '[\u200b-\u200d\u2060\u00ad]*';
const IN_WORD_INVISIBLE = /[\u200b-\u200d\u2060\u00ad]/gu;
// U+200B (zero-width space) and U+FEFF (byte-order mark) are not joiners: they separate words, so they are never
// part of a word edge, and a name directly beside one is a whole word. They are read as the space between two words.
const ZERO_WIDTH_SPACE_CLASS = '\\u200b\\ufeff';
// A word edge is never inside a word: a zero-width joiner belongs to the word it sits in, so a letter after one is
// still the same word ("Mirel<soft hyphen>ton" is not the name "Mirel").
const HEAD_EDGE = `(?<!${WORD_EDGE}${JOINER_OPTIONAL})`;
const TAIL_EDGE = `(?!${JOINER_OPTIONAL}${WORD_EDGE})`;
// The guard's edge is plain: it looks at the neighbouring character itself, never past a joiner. So a joiner can
// hide a name from the masker but never from the guard, and the text is refused rather than sent.
// A digit beside a name is no part of it either: a footnote number, a year in an email address or a file name.
const PLAIN_HEAD_EDGE = '(?<![\\p{L}\\p{M}])';
const PLAIN_TAIL_EDGE = '(?![\\p{L}\\p{M}])';
// A name's words may be joined by whitespace, and by the punctuation of an address, a path or a file name.
// A name the register itself spells with a full stop between its words ("Z. Quillfeather") matches that stop too.
// The joiners count as a gap between two words too.
const JOINERS_CLASS = '\\u200c\\u200d\\u2060\\u00ad';
const DOTTED_SEPARATOR = `[\\s\\u00a0._/\\-${ZERO_WIDTH_SPACE_CLASS}${JOINERS_CLASS}]+`;
// A name the register does not spell that way is not read across a full stop before a space: that stop ends a
// sentence, so "Mirel. Tandakar" is not the name "Mirel Tandakar". The stop stays in the text and the looser guard
// then refuses the text rather than letting the name through.
const PLAIN_SEPARATOR = `(?:[\\s\\u00a0_/\\-${ZERO_WIDTH_SPACE_CLASS}${JOINERS_CLASS}]|\\.(?!\\s)|(?<![\\p{L}\\p{M}\\p{N}])\\.)+`;
// The same two for a guard entry, where a joiner may stand among the marks between two words ("Pvt<joiner> Ltd").
const withJoiners = (separator: string): string => separator.replace(ZERO_WIDTH_SPACE_CLASS, ZERO_WIDTH_SPACE_CLASS + JOINERS_CLASS);
const SEPARATOR_RUN = /[\s\u00a0._/\-\u200b\ufeff]+/gu;
// The punctuation an alias carries at its own ends ("R."), kept in the pattern so unmask restores it.
const LEAD_PUNCTUATION = /^[^\p{L}\p{M}\p{N}]+/u;
const TRAIL_PUNCTUATION = /[^\p{L}\p{M}\p{N}]+$/u;
const FULL_STOP = /\./u;
// The last guard is deliberately looser than the masker: any run of characters that is neither a letter nor a digit.
const LOOSE_SEPARATOR = '[^\\p{L}\\p{N}]+';

// ---- What the eye reads ----
// The last guard compares names with the text as a person reads it, not as it is stored. Pasted text carries marks
// that draw nothing (direction marks, joiners, control characters from a PDF), strokes that only stretch a word
// (the kashida of Urdu type), words cut by a hyphen at a line end and headings set with a space between the letters.
const DRAWS_NOTHING = /[\p{Cf}\p{Cc}\p{Default_Ignorable_Code_Point}\u0640]/gu;
const DRAWS_NOTHING_BUT_LINES = /(?![\t\n\r])[\p{Cf}\p{Cc}\p{Default_Ignorable_Code_Point}\u0640]/gu;
const CUT_WORD = /(?<=[\p{L}\p{M}])(?:[-\u2010\u2011]\s*|[^\S\n]*\n\s*)(?=\p{L})/gu;
const JSON_ESCAPE = /\\(?:u([0-9a-fA-F]{4})|([bfnrt"\\/]))/g;
const ESCAPED: Readonly<Record<string, string>> = { b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };

// The guard reads the request body, where a line break is written as a backslash and a letter. Left like that, the
// letter would sit against the name after it and hide it.
const unescapeJson = (text: string): string => text.replace(JSON_ESCAPE, (_all, hex: string | undefined, short: string | undefined) =>
  hex !== undefined ? String.fromCharCode(Number.parseInt(hex, 16)) : (ESCAPED[short ?? ''] ?? short ?? ''));

const ENTITY = /&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|nbsp);/giu;
const PERCENT_RUN = /(?:%[0-9a-f]{2})+/giu;
const codePoint = (value: number): string => (value > 0 && value <= 0x10ffff ? String.fromCodePoint(value) : ' ');

/** Text as a link or a web page writes it: "Mirel%20Tandakar.pdf", "Mirel&nbsp;Tandakar". */
const decodeWeb = (text: string): string => text
  .replace(PERCENT_RUN, (run) => {
    try {
      return decodeURIComponent(run);
    } catch {
      return run.replace(/%([0-9a-f]{2})/giu, (_all, hex: string) => codePoint(Number.parseInt(hex, 16)));
    }
  })
  .replace(ENTITY, (_all, decimal: string | undefined, hex: string | undefined) =>
    decimal !== undefined ? codePoint(Number.parseInt(decimal, 10)) : hex !== undefined ? codePoint(Number.parseInt(hex, 16)) : ' ');

// What stands between the two halves of a name when a page ends or a table cell closes inside it.
const MARKUP_TAG = /<\/?[a-z][^<>]{0,200}>/giu;

/** The readings of one text. A name found in any of them is in the text. */
const readingsOf = (text: string): string[] => {
  const plain = decodeWeb(unescapeJson(text));
  const closed = plain.replace(DRAWS_NOTHING_BUT_LINES, '').normalize('NFC');
  // NFKC reads a ligature of a PDF (one character for "fi"), full-width letters and Arabic presentation forms.
  const readings = [
    text.normalize('NFC'),
    plain.normalize('NFC'),
    closed,                                                             // marks inside a word
    plain.replace(DRAWS_NOTHING, ' ').normalize('NFC'),                 // marks between two words
    closed.replace(CUT_WORD, ''),                                       // a word cut at a line end
    replacePageLines(closed.replace(/\r\n?/gu, '\n').replace(MARKUP_TAG, ' '), false),   // page numbers and page words
    replacePageLines(closed.replace(/\r\n?/gu, '\n').replace(MARKUP_TAG, ' '), true),    // and running titles too
  ];
  return [...new Set([...readings, ...readings.map((reading) => reading.normalize('NFKC'))])];
};

// A gap inside a name: a space, a tab, a line break or a dash, as a table, a line end or a heading in spaced letters
// leaves it. Only a name long enough not to turn up by chance in prose is looked for this way ("an and" is no Anand).
const GAP = '[\\s\\-\\u2010-\\u2015]{0,4}';
const lettersOf = (text: string): string =>
  text.replace(DRAWS_NOTHING, '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N}]/gu, '');

/** The name's letters with a gap allowed anywhere, or null for a name too short to be read that way. */
const gappedPattern = (original: string): string | null => {
  const letters = Array.from(lettersOf(original));
  return letters.length < 6 ? null : PLAIN_HEAD_EDGE + letters.map(escapeRegExp).join(GAP) + PLAIN_TAIL_EDGE;
};

// What Indian drafting hangs on a name without a space: -ji, a plural, a Hindi postposition.
const NAME_SUFFIX = '(?:ji|jee|s|es|\u091c\u0940|\u0928\u0947|\u0915\u094b|\u0915\u093e|\u0915\u0940|\u0915\u0947|\u0938\u0947|\u092e\u0947\u0902|\u092a\u0930)';
const LETTER = '[\\p{L}\\p{M}]';

/**
 * The name set against other characters: a footnote digit, a file name, an email address, a space lost in a paste.
 * A name of two words or more is not part of another word by chance, so it is found with letters on either side.
 * A single word may be the start of somebody else's name ("Ramesh" in "Rameshwar"), so only digits and the usual
 * endings may follow it. Null for a name too short to be read this way.
 */
const gluedPattern = (original: string): string | null => {
  if (Array.from(lettersOf(original)).length < 6) return null;
  const words = matchForm(original).split(/[^\p{L}\p{M}\p{N}']+/u).filter((word) => word !== '');
  const body = words.map((word) => wordPattern(word, true)).join('[^\\p{L}]*');
  // An initial at either end fits the start of any other word ("Rovan S." in "Rovan Stone").
  const whole = words.length > 1 && [words[0]!, words[words.length - 1]!].every((word) => Array.from(lettersOf(word)).length >= 3);
  return whole ? body : `(?<!${LETTER})${body}${NAME_SUFFIX}?(?!${LETTER})`;
};

const tokenFor = (n: number): string => `${TOKEN_PREFIX}${String(n)}${TOKEN_SUFFIX}`;

// Two spellings of one name differ only in case, whitespace, Unicode form and invisible joiners, so both sides are
// compared in this form.
const collapse = (text: string): string => text.normalize('NFC').replace(WHITESPACE_RUN, ' ').trim();
// The comparison form also reads an address separator as the space between two words: "mirel.tandakar" is "mirel tandakar".
// An apostrophe is one character however a word processor sets it: D'Sorvil and D’Sorvil are the same name.
const APOSTROPHE = /['\u2018\u2019\u02bc`\u00b4]/gu;
const ANY_APOSTROPHE = '[\'\\u2018\\u2019\\u02bc`\\u00b4]';
const matchForm = (text: string): string =>
  text.normalize('NFC').replace(JOINER, '').replace(APOSTROPHE, "'").replace(SEPARATOR_RUN, ' ').trim();
const keyOf = (text: string): string => matchForm(text).toLowerCase();
// The keys one text can be stored under: as typed, and with its joiners read as a space or as nothing.
const keyCandidates = (text: string): string[] => {
  const keys: string[] = [];
  for (const variant of [text, text.replace(JOINER, ' '), text.replace(IN_WORD_INVISIBLE, '')]) {
    const key = keyOf(variant);
    if (key !== '' && !keys.includes(key)) keys.push(key);
  }
  return keys;
};
/** The form in which two spellings of one name are compared: case, spacing, joiners and address separators folded. */
export const compareForm = (text: string): string => keyOf(text);
const NUKTA = /\u093c/gu;
// The spelling read without its nukta: a whole form is compared with the text this way too.
const withoutNukta = (text: string): string => text.normalize('NFD').replace(NUKTA, '').normalize('NFC');

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

// A fold of a text to the characters one kind of pattern looks for, one character per code point, with case folded
// for letters and the Devanagari digits read as ASCII for digits. Every pattern the masker and the guard build holds
// the letters of the name it matches in that order, or the digits of a number, with joiners, separators or other
// characters possibly between them; this fold keeps a position map so the work of one entry is done only where its
// characters can stand, not over the whole text.
type FoldMode = 'letter' | 'digit';
const squeezeOf = (text: string, mode: FoldMode): { text: string; starts: number[]; ends: number[] } => {
  let out = '';
  const starts: number[] = [];
  const ends: number[] = [];
  let at = 0;
  while (at < text.length) {
    const code = text.codePointAt(at) as number;
    const char = String.fromCodePoint(code);
    const width = char.length;
    const ascii = code >= 0x966 && code <= 0x96f ? String.fromCharCode(code - 0x966 + 0x30) : null;
    const folded = mode === 'letter' ? char.toLowerCase() : (ascii ?? char);
    for (const piece of Array.from(folded)) {
      const keep = mode === 'letter' ? /^\p{L}$/u.test(piece) : /^\p{N}$/u.test(piece);
      if (keep) {
        for (let unit = 0; unit < piece.length; unit += 1) {
          out += piece.charAt(unit);
          starts.push(at);
          ends.push(at + width);
        }
      }
    }
    at += width;
  }
  return { text: out, starts, ends };
};
const lettersOfKey = (text: string): string => squeezeOf(text, 'letter').text;
const digitsOfKey = (text: string): string => squeezeOf(text, 'digit').text;
interface Needle { mode: FoldMode; text: string }
const needlesOf = (text: string): Needle[] => {
  const needles: Needle[] = [];
  const letters = lettersOfKey(text);
  if (letters !== '') needles.push({ mode: 'letter', text: letters });
  const digits = digitsOfKey(text);
  if (digits !== '') needles.push({ mode: 'digit', text: digits });
  return needles;
};
const GRAM = 4;
const gramIndexFor = (squeezed: string, wanted: ReadonlySet<string>): Map<string, number[]> => {
  const map = new Map<string, number[]>();
  for (let at = 0; at + GRAM <= squeezed.length; at += 1) {
    const gram = squeezed.slice(at, at + GRAM);
    if (!wanted.has(gram)) continue;
    const list = map.get(gram);
    if (list === undefined) map.set(gram, [at]);
    else list.push(at);
  }
  return map;
};
const occurrencesOf = (squeezed: string, needle: string,
  grams: Map<string, number[]> | null): number[] => {
  const found: number[] = [];
  if (needle === '') return found;
  if (grams === null || needle.length < GRAM) {
    let at = squeezed.indexOf(needle);
    while (at !== -1) {
      found.push(at);
      at = squeezed.indexOf(needle, at + 1);
    }
    return found;
  }
  const positions = grams.get(needle.slice(0, GRAM));
  if (positions === undefined) return found;
  for (const at of positions) if (squeezed.startsWith(needle, at)) found.push(at);
  return found;
};
const prefers = (wanted: Set<string>, needles: readonly Needle[]): void => {
  for (const { text } of needles) if (text.length >= GRAM) wanted.add(text.slice(0, GRAM));
};
// A pattern is tried only on a window around the place its letters stand, wide enough for the longest spelling the
// pattern holds. A match is used only when it overlaps that place and stands clear of the window's cut edges, so the
// lookbehind and lookahead see the same characters as in the whole text.
const WINDOW_EDGE = 16;
const matchesAround = (haystack: string, source: RegExp, start: number, end: number,
  margin: number): { from: number; to: number }[] => {
  const sliceStart = Math.max(0, start - margin);
  const sliceEnd = Math.min(haystack.length, end + margin);
  const slice = haystack.slice(sliceStart, sliceEnd);
  const found: { from: number; to: number }[] = [];
  const flags = source.flags.includes('g') ? source.flags : `${source.flags}g`;
  for (const match of slice.matchAll(new RegExp(source.source, flags))) {
    const from = (match.index ?? 0) + sliceStart;
    const to = from + match[0].length;
    if (to === from) continue;
    if (sliceStart > 0 && from < sliceStart + WINDOW_EDGE) continue;
    if (sliceEnd < haystack.length && to > sliceEnd - WINDOW_EDGE) continue;
    if (!(from < end && to > start)) continue;
    found.push({ from, to });
  }
  return found;
};

// The regex flags "iu" fold more code points together than toLowerCase() does: an entry or a text holding one of these
// code points can be found by the whole-text pattern and missed by a needle folded with toLowerCase(), so such an
// entry or text is searched whole. The ASCII letters S and s are left out on purpose: toLowerCase() already folds them
// together, and the code points they fold with apart from that (U+017F long s, U+1E9B, U+1E60, U+1E61) are in the set,
// so a pair that the two foldings treat differently always holds one listed code point on the entry's or the text's
// side. Listing S and s would send every English text to the slow whole-text search.
const REGEX_FOLD_DIFFERS = new Set<number>([
  0x00b5, 0x017f, 0x0345, 0x0390, 0x0392, 0x0395, 0x0398, 0x0399, 0x039a, 0x039c, 0x03a0, 0x03a1,
  0x03a3, 0x03a6, 0x03b0, 0x03b2, 0x03b5, 0x03b8, 0x03b9, 0x03ba, 0x03bc, 0x03c0, 0x03c1, 0x03c2, 0x03c3, 0x03c6,
  0x03d0, 0x03d1, 0x03d5, 0x03d6, 0x03f0, 0x03f1, 0x03f4, 0x03f5, 0x0412, 0x0414, 0x041e, 0x0421, 0x0422, 0x042a,
  0x0432, 0x0434, 0x043e, 0x0441, 0x0442, 0x044a, 0x0462, 0x0463, 0x1c80, 0x1c81, 0x1c82, 0x1c83, 0x1c84, 0x1c85,
  0x1c86, 0x1c87, 0x1c88, 0x1e60, 0x1e61, 0x1e9b, 0x1fbe, 0x1fd3, 0x1fe3, 0xa64a, 0xa64b, 0xfb05, 0xfb06,
]);
const foldsApart = (text: string): boolean => {
  for (const char of text) if (REGEX_FOLD_DIFFERS.has(char.codePointAt(0) as number)) return true;
  return false;
};
// Superscript, circled and other numeric forms outside the decimal digits: a numeric needle drops them while the
// squeezed text keeps them.
const OTHER_NUMBER = /\p{No}/u;
// The one-pass search looks at a window of at least 600 characters around a needle occurrence and keeps matches clear
// of the window's cut edges, so a run this long of characters that are not letters, marks or numbers (spaces, hyphens,
// dots, joiners, anything a name's words may be split by) can leave a match outside it.
const LONG_GAP = /[^\p{L}\p{M}\p{N}]{500,}/u;
const needsWholeText = (text: string): boolean => foldsApart(text) || OTHER_NUMBER.test(text) || LONG_GAP.test(text);

// Joiners may sit between any two characters of a word: the pattern allows them, the key ignores them.
// The guard is looser still: every invisible character may sit between the letters of a name's word, because on
// screen the word reads whole and a name split that way is a name in the text.
const GUARD_JOINER_OPTIONAL = '[\u200b-\u200d\u2060\ufeff\u00ad]*';
// A word of a guard entry may also be cut by a soft hyphen at a line end.
const SOFT_CUT = /\u00ad[^\S\n]*\r?\n\s*/gu;
const CUT_OPTIONAL = `(?:${IN_WORD_OPTIONAL}(?:(?<=\u00ad)[^\\S\\n]*\\r?\\n[^\\S\\n]*)?)`;
const wordPattern = (word: string, loose = false, cut = false): string =>
  Array.from(word).map((char) => (char === "'" ? ANY_APOSTROPHE : escapeRegExp(char)))
    .join(loose ? GUARD_JOINER_OPTIONAL : cut ? CUT_OPTIONAL : IN_WORD_OPTIONAL);

// A name matches as a whole word, whatever way its spaces are typed. A name is not a prefix of a longer word.
// The word edges come from the letters the pattern really matches, never from the punctuation an alias carries, so
// "R." matches a stand-alone "R." and not the R of "Records". The punctuation at an alias's own ends is matched as
// typed, so unmask puts back exactly the characters mask took out. The guard passes loose = true: it accepts any
// non-letter run between the words and leaves an alias's end punctuation optional.
const namePattern = (original: string, loose = false, endings = false): string => {
  const base = collapse(endings ? original.replace(SOFT_CUT, '') : original);
  const form = matchForm(base);
  const lead = loose ? '' : (base.match(LEAD_PUNCTUATION)?.[0] ?? '');
  const trail = loose ? '' : (base.match(TRAIL_PUNCTUATION)?.[0] ?? '');
  const middle = base.slice(lead.length, base.length - trail.length);
  const separator = loose ? LOOSE_SEPARATOR : FULL_STOP.test(middle) ? DOTTED_SEPARATOR : PLAIN_SEPARATOR;
  const between = endings && !loose ? withJoiners(separator) : separator;
  const pattern = form.split(' ').filter((word) => word !== '').map((word) => wordPattern(word, loose, endings)).join(between);
  const head = lead === '' && WORD_START.test(form) ? (loose ? PLAIN_HEAD_EDGE : HEAD_EDGE) : '';
  const tail = trail === '' && WORD_END.test(form) ? (loose ? PLAIN_TAIL_EDGE : TAIL_EDGE) : '';
  const joined = endings && trail === '' && tail !== '' ? `(?=(?:${HIDDEN_ENDING})?${tail})` : tail;
  return head + escapeRegExp(lead) + pattern + escapeRegExp(trail) + joined;
};

interface Shadow { text: string; from: number[]; to: number[] }

// NFC can change the length of a text (U+095B and U+0959 decompose, a decomposed Latin vowel composes), so a match is
// found on a normalised copy and its offsets are carried back to the text the caller shows. A match therefore never
// splits a base character from the marks that follow it, and the text outside a match keeps every character as typed.
const shadowOf = (text: string): Shadow => {
  const whole = text.normalize('NFC');
  if (whole === text) {
    // Already NFC: the offsets are the text's own, so nothing is copied and nothing moves.
    const from: number[] = [];
    const to: number[] = [];
    for (let i = 0; i < text.length; i += 1) {
      from.push(i);
      to.push(i + 1);
    }
    return { text, from, to };
  }
  let out = '';
  const from: number[] = [];
  const to: number[] = [];
  let at = 0;
  while (at < text.length) {
    let end = at;
    while (end < text.length) {
      const next = text.codePointAt(end) as number;
      const char = String.fromCodePoint(next);
      if (end > at && !MARK.test(char)) break;
      end += char.length;
    }
    const piece = text.slice(at, end).normalize('NFC');
    for (let i = 0; i < piece.length; i += 1) {
      from.push(at);
      to.push(end);
    }
    out += piece;
    at = end;
  }
  return { text: out, from, to };
};

interface HiddenPattern { source: string; token: string; needles: Needle[]; margin: number; wholeText: boolean;
  digits: string | null }   // digits: a pure ASCII number the guard and the masker read without a pattern
interface AltAlias { token: string; ownWords: ReadonlySet<string> }
interface Matcher {
  keep: string[];
  regex: RegExp | null; byKey: Map<string, string>; hidden: HiddenPattern[];
  hiddenKeys: Map<string, string>;   // a hidden word in this very spelling keeps its own token
  alt: Map<string, AltAlias>;
  exact: Map<string, string>;        // a spelling the map holds exactly (case included) keeps its own token
  hiddenExact: Map<string, string>;  // a hidden entry as it stands, its spaces, line breaks, joiners and nukta kept
  skip: string[];                    // exact words the guard keeps as left out
  typed: Map<string, string>;        // a typed entry's spelling, every space and mark kept
}

// A hidden word that is a number of six digits or more matches with up to five separators between any two digits,
// bounded by no digit on either side, so the spacing or punctuation of a phone number does not undo the hiding.
// Devanagari digits count as digits and match the same value in either script.
const DEVANAGARI_DIGITS = '\u0966\u0967\u0968\u0969\u096a\u096b\u096c\u096d\u096e\u096f';
const DATE_LIKE = /^[\p{Nd}]{1,4}[./-][\p{Nd}]{1,2}[./-][\p{Nd}]{1,4}$/u;
const asciiDigit = (char: string): string | null => {
  const at = char.codePointAt(0) ?? -1;
  if (at >= 0x30 && at <= 0x39) return char;
  if (at >= 0x966 && at <= 0x96f) return String.fromCharCode(at - 0x966 + 0x30);
  return null;
};
const numericDigitsOf = (original: string): string | null => {
  if (/\p{L}/u.test(original) || DATE_LIKE.test(original)) return null;
  const digits: string[] = [];
  for (const char of original) {
    if (!/\p{Nd}/u.test(char)) continue;
    const digit = asciiDigit(char);
    if (digit === null) return null;
    digits.push(digit);
  }
  return digits.length >= 6 ? digits.join('') : null;
};
const NUMERIC_GAP = '[\\s\u2010-\u2015\u2212\\-./()]{0,5}';
const digitPattern = (digits: string): string =>
  Array.from(digits).map((digit) => `[${digit}${DEVANAGARI_DIGITS.charAt(Number(digit))}]`).join(NUMERIC_GAP);
const asciiDigitsText = (text: string): string => {
  let out = '';
  for (const char of text) out += asciiDigit(char) ?? char;
  return out;
};
// A stored hidden number is a telephone only when it was written with a country prefix (+91, 0091, or 91 followed
// by a separator and a 10-digit mobile shape beginning 6 to 9), or when it is stored as a phone: ten digits, or a
// leading 0 with ten digits behind it. A 12-digit Aadhaar or a longer account number keeps every digit, so a
// different value can never be read as it or restore as it.
interface PhoneShape { phone: string; landline: boolean; codeLengths: number[] }
// An Indian landline's area code has two, three or four digits, and with its subscriber number it always comes to ten
// national digits. The spelling the advocate hid tells the split apart: the digits of the national number before its
// first separator are the area code. Null when the stored spelling has no separator there.
const landlineCodeLength = (original: string, phone: string): number | null => {
  const text = asciiDigitsText(collapse(original));
  const positions: number[] = [];
  for (let at = 0; at < text.length; at += 1) {
    const char = text.charAt(at);
    if (char >= '0' && char <= '9') positions.push(at);
  }
  const start = positions[positions.length - phone.length];
  if (start === undefined) return null;
  let count = 0;
  for (let at = start; at < text.length; at += 1) {
    const char = text.charAt(at);
    if (char < '0' || char > '9') break;
    count += 1;
  }
  return count >= 2 && count <= 4 ? count : null;
};
// A landline hidden with a separator after its area code also hides its local number. A landline hidden with no
// separator hides only its full number: a bare run of 6 to 8 digits can be any ordinary number.
const landlineCodeLengths = (original: string, phone: string): number[] => {
  const known = landlineCodeLength(original, phone);
  return known === null ? [] : [known];
};
const phoneShapeOf = (original: string, digits: string): PhoneShape | null => {
  const text = asciiDigitsText(collapse(original));
  const international = /^(?:\(\s*(?:(?:\+\s*|00)?91)\s*\)|\+\s*91|0091)/u.test(text);
  const bareInternational = !international && /^91[-\u2010-\u2015]/u.test(text);
  if (international || bareInternational) {
    const rest = digits.startsWith('0091') ? digits.slice(4) : digits.startsWith('91') ? digits.slice(2) : digits;
    const phone = rest.length === 11 && rest.startsWith('0') ? rest.slice(1) : rest;
    if (phone.length === 10 && (!bareInternational || /^[6-9]/u.test(phone))) {
      const landline = /^[1-5]/u.test(phone);
      return { phone, landline, codeLengths: landline ? landlineCodeLengths(original, phone) : [] };
    }
    return null;
  }
  if (digits.length === 11 && digits.startsWith('0') && /^\d{10}$/u.test(digits.slice(1))) {
    const phone = digits.slice(1);
    const landline = /^[1-5]/u.test(phone);
    return { phone, landline, codeLengths: landline ? landlineCodeLengths(original, phone) : [] };
  }
  if (digits.length === 10) return { phone: digits, landline: false, codeLengths: [] };
  return null;
};
// A telephone number is written with and without its country code or its leading nought, often in one file. The ten
// digits behind them are the number, whichever way it was hidden. Aadhaar and account numbers keep all their digits.
// A bare 91 is a country code for a stored number only when a separator that shows one follows it: a hyphen or a
// dash, or brackets around it. A space after 91 can be the grouping of a 12-digit identity number, so it does not
// strip the 91. The local part of a landline is matched alone only when no area code leads it, because behind a
// different area code it belongs to a different number.
const LOCAL_JOIN = '[\\s.\\-()/\\u2010-\\u2015\\u2212\\u00a0]{0,4}';
const COUNTRY_JOIN = '[\\s.\\-()/\\u2010-\\u2015\\u2212\\u00a0]{1,5}';
const numericPattern = (digits: string, original: string = digits): string => {
  const shape = phoneShapeOf(original, digits);
  const country = `\\(?(?:(?:\\+|00)${digitPattern('91')}\\)?${NUMERIC_GAP}(?:\\(?${digitPattern('0')}\\)?${NUMERIC_GAP})?|${digitPattern('91')}\\)?${COUNTRY_JOIN}(?:\\(?${digitPattern('0')}\\)?${NUMERIC_GAP})?)`;
  const zero = `\\(?${digitPattern('0')}\\)?${NUMERIC_GAP}`;
  const prefix = `(?:${country}|${zero})?`;
  let body: string;
  if (shape === null) body = digitPattern(digits);
  else if (!shape.landline) body = `${prefix}${digitPattern(shape.phone)}`;
  else {
    const full = `${prefix}${digitPattern(shape.phone)}`;
    const locals = shape.codeLengths.map((length) =>
      `(?<![\\p{Nd}]${LOCAL_JOIN})${digitPattern(shape.phone.slice(length))}`);
    body = locals.length === 0 ? full : `(?:${full})|(?:${locals.join('|')})`;
  }
  return `(?<![\\p{Nd}])(?:${body})(?![\\p{Nd}])`;
};
/** True for a telephone, Aadhaar or account number: ten digits or more and no letter. A date or a sum is shorter. */
export const isLongNumber = (text: string): boolean =>
  !text.includes(',') && (numericDigitsOf(collapse(text))?.length ?? 0) >= 10;
/** The ways a hidden number stands in a text ("24110-12345" for "2411012345"), each once and as typed there. */
export const numberSpellings = (text: string, word: string): string[] => {
  const collapsed = collapse(word);
  const digits = numericDigitsOf(collapsed);
  if (digits === null || text === '') return [];
  return [...new Set([...text.matchAll(new RegExp(numericPattern(digits, collapsed), 'giu'))].map((match) => match[0]))];
};

// A hidden number written in ASCII digits and no telephone (a 9-digit account, a 12-digit Aadhaar) has a simple rule:
// its digits in order, either with up to five separators between two of them or with only invisible joiners between
// them, each spelling with its own edges. Reading thousands of such entries through one regular expression each
// costs more than the text they stand in, so the work is done off the digit fold the one-pass search keeps and no
// expression is built. The spans are the ones the two patterns would find: the same digits in the same places.
const ASCII_DIGITS_ONLY = /^[0-9]+$/u;
const NUMERIC_GAP_ONLY = /^[\s\u2010-\u2015\u2212\-./()]{0,5}$/u;
const MASK_JOINERS_ONLY = /^[\u200c-\u200d\u2060\u00ad]*$/u;
const GUARD_JOINERS_ONLY = /^[\u200b-\u200d\u2060\ufeff\u00ad]*$/u;
const NUMBER_EDGE = /\p{Nd}/u;
const NAME_EDGE = /[\p{L}\p{M}]/u;
const WORD_EDGE_RE = /[\p{L}\p{M}\p{N}]/u;
const isMaskJoiner = (code: number): boolean =>
  (code >= 0x200c && code <= 0x200d) || code === 0x2060 || code === 0xad;
const codePointEndingAt = (text: string, end: number): number => {
  if (end <= 0) return -1;
  const low = text.charCodeAt(end - 1);
  if (low >= 0xdc00 && low <= 0xdfff && end >= 2) {
    const high = text.charCodeAt(end - 2);
    if (high >= 0xd800 && high <= 0xdbff) return (high - 0xd800) * 0x400 + (low - 0xdc00) + 0x10000;
  }
  return low;
};
const codePointStartingAt = (text: string, at: number): number => (at >= text.length ? -1 : text.codePointAt(at) as number);
const isEdge = (pattern: RegExp, code: number): boolean => code >= 0 && pattern.test(String.fromCodePoint(code));
const skipWordsOf = (map: MaskMap): string[] =>
  (Array.isArray(map.skip) ? map.skip : []).filter((word): word is string => typeof word === 'string' && word !== '')
    .map((word) => word.normalize('NFC'));
interface SkipRange { from: number; to: number }
// The places an exact skipped word stands as a whole word of the text.
const skipRangesIn = (text: string, words: readonly string[]): SkipRange[] => {
  if (words.length === 0 || text === '') return [];
  const ranges: SkipRange[] = [];
  for (const word of words) {
    let at = text.indexOf(word);
    while (at !== -1) {
      const end = at + word.length;
      if (!isEdge(WORD_EDGE_RE, codePointEndingAt(text, at)) && !isEdge(WORD_EDGE_RE, codePointStartingAt(text, end))) {
        ranges.push({ from: at, to: end });
      }
      at = text.indexOf(word, at + 1);
    }
  }
  return ranges;
};
const insideRanges = (ranges: readonly SkipRange[], from: number, to: number): boolean =>
  ranges.some((range) => range.from <= from && to <= range.to);
/** The span of a pure-digit entry that starts at squeezed digit `at`, when one of its two spellings matches there. */
const pureNumberSpanAt = (text: string, squeezed: { text: string; starts: number[]; ends: number[] },
  digits: string, at: number, guard: boolean): { from: number; to: number } | null => {
  const count = digits.length;
  if (at < 0 || squeezed.text.slice(at, at + count) !== digits) return null;
  const from = squeezed.starts[at] as number;
  const to = squeezed.ends[at + count - 1] as number;
  let asciiDigits = true;
  let joinersOnly = true;
  let numericGaps = true;
  for (let i = 0; i < count; i += 1) {
    const code = text.charCodeAt(squeezed.starts[at + i] as number);
    if (code < 0x30 || code > 0x39) asciiDigits = false;
    if (i + 1 < count) {
      const gap = text.slice(squeezed.ends[at + i] as number, squeezed.starts[at + i + 1] as number);
      if (!(guard ? GUARD_JOINERS_ONLY : MASK_JOINERS_ONLY).test(gap)) joinersOnly = false;
      if (!NUMERIC_GAP_ONLY.test(gap)) numericGaps = false;
    }
  }
  const before = codePointEndingAt(text, from);
  const after = codePointStartingAt(text, to);
  if (numericGaps && !isEdge(NUMBER_EDGE, before) && !isEdge(NUMBER_EDGE, after)) return { from, to };
  if (!asciiDigits || !joinersOnly) return null;
  // The guard's name pattern checks the neighbouring character alone; the masker's skips joiners at either edge
  // and refuses any word character (letter, mark or number) beyond them.
  if (guard) return !isEdge(NAME_EDGE, before) && !isEdge(NAME_EDGE, after) ? { from, to } : null;
  let back = from;
  while (back > 0 && isMaskJoiner(text.charCodeAt(back - 1))) back -= 1;
  let ahead = to;
  while (ahead < text.length && isMaskJoiner(text.charCodeAt(ahead))) ahead += 1;
  if (!isEdge(WORD_EDGE_RE, codePointEndingAt(text, back)) && !isEdge(WORD_EDGE_RE, codePointStartingAt(text, ahead))) {
    return { from, to };
  }
  return null;
};

// Longest first, so a full name is tried before a name that is part of it. A repeated name keeps its first token.
// The words the advocate hid are kept apart: they are laid over the names, never mixed with them.
// A second entry for one name (same original, another token) is an alias's own token: it stands for the alias where
// the alias is not the party's own name, so unmask restores the alias and not the party.
const buildMatcher = (map: MaskMap): Matcher => {
  const byKey = new Map<string, string>();
  const seen = new Set<string>();
  const patterns: { key: string; pattern: string; weight: number }[] = [];
  const hidden: (HiddenPattern & { key: string; weight: number })[] = [];
  const hiddenKeys = new Map<string, string>();
  const altTokens = new Map<string, string>();
  const exact = new Map<string, string>();
  const hiddenExact = new Map<string, string>();
  const visibleKeys = new Set<string>();
  const typed = new Map<string, string>();
  // The newer rules for hidden entries (a joined ending outside the token, every spelling with its own token)
  // belong to the case register: only a map holding a guard entry takes them. A paper without one keeps the
  // behaviour it had at 1c58e15f.
  const guarded = map.entries.some((entry) => entry.guard === true);
  if (!guarded) {
    for (const entry of map.entries) {
      if (entry.typed === true) {
        if (TOKEN_EXACT.test(entry.token) && !typed.has(entry.original)) typed.set(entry.original, entry.token);
        continue;
      }
      const original = collapse(entry.original);
      if (original === '' || !TOKEN_EXACT.test(entry.token)) continue;
      const key = keyOf(original);
      if (key === '') continue;
      if (!exact.has(original)) exact.set(original, entry.token);
      if (seen.has(key)) {
        if (entry.hidden !== true && byKey.has(key) && byKey.get(key) !== entry.token) altTokens.set(key, entry.token);
        continue;
      }
      seen.add(key);
      const words = matchForm(original).split(' ').filter((word) => word !== '');
      if (entry.hidden !== true) byKey.set(key, entry.token);
      if (words.length === 0) continue;
      const weight = words.length * 100_000 + key.length;
      if (entry.hidden === true) {
        const digits = numericDigitsOf(original);
        const fastDigits = digits !== null && ASCII_DIGITS_ONLY.test(original) && phoneShapeOf(original, digits) === null
          ? digits : null;
        const source = fastDigits !== null ? '' : digits === null
          ? namePattern(original) : `(?:${namePattern(original)})|(?:${numericPattern(digits, original)})`;
        hiddenKeys.set(key, entry.token);
        hidden.push({ key, source, token: entry.token, weight,
          needles: digits === null ? needlesOf(original) : [{ mode: 'digit', text: digits.slice(-6) }],
          margin: Math.max(600, original.length * 8 + 100), wholeText: fastDigits === null && needsWholeText(original),
          digits: fastDigits });
      } else patterns.push({ key, pattern: namePattern(original), weight });
    }
  } else for (const entry of map.entries) {
    if (entry.typed === true) {
      if (TOKEN_EXACT.test(entry.token) && !typed.has(entry.original)) typed.set(entry.original, entry.token);
      continue;
    }
    if (entry.hidden === true) {
      // A hidden entry keeps its spelling as it stands: case, dots, joiners, spaces, line breaks and nukta all stay,
      // each with its own token. Its words may be written against one ending of the closed list, which stays out of
      // the match and so outside the token.
      const original = (entry.original ?? '').trim();
      if (original === '' || !TOKEN_EXACT.test(entry.token)) continue;
      const key = keyOf(original);
      if (key === '') continue;
      // A hidden word stored before the guard mark still gives way to a visible party of the same key, as it did.
      // Its own spelling still keeps its token, so the place comes back as it was typed.
      if (entry.guard !== true && visibleKeys.has(key)) {
        const spelling = collapse(original);
        if (!exact.has(spelling)) exact.set(spelling, entry.token);
        continue;
      }
      if (!hiddenExact.has(original)) hiddenExact.set(original, entry.token);
      if (!hiddenKeys.has(key)) hiddenKeys.set(key, entry.token);
      const normalized = collapse(original.replace(SOFT_CUT, ''));
      const words = matchForm(normalized).split(' ').filter((word) => word !== '');
      if (words.length === 0) continue;
      const weight = words.length * 100_000 + key.length;
      const digits = numericDigitsOf(normalized);
      const fastDigits = digits !== null && ASCII_DIGITS_ONLY.test(normalized) && phoneShapeOf(normalized, digits) === null
        ? digits : null;
      const source = fastDigits !== null ? '' : digits === null
        ? namePattern(normalized, false, true) : `(?:${namePattern(normalized, false, true)})|(?:${numericPattern(digits, normalized)})`;
      hidden.push({ key, source, token: entry.token, weight,
        needles: digits === null ? needlesOf(normalized) : [{ mode: 'digit', text: digits.slice(-6) }],
        margin: Math.max(600, normalized.length * 8 + 100), wholeText: fastDigits === null && needsWholeText(normalized),
        digits: fastDigits });
      continue;
    }
    const original = collapse(entry.original);
    if (original === '' || !TOKEN_EXACT.test(entry.token)) continue;
    const key = keyOf(original);
    if (key === '') continue;
    visibleKeys.add(key);
    if (!exact.has(original)) exact.set(original, entry.token);
    if (seen.has(key)) {
      if (byKey.has(key) && byKey.get(key) !== entry.token) altTokens.set(key, entry.token);
      continue;
    }
    seen.add(key);
    const words = matchForm(original).split(' ').filter((word) => word !== '');
    if (!byKey.has(key)) byKey.set(key, entry.token);
    if (words.length === 0) continue;
    const weight = words.length * 100_000 + key.length;
    patterns.push({ key, pattern: namePattern(original), weight });
  }
  // The party's own name words: every word of the non-hidden entries that share the alias's token.
  const wordsByToken = new Map<string, Set<string>>();
  for (const entry of map.entries) {
    if (entry.hidden === true || !TOKEN_EXACT.test(entry.token)) continue;
    const held = wordsByToken.get(entry.token) ?? new Set<string>();
    for (const word of matchForm(collapse(entry.original)).split(' ').filter((w) => w !== '')) held.add(keyOf(word));
    wordsByToken.set(entry.token, held);
  }
  const alt = new Map<string, AltAlias>();
  for (const [key, token] of altTokens) {
    const own = wordsByToken.get(byKey.get(key) ?? '') ?? new Set<string>();
    alt.set(key, { token, ownWords: own });
  }
  const longestFirst = (x: { key: string; weight: number }, y: { key: string; weight: number }): number =>
    y.weight - x.weight || (x.key < y.key ? -1 : x.key > y.key ? 1 : 0);
  patterns.sort(longestFirst);
  hidden.sort(longestFirst);
  const regex = patterns.length === 0 ? null
    : new RegExp(`(?:${patterns.map((p) => p.pattern).join('|')})(?:['’]s)?`, 'giu');
  const keep = keepIdsOf(map);
  return { keep, regex, byKey, hidden, hiddenKeys, alt, exact, hiddenExact, skip: skipWordsOf(map), typed };
};

interface Resolution { token: string; key: string; body: string; tail: string }

// A possessive in capitals is still a possessive. If the whole match does not resolve (it cannot happen while every
// pattern is built from a key), the longest leading part that does is masked instead, so no match is dropped.
const resolveMatch = (raw: string, matcher: Matcher): Resolution | null => {
  const tail = POSSESSIVE_TAIL.test(raw) ? raw.slice(-2) : '';
  const body = tail === '' ? raw : raw.slice(0, -2);
  const whole = keyOf(body);
  const exactToken = matcher.exact.get(collapse(body));
  if (exactToken !== undefined) return { token: exactToken, key: whole, body, tail };
  for (const key of keyCandidates(body)) {
    const direct = matcher.byKey.get(key);
    if (direct !== undefined) return { token: direct, key, body, tail };
  }
  for (let cut = body.length - 1; cut > 0; cut -= 1) {
    for (const key of keyCandidates(body.slice(0, cut))) {
      const token = matcher.byKey.get(key);
      if (token !== undefined) return { token, key, body: body.slice(0, cut), tail: body.slice(cut) + tail };
    }
  }
  return null;
};
const hiddenKeyToken = (raw: string, hiddenKeys: ReadonlyMap<string, string>): string | undefined => {
  for (const key of keyCandidates(raw)) {
    const token = hiddenKeys.get(key);
    if (token !== undefined) return token;
  }
  return undefined;
};

// What a word beside an alias says about the person it names: "Balmir Qoshelle", "Qoshelle, Balmir" or
// "S/o balmir Qoshelle" is another name around the alias, so the alias keeps its own token and unmask gives the
// words typed. Honorifics, relations, ordinary words and the party's own name words do not make the alias another
// person's surname. In Devanagari a word after the alias is never taken as another name: it is a verb, a postposition
// or an honorific as often as a name, and the second token must not land on it by chance.
const HORIZONTAL = /[^\S\r\n\u2028\u2029]/u;
const LINE_BREAK = /[\r\n\u2028\u2029]/u;
const ZERO_WIDTH_SPACE = '\u200b';
const isSpaceNotLine = (char: string): boolean => HORIZONTAL.test(char) || char === ZERO_WIDTH_SPACE;
const CLOSING_WRAPPER = new Set(['"', "'", '\u2018', '\u2019', '\u201c', '\u201d', '\u02bc', ')', ']', '}']);
const OPENING_WRAPPER = new Set(['"', "'", '\u2018', '\u2019', '\u201c', '\u201d', '`', '(', '[', '{']);
const DEV_HONORIFICS = new Set(['श्री', 'श्रीमती', 'कु', 'सुश्री', 'स्व']);
const DEV_RELATIONS = new Set(['पुत्र', 'पुत्री', 'पत्नी']);
const DEV_COMMON = new Set(['ने', 'को', 'का', 'की', 'के', 'से', 'और', 'व',
  'जी', 'द्वारा', 'एवं', 'तथा', 'या', 'अधिवक्ता', 'साहब', 'साहिब', 'बनाम', 'नामक', 'पर', 'में', 'तक', 'भी', 'ही',
  'है', 'था', 'थी', 'थे', 'हैं', 'डॉ', 'मो',
  'लेकिन', 'परन्तु', 'परंतु', 'किन्तु', 'किंतु', 'मगर', 'बल्कि', 'कि', 'जो', 'जिस', 'जिसे', 'जिसने', 'जिसमें', 'जिन', 'यह', 'वह', 'ये', 'वे',
  'इस', 'उस', 'इन', 'उन', 'इसे', 'उसे', 'इसके', 'उसके', 'इसलिए', 'अतः', 'अत', 'क्योंकि', 'यदि', 'अगर', 'तो', 'जब', 'तब', 'अब', 'फिर',
  'तभी', 'जहाँ', 'जहां', 'वहाँ', 'वहां', 'यहाँ', 'यहां', 'बाद', 'पहले', 'पूर्व', 'साथ', 'बिना', 'लिए', 'हेतु', 'अनुसार', 'विरुद्ध', 'पक्ष', 'ओर',
  'स्वयं', 'केवल', 'न', 'नहीं', 'मात्र', 'उक्त', 'उपरोक्त', 'कथित', 'अन्य', 'सभी', 'दोनों', 'एक', 'दो', 'तीन', 'मेरे', 'मैं', 'मैंने', 'हम',
  'आज', 'कल', 'दिनांक', 'तारीख', 'समय', 'कृपया', 'जैसे', 'कहा', 'बताया', 'हुआ', 'हुए', 'हुई', 'गया', 'गई', 'गए', 'रहा', 'रहे', 'रही', 'करके',
  'होकर', 'याची', 'याचिकाकर्ता', 'याचीगण', 'प्रार्थी', 'प्रार्थिनी', 'वादी', 'वादिनी', 'प्रतिवादी', 'प्रतिवादीगण', 'विपक्षी', 'आवेदक', 'अनावेदक',
  'अपीलार्थी', 'प्रत्यर्थी', 'अभियुक्त', 'परिवादी', 'शिकायतकर्ता', 'पीड़ित', 'पीड़िता', 'गवाह', 'साक्षी', 'मृतक', 'मृतका', 'आरोपी', 'अभिकथित',
  'शपथकर्ता', 'शपथी', 'न्यायालय', 'न्यायमूर्ति', 'माननीय', 'विद्वान', 'पुलिस', 'थाना', 'ग्राम', 'गाँव', 'गांव', 'जिला', 'तहसील', 'निवासी', 'अध्यापक',
  'शिक्षक', 'अधिकारी', 'लिपिक', 'प्रधान', 'सचिव', 'निदेशक', 'प्रबंधक', 'मालिक', 'किरायेदार', 'भवदीय', 'नाम',
  'श्रीमान', 'वकील', 'चूँकि', 'चूंकि', 'तत्पश्चात', 'तत्पश्चात्', 'मुलज़िम', 'मुल्जिम', 'हलफ़नामा', 'हलफनामा', 'वरना', 'अन्यथा', 'पति', 'पिता', 'माता', 'माँ', 'भाई',
  'बहन', 'दादा', 'चाचा', 'ससुर', 'सास', 'बेटा', 'बेटी', 'अभियोजन', 'पश्चात', 'पश्चात्', 'तदुपरान्त', 'तदुपरांत', 'इसी', 'उसी', 'यही', 'वही', 'क्या', 'कब'].map((word) => word.normalize('NFC')));
const RELATION_MARKS = new Set(['s', 'o', 'd', 'w', 'c', 'r', 'son', 'daughter', 'wife', 'husband', 'widow',
  'through', 'mother', 'father', 'brother', 'sister']);
const otherNameWord = (word: string, ownWords: ReadonlySet<string>,
  beside: { afterRelation?: () => boolean; afterAlias?: boolean } = {}): boolean => {
  const normal = word.normalize('NFC');
  if (DEVANAGARI.test(normal)) {
    if (beside.afterAlias === true) return false;
    return !DEV_HONORIFICS.has(normal) && !DEV_RELATIONS.has(normal) && !DEV_COMMON.has(normal)
      && !ownWords.has(normal.toLowerCase());
  }
  const key = normal.toLowerCase();
  if (ownWords.has(key)) return false;
  if (!/^\p{Lu}/u.test(normal) && beside.afterRelation?.() !== true) return false;
  return !NAME_TITLES.has(key) && !HONORIFICS.has(key) && !RELATION_MARKS.has(key) && !isCommonWord(key)
    && !NO_NAME_BESIDE.has(key);
};
// Words that stand before a person in a paper with a capital letter and name nobody: a role, an opening word of a
// sentence, or any word of a line in capitals.
const NO_NAME_BESIDE = new Set(['plaintiff', 'plaintiffs', 'defendant', 'defendants', 'appellant', 'appellants', 'accused',
  'complainant', 'complainants', 'informant', 'deponent', 'deceased', 'witness', 'tenant', 'landlord', 'owner', 'driver',
  'buyer', 'seller', 'employee', 'employer', 'client', 'applicants', 'opponent', 'proforma', 'claimant', 'victim',
  'prosecutrix', 'said', 'one', 'namely', 'later', 'now', 'today', 'thereafter', 'thereupon', 'therefore', 'however',
  'moreover', 'further', 'furthermore', 'because', 'since', 'while', 'though', 'although', 'until', 'unless', 'once',
  'again', 'even', 'just', 'still', 'yet', 'next', 'first', 'second', 'finally', 'accordingly', 'hence', 'consequently',
  'meanwhile', 'subsequently', 'earlier', 'where', 'whereas', 'wherein', 'why', 'how', 'what', 'did', 'let', 'like',
  'unlike', 'without', 'within', 'towards', 'behind', 'beside', 'near', 'via', 'signed', 'paid', 'told', 'gave', 'met',
  'called', 'sent', 'asked', 'informed', 'served', 'filed', 'dear', 'respected', 'sir', 'madam', 'yours', 'faithfully',
  'sincerely', 'sh', 'shree', 'km', 'kumari', 'thus', 'deposed', 'stated', 'submitted', 'replied', 'responded', 'heard',
  'admitted', 'denied', 'alleged', 'otherwise', 'name', 'signature', 'through', 'between', 'of']);
// The given name may be an initial or a short form ("B. Qoshelle", "B.K. Qoshelle", "Mohd. Qoshelle"), may be wrapped
// in quotes or brackets, may stand in small letters directly after a relation mark ("S/o balmir Qoshelle") and may end
// the line above, as in text copied out of a PDF. An empty line, or a longer word with a full stop, ends what was said
// before. The window is at most 80 characters, so a long text costs the same as a short one at every hit.
const BEFORE_WINDOW = 80;
const LETTER_OR_MARK = /[\p{L}\p{M}]/u;
const RELATION_BEFORE = /(?:[sdwhcr]\.?\s*\/\s*o\.?|(?:son|daughter|wife|husband|widow)\s+of|(?:पुत्र|पुत्री|पत्नी))(?:\s*\(?(?:late|shri|sri|sh|smt|mr|mrs)(?:\.\)?|\)|(?=\s)))*\s*["'\u2018\u2019\u201c\u201d([{,:\-.\s\u200b]*$/iu;
const wordBeforeAlias = (text: string, at: number): { word: string; afterRelation: () => boolean } | null => {
  const floor = Math.max(0, at - BEFORE_WINDOW);
  let i = at;
  let breaks = 0;
  let hadGap = false;
  while (i > floor) {
    const char = text[i - 1] as string;
    if (isSpaceNotLine(char)) { i -= 1; hadGap = true; continue; }
    if (char === '\n' && i - 2 >= floor && text[i - 2] === '\r') {
      if (breaks >= 1) return null;
      breaks += 1; i -= 2; hadGap = true; continue;
    }
    if (LINE_BREAK.test(char)) {
      if (breaks >= 1) return null;
      breaks += 1; i -= 1; hadGap = true; continue;
    }
    break;
  }
  let hadWrapper = false;
  for (;;) {
    if (i <= floor) break;
    const char = text[i - 1] as string;
    if (CLOSING_WRAPPER.has(char)) { i -= 1; hadWrapper = true; continue; }
    if (hadWrapper && isSpaceNotLine(char)) { i -= 1; continue; }
    break;
  }
  let dots = 0;
  while (i > floor && text[i - 1] === '.') { i -= 1; dots += 1; }
  let wordStart = i;
  while (wordStart > floor && LETTER_OR_MARK.test(text[wordStart - 1] as string)) wordStart -= 1;
  if (wordStart === i) return null;
  const word = text.slice(wordStart, i);
  if (dots > 1 || (dots === 1 && Array.from(word).length > 4)) return null;
  // A word cut by the left edge of the window is not a whole word.
  if (wordStart === floor && floor > 0 && LETTER_OR_MARK.test(text[floor - 1] as string)) return null;
  if (!hadGap && !hadWrapper && dots === 0) return null;
  const afterRelation = (): boolean => {
    const beforeWord = text.slice(Math.max(0, wordStart - 40), wordStart);
    if (RELATION_BEFORE.test(beforeWord)) return true;
    const withoutInitials = beforeWord.replace(/(?:[\p{L}\p{M}]{1,4}\.\s*)+$/u, '');
    return withoutInitials !== beforeWord && RELATION_BEFORE.test(withoutInitials);
  };
  return { word, afterRelation };
};
const wordAfterAlias = (text: string, end: number): string | null => {
  const limit = Math.min(text.length, end + BEFORE_WINDOW);
  let i = end;
  let breaks = 0;
  const skipGap = (): boolean => {
    while (i < limit) {
      const char = text[i] as string;
      if (isSpaceNotLine(char)) { i += 1; continue; }
      if (char === '\r' && i + 1 < limit && text[i + 1] === '\n') {
        if (breaks >= 1) return false;
        breaks += 1; i += 2; continue;
      }
      if (LINE_BREAK.test(char)) {
        if (breaks >= 1) return false;
        breaks += 1; i += 1; continue;
      }
      break;
    }
    return true;
  };
  if (!skipGap()) return null;
  // The surname may stand first, and then with a comma ("Qoshelle, Balmir"). Without one the next word is a verb or a
  // heading as often as a name ("Qoshelle Deposed", "QOSHELLE STATES"), and the alias means the party.
  if (i >= limit || text[i] !== ',') return null;
  i += 1;
  if (!skipGap()) return null;
  if (i < limit && OPENING_WRAPPER.has(text[i] as string)) {
    i += 1;
    while (i < limit && isSpaceNotLine(text[i] as string)) i += 1;
  }
  const word = /^([\p{L}\p{M}]+)/u.exec(text.slice(i, limit))?.[1];
  if (word === undefined) return null;
  if (i + word.length === limit && limit < text.length && /[\p{L}\p{M}]/u.test(text[limit] as string)) return null;
  return word;
};
const aliasStandsByAnotherName = (text: string, from: number, to: number, ownWords: ReadonlySet<string>): boolean => {
  const before = wordBeforeAlias(text, from);
  if (before !== null && otherNameWord(before.word, ownWords, { afterRelation: before.afterRelation })) return true;
  const after = wordAfterAlias(text, to);
  return after !== null && otherNameWord(after, ownWords, { afterAlias: true });
};

/** A place of a text that a map hides: where it starts and ends in the text as typed, and the token that stands there. */
export interface HiddenPlace { start: number; end: number; token: string }

// The possessive of a masked name stays outside the token: "Ram Kumar's" becomes "[[PARTY_1]]'s".
// Matches are found on the normalised shadow text; tokens are spliced into the text as typed, so every character
// outside a name is the advocate's own and the spans index into the masked text.
//
// Hiding a word only ever hides more. A hidden word is laid over the text after the names: it takes a place that holds
// no name, or holds each name whole ("Mirel Tandakar House"). Where it would cut a name in two, the name keeps its own
// token and the hidden word gives way there, so no part of a name is read because a word beside it was hidden.
const replaceNames = (text: string, matcher: Matcher,
  around?: { before: string; after: string }): { masked: string; spans: { start: number; end: number; token: string }[]; places: HiddenPlace[] } => {
  if ((matcher.regex === null && matcher.hidden.length === 0) || text === '') return { masked: text, spans: [], places: [] };
  const shadow = shadowOf(text);
  // A page seam is one line break to the alias rule: the word on the page before or after says who the alias stands
  // beside, while the matches themselves stay inside this text.
  const beside = around === undefined ? null : { shift: around.before.length + 1,
    text: `${around.before}\n${shadow.text}\n${around.after}` };
  // A text can be masked twice (an extraction masks the paste and then the request). What stands inside a token is no
  // text of the advocate, so a short name such as "3" never breaks the token "[[PARTY_3]]".
  const tokens = shadow.text.includes(TOKEN_PREFIX) ? new Uint8Array(shadow.text.length) : null;
  if (tokens !== null) {
    for (const match of shadow.text.matchAll(TOKEN_REFERENCE)) tokens.fill(1, match.index ?? 0, (match.index ?? 0) + match[0].length);
  }
  const insideToken = (from: number, to: number): boolean => tokens !== null && (tokens[from] === 1 || tokens[to - 1] === 1);
  const haystackLower = matcher.keep.length === 0 ? '' : shadow.text.toLowerCase();
  const keepRanges: [number, number][] = [];
  const wholeLower = shadow.text.trim().toLowerCase();
  for (const id of matcher.keep) {
    const needle = id.toLowerCase();
    let at = haystackLower.indexOf(needle);
    while (at !== -1) {
      const end = at + needle.length;
      const quoted = shadow.text[at - 1] === '"' && shadow.text[end] === '"';
      // Only a verified location (the whole field, a quoted JSON id, or a citation/paragraph marker) keeps the id.
      if (wholeLower === needle || quoted || insideBraces(shadow.text, at)) keepRanges.push([at, end]);
      at = haystackLower.indexOf(needle, at + 1);
    }
  }
  const insideKeep = (from: number, to: number): boolean =>
    keepRanges.some(([start, end]) => start < to && end > from);
  const skipRanges = skipRangesIn(shadow.text, matcher.skip);
  const insideSkip = (from: number, to: number): boolean => insideRanges(skipRanges, from, to);
  let matches: { from: number; to: number; token: string }[] = [];   // offsets into the shadow, without a possessive
  if (matcher.regex !== null) {
    for (const match of shadow.text.matchAll(new RegExp(matcher.regex.source, matcher.regex.flags))) {
      const at = match.index ?? 0;
      const found = resolveMatch(match[0], matcher);
      if (found === null) continue;
      const to = at + found.body.length;
      if (insideToken(at, to) || insideKeep(at, to)) continue;
      const alternative = matcher.alt.get(found.key);
      const token = alternative !== undefined
        && aliasStandsByAnotherName(beside === null ? shadow.text : beside.text,
          beside === null ? at : beside.shift + at, beside === null ? to : beside.shift + to, alternative.ownWords)
        ? alternative.token : found.token;
      matches.push({ from: at, to, token });
    }
  }
  if (matcher.hidden.length > 0) {
    // Which name, and which hidden word, stands at each place of the text: an overlap is read off in one look.
    const nameAt = new Int32Array(shadow.text.length);
    matches.forEach((name, index) => nameAt.fill(index + 1, name.from, name.to));
    const taken = new Uint8Array(shadow.text.length);
    const laid: { from: number; to: number; token: string }[] = [];
    const meets = (from: number, to: number): boolean => {
      for (let at = from; at < to; at += 1) {
        if (taken[at] === 1) return true;
        const name = nameAt[at] === 0 ? undefined : matches[(nameAt[at] as number) - 1];
        if (name !== undefined && (name.from < from || name.to > to)) return true;
      }
      return false;
    };
    const wanted: Record<FoldMode, Set<string>> = { letter: new Set(), digit: new Set() };
    for (const { needles } of matcher.hidden) for (const needle of needles) prefers(wanted[needle.mode], [needle]);
    const squeezedBy: Record<FoldMode, { text: string; starts: number[]; ends: number[] } | null> =
      { letter: null, digit: null };
    const gramsBy: Record<FoldMode, Map<string, number[]> | null> = { letter: null, digit: null };
    const squeezedFor = (mode: FoldMode): { text: string; starts: number[]; ends: number[] } => {
      if (squeezedBy[mode] === null) squeezedBy[mode] = squeezeOf(shadow.text, mode);
      return squeezedBy[mode] as { text: string; starts: number[]; ends: number[] };
    };
    const textWhole = needsWholeText(shadow.text);
    for (const { source, token, needles, margin, wholeText, digits: numberDigits } of matcher.hidden) {
      const spans: { from: number; to: number }[] = [];
      if (numberDigits !== null) {
        // A pure ASCII number whose pattern is the plain numeric one and the name pattern: read off the digit fold.
        const squeezed = squeezedFor('digit');
        if (gramsBy.digit === null) gramsBy.digit = gramIndexFor(squeezed.text, wanted.digit);
        const found = new Set<string>();
        const needle = needles[0] as Needle;
        for (const at of occurrencesOf(squeezed.text, needle.text, gramsBy.digit)) {
          const span = pureNumberSpanAt(shadow.text, squeezed, numberDigits,
            at + needle.text.length - numberDigits.length, false);
          if (span === null) continue;
          const id = `${String(span.from)}:${String(span.to)}`;
          if (found.has(id)) continue;
          found.add(id);
          spans.push(span);
        }
        spans.sort((a, b) => a.from - b.from || b.to - a.to);
      } else if (wholeText || needles.length === 0 || textWhole) {
        for (const match of shadow.text.matchAll(new RegExp(source, 'giu'))) {
          const from = match.index ?? 0;
          const to = from + match[0].length;
          if (to === from) continue;
          spans.push({ from, to });
        }
      } else {
        const found = new Set<string>();
        let pattern: RegExp | null = null;
        for (const needle of needles) {
          const squeezed = squeezedFor(needle.mode);
          if (gramsBy[needle.mode] === null) gramsBy[needle.mode] = gramIndexFor(squeezed.text, wanted[needle.mode]);
          for (const at of occurrencesOf(squeezed.text, needle.text, gramsBy[needle.mode])) {
            pattern ??= new RegExp(source, 'giu');
            const start = squeezed.starts[at] as number;
            const end = squeezed.ends[at + needle.text.length - 1] as number;
            for (const span of matchesAround(shadow.text, pattern, start, end, margin)) {
              const id = `${String(span.from)}:${String(span.to)}`;
              if (found.has(id)) continue;
              found.add(id);
              spans.push(span);
            }
          }
        }
        spans.sort((a, b) => a.from - b.from || b.to - a.to);
      }
      let lastEnd = 0;
      for (const { from, to } of spans) {
        if (from < lastEnd) continue;
        lastEnd = to;
        if (to === from || insideToken(from, to) || insideKeep(from, to) || insideSkip(from, to) || meets(from, to)) continue;
        taken.fill(1, from, to);
        const raw = shadow.text.slice(from, to);
        const typed = text.slice(shadow.from[from] as number, shadow.to[to - 1] as number);
        const own = matcher.typed.get(typed) ?? (matcher.hiddenExact.size === 0
          ? matcher.exact.get(collapse(raw))
          : matcher.hiddenExact.get(typed) ?? matcher.hiddenExact.get(collapse(raw)));
        laid.push({ from, to, token: own ?? hiddenKeyToken(raw, matcher.hiddenKeys) ?? token });
      }
    }
    if (laid.length > 0) {
      matches = [...matches.filter((name) => !taken.subarray(name.from, name.to).includes(1)), ...laid]
        .sort((a, b) => a.from - b.from);
    }
  }
  const spans: { start: number; end: number; token: string }[] = [];
  const places: HiddenPlace[] = [];
  let masked = '';
  let last = 0;
  for (const { from, to, token } of matches) {
    const start = shadow.from[from] as number;
    const end = shadow.to[to - 1] as number;
    // Two matches can never share one normalised cluster, because a word edge is checked on both sides.
    if (start < last || end < start) continue;
    masked += text.slice(last, start) + token;
    spans.push({ start: masked.length - token.length, end: masked.length, token });
    places.push({ start, end, token });
    last = end;
  }
  if (last === 0) return { masked: text, spans: [], places: [] };
  return { masked: masked + text.slice(last), spans, places };
};

export function buildMaskMap(names: string[]): MaskMap;
export function buildMaskMap(names: string[]): MaskMap {
  const entries: MaskEntry[] = [];
  const seen = new Set<string>();
  for (const name of names) {
    const original = collapse(name ?? '');
    if (original === '') continue;
    const key = keyOf(original);
    if (key === '' || seen.has(key)) continue;
    seen.add(key);
    entries.push({ original, token: tokenFor(entries.length + 1) });
  }
  return { entries };
}

export function mask(text: string, map: MaskMap): string;
export function mask(text: string, map: MaskMap): string {
  return replaceNames(text, buildMatcher(map)).masked;
}

/** The places mask() hides in each text, in the order of the text. */
export const hiddenPlaces = (texts: readonly string[], map: MaskMap): HiddenPlace[][] => {
  const matcher = buildMatcher(map);
  return texts.map((text) => replaceNames(text, matcher).places);
};

/** mask() for a text that sits between two others, as a page between its neighbours: the words beside an alias on
 *  the page before or after decide which token the alias takes, while only this text is masked. */
export function maskWithContext(text: string, map: MaskMap, before: string, after: string): string;
export function maskWithContext(text: string, map: MaskMap, before: string, after: string): string {
  if (text === '') return text;
  return replaceNames(text, buildMatcher(map), { before, after }).masked;
}

export function unmask(text: string, map: MaskMap): string;
export function unmask(text: string, map: MaskMap): string {
  if (text === '') return text;
  const first = new Map<string, string>();
  for (const entry of map.entries) {
    if (!TOKEN_EXACT.test(entry.token) || first.has(entry.token)) continue;
    first.set(entry.token, entry.original);
  }
  if (first.size === 0) return text;
  return text.replace(TOKEN_REFERENCE, (token) => first.get(token) ?? token);
}

export function findUnmasked(text: string, map: MaskMap): string[];
export function findUnmasked(text: string, map: MaskMap): string[] {
  // The app's own verified ids (citation, passage and paragraph codes) are kept as maskDeep keeps them: a private
  // digit group that also stands inside such an id was masked in prose and must not refuse the send here.
  const keep = keepIdsOf(map);
  const blankIn = (chunk: string): string => {
    let out = chunk;
    for (const id of [...keep].sort((a, b) => b.length - a.length)) {
      const escaped = id.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
      out = out.replace(new RegExp(escaped, 'giu'), ' ');
    }
    return out;
  };
  let readable: string;
  const trimmed = text.trim().toLowerCase();
  if (keep.some((id) => id.toLowerCase() === trimmed)) readable = ' ';
  else {
    // Verified ids are kept only inside a marker or a quoted JSON field, never as free prose.
    readable = text.replace(/\{\{[^{}]*\}\}/gu, blankIn);
    for (const id of [...keep].sort((a, b) => b.length - a.length)) {
      const escaped = id.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
      readable = readable.replace(new RegExp(`"${escaped}"`, 'giu'), ' ');
    }
  }
  return findIn(withPartyTokens(readable, map), map);
}

// ---- where a refused word stands -------------------------------------------------------------------------------
/** One place the last check refused: the name, the field it was read in and, where it can be found, the exact
 *  piece of that field's own text. `path` is the field path as the parsers write one ("facts[0].text"). */
export interface UnmaskedPlace { name: string; path: string; piece: string | null }

interface Mapped { text: string; starts: number[]; ends: number[] }

const identityMapped = (text: string): Mapped => {
  const starts: number[] = [];
  const ends: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    starts.push(i);
    ends.push(i + 1);
  }
  return { text, starts, ends };
};

const replaceMapped = (source: Mapped, pattern: RegExp, decode: (match: RegExpExecArray) => string): Mapped => {
  const global = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`);
  let out = '';
  const starts: number[] = [];
  const ends: number[] = [];
  let at = 0;
  for (const match of source.text.matchAll(global)) {
    const from = match.index ?? 0;
    const to = from + match[0].length;
    for (let i = at; i < from; i += 1) {
      out += source.text.charAt(i);
      starts.push(source.starts[i] as number);
      ends.push(source.ends[i] as number);
    }
    const replaced = decode(match);
    for (let i = 0; i < replaced.length; i += 1) {
      out += replaced.charAt(i);
      starts.push(source.starts[from] as number);
      ends.push(source.ends[to - 1] as number);
    }
    at = to;
  }
  for (let i = at; i < source.text.length; i += 1) {
    out += source.text.charAt(i);
    starts.push(source.starts[i] as number);
    ends.push(source.ends[i] as number);
  }
  return { text: out, starts, ends };
};

const decodedMapped = (original: Mapped): Mapped => {
  const json = replaceMapped(original, JSON_ESCAPE, (match) => match[1] !== undefined
    ? String.fromCharCode(Number.parseInt(match[1], 16)) : (ESCAPED[match[2] ?? ''] ?? match[2] ?? ''));
  const percent = replaceMapped(json, PERCENT_RUN, (match) => {
    try {
      return decodeURIComponent(match[0]);
    } catch {
      return match[0].replace(/%([0-9a-f]{2})/giu, (_all, hex: string) => codePoint(Number.parseInt(hex, 16)));
    }
  });
  return replaceMapped(percent, ENTITY, (match) => match[1] !== undefined
    ? codePoint(Number.parseInt(match[1], 10)) : match[2] !== undefined ? codePoint(Number.parseInt(match[2], 16)) : ' ');
};

const stripMapped = (source: Mapped, pattern: RegExp): Mapped => {
  const test = new RegExp(pattern.source, pattern.flags.replace('g', ''));
  let out = '';
  const starts: number[] = [];
  const ends: number[] = [];
  for (let i = 0; i < source.text.length; i += 1) {
    const char = source.text.charAt(i);
    if (test.test(char)) continue;
    out += char;
    starts.push(source.starts[i] as number);
    ends.push(source.ends[i] as number);
  }
  return { text: out, starts, ends };
};

const spaceMapped = (source: Mapped, pattern: RegExp): Mapped => {
  const test = new RegExp(pattern.source, pattern.flags.replace('g', ''));
  let out = '';
  const starts: number[] = [];
  const ends: number[] = [];
  for (let i = 0; i < source.text.length; i += 1) {
    const char = source.text.charAt(i);
    out += test.test(char) ? ' ' : char;
    starts.push(source.starts[i] as number);
    ends.push(source.ends[i] as number);
  }
  return { text: out, starts, ends };
};

const normalizeMapped = (source: Mapped, form: 'NFC' | 'NFKC'): Mapped => {
  let out = '';
  const starts: number[] = [];
  const ends: number[] = [];
  let at = 0;
  while (at < source.text.length) {
    let end = at;
    while (end < source.text.length) {
      const next = source.text.codePointAt(end) as number;
      const char = String.fromCodePoint(next);
      if (end > at && !MARK.test(char)) break;
      end += char.length;
    }
    const piece = source.text.slice(at, end).normalize(form);
    for (let i = 0; i < piece.length; i += 1) {
      out += piece.charAt(i);
      starts.push(source.starts[at] as number);
      ends.push(source.ends[end - 1] as number);
    }
    at = end;
  }
  return { text: out, starts, ends };
};

const piecePatternsOf = (name: string): RegExp[] => {
  const bases = [...new Set([name, name.normalize('NFC'), name.normalize('NFKC'), name.replace(DRAWS_NOTHING, '')])]
    .filter((spelling) => spelling.trim() !== '');
  const sources = new Set<string>();
  for (const base of bases) {
    for (const source of [namePattern(base, true), gappedPattern(base), gluedPattern(base)]) {
      if (source !== null) sources.add(source);
    }
  }
  return [...sources].map((source) => new RegExp(source, 'iu'));
};

// The original piece of the field that holds the name, as typed there (a decoded entity, a line-end hyphen or a
// tag between the words included), or null when no span of the field can be read as the name.
const pieceOf = (original: string, name: string): string | null => {
  if (original === '') return null;
  const patterns = piecePatternsOf(name);
  if (patterns.length === 0) return null;
  const raw = identityMapped(original);
  const decoded = decodedMapped(raw);
  const closed = stripMapped(decoded, DRAWS_NOTHING_BUT_LINES);
  const spaced = spaceMapped(decoded, DRAWS_NOTHING);
  const tagged = replaceMapped(closed, MARKUP_TAG, () => ' ');
  const bases = [raw, decoded, closed, spaced, tagged];
  const variants: Mapped[] = [];
  for (const base of bases) {
    variants.push(normalizeMapped(base, 'NFC'), normalizeMapped(base, 'NFKC'));
  }
  for (const variant of variants) {
    if (variant.text === '') continue;
    for (const pattern of patterns) {
      const match = pattern.exec(variant.text);
      if (match === null || match[0] === '') continue;
      const from = match.index;
      const to = from + match[0].length;
      const start = variant.starts[from];
      const end = variant.ends[to - 1];
      if (start !== undefined && end !== undefined && end > start) return original.slice(start, end);
    }
  }
  return null;
};

const placesInField = (text: string, map: MaskMap): UnmaskedPlace[] => {
  const hits: UnmaskedPlace[] = [];
  for (const name of findUnmasked(text, map)) hits.push({ name, path: '', piece: pieceOf(text, name) });
  return hits;
};

/**
 * Every place the last check refuses in a JSON-like value (or in one text): one hit per name and field, in the order
 * findUnmasked names them, with the field path and the exact original piece of the field where it can be found, else
 * null. Never sent, stored or logged.
 */
export function findUnmaskedPlaces(value: unknown, map: MaskMap): UnmaskedPlace[];
export function findUnmaskedPlaces(value: unknown, map: MaskMap): UnmaskedPlace[] {
  const found: UnmaskedPlace[] = [];
  const visit = (item: unknown, path: string): void => {
    if (typeof item === 'string') {
      for (const hit of placesInField(item, map)) found.push({ ...hit, path });
      return;
    }
    if (Array.isArray(item)) {
      item.forEach((entry, index) => visit(entry, `${path}[${String(index)}]`));
      return;
    }
    if (item !== null && typeof item === 'object' && isPlainObject(item)) {
      for (const [key, entry] of Object.entries(item)) {
        visit(entry, path === '' ? key : `${path}.${key}`);
      }
    }
  };
  visit(value, '');
  return found;
}

/** The text with an alias's own token put back to the token of its party. The guard reads the number of a token as it
 *  reads any number, so a second token must not stand where the first one would: "[[PARTY_3]], Zephrox" is no "3 Zephrox". */
const withPartyTokens = (text: string, map: MaskMap): string => {
  const first = new Map<string, string>();
  const second = new Map<string, string>();
  for (const entry of map.entries) {
    if (entry.hidden === true) continue;
    const key = keyOf(entry.original);
    const held = first.get(key);
    if (held === undefined) first.set(key, entry.token);
    else if (held !== entry.token) second.set(entry.token, held);
  }
  return second.size === 0 ? text : text.replace(TOKEN_REFERENCE, (token) => second.get(token) ?? token);
};

const findIn = (text: string, map: MaskMap): string[] => {
  const hits = namesIn(text, map);
  for (const original of [...besideHidden(text, map), ...brokenHidden(text, map)]) {
    if (!hits.includes(original)) hits.push(original);
  }
  const skip = new Set(skipWordsOf(map));
  if (skip.size === 0) return hits;
  // A word left readable is a hidden person's word: a party of the paper with that name is still refused.
  const parties = new Set(map.entries.filter((entry) => entry.hidden !== true).map((entry) => entry.original));
  return hits.filter((name) => parties.has(name) || (!skip.has(collapse(name)) && !skip.has(name)));
};

/** Every name of the map that can be read in the text, in any of its readings. */
const namesIn = (text: string, map: MaskMap): string[] => {
  if (text === '') return [];
  // The guard needs no offsets, so it carries no shadow: it looks for every name in each reading of the text.
  const readings = readingsOf(text);
  // A left word is looked for as each reading shows it, so one cut at a line end is known in the reading that joins it.
  const skipWords = [...new Set(skipWordsOf(map).flatMap((word) => [word, ...readingsOf(word)]))].filter((word) => word !== '');
  interface Item { original: string; raw: string; spellings: string[]; hiddenDigits: string | null; needles: Needle[];
    margin: number; patterns: RegExp[] | null; wholeText: boolean; fastDigits: string | null; guard: boolean; hidden: boolean }
  const items: Item[] = [];
  const seen = new Set<string>();
  for (const entry of map.entries) {
    if (entry.typed === true) continue;
    const original = collapse(entry.original);
    if (original === '') continue;
    const key = keyOf(original);
    if (key === '' || seen.has(key)) continue;
    seen.add(key);
    const guard = entry.guard === true;
    // The guard is stronger than the masker on purpose: any non-letter run between the words, joiners anywhere, and
    // an alias's own end punctuation left optional, so "R" alone is reported even when "R." was registered.
    // A guard entry is also compared without nukta: the whole form is held both ways.
    const base = [...new Set([original, original.replace(DRAWS_NOTHING, ''), original.normalize('NFKC')])]
      .filter((name) => name.trim() !== '');
    const spellings = [...new Set([...base, ...(guard ? base.map(withoutNukta) : [])])]
      .filter((name) => name.trim() !== '');
    // An address that starts with a number is looked for as typed only: its digits fit too many places in a table.
    // A hidden number is also looked for in any other spacing; what was looked for before stays looked for.
    const hiddenDigits = entry.hidden === true ? numericDigitsOf(original) : null;
    const needles: Needle[] = [];
    const seenNeedle = new Set<string>();
    const addNeedle = (needle: Needle): void => {
      const id = `${needle.mode}:${needle.text}`;
      if (needle.text === '' || seenNeedle.has(id)) return;
      seenNeedle.add(id);
      needles.push(needle);
    };
    for (const name of spellings) for (const needle of needlesOf(name)) addNeedle(needle);
    if (hiddenDigits !== null) {
      const digits = digitsOfKey(hiddenDigits).slice(-6);
      if (digits !== '') addNeedle({ mode: 'digit', text: digits });
    }
    items.push({ original, raw: entry.original, spellings, hiddenDigits, needles,
      margin: Math.max(600, original.length * 8 + 100), patterns: null, wholeText: needsWholeText(original),
      fastDigits: hiddenDigits !== null && ASCII_DIGITS_ONLY.test(original) && spellings.length === 1
        && spellings[0] === original && phoneShapeOf(original, hiddenDigits) === null ? hiddenDigits : null,
      guard, hidden: entry.hidden === true });
  }
  const patternsOf = (item: Item): RegExp[] => {
    if (item.patterns !== null) return item.patterns;
    const sources = [...(item.hiddenDigits === null ? [] : [numericPattern(item.hiddenDigits, item.original)]),
      ...item.spellings.flatMap((name) => (/^\p{N}/u.test(name)
        ? [namePattern(name, true, item.guard)]
        : [namePattern(name, true, item.guard), gappedPattern(name), gluedPattern(name)]))];
    item.patterns = [...new Set(sources)].filter((source) => source !== null).map((source) => new RegExp(source, 'iu'));
    return item.patterns;
  };
  const wanted: Record<FoldMode, Set<string>> = { letter: new Set(), digit: new Set() };
  for (const item of items) for (const needle of item.needles) prefers(wanted[needle.mode], [needle]);
  const found = new Set<Item>();
  const guardReadings = [...new Set(readings.map(withoutNukta))].filter((reading) => !readings.includes(reading));
  const passes = [...readings.map((reading) => ({ reading, guardOnly: false })),
    ...guardReadings.map((reading) => ({ reading, guardOnly: true }))];
  for (const { reading, guardOnly } of passes) {
    const skipRanges = skipRangesIn(reading, skipWords);
    const outsideSkip = (from: number, to: number): boolean => !insideRanges(skipRanges, from, to);
    // Only a hidden word can be left readable: a party's own name is looked for everywhere.
    const foundBy = (pattern: RegExp, hidden: boolean): boolean => {
      if (skipRanges.length === 0 || !hidden) return pattern.test(reading);
      const global = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`);
      for (const match of reading.matchAll(global)) {
        const from = match.index ?? 0;
        const to = from + match[0].length;
        if (to > from && outsideSkip(from, to)) return true;
      }
      return false;
    };
    const squeezedBy: Record<FoldMode, { text: string; starts: number[]; ends: number[] } | null> =
      { letter: null, digit: null };
    const gramsBy: Record<FoldMode, Map<string, number[]> | null> = { letter: null, digit: null };
    const squeezedFor = (mode: FoldMode): { text: string; starts: number[]; ends: number[] } => {
      if (squeezedBy[mode] === null) squeezedBy[mode] = squeezeOf(reading, mode);
      return squeezedBy[mode] as { text: string; starts: number[]; ends: number[] };
    };
    const readingWhole = needsWholeText(reading);
    for (const item of items) {
      if (found.has(item)) continue;
      if (guardOnly && !item.guard) continue;
      if (item.fastDigits !== null) {
        // A pure ASCII hidden number: read off the digit fold, without building either of its patterns.
        const digits = item.fastDigits;
        const squeezed = squeezedFor('digit');
        if (gramsBy.digit === null) gramsBy.digit = gramIndexFor(squeezed.text, wanted.digit);
        const last = digits.slice(-6);
        for (const at of occurrencesOf(squeezed.text, last, gramsBy.digit)) {
          const span = pureNumberSpanAt(reading, squeezed, digits, at + last.length - digits.length, true);
          if (span !== null && outsideSkip(span.from, span.to)) {
            found.add(item);
            break;
          }
        }
        continue;
      }
      const patterns = (): RegExp[] => patternsOf(item);
      if (item.needles.length === 0 || item.wholeText || readingWhole) {
        if (patterns().some((pattern) => foundBy(pattern, item.hidden))) found.add(item);
        continue;
      }
      let hit = false;
      for (const needle of item.needles) {
        if (needle.text.length < GRAM) {
          if (patterns().some((pattern) => foundBy(pattern, item.hidden))) hit = true;
          if (hit) break;
          continue;
        }
        const squeezed = squeezedFor(needle.mode);
        if (gramsBy[needle.mode] === null) gramsBy[needle.mode] = gramIndexFor(squeezed.text, wanted[needle.mode]);
        for (const at of occurrencesOf(squeezed.text, needle.text, gramsBy[needle.mode])) {
          const start = squeezed.starts[at] as number;
          const end = squeezed.ends[at + needle.text.length - 1] as number;
          if (patterns().some((pattern) => matchesAround(reading, pattern, start, end, item.margin)
            .some((span) => !item.hidden || outsideSkip(span.from, span.to)))) {
            hit = true;
            break;
          }
        }
        if (hit) break;
      }
      if (hit) found.add(item);
    }
  }
  return items.filter((item) => found.has(item)).map((item) => item.raw);
};

// What a token leaves behind when only the typed words are read: a word no name holds, so no name is read across it.
const APART = ' zzqzz ';
// Words that point to nobody when they are what is left of a name.
const SMALL_WORDS = new Set(['of', 'the', 'and', 'for', 'at', 'in', 'on', 'to', 'by', 'through', 'with']);
const pointsTo = (word: string): boolean => {
  const key = keyOf(word);
  return Array.from(lettersOf(key)).length >= 2 && !NAME_TITLES.has(key) && !SMALL_WORDS.has(key);
};
const BEFORE_TOKEN = /([\p{L}\p{M}]+)[^\p{L}\p{N}]{0,12}$/u;
const AFTER_TOKEN = /^[^\p{L}\p{N}]{0,12}([\p{L}\p{M}]+)/u;

// Tokens with nothing typed between them but marks, spaces, line ends as a request writes them, and tags.
const BETWEEN_TOKENS = '(?:\\\\(?:u[0-9a-fA-F]{4}|[bfnrt"\\\\/])|</?[a-zA-Z][^<>\\[\\]]{0,200}>|&nbsp;|\\[(?!\\[PARTY_)|[^\\p{L}\\p{N}\\[\\\\])*';
const TOKENS_TOGETHER = new RegExp(`\\[\\[PARTY_[0-9\\u0966-\\u096f]+\\]\\](?:${BETWEEN_TOKENS}\\[\\[PARTY_[0-9\\u0966-\\u096f]+\\]\\])*`, 'gu');

/**
 * A run of tokens with each stretch that holds the whole name taken out, and only that stretch: the shortest one, so a
 * token before or after it is still read together with the words typed beside it.
 */
const withoutWhole = (run: string, holds: (part: string) => boolean): string => {
  if (!holds(run)) return run;
  const tokens = [...run.matchAll(TOKEN_REFERENCE)].map((match) => ({ from: match.index ?? 0, to: (match.index ?? 0) + match[0].length }));
  let out = '';
  let written = 0;
  let first = 0;
  for (let last = 0; last < tokens.length; last += 1) {
    const end = tokens[last]!.to;
    // No name is longer than this many hidden words, so a long list of tokens stays quick to read.
    first = Math.max(first, last - 23);
    if (!holds(run.slice(tokens[first]!.from, end))) continue;
    let start = first;
    while (start < last && holds(run.slice(tokens[start + 1]!.from, end))) start += 1;
    out += run.slice(written, tokens[start]!.from) + APART;
    written = end;
    first = last + 1;
  }
  return out + run.slice(written);
};

/** True when a word of the name, or a piece of one beside a hidden word, can be read in the masked text. */
const partlyRead = (name: string, text: string, hidden: ReadonlySet<string>): boolean => {
  const words = matchForm(name).split(/[^\p{L}\p{M}\p{N}]+/u).filter(pointsTo);
  const typed = text.replace(TOKEN_REFERENCE, APART);
  if (namesIn(typed, { entries: words.map((original) => ({ original, token: '[[PARTY_1]]' })) }).length > 0) return true;
  const keys = words.map(keyOf);
  return readingsOf(text).some((reading) => [...reading.matchAll(TOKEN_REFERENCE)].some((match) => {
    if (!hidden.has(match[0])) return false;
    const at = match.index ?? 0;
    const before = keyOf(BEFORE_TOKEN.exec(reading.slice(Math.max(0, at - 80), at))?.[1] ?? '');
    const behind = keyOf(AFTER_TOKEN.exec(reading.slice(at + match[0].length, at + match[0].length + 80))?.[1] ?? '');
    return (before.length >= 2 && keys.some((key) => key.startsWith(before)))
      || (behind.length >= 2 && keys.some((key) => key.endsWith(behind)));
  }));
};

/**
 * Names that can be read only because hidden words took a part of them. The masker does not see every name the guard
 * sees: one cut at a line end or split by a comma is refused, not masked. Hiding a word beside or inside such a name
 * must not make the refusal go away. So every hidden word is put back where it stood, all of them together, and the
 * same guard reads the text again for the names of the parties, as it would if nothing had been hidden. A name found
 * that way counts while any part of it can still be read; once every part is hidden the text may go.
 */
const besideHidden = (text: string, map: MaskMap): string[] => {
  const names: MaskMap = { entries: map.entries.filter((entry) => entry.hidden !== true) };
  const phrases = new Map<string, string>();
  const present = new Set([...text.matchAll(TOKEN_REFERENCE)].map((match) => match[0]));
  for (const entry of map.entries) {
    if (entry.hidden !== true || !TOKEN_EXACT.test(entry.token) || !present.has(entry.token)) continue;
    // A name the phrase holds whole stays a token in it; any other part of the phrase is read again.
    phrases.set(entry.token, mask(entry.original, names));
  }
  if (phrases.size === 0 || names.entries.length === 0) return [];
  const restore = (masked: string): string => masked.replace(TOKEN_REFERENCE, (token) => phrases.get(token) ?? token);
  const suspects = namesIn(restore(text), names);
  if (suspects.length === 0) return [];
  const hidden = new Set(phrases.keys());
  // The guard hides a refused place as it stands ("Orsolin and Sons1"): that token holds the whole name, so the name
  // counts only when it can be read without it.
  const guards = map.entries.filter((entry) => entry.guard === true && present.has(entry.token));
  const heldWhole = (name: string): boolean => {
    const only: MaskMap = { entries: names.entries.filter((entry) => entry.original === name) };
    const holders = new Set(guards.filter((entry) => namesIn(entry.original, only).length > 0).map((entry) => entry.token));
    return holders.size > 0
      && namesIn(restore(text.replace(TOKEN_REFERENCE, (token) => (holders.has(token) ? APART : token))), only).length === 0;
  };
  return suspects.filter((name) => {
    if (guards.length > 0 && heldWhole(name)) return false;
    if (partlyRead(name, text, hidden)) return true;
    // Where hidden words that stand together hold the whole name between them, they stay tokens. Found all the same,
    // the name runs out of them into what was typed, if only by one letter.
    const only: MaskMap = { entries: names.entries.filter((entry) => entry.original === name) };
    const left = text.replace(TOKENS_TOGETHER, (run) => withoutWhole(run, (part) => namesIn(restore(part), only).length > 0));
    return namesIn(restore(left), only).length > 0;
  });
};

interface Piece { text: string; originals: string[] | null }   // originals: what a token stands for, null for typed text

/**
 * Hidden phrases that gave way to a name they share a word with: "Zentapur Quillfeather" in "Zentapur Quillfeather
 * Morvek", where the party keeps the token. The rest of the phrase ("Zentapur") would be read, so the phrase is
 * reported until that word is hidden as well. Each token that shares a word with a hidden phrase is put back among the
 * words beside it, and a phrase that runs out of the token into them counts when one of those words says something.
 */
const brokenHidden = (text: string, map: MaskMap): string[] => {
  const byToken = new Map<string, string[]>();
  const phrases = new Map<string, { original: string; regex: RegExp }>();
  const shared = new Set<string>();
  let reach = 0;
  for (const entry of map.entries) {
    const original = collapse(entry.original);
    if (original === '' || !TOKEN_EXACT.test(entry.token)) continue;
    const listed = byToken.get(entry.token);
    if (listed === undefined) byToken.set(entry.token, [original]);
    else listed.push(original);
    const key = keyOf(original);
    if (entry.hidden !== true || entry.typed === true || !key.includes(' ') || phrases.has(key)) continue;
    phrases.set(key, { original: entry.original, regex: new RegExp(namePattern(original), 'giu') });
    for (const word of key.split(' ')) shared.add(word);
    reach = Math.max(reach, original.length * 2 + 40);
  }
  if (phrases.size === 0) return [];
  const plain = unescapeJson(text).normalize('NFC');
  const pieces: Piece[] = [];
  let at = 0;
  for (const match of plain.matchAll(TOKEN_REFERENCE)) {
    const start = match.index ?? 0;
    if (start > at) pieces.push({ text: plain.slice(at, start), originals: null });
    pieces.push({ text: match[0], originals: byToken.get(match[0]) ?? null });
    at = start + match[0].length;
  }
  if (at < plain.length) pieces.push({ text: plain.slice(at), originals: null });

  const found: string[] = [];
  const read = new Set<string>();
  pieces.forEach((piece, index) => {
    for (const original of piece.originals ?? []) {
      if (!keyOf(original).split(' ').some((word) => shared.has(word))) continue;
      // The token's own words with what stands on both sides of it, as far as the longest phrase reaches.
      const parts: { text: string; typed: boolean }[] = [{ text: original, typed: false }];
      const wordsOf = (other: Piece): { text: string; typed: boolean } =>
        ({ text: other.originals?.[0] ?? other.text, typed: other.originals === null });
      for (let before = index - 1, room = reach; before >= 0 && room > 0; before -= 1) {
        const other = wordsOf(pieces[before] as Piece);
        parts.unshift({ text: other.text.slice(-room), typed: other.typed });
        room -= other.text.length;
      }
      for (let after = index + 1, room = reach; after < pieces.length && room > 0; after += 1) {
        const other = wordsOf(pieces[after] as Piece);
        parts.push({ text: other.text.slice(0, room), typed: other.typed });
        room -= other.text.length;
      }
      const whole = parts.map((part) => part.text).join('');
      const once = parts.map((part) => `${part.typed ? 't' : 'n'}${part.text}`).join('\u0000');
      if (read.has(once)) continue;
      read.add(once);
      for (const phrase of phrases.values()) {
        if (found.includes(phrase.original)) continue;
        for (const match of whole.matchAll(phrase.regex)) {
          const from = match.index ?? 0;
          const to = from + match[0].length;
          let start = 0;
          let typed = '';
          let token = false;
          for (const part of parts) {
            const inside = part.text.slice(Math.max(0, from - start), Math.max(0, to - start));
            if (inside !== '' && part.typed) typed += ` ${inside}`;
            if (inside !== '' && !part.typed) token = true;
            start += part.text.length;
          }
          if (token && (typed.match(WORD_RUN) ?? []).some(saysSomething)) {
            found.push(phrase.original);
            break;
          }
        }
      }
    }
  });
  return found;
};

/** A word left over from a hidden phrase that could still point to it: no title, no ordinary word, no word of an office. */
const saysSomething = (word: string): boolean => {
  const key = matchForm(word).toLowerCase();
  return Array.from(lettersOf(key)).length >= 3 && !NAME_TITLES.has(key) && !OFFICE_WORDS.has(key) && !isCommonWord(key);
};

/** True when a typed phrase is nothing but names the map hides already, with or without a title before them. */
export const namesOnly = (text: string, map: MaskMap): boolean => {
  const masked = mask(text, map);
  if (masked === text) return false;
  return `${collapse(masked.replace(TOKEN_REFERENCE, ' '))} zzqzz`.trim().replace(LEADING_TITLES, '') === 'zzqzz';
};

// Matching is whole-word, case-insensitive, longest first, on NFC text on both sides; the words of a name may be
// joined by whitespace or by '.', '-', '_' or '/', and a mark or a zero-width joiner never ends a word.
// The possessive 's stays outside the token; unmask restores the first entry for each token.
// n = 1.. over the parties the advocate registered, in register order; aliases share the token; blank names and aliases
// are skipped. A relative named inside an entry ("s/o", "w/o") follows after the last party with a number of their own,
// and a hidden word (hiddenWords.ts) comes after every one of them, masked whole. An alias that is part of its party's
// main name takes its second token last.
// The same map feeds maskDeep and the last guard (findUnmasked); the guard is the stronger of the two, so what the
// masker cannot reach is still refused.
const TITLE = '(?:the|shri|sri|shree|smt|shrimati|srimati|km|kumari|mr|mrs|ms|miss|dr|prof|late|master|adv|justice|\u0936\u094d\u0930\u0940|\u0936\u094d\u0930\u0940\u092e\u0924\u0940|\u0938\u094d\u0935|\u0921\u0949|\u0915\u0941\u092e\u093e\u0930\u0940)';
const LEADING_TITLES = new RegExp(`^(?:${TITLE}(?:\\.\\s*|\\s+))+`, 'iu');
// One register field can hold more than the name: "Smt. Mirel Tandakar @ Miru, w/o Rovan Selk, r/o Lucknow".
const ALIAS_JOINT = /\s*@\s*|[\s,(]+(?:alias|urf|उर्फ)\s+/iu;
const RELATION_JOINT = /[\s,(]+(?:[sdwh]\s?\/\s?o\.?|(?:son|daughter|wife|husband|widow)\s+of|through|[cr]\s?\/\s?o\.?|resident\s+of|aged)\s+/iu;
const RELATIVE = /[\s,(]+(?:[sdwh]\s?\/\s?o\.?|(?:son|daughter|wife|husband|widow)\s+of)\s+/iu;
const ADDRESS = /[\s,(]+(?:[cr]\s?\/\s?o\.?|resident\s+of)\s+/iu;
// "through his mother and natural guardian, Smt. X" names a person; "through its Secretary, Ministry of Y" an office.
// These words are read off the front of what follows "through". A word that is not listed stays in the name: hiding
// an office too many is harmless, a person too few is not.
const THROUGH = /[\s,(]+through\s+/iu;
const NOT_THE_PERSON = new Set(`his her its their and the of for in cum ex natural legal lawful duly sole managing authorised authorized
  power attorney holder next friend mother father brother sister uncle aunt husband wife son daughter guardian proprietor
  proprietress prop partner signatory heir heirs director manager representative trustee secretary president chairman chairperson
  principal general chief executive additional addl joint deputy under special assistant senior junior vice karta pairokar
  headmaster headmistress officer engineer commissioner collector magistrate registrar chancellor superintendent inspector
  treasurer convener convenor member governor administrator controller incharge head area zonal constituted clerk stenographer typist reader driver peon jamadar chowkidar guard section accountant cashier pradhan sarpanch mutawalli sarvarakar commandant owner occupier agent caretaker counsel advocate
  ministry department deptt dept government govt directorate office board education basic secondary higher technical medical health family
  welfare affairs finance revenue home works public irrigation power energy defence railway railways police station house law justice
  agriculture cooperative panchayati panchayat rural urban development shiksha personnel labour transport forest excise food civil
  supplies corporation university college school institution committee commission authority parishad municipal district division
  region regional circle branch tehsil railways force sabha samiti state union india uttar pradesh u.p up lucknow allahabad prayagraj new delhi company
  limited ltd pvt private bank society trust`.split(/\s+/u));
/** A role that is also a given name: "through its Pradhan, X" but "through his father Pradhan Kumar". */
const ALSO_A_NAME = new Set(['pradhan', 'guard', 'law', 'justice', 'reader', 'driver']);
/**
 * True when the name is a public body: every word (Unicode letters, so a Hindi word is never dropped) is one the
 * shared public-body list allows, and the name holds a real office or public-sector bank/insurer anchor. "Nagar
 * Nigam", "State Bank of India" and "Bharat Sanchar Nigam Limited" are bodies; "Power Nigam", "Kota Trust" and
 * "सरिता Trust" are not.
 */
const isPublicBody = (name: string): boolean => {
  // A numeric tail is private data beside the name: the candidate is never a public body, and the digits are
  // never dropped to let the letters alone pass as one.
  if (/\p{N}/u.test(name)) return false;
  const words = name.toLowerCase().match(/[\p{L}\p{M}]+/gu) ?? [];
  if (isReadablePhrase(words)) return true;
  if (words.some((word, at) => PUBLIC_BODY_ALSO_NAMES.has(word) && PUBLIC_BODY_ALSO_NAMES.has(words[at + 1] ?? '')
    && !(word === 'kotak' && words[at + 1] === 'mahindra'))) return false;
  return allPublicBodyWords(words) && publicBodyAnchor(words);
};
/** Roles of a private person: a single word behind one of them is a name, not a place. */
const PRIVATE_ROLE = /(?<!\p{L})(?:mother|father|brother|sister|uncle|aunt|husband|wife|son|daughter|guardian|friend|proprietor|proprietress|partner|karta|pairokar|heirs?|holder|signatory)(?!\p{L})/iu;
// "through its Rera": a possessive before a capitalised word is role evidence too.
const THROUGH_POSSESSIVE = /^(?:its|his|her|their)\s+(?=\p{Lu})/u;
const TITLE_INSIDE = new RegExp(`(?<![\\p{L}\\p{M}.])(?!the\\s)${TITLE}(?:\\.\\s*|\\s+)(?=\\p{L})`, 'iu');
const AND_OTHERS = /\s+(?:and|&)\s+(?:another|anr|others|ors)\.?$/iu;

const longEnough = (name: string): boolean => Array.from(lettersOf(name)).length >= 3;
/** A name without its titles and without a note in brackets behind it ("(minor)", "(since deceased)"). */
const plainName = (text: string): string => {
  const trimmed = text.replace(/(?:\s*\([^()]*\)?)+\s*$/u, '').replace(/^[(\s,]+|[),\s]+$/gu, '').trim();
  const bare = trimmed.replace(LEADING_TITLES, '').trim();
  return bare === '' ? trimmed : bare;
};

/**
 * The party's own names inside a register entry, the main one first: without titles, relatives, office tail and
 * address. Only the name itself is replaced in a text, so "Smt. Mirel Tandakar w/o Rovan Selk" becomes
 * "Smt. [[PARTY_1]] w/o [[PARTY_2]]" and comes back exactly as it was typed.
 */
const ownNamesIn = (typed: string): string[] => {
  const whole = collapse(typed);
  const head = whole.split(RELATION_JOINT)[0] ?? '';
  const names = head.split(ALIAS_JOINT).map(plainName).filter(longEnough);
  if (names.length === 0) return [whole];
  return names.length === 1 ? names : [names[0] as string, plainName(head), ...names.slice(1)];
};

/** The father or husband that a register entry names: another person, so never the party's token. */
const relativesIn = (typed: string): string[] =>
  collapse(typed).split(RELATIVE).slice(1)
    .map((part) => plainName((part.split(RELATION_JOINT)[0] ?? '').split(/\s*[,;(]/u)[0] ?? '').replace(AND_OTHERS, ''))
    .filter(longEnough);

/**
 * The guardian, proprietor or officer by name behind "through". Every part that is more than a known role or office is
 * taken: a role nobody listed ("through its Zonal Lead, X") then gets a number too, and the person is never left out.
 */
const throughIn = (typed: string): string[] =>
  collapse(typed).split(THROUGH).slice(1).flatMap((part) => {
    const whole = part.split(RELATION_JOINT)[0] ?? '';
    // A comma or semicolon separates independent names and offices ("through Salem, District Court"): each segment
    // is decided on its own, so a whole-tail exemption never crosses a comma.
    return whole.split(/\s*[,;]\s*/u).flatMap((segment, segIndex) => {
      if (segment === '') return [];
      // A private role in the tail before the comma ("his father, Jagat") keeps a bare word after it a person.
      const partPrivate = PRIVATE_ROLE.test(whole) || THROUGH_POSSESSIVE.test(whole);
      const segPrivate = PRIVATE_ROLE.test(segment) || THROUGH_POSSESSIVE.test(segment);
      const segTitled = TITLE_INSIDE.exec(segment);
      // A complete public body or statute segment stays clear unless a title or private role names a person in it.
      if (segTitled === null && !segPrivate && isPublicBody(segment)) return [];
      return segment.split(/\s*[,;()]\s*/u).flatMap((piece, index) => {
      const titled = TITLE_INSIDE.exec(piece);
      const words = (titled === null ? piece : piece.slice(titled.index)).split(' ');
      const isRole = (word: string): boolean =>
        word.split(/[/\-&]/u).every((bit) => bit === '' || NOT_THE_PERSON.has(bit.toLowerCase().replace(/[.:]+$/u, '')));
      const all = [...words];
      // Strip the leading role words before a private body's own name ("its proprietor Anita Bank" -> "Anita Bank"),
      // so a later bare repeat hides too. "Power Company" needs the whole-candidate fallback: stripping every role
      // word would leave only "Company", so keep at least two words there.
      const stripRoles = (list: string[], keep: number): string[] => {
        const out = [...list];
        while (titled === null && out.length > keep && isRole(out[0] ?? '')) out.shift();
        return out;
      };
      const privateEnd = /(?:^|\s)(?:company|trust|society|bank|limited|ltd|firm)$/iu;
      const privateOf = (candidate: string): boolean => privateEnd.test(candidate)
        && candidate.split(/\s+/u).length >= 2 && !isPublicBody(candidate);
      const strippedName = plainName(stripRoles(all, 0).join(' ')).replace(AND_OTHERS, '');
      const fallbackName = plainName(stripRoles(all, 2).join(' ')).replace(AND_OTHERS, '');
      const privateName = privateOf(strippedName) ? strippedName : privateOf(fallbackName) ? fallbackName : '';
      if (privateName !== '' && longEnough(privateName)) return [privateName];
      while (titled === null && words.length > 0 && isRole(words[0] ?? '')) words.shift();
      const before = all[all.length - words.length - 1];
      if (words.length === 1 && before !== undefined && ALSO_A_NAME.has(before.toLowerCase())) words.unshift(before);
      const name = plainName(words.join(' ')).replace(AND_OTHERS, '');
      // One bare word after a comma is a place or a department ("through Collector, Unnao").
      const place = (segIndex > 0 || index > 0) && titled === null && !partPrivate && !segPrivate && !/\s/u.test(name);
      // The whole segment is checked too: role stripping takes "Bank of Baroda" down to "Baroda", which alone names
      // no office. Title or private-role evidence wins over any public alias ("its proprietor Rera", "Mr Rera").
      const person = titled !== null || segPrivate || segTitled !== null;
      if (!(longEnough(name) && !place && (person || (!isPublicBody(name) && !isPublicBody(segment))))) return [];
      // A private numeric tail stays hidden with its name, and the letters-only name part is recorded too so a later
      // bare repeat hides ("Rera 11223344556677" and "rera").
      const tail = /^(.*\S)\s+\p{N}[\p{N}\s./-]*$/u.exec(name);
      return tail !== null && longEnough(tail[1] ?? '') ? [name, tail[1] as string] : [name];
    });
    });
  });

/** An address typed into the name field. A single place name is left alone: "r/o Lucknow" must not hide the Bench. */
const addressesIn = (typed: string): string[] =>
  collapse(typed).split(ADDRESS).slice(1).map((part) => (part.split(/[\s,]+aged\s/iu)[0] ?? '').replace(/[),.\s]+$/u, '').trim())
    .filter((part) => /\p{N}/u.test(part) && part.split(' ').length >= 2);

// The register entries that are surely only an alias, kept by identity so the map itself looks as before. A copied
// entry is not one of them and counts as a name.
const ALIAS_ONLY = new WeakSet<object>();
export const isAliasOnlyEntry = (entry: unknown): boolean =>
  typeof entry === 'object' && entry !== null && ALIAS_ONLY.has(entry) && !('hidden' in entry) && !('guard' in entry)
  && !('typed' in entry);

const letterForm = (text: string): string => withoutNukta(keyOf(text)).replace(/[^\p{L}\p{M}\p{N}]+/gu, '');
/**
 * The letters of the aliases that mean nothing else anywhere in the register: they stand in one place only, as the
 * whole alias of a visible party with a name. The same alias typed twice, a name, a longer alias, a signing-for field,
 * a party without a name and a hidden word that hold the same letters, also inside a longer word, take the alias out.
 */
const onlyAliases = (parties: readonly (Pick<Party, 'name' | 'aliases' | 'signingFor' | 'hidden'>)[]): ReadonlySet<string> => {
  const aliases: string[] = [];
  const others: string[] = [];
  for (const party of parties) {
    others.push(letterForm(party.name ?? ''), letterForm(party.signingFor ?? ''));
    const plain = party.hidden !== true && collapse(party.name ?? '') !== '';
    for (const alias of party.aliases ?? []) {
      const letters = letterForm(alias ?? '');
      if (letters === '') continue;
      if (plain) aliases.push(letters);
      else others.push(letters);
    }
  }
  const register = `\n${[...aliases, ...others].join('\n')}\n`;
  return new Set(aliases.filter((letters) => register.indexOf(letters) === register.lastIndexOf(letters)));
};
/**
 * A map worked out from another keeps what is known of its entries: a plain entry with the very spelling and token of
 * an alias of the first map is that alias. An entry with any mark of its own (hidden, guard, typed) never is.
 */
export const keepAliasOnly = (from: MaskMap, to: MaskMap): MaskMap => {
  const known = from.entries.filter(isAliasOnlyEntry);
  for (const entry of known.length === 0 ? [] : to.entries) {
    if (entry.hidden === undefined && entry.guard === undefined && entry.typed === undefined
      && known.some((one) => one.original === entry.original && one.token === entry.token)) ALIAS_ONLY.add(entry);
  }
  return to;
};

export interface BuildMaskMapOptions {
  /** A name or alias that is also a whole name, a whole alias or a single word of ANOTHER party's name or aliases
   *  gets a token of its own (after the parties, like a relative), so it comes back exactly as written and never as
   *  that party's full name. Off (the default): the earlier map, still needed to read a stand-in saved with it. */
  sharedWordOwnToken?: boolean;
}

export function buildMaskMapFromParties(parties: (Pick<Party, 'id' | 'name' | 'aliases' | 'signingFor' | 'order' | 'hidden'> & { guard?: true })[], options?: BuildMaskMapOptions): MaskMap;
export function buildMaskMapFromParties(parties: (Pick<Party, 'id' | 'name' | 'aliases' | 'signingFor' | 'order' | 'hidden'> & { guard?: true })[], options: BuildMaskMapOptions = {}): MaskMap {
  // The parties the advocate registered come first, in register order, then the relatives named inside their entries,
  // then the hidden words, in the order they were hidden, whatever order number one is stored with, and last the
  // aliases that are a proper part of a party's main name. A hidden word therefore takes a number past every party and
  // every relative, so hiding a word never moves a real party's token: the numbers the model reads stay the same.
  const ordered = parties.slice().sort((a, b) => (a.hidden === true ? 1 : 0) - (b.hidden === true ? 1 : 0)
    || a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const real = ordered.filter((party) => party.hidden !== true);
  const entries: MaskEntry[] = [];
  const seen = new Set<string>();
  const add = (raw: string, token: string): boolean => {
    const original = collapse(raw);
    const key = original === '' ? '' : keyOf(original);
    if (key === '' || seen.has(key)) return false;
    seen.add(key);
    entries.push({ original, token });
    return true;
  };
  const typedOf = (party: Pick<Party, 'name' | 'aliases'>): string[] => [party.name, ...party.aliases].map((raw) => raw ?? '');
  // A party with no name adds no name entry or placeholder of its own, but every non-blank alias it still holds is
  // masked under the number its row holds in the register, exactly as for a named party. add() drops a blank string,
  // so a blank name adds nothing while an alias beside it still hides. The row keeps its place in the register order,
  // so the token of every party after it is the number the register shows beside its row.
  // The main name of every party comes first: unmask puts back the first entry of a token, and another name worked out
  // from one party's field never takes the name of another party.
  // Two parties with one main name ("Union of India through ...") stay apart where the text gives the whole field.
  const mainOf = (party: Pick<Party, 'name'>): string => ownNamesIn(party.name ?? '')[0] ?? party.name ?? '';
  real.forEach((party, index) => {
    if (!add(mainOf(party), tokenFor(index + 1))) add(party.name ?? '', tokenFor(index + 1));
  });
  // A relative who is no party gets a number of their own after the parties, so they stay hidden and stay themselves.
  let next = real.length + 1;
  const sharedWords = options.sharedWordOwnToken === true;
  // Every key and every single word of a party's own names and aliases, so a word another party also holds is seen.
  const heldKeys = sharedWords ? real.map((party) => {
    const keys = new Set<string>();
    for (const raw of [...typedOf(party).flatMap(ownNamesIn), ...typedOf(party)]) {
      const key = keyOf(collapse(raw));
      if (key === '') continue;
      keys.add(key);
      for (const word of key.split(' ')) if (word !== '') keys.add(word);
    }
    return keys;
  }) : [];
  real.forEach((party, index) => {
    for (const raw of typedOf(party).flatMap(ownNamesIn)) {
      const key = keyOf(collapse(raw));
      // A full main name was added first and keeps its party token; its alias in the second loop is skipped here.
      if (key !== '' && seen.has(key)) continue;
      const shared = sharedWords && key !== ''
        && heldKeys.some((keys, other) => other !== index && keys.has(key));
      if (shared) {
        if (add(raw, tokenFor(next))) next += 1;
      } else add(raw, tokenFor(index + 1));
    }
  });
  for (const raw of [...real.flatMap(typedOf).flatMap(relativesIn), ...real.flatMap(typedOf).flatMap(throughIn),
    ...real.flatMap(typedOf).flatMap(addressesIn)]) {
    if (add(raw, tokenFor(next))) next += 1;
  }
  // A hidden word is masked whole, word for word as the advocate hid it, and never split into the names it holds: its
  // number comes after every party and every relative, so hiding a word never moves the token of a person.
  // A hidden entry keeps every spelling of its own, differing in case, dots, joiners, spaces, line breaks or nukta,
  // each with its own token. A guard entry also stays beside a visible name or alias of the same key; a hidden word
  // stored before the guard mark is still dropped there, as it was.
  const guardHeld = parties.some((party) => party.hidden === true && party.guard === true);
  const hiddenHeld = new Set<string>();
  for (const party of ordered) {
    if (party.hidden !== true) continue;
    if (!guardHeld) {
      // A paper without a guard entry keeps the map 1c58e15f built: each hidden word folded and taken once per key.
      for (const raw of typedOf(party)) {
        if (!add(raw, tokenFor(next))) continue;
        (entries[entries.length - 1] as MaskEntry).hidden = true;
        next += 1;
      }
      continue;
    }
    const guard = party.guard === true;
    for (const raw of typedOf(party)) {
      const original = (raw ?? '').trim();
      const key = original === '' ? '' : keyOf(original);
      if (key === '' || hiddenHeld.has(original)) continue;
      if (!guard && seen.has(key)) continue;
      hiddenHeld.add(original);
      entries.push({ original, token: tokenFor(next), hidden: true, ...(guard ? { guard: true as const } : {}) });
      next += 1;
    }
  }
  // An alias that is a proper part of the words of its party's main name gets a second entry of its own, numbered
  // after every party, relative and hidden word, so no other token of the map moves: where it stands beside another
  // name mask() uses this token, so unmask restores the alias as registered and never the party's main name onto
  // somebody else's surname.
  const mainKeys = real.map((party) => keyOf(mainOf(party)).split(' ').filter((word) => word !== ''));
  const altKeys = new Set<string>();
  real.forEach((party, index) => {
    const own = mainKeys[index] ?? [];
    for (const raw of (party.aliases ?? []).map((alias) => alias ?? '').flatMap(ownNamesIn)) {
      const key = keyOf(raw);
      if (key === '' || altKeys.has(key) || own.length === 0) continue;
      const aliasWords = key.split(' ');
      if (aliasWords.length >= own.length || !aliasWords.every((word) => own.includes(word))) continue;
      const normal = entries.find((entry) => entry.hidden !== true && keyOf(entry.original) === key);
      if (normal === undefined || normal.token !== tokenFor(index + 1)) continue;
      altKeys.add(key);
      entries.push({ original: normal.original, token: tokenFor(next) });
      next += 1;
    }
  });
  // The person a deponent signs for is named in the party's own field: another person like a relative named in the
  // entry. It goes through the same own-name, relative, through and address handling as a party name, and its tokens
  // come after every party, relative, hidden word and alt-alias token, so no token of the map before it moves.
  for (const raw of real.flatMap((party) => ownNamesIn(party.signingFor ?? ''))) {
    if (add(raw, tokenFor(next))) next += 1;
  }
  const signingTyped = real.map((party) => collapse(party.signingFor ?? ''));
  for (const raw of [...signingTyped.flatMap(relativesIn), ...signingTyped.flatMap(throughIn),
    ...signingTyped.flatMap(addressesIn)]) {
    if (add(raw, tokenFor(next))) next += 1;
  }
  const plainAliases = onlyAliases(parties);
  for (const entry of entries) {
    if (entry.hidden !== true && plainAliases.has(letterForm(entry.original))) ALIAS_ONLY.add(entry);
  }
  return { entries };
}

const isPlainObject = (value: object): boolean => {
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
};

// Keys stay as they are: only a string value can hold a name.
const walkStrings = (value: unknown, onString: (text: string) => string): unknown => {
  if (typeof value === 'string') return onString(value);
  if (Array.isArray(value)) return value.map((item) => walkStrings(item, onString));
  if (value !== null && typeof value === 'object' && isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) out[key] = walkStrings(item, onString);
    return out;
  }
  return value;
};

// every string value in a JSON-like value; keys untouched
export function maskDeep<T>(value: T, map: MaskMap): T;
export function maskDeep<T>(value: T, map: MaskMap): T {
  const matcher = buildMatcher(map);
  if (matcher.regex === null && matcher.hidden.length === 0) return value;
  return walkStrings(value, (text) => replaceNames(text, matcher).masked) as T;
}

export function unmaskDeep<T>(value: T, map: MaskMap): T;
export function unmaskDeep<T>(value: T, map: MaskMap): T {
  return walkStrings(value, (text) => unmask(text, map)) as T;
}

// [[PARTY_n]] not in the map, plus damaged forms like '[[PARTY_n]' and 'PARTY_n'
export function findUnknownTokens(text: string, map: MaskMap): string[];
export function findUnknownTokens(text: string, map: MaskMap): string[] {
  if (text === '') return [];
  const known = new Set<string>();
  for (const entry of map.entries) if (TOKEN_EXACT.test(entry.token)) known.add(entry.token);
  const unknown: string[] = [];
  for (const match of text.matchAll(new RegExp(TOKEN_NAME.source, 'gi'))) {
    const at = match.index ?? 0;
    const length = match[0].length;
    let open = 0;
    while (open < 2 && text[at - open - 1] === '[') open += 1;
    let close = 0;
    while (close < 2 && text[at + length + close] === ']') close += 1;
    const start = at - open;
    const end = at + length + close;
    const raw = text.slice(start, end);
    if (open === 2 && close === 2 && known.has(raw)) continue;
    if (!unknown.includes(raw)) unknown.push(raw);
  }
  return unknown;
}

// A token that would print as it stands, whatever the register holds: 'PARTY_<digits>' or 'RESPONDENT_<digits>' in
// any letter case, spacing or digits, in two pairs of brackets, in one or in none. The register makes no difference
// here: nothing in the export puts a name back, so a token on the page is a name missing from the page, and
// scrubExportText would leave "PARTY_1" printed where the name should be. Words in double brackets that read as
// words ("[[the note]]", "[[Annexure 1]]") are not tokens: the export drops the brackets and the words stand as the
// advocate wrote them. A mark is read through the one normalisation in markText.ts.
// A mark in any shape: a pair of double brackets, a pair of single brackets or bare, with the word before the number
// after normaliseMarks. A word that is not one the app uses for a mark is ordinary text.

export function findPrintedTokens(text: string): string[];
export function findPrintedTokens(text: string): string[] {
  if (typeof text !== 'string' || text === '') return [];
  const found: string[] = [];
  // One piece per token: the widest reading of it, brackets and spaces included, so the reader can see what prints.
  const add = (piece: string): void => {
    if (piece === '' || found.some((other) => other.includes(piece))) return;
    for (let at = found.length - 1; at >= 0; at -= 1) {
      const other = found[at];
      if (other !== undefined && piece.includes(other)) found.splice(at, 1);
    }
    found.push(piece);
  };
  // 50aecd18's scan, kept as it was: 'PARTY_<digits>' in any letter case with spaces around the underscore, in one
  // pair of double brackets, in two or in none, plus a pair of double brackets whose words are shaped like a token
  // ("[[RESPONDENT_2]]", "[[PARTY9]]").
  const SPACED_TOKEN_NAME = /PARTY[ \t\u00A0]*_[ \t\u00A0]*(\d+)/gi;
  const BRACKET_WORDS = /\[\[([^\n[\]]{0,60})\]\]/g;
  const TOKEN_WORDS = /^[A-Za-z0-9_]+(?: [A-Za-z0-9_]+){0,2}$/;
  const tokenShaped = (words: string): boolean => {
    const trimmed = words.trim();
    return TOKEN_WORDS.test(trimmed) && (trimmed.includes('_') || /^[A-Z0-9][A-Z0-9 ]*$/.test(trimmed));
  };
  for (const match of text.matchAll(new RegExp(SPACED_TOKEN_NAME.source, 'gi'))) {
    const at = match.index ?? 0;
    let open = 0;
    while (open < 2 && text[at - open - 1] === '[') open += 1;
    let close = 0;
    while (close < 2 && text[at + match[0].length + close] === ']') close += 1;
    add(text.slice(at - open, at + match[0].length + close));
  }
  for (const match of text.matchAll(BRACKET_WORDS)) {
    if (tokenShaped(match[1] ?? '')) add(match[0]);
  }
  // Plus what the one shared reading of a mark finds (markText.ts).
  for (const match of text.matchAll(MARK_SPAN)) {
    if (markDigits(match[0]) === null) continue;
    const at = match.index ?? 0;
    const piece = match[0];
    if (piece.startsWith('[') || piece.startsWith('［')) {
      add(piece);
      continue;
    }
    let open = 0;
    while (open < 2 && text[at - open - 1] === '[') open += 1;
    let close = 0;
    while (close < 2 && text[at + piece.length + close] === ']') close += 1;
    // A bare mark inside a bracket span that is not itself a mark ([[Note: PARTY_1]]) is reported as the token only,
    // not with the closing brackets that belong to the note around it.
    add(text.slice(at - open, at + piece.length + (open > 0 ? close : 0)));
  }
  return found;
}

export interface MaskPreview { masked: string; spans: { start: number; end: number; token: string }[]; unmaskedHits: string[]; warnings: ('phone' | 'aadhaar_like')[] } // spans index into masked

// A number that looks like a phone or an Aadhaar is only reported, never redacted, and the number itself is not repeated.
const AADHAAR_LIKE = /(?<![\p{L}\d+])\d{4}(?: {1,3}|[./\n-])?\d{4}(?: {1,3}|[./\n-])?\d{4}(?!\d)/u;
const COUNTRY = '(?:(?:\\+|00)?91[ .-]{0,3})?';
const PHONE_LIKE = new RegExp([
  `(?<!\\d)${COUNTRY}\\(?0?\\)?[ -]?(?:\\(?[6-9](?:[ .\\n-]?\\d){4}\\)?[ .\\n-]?\\d(?:[ .\\n-]?\\d){4})(?!\\d)`,  // a mobile number, however it is grouped
  `(?<!\\d)${COUNTRY}0?[6-9]\\d{4}[ ./-]{1,3}\\d{5}(?!\\d)`,                          // 5 and 5, with any mark between
  `(?<!\\d)${COUNTRY}0?[6-9]\\d{2}[ .-]{1,3}\\d{3}[ .-]{1,3}\\d{4}(?!\\d)`,           // 3, 3 and 4
  `(?<!\\d)${COUNTRY}0?[6-9]\\d{3}[ .-]{1,3}\\d{3}[ .-]{1,3}\\d{3}(?!\\d)`,           // 4, 3 and 3
  // A landline: the area code behind a 0 or the country code, with the 0 in brackets or bare and the number in one
  // run or in two groups.
  '(?<!\\d)(?:(?:\\+|00)91[ .()-]{0,4}(?:\\(?0\\)?[ .()-]{0,4})?|\\(?0\\)?[ .()-]{0,2})[1-9]\\d{1,3}\\)?[ .-]{1,3}(?:\\d{6,8}|\\d{3,4}[ .-]{1,3}\\d{3,4})(?!\\d)',
  '\\(0\\d{2,4}\\)\\d{6,8}(?!\\d)', '(?<!\\d)0[1-9]\\d{9}(?!\\d)',             // with no space after the area code
].join('|'));
// Text copied from Word, a PDF or a chat carries special spaces and dashes: they are read as plain ones. Windows
// line ends count as any other line end between the groups of a number.
const plainSeparators = (text: string): string => text.replace(/\r\n?/gu, '\n')
  .replace(/[\u200b-\u200d\u2060\u00ad]/g, '')
  .replace(/[\t\u00a0\u2000-\u200a\u202f\u205f\u3000]/g, ' ').replace(/[\u2010-\u2015\u2212]/g, '-');
// A mobile grouped with slashes has exactly ten digits beginning 6 to 9, and at least two slashes: a date, a diary
// number or a section list of the same length is no telephone.
const SLASH_MOBILE = new RegExp(`(?<!\\d)(?:${COUNTRY}\\(?0?\\)?[ -]?)?([6-9]\\d*(?:/\\d+){2,6})(?![\\d/])`, 'g');
const slashMobileIsPhone = (group: string): boolean => group.replace(/\D/gu, '').length === 10;

// A run that falls inside one of the sorted, non-overlapping Aadhaar spans already found: the position is looked up by
// halving the list, not by walking every span for every number, so a long text full of spaced numbers stays quick.
const insideSpan = (spans: readonly { start: number; end: number }[], at: number, end: number): boolean => {
  let low = 0;
  let high = spans.length - 1;
  let hit = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if ((spans[mid] as { start: number }).start <= at) {
      hit = mid;
      low = mid + 1;
    } else high = mid - 1;
  }
  const span = hit < 0 ? undefined : spans[hit];
  return span !== undefined && at >= span.start && end <= span.end;
};
// The bare 6 to 8 digit end of a hidden landline written without a separator is left as it is, and reported so the
// advocate ticks before it is sent.
const hiddenLandlineEnds = (map: MaskMap): string[] => {
  const ends = new Set<string>();
  for (const entry of map.entries) {
    if (entry.hidden !== true || entry.typed === true) continue;
    const original = collapse(entry.original);
    const digits = numericDigitsOf(original);
    if (digits === null) continue;
    const shape = phoneShapeOf(original, digits);
    if (shape === null || !shape.landline || landlineCodeLength(original, shape.phone) !== null) continue;
    for (const length of [2, 3, 4]) ends.add(shape.phone.slice(length));
  }
  return [...ends];
};
// The last 6, 7 or 8 digits of a hidden landline also count when they are grouped with a space, a dash, a dot or a
// line break between them. The match must stand on its own: a digit on either side, with or without a separator,
// makes it part of a longer number or a case number with a year, and a date is no telephone.
const HIDDEN_END_GAP = '[ .\\-\\n]{0,3}';
const hiddenEndAt = (text: string, end: string): boolean => {
  const pattern = new RegExp(`(?<!\\d)(?<!\\d[ .\\-\\n/]{1,3})${Array.from(end).map(escapeRegExp).join(HIDDEN_END_GAP)}`
    + '(?!\\d)(?![ .\\-/]\\d)(?![ \\n]{1,3}\\d)', 'gu');
  for (const match of text.matchAll(pattern)) {
    if (!DATE_LIKE.test(match[0])) return true;
  }
  return false;
};
const numberWarnings = (given: string, map: MaskMap = { entries: [] }): ('phone' | 'aadhaar_like')[] => {
  const text = plainSeparators(given).replace(/[०-९]/gu, (digit) => String(DEVANAGARI_DIGITS.indexOf(digit)));
  const spans: { start: number; end: number }[] = [];
  const found: { at: number; kind: 'phone' | 'aadhaar_like' }[] = [];
  for (const match of text.matchAll(new RegExp(AADHAAR_LIKE.source, 'gu'))) {
    const at = match.index ?? 0;
    spans.push({ start: at, end: at + match[0].length });
    found.push({ at, kind: 'aadhaar_like' });
  }
  for (const match of text.matchAll(new RegExp(PHONE_LIKE.source, 'g'))) {
    const at = match.index ?? 0;
    const end = at + match[0].length;
    if (insideSpan(spans, at, end)) continue;
    found.push({ at, kind: 'phone' });
  }
  for (const match of text.matchAll(new RegExp(SLASH_MOBILE.source, 'g'))) {
    const at = match.index ?? 0;
    const end = at + match[0].length;
    if (!slashMobileIsPhone(match[1] ?? '') || insideSpan(spans, at, end)) continue;
    found.push({ at, kind: 'phone' });
  }
  found.sort((a, b) => a.at - b.at);
  const kinds: ('phone' | 'aadhaar_like')[] = [];
  for (const hit of found) if (!kinds.includes(hit.kind)) kinds.push(hit.kind);
  if (!kinds.includes('phone') && hiddenLandlineEnds(map).some((end) => hiddenEndAt(text, end))) {
    kinds.push('phone');
  }
  return kinds;
};

export function previewMask(text: string, map: MaskMap): MaskPreview;
export function previewMask(text: string, map: MaskMap): MaskPreview {
  const { masked, spans } = replaceNames(text, buildMatcher(map));
  return { masked, spans, unmaskedHits: findUnmasked(masked, map), warnings: numberWarnings(masked, map) };
}

// A number a statute, a case reference, a section list, a date or an amount names is no telephone. Only the words
// just before the number are read, and a legal or case-reference cue ("Section", "Case No.", "Diary No.") is tested
// before a bare phone cue, while an explicit phone cue ("phone", "call", "mobile") still hides a number after it, so
// a section list, case number, amount in rupees, paise sum or date-plus-diary-number stay in clear.
const PHONE_CUE = /\b(?:phone|mobile|mob|cell|tel|telephone|whatsapp|contact|call|dial|number|no\.?|ph\.?)\s*[:#=.-]?\s*(?:at\s+|on\s+|is\s+)?$/iu;
const LEGAL_NUMBER_CUE = /\b(?:sections?|secs?\.?|u\/s|rules?|articles?|orders?|paras?|paragraphs?|clauses?|annexures?|chapters?|parts?|regulations?|subsections?|exhibits?|items?|cases?|diary|diaries|suits?|petitions?|appeals?|complaints?|fir|serial|sr\.?\s*no\.?)\b\.?\s*(?:nos?\.?\s*)?[[(]?\s*$/iu;
const AMOUNT_CUE = /(?:₹\s*|\b(?:inr|rs|rupees?|amount(?:ing)?(?:\s+to)?|sum(?:\s+of)?|fee(?:\s+of)?|price|cost|value|valuation|compensation|damages|awarded|payable|drawn|cheque|check)\b\.?\s*(?:of\s+|for\s+|is\s+)?)$/iu;
// A date stands on its own: a dotted mobile's inner groups ("76.54.32") are no date, and a date written before a
// dotted group ("98.76.54.32") is part of a longer dotted number.
const DATE_TEXT = /(?<![\d./-])(?:\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}[./-]\d{1,2}[./-]\d{1,2})\b(?![./-]\d)/u;
const legalNumberAt = (text: string, at: number, match: string): boolean => {
  const before = text.slice(Math.max(0, at - 40), at);
  if (LEGAL_NUMBER_CUE.test(before)) return true;
  if (PHONE_CUE.test(before)) return false;
  if (AMOUNT_CUE.test(before)) return true;
  if (DATE_TEXT.test(match)) return true;
  // A sum written with paise: "60000000.00" is ten digits across one decimal point, never a telephone. A dotted
  // mobile ("98.76.54.32.10") has more than one dot and is no such sum.
  if (/^\d+\.\d{2}$/u.test(match)) return true;
  // A list of sections or dates joined by slashes: every group is one or two digits ("65/66/67/72/79").
  if (match.includes('/')) {
    const groups = match.split('/').map((part) => part.replace(/\D/gu, '')).filter((part) => part !== '');
    if (groups.every((part) => part.length <= 2)) return true;
  }
  return false;
};
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/gu;
// A ten-digit mobile number whose digits may be split by brackets, spaces, dots or dashes anywhere, with or without
// a +91/0091/0 prefix: "(987) 654 3210", "98765 (43210)", "(9876) 543 210", "98765.43210".
const MIXED_PHONE = new RegExp(
  '(?<![\\d\\p{L}+])(?:(?:\\+|00)?91[ .()[\\]-]{0,3}(?:\\(?0\\)?[ .()[\\]-]{0,3})?|\\(?0\\)?[ .()[\\]-]{0,3})?'
  + '\\d(?:[ .()[\\]-]{0,3}\\d){9}(?![\\d\\p{L}])', 'gu');
// An Indian PAN: exactly five letters, four digits and one letter, any case, as one unbroken token (real PANs carry
// no spaces; spaced words and years are legal text, not a PAN).
const PAN_LIKE = /(?<![\p{L}\d])[A-Za-z]{5}\d{4}[A-Za-z](?![\p{L}\d])/gu;
const plainNumbers = (text: string): string => plainSeparators(text).replace(/[०-९]/gu, (digit) => String(DEVANAGARI_DIGITS.indexOf(digit)));

interface PersonalRun { raw: string; digits: string | null; start: number }
// The phone-like, Aadhaar-like, bracketed phone and PAN runs that are not a legal number, as typed and as digits. A
// slash-grouped run needs a group of three digits or more: a section list of two-digit numbers is not a telephone.
const personalRunsOf = (text: string): PersonalRun[] => {
  const plain = plainNumbers(text);
  const spans: { start: number; end: number }[] = [];
  const found: PersonalRun[] = [];
  const add = (raw: string, at: number, legal: boolean = true): void => {
    const text = raw.trim();
    const digits = text.replace(/\D/gu, '');
    if (text === '' || digits.length < 10 || found.some((run) => run.raw === text && run.start === at)) return;
    if (legal && legalNumberAt(plain, at, text)) return;
    found.push({ raw: text, digits, start: at });
  };
  for (const match of plain.matchAll(new RegExp(AADHAAR_LIKE.source, 'gu'))) {
    const at = match.index ?? 0;
    spans.push({ start: at, end: at + match[0].length });
    add(match[0] ?? '', at);
  }
  for (const match of plain.matchAll(new RegExp(PHONE_LIKE.source, 'g'))) {
    const at = match.index ?? 0;
    if (insideSpan(spans, at, at + match[0].length)) continue;
    add(match[0] ?? '', at);
  }
  for (const match of plain.matchAll(new RegExp(MIXED_PHONE.source, 'gu'))) {
    const at = match.index ?? 0;
    const raw = (match[0] ?? '').replace(/[ .()[\]-]+$/u, '');
    if (insideSpan(spans, at, at + raw.length)) continue;
    add(raw, at);
  }
  for (const match of plain.matchAll(new RegExp(SLASH_MOBILE.source, 'g'))) {
    const at = match.index ?? 0;
    if (!slashMobileIsPhone(match[1] ?? '') || insideSpan(spans, at, at + match[0].length)) continue;
    add(match[0] ?? '', at);
  }
  for (const match of plain.matchAll(new RegExp(PAN_LIKE.source, 'gu'))) {
    const at = match.index ?? 0;
    const raw = (match[0] ?? '').trim();
    if (raw === '' || found.some((run) => run.raw === raw)) continue;
    found.push({ raw, digits: raw.replace(/\D/gu, ''), start: at });
  }
  return found;
};

/**
 * The phone-like, Aadhaar-like and slash-grouped mobile runs in a free text, as bare digits: what a hidden-number
 * entry needs to mask them through the ordinary mask map. The same shapes previewMask reports, nothing else.
 */
export function personalNumberRuns(text: string): string[] {
  return [...new Set(personalRunsOf(text).map((run) => run.digits ?? '').filter((digits) => digits !== ''))];
}

/**
 * The email addresses and the phone-like personal numbers in a free text as they are typed there: what a document
 * answer hides through the ordinary mask map so the spelling the advocate wrote is hidden whole and restored whole.
 */
export function personalContactRuns(text: string): string[] {
  const plain = plainNumbers(text);
  const found: string[] = [];
  for (const match of plain.matchAll(new RegExp(EMAIL.source, 'gu'))) {
    const raw = (match[0] ?? '').replace(/[.,;:]+$/u, '');
    if (raw !== '') found.push(raw);
  }
  for (const run of personalRunsOf(text)) found.push(run.raw);
  return [...new Set(found)];
}

const HONORIFICS = new Set(['shri', 'sri', 'smt', 'mr', 'mrs', 'ms', 'dr', 'prof', 'late', 'master']);
// Words that are capitalized by grammar, not because they name a person.
export const NOT_A_NAME = new Set([
  'the', 'a', 'an', 'and', 'or', 'nor', 'not', 'no', 'of', 'in', 'on', 'at', 'to', 'for', 'from', 'by', 'with', 'as',
  'is', 'are', 'was', 'were', 'be', 'been', 'being', 'has', 'have', 'had', 'do', 'does', 'did', 'shall', 'will', 'would',
  'should', 'may', 'might', 'must', 'can', 'could', 'this', 'that', 'these', 'those', 'it', 'its', 'he', 'she', 'they',
  'them', 'his', 'her', 'their', 'our', 'your', 'my', 'we', 'you', 'i', 'if', 'then', 'than', 'so', 'but', 'also',
  'there', 'here', 'when', 'where', 'which', 'who', 'whom', 'whose', 'all', 'any', 'each', 'both', 'more', 'most',
  'such', 'same', 'other', 'only', 'very', 'upon', 'under', 'over', 'after', 'before', 'during', 'between', 'against',
  'about', 'into', 'through', 'per', 'vide', 'dated', 'date', 'order', 'orders', 'judgment', 'judgement', 'matter',
  'case', 'suit', 'petition', 'petitioner', 'petitioners', 'respondent', 'respondents', 'applicant', 'opposite',
  'party', 'parties', 'versus', 'vs', 'application', 'appeal', 'writ', 'affidavit', 'annexure', 'annexures',
  'exhibit', 'list', 'index', 'court', 'high', 'supreme', 'district', 'sessions', 'civil', 'criminal', 'family',
  'judge', 'justice', 'hon', 'honble', 'honourable', 'learned', 'advocate', 'counsel', 'section', 'sections', 'act',
  'acts', 'rule', 'rules', 'article', 'articles', 'schedule', 'chapter', 'part', 'code', 'state', 'union', 'india',
  'indian', 'government', 'govt', 'police', 'station', 'thana', 'tehsil', 'pargana', 'village', 'nagar', 'road',
  'colony', 'house', 'bare', 'facts', 'synopsis', 'prayer', 'grounds', 'verification', 'interim', 'relief', 'stay',
  'allahabad', 'lucknow', 'uttar', 'pradesh', 'delhi', 'noida', 'gautam', 'buddh',
  'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november',
  'december', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
]);

const baseWord = (word: string): string => word.replace(/[.'’.-]+$/u, '').toLowerCase();

// A job title or an office. A run of capitalised words may begin with one or more of them ("Assistant Teacher Zorvan
// Quillfeather" is the name "Zorvan Quillfeather"), and a run made only of them names nobody. A title word that is
// also a common Indian surname is never here (Chaudhary, Patwari, Munshi, Vakil): stripping it could leave a run too
// short to offer, and a missed real name is worse than an extra suggestion. The one list serves the suggestions and
// the word an advocate may hide, so a word refused here is refused in both places.
export const JOB_TITLES: ReadonlySet<string> = new Set([
  'assistant', 'deputy', 'additional', 'joint', 'senior', 'junior', 'sub', 'head', 'chief', 'principal', 'vice',
  'general', 'executive', 'medical', 'zonal', 'regional', 'circle', 'centre', 'center', 'unit',
  'teacher', 'lecturer', 'professor', 'headmaster', 'headmistress', 'officer', 'engineer', 'doctor', 'nurse', 'clerk',
  'cashier', 'accountant', 'typist', 'stenographer', 'peon', 'constable', 'inspector', 'collector',
  'magistrate', 'registrar', 'superintendent', 'commissioner', 'director', 'manager', 'secretary', 'treasurer',
  'convener', 'convenor', 'member', 'chairman', 'chairperson', 'president', 'administrator', 'controller', 'commandant',
  'supervisor', 'technician', 'operator', 'foreman', 'surveyor', 'pharmacist', 'attendant', 'watchman', 'instructor',
  'librarian', 'warden', 'counsellor', 'counselor',
  'office', 'department', 'division', 'branch', 'directorate', 'corporation', 'board', 'council', 'commission',
  'authority', 'institute', 'institution', 'committee', 'society', 'trust', 'factory', 'mill', 'workshop', 'godown',
  'depot', 'store',
]);

// The months, in the spellings a date is written with. A month is no name to hide: it would mask every date.
const MONTHS: ReadonlySet<string> = new Set([
  'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november',
  'december', 'jan', 'feb', 'mar', 'apr', 'jun', 'jul', 'aug', 'sept', 'sep', 'oct', 'nov', 'dec',
]);

/** A word that names no place, no office and nobody: an ordinary word, a month or a job title. */
export const isCommonWord = (word: string): boolean => {
  const key = keyOf(word);
  return NOT_A_NAME.has(key) || MONTHS.has(key) || JOB_TITLES.has(key);
};

// A name typed wholly in lower case: a run of two to four lower-case words that no ordinary sentence uses, standing
// either as the whole text or after a word that introduces a person ("name is", "s/o", "signed by", an honorific).
// Ordinary prose ("the application is allowed", "signed by the petitioner") holds a common word, so it is never
// taken for a name.
const NAME_CUE = /\b(?:name(?:d)?(?:\s+is)?|namely|signed(?:\s+by)?|executed(?:\s+by)?|verified(?:\s+by)?|deposed(?:\s+by)?|affirmed(?:\s+by)?|through|s\/o|w\/o|d\/o|r\/o|c\/o|son\s+of|daughter\s+of|wife\s+of|husband\s+of|widow\s+of|shri|smt|sri|mr|mrs|ms|dr|prof|late)\b\.?[ \t]+/giu;
const LOWER_COMMON: ReadonlySet<string> = new Set([
  ...NOT_A_NAME, ...HONORIFICS, ...JOB_TITLES, ...MONTHS,
  'applicant', 'applicants', 'petitioner', 'petitioners', 'respondent', 'respondents', 'plaintiff', 'defendant',
  'deceased', 'deponent', 'complainant', 'accused', 'witness', 'advocate', 'counsel', 'court', 'application',
  'affidavit', 'petition', 'appeal', 'matter', 'case', 'suit', 'order', 'notice', 'party', 'parties', 'undersigned',
  'above', 'below', 'herein', 'hereby', 'thereof', 'same', 'said', 'both', 'each', 'other', 'any', 'one', 'two',
  'three', 'first', 'second', 'third', 'father', 'mother', 'brother', 'sister', 'son', 'daughter', 'wife', 'husband',
  'widow', 'signed', 'executed', 'verified', 'deposed', 'affirmed', 'through', 'name', 'named', 'namely', 'born',
  'aged', 'resident', 'residing', 'address', 'road', 'street', 'nagar', 'village', 'district', 'state', 'city',
  'india', 'delhi', 'mumbai', 'kolkata', 'chennai', 'pune', 'jaipur', 'lucknow', 'kanpur', 'noida', 'my', 'our',
  'his', 'her', 'their', 'its', 'please', 'contact', 'phone', 'mobile', 'email', 'whatsapp', 'details', 'today',
  'tomorrow', 'yesterday', 'amount', 'paid', 'payable', 'claim', 'prayer', 'relief', 'dated', 'present', 'placed',
  'made', 'given', 'taken', 'filed', 'pending', 'allowed', 'dismissed', 'rejected', 'submitted', 'recorded',
  'stated', 'hereinafter', 'aforesaid', 'aforementioned', 'com', 'org', 'net', 'in', 'www', 'http', 'https',
  // Ordinary legal Latin and the words of a sum written out in words: no person's name.
  'without', 'prejudice', 'ex', 'parte', 'prima', 'facie', 'de', 'facto', 'jure', 'quo', 'warranto', 'mandamus',
  'certiorari', 'habeas', 'corpus', 'ultra', 'vires', 'res', 'judicata', 'sub', 'judice', 'inter', 'alia', 'suo',
  'motu', 'amicus', 'curiae', 'caveat', 'pendente', 'lite', 'ante', 'nemo', 'debet', 'audi', 'alteram', 'partem',
  'volenti', 'injuria', 'ab', 'initio', 'ad', 'hoc', 'bona', 'fide', 'mala', 'sine', 'die', 'pro', 'se', 'ipso',
  'onus', 'probandi', 'locus', 'standi', 'quantum', 'meruit', 'rupees', 'rupee', 'lakh', 'lakhs', 'lac', 'lacs',
  'crore', 'crores', 'thousand', 'thousands', 'hundred', 'hundreds', 'paise', 'paisa', 'million', 'millions',
  'billion', 'billions', 'dollar', 'dollars', 'only', 'half', 'quarter', 'point', 'decimal',
]);
// A sum written in words: every word is a currency or a number word ("rupees fifty thousand").
const AMOUNT_IN_WORDS: ReadonlySet<string> = new Set([
  'rupee', 'rupees', 'rs', 'inr', 'lakh', 'lakhs', 'lac', 'lacs', 'crore', 'crores', 'thousand', 'thousands',
  'hundred', 'hundreds', 'million', 'millions', 'billion', 'billions', 'trillion', 'paise', 'paisa', 'only',
  'half', 'quarter', 'point', 'decimal', 'and', 'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven',
  'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen',
  'nineteen', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety', 'hundred', 'sum',
  'amount', 'dollar', 'dollars', 'cent', 'cents',
]);
const NAME_START_ACTION = /^(signed|executed|verified|deposed|affirmed|aged|holder|owner|driver|deceased|widow|resident|residing)\b/u;
const leadingName = (text: string): string => {
  const out: string[] = [];
  for (const token of text.trim().split(/\s+/u).slice(0, 4)) {
    const word = /^([a-z]+)(?:[^A-Za-z].*)?$/u.exec(token)?.[1];
    if (word === undefined || LOWER_COMMON.has(word)) break;
    out.push(word);
    if (word.length !== token.length) break;
  }
  return out.length >= 2 ? out.join(' ') : '';
};
const lowerNameRuns = (text: string): string[] => {
  const found: string[] = [];
  const add = (candidate: string): void => {
    const words = candidate.split(' ');
    if (words.length < 2 || words.length > 4) return;
    if (words.some((word) => word.length < 2 || LOWER_COMMON.has(word))) return;
    if (words.every((word) => AMOUNT_IN_WORDS.has(word))) return;
    if (words.reduce((sum, word) => sum + word.length, 0) < 6) return;
    if (!found.includes(candidate)) found.push(candidate);
  };
  const wholeText = text.trim().replace(/^[^A-Za-z]+|[^A-Za-z]+$/gu, '');
  if (/^[a-z]+(?: [a-z]+){1,3}$/u.test(wholeText)) add(wholeText);
  for (const sentence of text.split(/[.!?;\n]+/u)) {
    let cueAt = -1;
    let cueEnd = 0;
    for (const match of sentence.matchAll(new RegExp(NAME_CUE.source, 'giu'))) {
      cueAt = match.index ?? 0;
      cueEnd = cueAt + match[0].length;
    }
    if (cueAt >= 0) add(leadingName(sentence.slice(cueEnd)));
    // A name that opens a sentence and is followed by what a person does in a paper ("... signed the application").
    const opening = leadingName(sentence);
    if (opening !== '') {
      const next = (sentence.trim().split(/\s+/u)[opening.split(' ').length] ?? '').replace(/[^a-z].*$/u, '');
      if (NAME_START_ACTION.test(next)) add(opening);
    }
  }
  return found;
};

/** Lower-case names introduced by a cue, for the send preview and the hidden map of document answers. */
export function suggestLowercaseNames(text: string): string[] {
  return lowerNameRuns(text);
}

// A word with a full stop that ends a sentence rather than abbreviation or initials: the name stops there and the stop
// is no part of it. "M/s.", "Co.", "Pvt.", "Ltd." and initials such as "K." or "U.P." stay whole.
const NAME_ABBREVIATION = new Set(['m/s', 'co', 'pvt', 'ltd', 'llp', 'inc', 'no', 'nos', 'mr', 'mrs', 'ms', 'dr', 'sh',
  'sri', 'smt', 'prof', 'sr', 'jr']);
const INITIAL_WORD = /^\p{Lu}\.$/u;
const INITIALS_WORD = /^\p{Lu}(?:\.\p{Lu})*\.$/u;
const endsSentence = (word: string, base: string): boolean =>
  word.endsWith('.') && !INITIALS_WORD.test(word) && !NAME_ABBREVIATION.has(base);

// local heuristic; output never leaves the browser
export function suggestNames(text: string): string[];
export function suggestNames(text: string): string[] {
  const suggested: string[] = [];
  const seen = new Set<string>();
  let run: { word: string; at: number }[] = [];
  let runEnd = 0;

  const flush = (): void => {
    let words = run;
    run = [];
    // A title or an office at the front of a run is not part of the name it introduces: "Assistant Teacher Zorvan
    // Quillfeather" offers "Zorvan Quillfeather". A run made only of titles names nobody and is dropped; a run that
    // holds any other word is kept whole, because a missed real name is worse than an extra suggestion.
    while (words.length > 0) {
      const first = baseWord(words[0]!.word);
      if (!HONORIFICS.has(first) && !JOB_TITLES.has(first)) break;
      words = words.slice(1);
    }
    if (words.length < 2) return;
    const name = words.map((w) => w.word).join(' ');
    const key = name.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    suggested.push(name);
  };

  for (const match of text.matchAll(LETTER_WORD)) {
    const word = match[0];
    const at = match.index ?? 0;
    const base = baseWord(word);
    const eligible = /^\p{Lu}/u.test(word) && (base.length >= 2 || INITIAL_WORD.test(word)) && !NOT_A_NAME.has(base);
    if (!eligible) {
      flush();
      continue;
    }
    const gap = text.slice(runEnd, at);
    const joined = /^\s+$/u.test(gap) || (run.length > 0 && /^\s+&\s+$/u.test(gap));
    if (run.length === 0) {
      run = [{ word, at }];
    } else if (!joined) {
      flush();
      run = [{ word, at }];
    } else {
      run.push({ word: /^\s+&\s+$/u.test(gap) ? `& ${word}` : word, at });
    }
    runEnd = at + word.length;
    if (endsSentence(word, base)) {
      const last = run[run.length - 1];
      if (last !== undefined) last.word = last.word.replace(/\.$/u, '');
      flush();
      continue;
    }
    if (run.length > 4) flush();
  }
  flush();
  return suggested;
}

// Warnings are local only and do not redact numbers. Never send a preview, a map or suggestions as metadata.

/** One word of a registered name that the advocate can still read in masked text. */
export interface VisibleNamePart { partyId: string; word: string }

// A title stands before a name and is never a name of its own.
const NAME_TITLES = new Set([
  'shri', 'sri', 'shree', 'smt', 'shrimati', 'srimati', 'km', 'kumari', 'mr', 'mrs', 'ms', 'miss', 'dr', 'prof',
  'late', 'master', 'adv', 'advocate', 'justice',
  '\u0936\u094d\u0930\u0940', '\u0936\u094d\u0930\u0940\u092e\u0924\u0940', '\u0938\u094d\u0935',
  '\u0921\u0949', '\u0915\u0941\u092e\u093e\u0930\u0940',
]);
// An ordinary word of an office or an institution names no person: "State", "Bank" and "Board" stay as typed and are
// never offered as the visible part of somebody's name. Hindi words of the same kind are here too.
const OFFICE_WORDS = new Set([
  'state', 'union', 'board', 'bank', 'secretary', 'department', 'company', 'limited', 'ltd', 'district', 'magistrate',
  'commission', 'commissioner', 'corporation', 'authority', 'office', 'officer', 'municipal', 'municipality', 'nagar',
  'gram', 'panchayat', 'trust', 'society', 'institute', 'university', 'college', 'school', 'hospital', 'council',
  'tribunal', 'ministry', 'director', 'inspector', 'collector', 'tehsildar', 'registrar', 'treasury', 'village',
  '\u0930\u093e\u091c\u094d\u092f', '\u0938\u0902\u0918', '\u092c\u094b\u0930\u094d\u0921',
  '\u092c\u0948\u0902\u0915', '\u0938\u091a\u093f\u0935', '\u0935\u093f\u092d\u093e\u0917',
  '\u0915\u0902\u092a\u0928\u0940', '\u0915\u092e\u094d\u092a\u0928\u0940', '\u0932\u093f\u092e\u093f\u091f\u0947\u0921',
  '\u091c\u093f\u0932\u093e', '\u092e\u091c\u093f\u0938\u094d\u091f\u094d\u0930\u0947\u091f',
  '\u0928\u093f\u0917\u092e', '\u0906\u092f\u094b\u0917', '\u0905\u0927\u093f\u0915\u093e\u0930\u0940',
  '\u0915\u093e\u0930\u094d\u092f\u093e\u0932\u092f', '\u0928\u0917\u0930',
]);
const DEVANAGARI = /[\u0900-\u097f]/u;
// A run of letters and the marks that belong to them, with the invisible joiners a paste leaves inside a word: by
// construction it is a whole word, never part of a longer one. A zero-width space or a byte-order mark is no joiner
// here either, so it still ends a word.
const WORD_RUN = /[\p{L}\p{M}](?:[\p{L}\p{M}]|[\u200c-\u200d\u2060\u00ad])*/gu;

// Four letters are asked of a word before it is offered, three in Devanagari, where a letter carries its marks.
const enoughLetters = (word: string): boolean => {
  const letters = Array.from(lettersOf(word)).length;
  return letters >= 4 || (letters >= 3 && DEVANAGARI.test(word));
};

// A word that may be shown as the visible part of a name: long enough, and not a title, an ordinary word or a word of
// an office. Compared by its own letters, so "Tandakar," and "Tandakar" are one word.
const isNameWord = (word: string): boolean => {
  const key = matchForm(word).toLowerCase();
  return key !== '' && enoughLetters(key) && !NAME_TITLES.has(key) && !NOT_A_NAME.has(key) && !OFFICE_WORDS.has(key);
};

/**
 * The single words of a registered name that still stand, as whole words, in masked text, so the advocate can hide
 * each one before it is sent. Four letters at least, three in Devanagari; never a title, an ordinary word, a word of
 * an office or anything inside a placeholder. A hidden word is no name of a person and no word of it is ever named.
 * One pair per party and word, in the order of the text, the word spelled as the register spells it. Local only: the
 * answer is read on screen and never sent, stored or logged.
 */
export function visibleNameParts(masked: string, parties: Pick<Party, 'id' | 'name' | 'aliases' | 'signingFor' | 'hidden'>[]): VisibleNamePart[];
export function visibleNameParts(masked: string, parties: Pick<Party, 'id' | 'name' | 'aliases' | 'signingFor' | 'hidden'>[]): VisibleNamePart[] {
  if (masked === '') return [];
  // word key -> the parties whose name holds it, each with the register's own spelling of the word
  const owners = new Map<string, Map<string, string>>();
  for (const party of parties) {
    // A hidden word is no name of a person (hiddenWords.ts): it is masked as one whole phrase, so a single word of it
    // left elsewhere in the text ("the Vidyalaya bell") is never offered as the visible part of a name.
    if (party.hidden === true) continue;
    for (const raw of [party.name, ...party.aliases, party.signingFor ?? '']) {
      for (const match of (raw ?? '').matchAll(WORD_RUN)) {
        const word = match[0];
        if (!isNameWord(word)) continue;
        const key = matchForm(word).toLowerCase();
        const spellings = owners.get(key) ?? new Map<string, string>();
        if (!spellings.has(party.id)) spellings.set(party.id, word);
        owners.set(key, spellings);
      }
    }
  }
  if (owners.size === 0) return [];
  // A placeholder is not the advocate's text: the words inside it are read as the gap between two words.
  const scan = masked.replace(TOKEN_REFERENCE, ' ');
  const found: VisibleNamePart[] = [];
  const seen = new Set<string>();
  for (const match of scan.matchAll(WORD_RUN)) {
    const spellings = owners.get(matchForm(match[0]).toLowerCase());
    if (spellings === undefined) continue;
    for (const [partyId, word] of spellings) {
      const once = `${partyId}\u0000${word.toLowerCase()}`;
      if (seen.has(once)) continue;
      seen.add(once);
      found.push({ partyId, word });
    }
  }
  return found;
}

