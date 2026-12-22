import type { Party } from './matter';
import { allPublicBodyWords, isReadablePhrase, KNOWN_PUBLIC_PLACE_PHRASES, publicBodyAnchor, PUBLIC_BODY_ALSO_NAMES, PUBLIC_PLACES } from './publicBodies';
// Stage-2 stubs. Each contract line is kept word for word as an overload signature.
export interface MaskEntry { original: string; token: string; hidden?: true; forumWord?: true }   // token format: [[PARTY_<n>]]; hidden: a word the advocate hid (hiddenWords.ts)
export interface MaskMap {
  entries: MaskEntry[];
  // The app's own codes (citations, paragraph references). Masking never rewrites a span inside one of them.
  keepIds?: string[];
  // Forum vocabulary of the drafting layer, for hidden single words that are also forum words. Such a word is hidden
  // only as a name (Title Case or ALL CAPS) and stays readable after an article or inside a recognised forum phrase.
  forumWords?: { heads: string[]; designations: string[] };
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
const TOKEN_EXACT = /^\[\[PARTY_\d+\]\]$/;
const TOKEN_REFERENCE = /\[\[PARTY_\d+\]\]/g;
const TOKEN_NAME = /PARTY_(\d+)/gi;
const POSSESSIVE_TAIL = /['’]s$/i;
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
const DOTTED_SEPARATOR = `[\\s\\u00a0._/\\-${ZERO_WIDTH_SPACE_CLASS}]+`;
// A name the register does not spell that way is not read across a full stop before a space: that stop ends a
// sentence, so "Mirel. Tandakar" is not the name "Mirel Tandakar". The stop stays in the text and the looser guard
// then refuses the text rather than letting the name through.
const PLAIN_SEPARATOR = `(?:[\\s\\u00a0_/\\-${ZERO_WIDTH_SPACE_CLASS}]|\\.(?!\\s)|(?<![\\p{L}\\p{M}\\p{N}])\\.)+`;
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
const PAGE_NUMBER_LINE = /\n[^\S\n]*[-\u2013(]?[^\S\n]*(?:page|pg\.?|p\.)?[^\S\n]*(?:no\.?)?[^\S\n]*\d{1,4}(?:[^\S\n]*(?:of|\/)[^\S\n]*\d{1,4})?[^\S\n]*[-\u2013)]?[^\S\n]*(?=\n)/giu;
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
    closed.replace(/\r\n?/gu, '\n').replace(MARKUP_TAG, ' ').replace(PAGE_NUMBER_LINE, ' '),   // a page or a cell that ends inside a name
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
/** The form in which two spellings of one name are compared: case, spacing, joiners and address separators folded. */
export const compareForm = (text: string): string => keyOf(text);

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

// Joiners may sit between any two characters of a word: the pattern allows them, the key ignores them.
// The guard is looser still: every invisible character may sit between the letters of a name's word, because on
// screen the word reads whole and a name split that way is a name in the text.
const GUARD_JOINER_OPTIONAL = '[\u200b-\u200d\u2060\ufeff\u00ad]*';
const wordPattern = (word: string, loose = false): string =>
  Array.from(word).map((char) => (char === "'" ? ANY_APOSTROPHE : escapeRegExp(char))).join(loose ? GUARD_JOINER_OPTIONAL : JOINER_OPTIONAL);

// A name matches as a whole word, whatever way its spaces are typed. A name is not a prefix of a longer word.
// The word edges come from the letters the pattern really matches, never from the punctuation an alias carries, so
// "R." matches a stand-alone "R." and not the R of "Records". The punctuation at an alias's own ends is matched as
// typed, so unmask puts back exactly the characters mask took out. The guard passes loose = true: it accepts any
// non-letter run between the words and leaves an alias's end punctuation optional.
const namePattern = (original: string, loose = false): string => {
  const base = collapse(original);
  const form = matchForm(base);
  const lead = loose ? '' : (base.match(LEAD_PUNCTUATION)?.[0] ?? '');
  const trail = loose ? '' : (base.match(TRAIL_PUNCTUATION)?.[0] ?? '');
  const middle = base.slice(lead.length, base.length - trail.length);
  const between = loose ? LOOSE_SEPARATOR : FULL_STOP.test(middle) ? DOTTED_SEPARATOR : PLAIN_SEPARATOR;
  const pattern = form.split(' ').filter((word) => word !== '').map((word) => wordPattern(word, loose)).join(between);
  const head = lead === '' && WORD_START.test(form) ? (loose ? PLAIN_HEAD_EDGE : HEAD_EDGE) : '';
  const tail = trail === '' && WORD_END.test(form) ? (loose ? PLAIN_TAIL_EDGE : TAIL_EDGE) : '';
  return head + escapeRegExp(lead) + pattern + escapeRegExp(trail) + tail;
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

interface HiddenPattern {
  regex: RegExp | null; token: string; key: string; common: boolean; forum: boolean; place: boolean;
  party: boolean;   // a spelling of a registered party's own name ("WILL" for the party Will)
  numericDigits?: string;   // a simple hidden number matched through the numeric map, never a large pattern
}
interface AltAlias { token: string; ownWords: ReadonlySet<string> }
interface Matcher {
  keep: string[];
  regex: RegExp | null; titled: { key: string; regex: RegExp }[]; byKey: Map<string, string>; hidden: HiddenPattern[];
  hiddenKeys: Map<string, string>;   // a hidden word in this very spelling keeps its own token
  alt: Map<string, AltAlias>;
  exact: Map<string, string>;        // a spelling the map holds exactly (case included) keeps its own token
  forumHeads: ReadonlySet<string>;   // forum vocabulary, for hidden single words that are forum words
  forumDesignations: ReadonlySet<string>;
  numericHidden: Map<string, HiddenPattern[]> | null;   // simple hidden numbers by their digits
  numericLengths: number[];          // the digit lengths to look up in a numeric run
}

// A hidden word that is a number of six digits or more matches with up to five separators between any two digits,
// bounded by no digit on either side, so the spacing or punctuation of a phone number does not undo the hiding.
// Devanagari digits count as digits and match the same value in either script.
const DEVANAGARI_DIGITS = '\u0966\u0967\u0968\u0969\u096a\u096b\u096c\u096d\u096e\u096f';
const LONG_NUMBER_DIGITS = 9;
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
const NUMERIC_GAP = '[\\s\u2010-\u2015\u2212\\-./,()]{0,5}';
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
// A hidden number written as digits alone or as comma-separated digits (round 5: 1,600 different nine-digit numbers
// and a long comma-grouped run). Its digits are looked up in one map over one generic numeric scan instead of
// building a regex for each entry.
const SIMPLE_HIDDEN_NUMBER = /^(?:[0-9\u0966-\u096f]+|[0-9\u0966-\u096f]+(?:,[0-9\u0966-\u096f]+)+)$/u;
const simpleHiddenDigits = (original: string, digits: string | null): string | null =>
  digits !== null && phoneShapeOf(original, digits) === null && SIMPLE_HIDDEN_NUMBER.test(original) ? digits : null;
const SCAN_DIGIT = '[0-9\\u0966-\\u096f]';
const HIDDEN_NUMERIC_RUN = new RegExp(
  `(?<![\\p{Nd}])${SCAN_DIGIT}(?:[\\s\\u2010-\\u2015\\u2212\\-./,()\\u200c-\\u200d\\u2060\\u00ad]{0,5}${SCAN_DIGIT}){5,}(?![\\p{Nd}])`, 'gu');
const isScanDigit = (char: string): boolean => {
  const at = char.charCodeAt(0);
  return (at >= 0x30 && at <= 0x39) || (at >= 0x966 && at <= 0x96f);
};
// One generic scan of the text: every run of digits joined by the usual separators is read once, and each cluster
// boundary span whose digits are one of the wanted lengths is offered to the caller. No pattern is built from the
// number of hidden entries, so a text with thousands of different numbers stays linear and quick.
const scanNumericMatches = (text: string, lengths: readonly number[],
  onMatch: (digits: string, from: number, to: number) => void): void => {
  if (lengths.length === 0) return;
  for (const match of text.matchAll(HIDDEN_NUMERIC_RUN)) {
    const raw = match[0] ?? '';
    const base = match.index ?? 0;
    const clusterStart: number[] = [];
    const clusterEnd: number[] = [];
    const digitStart: number[] = [];
    let digits = '';
    let at = 0;
    while (at < raw.length) {
      if (!isScanDigit(raw.charAt(at))) { at += 1; continue; }
      const start = at;
      digitStart.push(digits.length);
      while (at < raw.length && isScanDigit(raw.charAt(at))) {
        digits += asciiDigit(raw.charAt(at)) ?? '';
        at += 1;
      }
      clusterStart.push(start);
      clusterEnd.push(at);
    }
    if (clusterStart.length === 0) continue;
    const endingAt = new Map<number, number>();
    for (let index = 0; index < clusterStart.length; index += 1) {
      const endOffset = index + 1 < clusterStart.length ? (digitStart[index + 1] as number) : digits.length;
      endingAt.set(endOffset, index);
    }
    for (let index = 0; index < clusterStart.length; index += 1) {
      const fromDigits = digitStart[index] as number;
      for (const length of lengths) {
        const toDigits = fromDigits + length;
        const endIndex = endingAt.get(toDigits);
        if (endIndex === undefined) continue;
        onMatch(digits.slice(fromDigits, toDigits), base + (clusterStart[index] as number),
          base + (clusterEnd[endIndex] as number));
      }
    }
  }
};
const numericSpansOf = (text: string, matcher: Matcher): Map<HiddenPattern, { from: number; to: number }[]> => {
  const spans = new Map<HiddenPattern, { from: number; to: number }[]>();
  if (matcher.numericHidden === null) return spans;
  const byDigits = matcher.numericHidden;
  scanNumericMatches(text, matcher.numericLengths, (digits, from, to) => {
    const entries = byDigits.get(digits);
    if (entries === undefined) return;
    for (const entry of entries) {
      const list = spans.get(entry);
      if (list === undefined) spans.set(entry, [{ from, to }]);
      else list.push({ from, to });
    }
  });
  return spans;
};
// A case number with a year ("123456789/2026") is a reference, not a telephone or an account.
const CASE_NUMBER_LIKE = /^\p{Nd}[\p{Nd}\s.,-]*\/\s*\p{Nd}{2,4}$/u;
// Comma-grouped account numbers take groups of three digits or more ("1234,5678,9012"); Indian sums group in twos
// ("98,76,54,32,100") and stay readable.
const commaGroupedNumber = (text: string): boolean => {
  if (!text.includes(',')) return true;
  const groups = text.split(',').map((part) => asciiDigitsText(part).replace(/\D/gu, '')).filter((part) => part !== '');
  return groups.length >= 3 && groups.every((group) => group.length >= 3);
};
/** True for a telephone, Aadhaar or account number: nine digits or more and no letter. A date, a case number with a
 *  year or an amount with paise is no such number. */
export const isLongNumber = (text: string): boolean => {
  const collapsed = collapse(text);
  const digits = numericDigitsOf(collapsed)?.length ?? 0;
  if (digits < LONG_NUMBER_DIGITS) return false;
  if (CASE_NUMBER_LIKE.test(collapsed)) return false;
  if (/^\p{Nd}+\.\p{Nd}{2}$/u.test(collapsed)) return false;
  return commaGroupedNumber(collapsed);
};
/** The ways a hidden number stands in a text ("24110-12345" for "2411012345"), each once and as typed there. */
export const numberSpellings = (text: string, word: string): string[] => {
  const collapsed = collapse(word);
  const digits = numericDigitsOf(collapsed);
  if (digits === null || text === '') return [];
  return [...new Set([...text.matchAll(new RegExp(numericPattern(digits, collapsed), 'giu'))].map((match) => match[0]))];
};

// A single name word that is also an ordinary English or Indian place word. Such a word is hidden only when
// written in Title Case, and never inside a known place or public phrase or as the first word of a question.
export const COMMON_NAME_WORDS: ReadonlySet<string> = new Set([
  'will', 'west', 'east', 'north', 'south', 'hope', 'grace', 'rose', 'joy', 'banks', 'small', 'sales', 'nagar',
  'may', 'mark', 'bill', 'gold', 'king', 'park', 'page', 'rich', 'young', 'long', 'white', 'black', 'brown',
  'green', 'love', 'faith', 'glory', 'summer', 'winter', 'dawn', 'sunny', 'lucky',
]);
const COMMON_NAME_DIRECTIONS: ReadonlySet<string> = new Set(['west', 'east', 'north', 'south']);
const isCommonNameKey = (key: string): boolean => !key.includes(' ') && COMMON_NAME_WORDS.has(key);
// A detected hidden name that is only a public place phrase ("North Goa") is no name of a person. A registered
// party of that phrase is never skipped: its occurrence is hidden like any other registered name.
const isPublicPhraseKey = (key: string): boolean => {
  if (key === '') return false;
  if (KNOWN_PUBLIC_PLACE_PHRASES.has(key)) return true;
  if (!key.includes(' ') && PUBLIC_PLACES.has(key)) return true;
  const words = key.split(' ');
  if (words.length !== 2) return false;
  return COMMON_NAME_DIRECTIONS.has(words[0] as string) && PUBLIC_PLACES.has(words[1] as string);
};
const titleCaseOf = (key: string): string => {
  const chars = Array.from(key);
  return chars.length === 0 ? key : (chars[0] as string).toUpperCase() + chars.slice(1).join('');
};
// A common name word is matched in every casing (ruling 22 Dec: a registered name is hidden in every casing
// unless grammar shows the ordinary word). The context checks below decide when an occurrence is the ordinary word.
const commonNamePattern = (key: string): string =>
  `(?:${namePattern(titleCaseOf(key))}|${namePattern(key.toUpperCase())})`;
// Titles, relations and roles that make the word after them a person's name, never an ordinary word or a place.
const COMMON_CUE_WORDS: ReadonlySet<string> = new Set([
  'shri', 'shree', 'sri', 'smt', 'shrimati', 'srimati', 'km', 'kumari', 'mr', 'mrs', 'ms', 'miss', 'dr', 'prof',
  'late', 'master', 'adv', 'advocate', 'justice', 'judge', 'magistrate', 'hon', 'honble', 'honourable', 'honorable',
  'son', 'daughter', 'wife', 'husband', 'widow', 'father', 'mother', 'brother', 'sister',
  'proprietor', 'proprietors', 'proprietress', 'partner', 'partners', 'director', 'directors', 'manager', 'managers',
  'secretary', 'secretaries', 'guardian', 'guardians', 'karta', 'kartas', 'pairokar', 'heir', 'heirs',
  'attorney', 'attorneys', 'signatory', 'signatories', 'holder', 'holders', 'trustee', 'trustees', 'executor',
  'executors', 'administrator', 'administrators', 'receiver', 'receivers', 'assignee', 'assignees', 'nominee',
  'nominees', 'agent', 'agents', 'representative', 'representatives', 'president', 'chairman', 'chairperson',
  'treasurer', 'convener', 'convenor', 'member', 'pradhan', 'sarpanch', 'mutawalli',
]);
const cueWordBefore = (text: string, at: number): boolean => {
  const before = text.slice(Math.max(0, at - 80), at);
  if (/(?:^|[^\p{L}\p{M}])(?:[sdwcrh]\.?\s*\/\s*o\.?|(?:son|daughter|wife|husband|widow|father|mother|brother|sister|legal|natural)\s+of\s+(?:the\s+)?)\s*[.,:-]?\s*$/iu.test(before)) return true;
  const last = /([\p{L}\p{M}]+)\.?[\s,"'“”‘’()\-\u2010-\u2015]*$/u.exec(before);
  return last !== null && COMMON_CUE_WORDS.has((last[1] as string).toLowerCase());
};
// Base verbs that make a preceding "will" or "may" a modal. Kept to ordinary verbs; a word that is also a common
// name word is left out on purpose, so "will mark" is read as a name rather than an ordinary verb.
const BASE_VERBS: ReadonlySet<string> = new Set(`accept accompany account accuse acknowledge act add address admit
  adopt advise affirm afford agree allege allow amend answer appear apply appoint appreciate approach approve argue
  arise ask assert assess assign assist assume attain attend attract avoid bear become begin believe belong bind bring
  build buy call cancel carry cause cease challenge charge check choose claim clear close collect commence commit
  compare complete comply compose compute concede conceive conclude conduct confer confess confirm constitute construct
  depose need
  consume contain contend consider continue contribute convert convey create decide declare decline decrease deem deliver
  demand deny depend describe desire determine develop devise direct disclose discuss dismiss dispose dispute divide
  do elect employ enable enact end enforce engage ensure enter entitle establish estimate exclude execute exist
  explain express extend fail file fix follow force form furnish give govern grant hand hear hold identify impose
  include increase incur indicate inform initiate insist institute interpret investigate issue join justify know lead
  leave levy limit live live maintain make mean meet mention modify move note notify obtain offer open operate order
  own pass pay perform permit place plead possess pray prefer prescribe present preserve prevent proceed process
  produce prohibit promise propose protect prove provide publish pursue put raise reach read receive recognize record
  recover reduce refer refuse regard register reject relate release rely remain remit remove render repeal replace
  represent request require reserve resolve respect respond restore result retain return reveal review revoke run
  save say seek seem sell send serve settle show sign specify stand start state stay stipulate stop submit succeed
  suffer sue suggest supply support suppose survive suspect suspend take talk tell terminate testify transfer treat
  trust try turn understand undertake use vary verify vest visit waive want warn wash wish withdraw witness work
  write`.split(/\s+/u));
const lowerWordAt = (text: string, from: number, to: number): string | null => {
  const word = text.slice(from, to);
  return /^\p{Ll}/u.test(word) ? word.toLowerCase() : null;
};
const wordAfter = (text: string, to: number): string | null => {
  const match = /^\s+([\p{L}\p{M}]+)/u.exec(text.slice(to, to + 80));
  return match === null ? null : (match[1] as string);
};
const wordBefore = (text: string, from: number): string | null => {
  const match = /([\p{L}\p{M}]+)[\s"'“”‘’()\-\u2010-\u2015]*$/u.exec(text.slice(Math.max(0, from - 80), from));
  return match === null ? null : (match[1] as string).toLowerCase();
};
const neighborBefore = (text: string, at: number): { word: string; start: number } | null => {
  const from = Math.max(0, at - 120);
  const match = /([\p{L}\p{M}]+)\s+$/u.exec(text.slice(from, at));
  return match === null ? null : { word: (match[1] as string).toLowerCase(), start: from + (match.index ?? 0) };
};
const neighborAfter = (text: string, at: number): { word: string; end: number } | null => {
  const match = /^\s+([\p{L}\p{M}]+)/u.exec(text.slice(at, at + 120));
  return match === null ? null : { word: (match[1] as string).toLowerCase(), end: at + match[0].length };
};
// A direction word in a real place phrase ("west of the road", "West Bengal", "West Delhi") as the whole run.
// Never after a title, a relation or a role, and never a broad public-body run that merely contains the word.
const PLACE_NOUNS: ReadonlySet<string> = new Set(`road street lane river canal bridge hill temple mosque
  church school hospital college university station market village town city colony nagar ward sector block park
  garden ground field forest lake pond well gate chowk square district tehsil taluka municipality panchayat
  high court bench`.split(/\s+/u));
const isRealPlacePhraseAt = (text: string, from: number, to: number, key: string): boolean => {
  if (!COMMON_NAME_DIRECTIONS.has(key)) return false;
  if (cueWordBefore(text, from)) return false;
  const right = neighborAfter(text, to);
  const left = neighborBefore(text, from);
  const after = right?.word;
  const before = left?.word;
  if (after !== undefined && KNOWN_PUBLIC_PLACE_PHRASES.has(`${key} ${after}`)) return true;
  if (before !== undefined && KNOWN_PUBLIC_PLACE_PHRASES.has(`${before} ${key}`)) return true;
  if (after !== undefined && PUBLIC_PLACES.has(after)) return true;
  if (after === 'of' && right !== null) {
    const rest = /^\s+(?:(?:the|a|an)\s+)?([\p{L}\p{M}]+)/iu.exec(text.slice(right.end, right.end + 80));
    if (rest !== null) {
      const noun = (rest[1] as string).toLowerCase();
      if (PUBLIC_PLACES.has(noun) || PLACE_NOUNS.has(noun)) return true;
    }
  }
  return false;
};
// Round 3 ruling: only a lower-case modal after a real subject is ordinary prose. ALL CAPS WILL or MAY is always
// hidden (privacy first), and a modal is never exempt after did/does/do/saw, a conjunction, a title or in object
// position (after a verb).
const MODAL_BLOCKERS: ReadonlySet<string> = new Set([
  'did', 'does', 'do', 'saw', 'seen', 'see', 'and', 'or',
  'mr', 'mrs', 'ms', 'miss', 'dr', 'smt', 'shrimati', 'srimati', 'shri', 'shree', 'sri', 'km', 'kumari',
  'justice', 'judge', 'adv', 'advocate', 'prof', 'late', 'master',
]);
const isModalWillOrMay = (text: string, from: number, to: number, key: string): boolean => {
  if (key !== 'will' && key !== 'may') return false;
  if (lowerWordAt(text, from, to) === null) return false;
  if (cueWordBefore(text, from)) return false;
  const next = wordAfter(text, to);
  if (next === null || !/^\p{Ll}/u.test(next)) return false;
  const word = next.toLowerCase();
  if (COMMON_NAME_WORDS.has(word)) return false;
  if (!(word === 'be' || word === 'not' || word === 'have' || BASE_VERBS.has(word))) return false;
  const previous = wordBefore(text, from);
  if (previous !== null && MODAL_BLOCKERS.has(previous)) return false;
  return true;
};
const isRoseVerb = (text: string, from: number, to: number, key: string): boolean => {
  if (key !== 'rose') return false;
  if (lowerWordAt(text, from, to) === null) return false;
  const previous = wordBefore(text, from);
  return previous === 'it' || previous === 'prices' || previous === 'water';
};
// Narrow ordinary prose around a lower-case common word: an article before the noun and "of" after it ("the will
// of", "a will of"), and a court that stood or sat ("the court rose", "the Court sat", "the Bench rose"). A title,
// relation or role before the word still hides it, and every other use of the word stays hidden.
const ARTICLE_WORDS: ReadonlySet<string> = new Set(['a', 'an', 'the']);
const COURT_WORDS: ReadonlySet<string> = new Set(['court', 'bench']);
const COURT_VERBS: ReadonlySet<string> = new Set(['rose', 'sat', 'assembled', 'adjourned', 'recessed']);
const isArticleNounOf = (text: string, from: number, to: number): boolean => {
  if (lowerWordAt(text, from, to) === null || cueWordBefore(text, from)) return false;
  const before = neighborBefore(text, from);
  if (before === null || !ARTICLE_WORDS.has(before.word)) return false;
  const after = neighborAfter(text, to);
  return after !== null && after.word === 'of';
};
const isCourtProse = (text: string, from: number, to: number, key: string): boolean => {
  if (!COURT_VERBS.has(key)) return false;
  if (lowerWordAt(text, from, to) === null || cueWordBefore(text, from)) return false;
  const before = neighborBefore(text, from);
  return before !== null && COURT_WORDS.has(before.word);
};
const QUESTION_SUBJECTS: ReadonlySet<string> = new Set(['the', 'he', 'she', 'it', 'they', 'you', 'we', 'i', 'this']);
const isQuestionStart = (text: string, from: number, to: number, key: string): boolean => {
  if (key !== 'will' && key !== 'may') return false;
  const token = text.slice(from, to);
  if (token === token.toUpperCase()) return false;
  const before = text.slice(0, from).replace(/[\s"'“”‘’(]+$/u, '');
  if (before !== '' && !/[.!?;:\n\r\u2028\u2029]$/u.test(before)) return false;
  const after = /[.!?\n\r\u2028\u2029]/u.exec(text.slice(to));
  if (after === null || after[0] !== '?') return false;
  const next = /^\s+([\p{L}\p{M}]+)/u.exec(text.slice(to, to + 80));
  return next !== null && QUESTION_SUBJECTS.has((next[1] as string).toLowerCase());
};
// Round 3 ruling: a public-looking phrase ("Senior Counsel", "Sales") is personal when it follows a personal cue
// (Mr, Mrs, Ms, Dr, Smt, Shri, Sri, Kumari, Justice, Adv.) or was registered as a party, and then it stays hidden
// everywhere in the text, including a later bare repeat. The cue is checked before any public-phrase exemption.
const PERSONAL_CUE_WORDS: ReadonlySet<string> = new Set([
  'mr', 'mrs', 'ms', 'miss', 'dr', 'smt', 'shrimati', 'srimati', 'shri', 'shree', 'sri', 'km', 'kumari',
  'adv', 'advocate', 'justice',
]);
const CUE_STOP_WORDS: ReadonlySet<string> = new Set([
  'the', 'a', 'an', 'and', 'or', 'of', 'in', 'at', 'on', 'for', 'to', 'by', 'with', 'from', 'this', 'that',
  'its', 'their', 'his', 'her',
]);
// A personal cue stands right before the phrase, or before it across a capitalised name ("Dr Kelvar Sales").
const personalCueNear = (text: string, at: number): boolean => {
  const window = text.slice(Math.max(0, at - 60), at);
  const tokens = [...window.matchAll(/[\p{L}\p{M}]+/gu)].map((match) => ({
    raw: match[0], word: match[0].toLowerCase(), end: (match.index ?? 0) + match[0].length,
  }));
  let cursor = window.length;
  for (let index = tokens.length - 1, seen = 0; index >= 0 && seen < 4; index -= 1, seen += 1) {
    const token = tokens[index]!;
    const gap = window.slice(token.end, cursor);
    if (/[!?;:\n\r\u2028\u2029]/u.test(gap)) break;
    if (seen > 0 && /\./u.test(gap)) break;
    if (PERSONAL_CUE_WORDS.has(token.word)) return true;
    if (CUE_STOP_WORDS.has(token.word)) break;
    if (!/^\p{Lu}/u.test(token.raw)) break;
    cursor = token.end - token.raw.length;
  }
  return false;
};
const PERSONAL_CUE_ANYWHERE = /(?<![\p{L}\p{M}])(?:mr|mrs|ms|miss|dr|smt|shrimati|srimati|shri|shree|sri|km|kumari|adv|advocate|justice)(?![\p{L}\p{M}])[.,]?\s/iu;
// The same text is asked once for each hidden word and each match, so the answer is kept for the text at hand.
let cueCacheText: string | null = null;
const cueCache = new Map<string, boolean>();
// Any occurrence of this key/phrase in the text that follows a personal cue makes the key personal throughout.
const personalCueInText = (text: string, key: string): boolean => {
  if (text !== cueCacheText) {
    cueCacheText = text;
    cueCache.clear();
  }
  const held = cueCache.get(key);
  if (held !== undefined) return held;
  const found = (() => {
    if (!PERSONAL_CUE_ANYWHERE.test(text)) return false;
    const words = key.split(' ').filter((word) => word !== '');
    if (words.length === 0) return false;
    const pattern = new RegExp(`(?<![\\p{L}\\p{M}])${words.map(escapeRegExp).join('[\\s,-]+')}(?![\\p{L}\\p{M}])`, 'giu');
    for (const match of text.matchAll(pattern)) {
      if (personalCueNear(text, match.index ?? 0)) return true;
    }
    return false;
  })();
  cueCache.set(key, found);
  return found;
};
const personalCueAtOrIn = (text: string, from: number, key: string): boolean =>
  personalCueNear(text, from) || personalCueInText(text, key);
// Exact legal designations and public phrases stay readable only as the whole phrase; a loose word beside them
// does not clear a name ("Senior Orvek" stays hidden, "Senior counsel" stays readable).
const PUBLIC_DESIGNATION_PHRASES: ReadonlySet<string> = new Set(['senior counsel', 'senior advocate']);
const EXACT_PUBLIC_PHRASES: ReadonlySet<string> = new Set([
  'board resolution', 'board of directors', 'sales were', 'sales tax', 'nagar nigam',
]);
// Names of law reports and statutes written with a capital letter: a hidden name word that stands inside one of
// these titles is no person's name and stays readable.
const REPORT_NAMES: ReadonlySet<string> = new Set(['scc', 'scc online', 'air', 'scr', 'all lj', 'cri lj', 'mplj']);
const STATUTE_ENDS: ReadonlySet<string> = new Set(['act', 'code', 'rule', 'rules', 'sanhita', 'adhiniyam']);
// Words that may stand in a statute's own title before Act, Code or Rules. A hidden name made of other words
// ("Ramesh Kelvar Act") stays hidden: only a real title is readable.
const STATUTE_TITLE_WORDS: ReadonlySet<string> = new Set(`minimum wages industrial labour disputes payment bonus
  gratuity maternity provident fund factories establishments shops commercial rent control eviction motor vehicles
  consumer protection negotiable instruments transfer property registration stamp stamps arbitration conciliation
  mediation family courts guardians wards majority maintenance welfare prohibition dowry prevention corruption money
  laundering arms narcotic drugs electricity securities banking financial insurance employment workmen compensation
  limitation specific relief indian penal criminal procedure civil evidence contract companies partnership trusts
  societies religious charitable endowments wakf environment forest wildlife pollution water air safety children
  child juvenile women domestic violence trafficking scheduled castes tribes transport road highways income tax
  customs excise service goods value added direct indirect competition disaster management right information
  technology foreign exchange national security education compulsory free sexual harassment workplace benefit equal
  remuneration unorganised social legal services recovery negotiable debt debts appellate`.split(/\s+/u));
const anyPhraseSpanAround = (text: string, from: number, to: number, key: string,
  test: (span: string[]) => boolean): boolean => {
  const beforeAt = (at: number): { word: string; start: number } | null => {
    const start = Math.max(0, at - 120);
    const match = /([\p{L}\p{M}]+)[\s,-]*$/u.exec(text.slice(start, at));
    return match === null ? null : { word: (match[1] as string).toLowerCase(), start: start + (match.index ?? 0) };
  };
  const afterAt = (at: number): { word: string; end: number } | null => {
    const match = /^[\s,-]*([\p{L}\p{M}]+)/u.exec(text.slice(at, at + 120));
    return match === null ? null : { word: (match[1] as string).toLowerCase(), end: at + match[0].length };
  };
  const left: string[] = [];
  let at = from;
  while (left.length < 4) {
    const found = beforeAt(at);
    if (found === null) break;
    left.push(found.word);
    at = found.start;
  }
  const right: string[] = [];
  let end = to;
  while (right.length < 4) {
    const found = afterAt(end);
    if (found === null) break;
    right.push(found.word);
    end = found.end;
  }
  const leftWords = left.slice().reverse();
  const keyWords = key.split(' ').filter((word) => word !== '');
  const words = [...leftWords, ...keyWords, ...right];
  const keyStart = leftWords.length;
  const keyEnd = keyStart + keyWords.length - 1;
  if (keyWords.length === 0) return false;
  for (let start = 0; start <= keyStart; start += 1) {
    for (let finish = keyEnd; finish < words.length; finish += 1) {
      if (test(words.slice(start, finish + 1))) return true;
    }
  }
  return false;
};
// True when the occurrence is part of a law report name ("SCC OnLine", "ALL LJ") or a statute title ending in
// Act, Code or Rules ("Minimum Wages Act").
const isReportOrActAt = (text: string, from: number, to: number, key: string): boolean => {
  if (/\p{N}/u.test(key)) return false;
  return anyPhraseSpanAround(text, from, to, key, (span) => {
    const phrase = span.join(' ');
    if (REPORT_NAMES.has(phrase)) return true;
    if (span.length < 2) return false;
    const last = span[span.length - 1] ?? '';
    if (!STATUTE_ENDS.has(last)) return false;
    return span.slice(0, -1).every((word) => STATUTE_TITLE_WORDS.has(word) || isCommonWord(word));
  });
};
const publicDesignationAt = (text: string, from: number, to: number, key: string, personal = true): boolean =>
  !(personal && personalCueAtOrIn(text, from, key)) && anyPhraseSpanAround(text, from, to, key, (span) =>
    span.length > 1 && PUBLIC_DESIGNATION_PHRASES.has(span.join(' ')));
const exactPublicPhraseAt = (text: string, from: number, to: number, key: string, personal = true): boolean => {
  if (personal && personalCueAtOrIn(text, from, key)) return false;
  if (publicDesignationAt(text, from, to, key, personal)) return true;
  if (cueWordBefore(text, from)) return false;
  return anyPhraseSpanAround(text, from, to, key, (span) =>
    span.length > 1 && EXACT_PUBLIC_PHRASES.has(span.join(' ')));
};
// A real place or public-body phrase around the occurrence, never after a title, relation or role word. The broad
// public-body span clears only a single word or a public place phrase, never a whole personal name beside a forum.
const publicPhraseIsClearAt = (text: string, from: number, to: number, key: string): boolean => {
  if (personalCueAtOrIn(text, from, key)) return false;
  if (publicDesignationAt(text, from, to, key)) return true;
  if (cueWordBefore(text, from)) return false;
  const broadPlace = isPublicPhraseKey(key) || !key.includes(' ');
  return anyPhraseSpanAround(text, from, to, key, (span) => {
    const phrase = span.join(' ');
    if (span.length > 1 && EXACT_PUBLIC_PHRASES.has(phrase)) return true;
    if (span.length === 2 && COMMON_NAME_DIRECTIONS.has(span[0] as string) && PUBLIC_PLACES.has(span[1] as string)) return true;
    return broadPlace && span.length > 1 && (isReadablePhrase(span) || (allPublicBodyWords(span) && publicBodyAnchor(span))
      || KNOWN_PUBLIC_PLACE_PHRASES.has(phrase));
  });
};
// A place phrase exempts only an occurrence that is part of a real place phrase, never a whole titled name.
const publicPlaceIsClear = (text: string, from: number, to: number, key: string): boolean =>
  !cueWordBefore(text, from) && publicPhraseIsClearAt(text, from, to, key);
const commonWordIsClear = (text: string, from: number, to: number, key: string): boolean =>
  isQuestionStart(text, from, to, key) || isModalWillOrMay(text, from, to, key)
  || isRoseVerb(text, from, to, key) || isArticleNounOf(text, from, to)
  || isCourtProse(text, from, to, key) || isRealPlacePhraseAt(text, from, to, key)
  || exactPublicPhraseAt(text, from, to, key);
// Round 4 ruling: a forum word after an article, a demonstrative or "the said" is the ordinary word, as on main
// ("The said Board resolved", "That Board meeting").
const FORUM_ARTICLES: ReadonlySet<string> = new Set(['a', 'an', 'the', 'this', 'that', 'these', 'those']);
const FORUM_SAID: ReadonlySet<string> = new Set(['said', 'aforesaid', 'aforementioned']);
// A hidden word that is also a forum designation or head word stays readable when an article stands before it, when
// it is part of a recognised forum phrase ("Family Court", "Board of Revenue", "Delhi Jal Board") or, for "sales",
// when "tax" follows it ("Sales Tax Tribunal"). Otherwise a bare repeated word ("Board signed", "SALES signed") is
// hidden as the name it repeats.
const forumWordIsClear = (text: string, from: number, to: number, key: string,
  heads: ReadonlySet<string>, designations: ReadonlySet<string>, personal = true): boolean => {
  const before = neighborBefore(text, from);
  if (before !== null && FORUM_ARTICLES.has(before.word)) return true;
  if (before !== null && FORUM_SAID.has(before.word)) return true;
  if (exactPublicPhraseAt(text, from, to, key, personal)) return true;
  if (key === 'sales') {
    const after = neighborAfter(text, to);
    if (after !== null && after.word === 'tax') return true;
  }
  const left: string[] = [];
  let at = from;
  while (left.length < 4) {
    const found = neighborBefore(text, at);
    if (found === null) break;
    left.push(found.word);
    at = found.start;
  }
  const right: string[] = [];
  let end = to;
  while (right.length < 4) {
    const found = neighborAfter(text, end);
    if (found === null) break;
    right.push(found.word);
    end = found.end;
  }
  const words = [...left.slice().reverse(), key, ...right];
  const centre = left.length;
  for (let start = 0; start <= centre; start += 1) {
    for (let finish = centre; finish < words.length; finish += 1) {
      if (finish === start) continue;
      const span = words.slice(start, finish + 1);
      const designationOk = (word: string, index: number): boolean => {
        if (!designations.has(word)) return false;
        // "Small" and "Sales" are designations only in "Small Causes" and "Sales Tax", as in the drafting lists.
        if (word === 'small') return span[index + 1] === 'cause' || span[index + 1] === 'causes';
        if (word === 'sales') return span[index + 1] === 'tax';
        return true;
      };
      const specialOk = span.every((word, index) => (word !== 'small' && word !== 'sales') || designationOk(word, index));
      if (specialOk && allPublicBodyWords(span) && publicBodyAnchor(span)) return true;
      if (span.some((word) => heads.has(word))
        && span.every((word, index) => heads.has(word) || designationOk(word, index) || PUBLIC_PLACES.has(word))) return true;
    }
  }
  return false;
};
// The one context decision for a hidden entry, shared by the masker and the guard: what the masker keeps readable
// the guard must keep readable, and what the masker hides the guard must report.
// The keys of the registered parties' own names. A hidden entry in another spelling of one of them ("WILL" beside the
// party Will) is the party's name: it is hidden as the party is, in every casing, and no hidden-word exemption
// clears it (round 4 ruling: back to main, where every casing took the party's own token).
const registeredPartyKeys = (map: MaskMap): ReadonlySet<string> => new Set(map.entries
  .filter((entry) => entry.hidden !== true)
  .map((entry) => keyOf(collapse(entry.original)))
  .filter((key) => key !== ''));
const hiddenWordIsClear = (text: string, from: number, to: number, key: string,
  flags: { common: boolean; forum: boolean; place: boolean },
  heads: ReadonlySet<string>, designations: ReadonlySet<string>): boolean => {
  // A hidden number is private: no public phrase exempts it.
  if (/\p{N}/u.test(key)) return false;
  if (isReportOrActAt(text, from, to, key)) return true;
  if (COURT_VERBS.has(key) && isCourtProse(text, from, to, key)) return true;
  if (flags.common && commonWordIsClear(text, from, to, key)) return true;
  if (flags.forum && forumWordIsClear(text, from, to, key, heads, designations, flags.common)) return true;
  if (flags.place && publicPlaceIsClear(text, from, to, key)) return true;
  if (exactPublicPhraseAt(text, from, to, key)) return true;
  if (flags.common || flags.forum) return false;
  return publicPhraseIsClearAt(text, from, to, key);
};

// Longest first, so a full name is tried before a name that is part of it. A repeated name keeps its first token.
// The words the advocate hid are kept apart: they are laid over the names, never mixed with them.
// A second entry for one name (same original, another token) is an alias's own token: it stands for the alias where
// the alias is not the party's own name, so unmask restores the alias and not the party.
const buildMatcher = (map: MaskMap): Matcher => {
  const byKey = new Map<string, string>();
  const seen = new Set<string>();
  const patterns: { key: string; pattern: string; weight: number }[] = [];
  const titled: { key: string; regex: RegExp; weight: number }[] = [];
  const hidden: (HiddenPattern & { weight: number })[] = [];
  const hiddenKeys = new Map<string, string>();
  const altTokens = new Map<string, string>();
  const exact = new Map<string, string>();
  const forumHeads: ReadonlySet<string> = new Set((map.forumWords?.heads ?? []).map(keyOf));
  const forumDesignations: ReadonlySet<string> = new Set((map.forumWords?.designations ?? []).map(keyOf));
  const partyKeys = registeredPartyKeys(map);
  for (const entry of map.entries) {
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
      const simpleDigits = simpleHiddenDigits(original, digits);
      const common = digits === null && isCommonNameKey(key);
      const forum = digits === null && !key.includes(' ') && entry.forumWord === true;
      const place = digits === null && isPublicPhraseKey(key);
      hiddenKeys.set(key, entry.token);
      if (simpleDigits !== null) {
        hidden.push({ key, regex: null, token: entry.token, weight, common, forum, place,
          party: partyKeys.has(key), numericDigits: simpleDigits });
        continue;
      }
      const source = forum || common ? commonNamePattern(key)
        : digits === null ? namePattern(original) : `(?:${namePattern(original)})|(?:${numericPattern(digits, original)})`;
      hidden.push({ key, regex: new RegExp(source, forum && !common ? 'gu' : 'giu'), token: entry.token, weight, common, forum, place,
        party: partyKeys.has(key) });
    } else if (isCommonNameKey(key)) {
      // A registered party is hidden as on main, in every casing; only a lower-case modal before a base verb
      // ("then will file the reply") stays clear (round 4 ruling: accepted trade).
      titled.push({ key, regex: new RegExp(`${namePattern(original)}(?:['’]s)?`, 'giu'), weight });
    } else patterns.push({ key, pattern: namePattern(original), weight });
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
  titled.sort((x, y) => y.weight - x.weight);
  hidden.sort(longestFirst);
  const numericHidden = new Map<string, HiddenPattern[]>();
  const numericLengthSet = new Set<number>();
  for (const item of hidden) {
    if (item.numericDigits === undefined) continue;
    const list = numericHidden.get(item.numericDigits);
    if (list === undefined) numericHidden.set(item.numericDigits, [item]);
    else list.push(item);
    numericLengthSet.add(item.numericDigits.length);
  }
  const regex = patterns.length === 0 ? null
    : new RegExp(`(?:${patterns.map((p) => p.pattern).join('|')})(?:['’]s)?`, 'giu');
  const keep = keepIdsOf(map);
  return { keep, regex, titled, byKey, hidden, hiddenKeys, alt, exact, forumHeads, forumDesignations,
    numericHidden: numericHidden.size === 0 ? null : numericHidden, numericLengths: [...numericLengthSet] };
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
  const direct = matcher.byKey.get(whole);
  if (direct !== undefined) return { token: direct, key: whole, body, tail };
  for (let cut = body.length - 1; cut > 0; cut -= 1) {
    const key = keyOf(body.slice(0, cut));
    const token = matcher.byKey.get(key);
    if (token !== undefined) return { token, key, body: body.slice(0, cut), tail: body.slice(cut) + tail };
  }
  return null;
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

// The possessive of a masked name stays outside the token: "Ram Kumar's" becomes "[[PARTY_1]]'s".
// Matches are found on the normalised shadow text; tokens are spliced into the text as typed, so every character
// outside a name is the advocate's own and the spans index into the masked text.
//
// Hiding a word only ever hides more. A hidden word is laid over the text after the names: it takes a place that holds
// no name, or holds each name whole ("Mirel Tandakar House"). Where it would cut a name in two, the name keeps its own
// token and the hidden word gives way there, so no part of a name is read because a word beside it was hidden.
const replaceNames = (text: string, matcher: Matcher,
  around?: { before: string; after: string }): { masked: string; spans: { start: number; end: number; token: string }[] } => {
  if ((matcher.regex === null && matcher.titled.length === 0 && matcher.hidden.length === 0) || text === '') return { masked: text, spans: [] };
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
  if (matcher.titled.length > 0) {
    for (const { key, regex } of matcher.titled) {
      for (const match of shadow.text.matchAll(new RegExp(regex.source, regex.flags))) {
        const at = match.index ?? 0;
        const found = resolveMatch(match[0], matcher);
        if (found === null) continue;
        const to = at + found.body.length;
        if (insideToken(at, to) || insideKeep(at, to)) continue;
        if (isModalWillOrMay(shadow.text, at, to, key)) continue;
        if (matches.some((name) => at < name.to && to > name.from)) continue;
        const alternative = matcher.alt.get(found.key);
        const token = alternative !== undefined
          && aliasStandsByAnotherName(beside === null ? shadow.text : beside.text,
            beside === null ? at : beside.shift + at, beside === null ? to : beside.shift + to, alternative.ownWords)
          ? alternative.token : found.token;
        matches.push({ from: at, to, token });
      }
    }
    matches.sort((a, b) => a.from - b.from);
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
    const numericSpans = numericSpansOf(shadow.text, matcher);
    for (const entry of matcher.hidden) {
      const { regex, token, key, common, forum, place, party, numericDigits } = entry;
      if (numericDigits !== undefined) {
        for (const { from, to } of numericSpans.get(entry) ?? []) {
          if (to === from || insideToken(from, to) || insideKeep(from, to) || meets(from, to)) continue;
          if (party ? isModalWillOrMay(shadow.text, from, to, key) : hiddenWordIsClear(shadow.text, from, to, key,
            { common, forum, place }, matcher.forumHeads, matcher.forumDesignations)) continue;
          taken.fill(1, from, to);
          const raw = shadow.text.slice(from, to);
          laid.push({ from, to, token: matcher.exact.get(collapse(raw)) ?? matcher.hiddenKeys.get(keyOf(raw)) ?? token });
        }
        continue;
      }
      if (regex === null) continue;
      for (const match of shadow.text.matchAll(new RegExp(regex.source, regex.flags))) {
        const from = match.index ?? 0;
        const to = from + match[0].length;
        if (to === from || insideToken(from, to) || insideKeep(from, to) || meets(from, to)) continue;
        if (party ? isModalWillOrMay(shadow.text, from, to, key) : hiddenWordIsClear(shadow.text, from, to, key,
          { common, forum, place }, matcher.forumHeads, matcher.forumDesignations)) continue;
        taken.fill(1, from, to);
        laid.push({ from, to, token: matcher.exact.get(collapse(match[0])) ?? matcher.hiddenKeys.get(keyOf(match[0])) ?? token });
      }
    }
    if (laid.length > 0) {
      matches = [...matches.filter((name) => !taken.subarray(name.from, name.to).includes(1)), ...laid]
        .sort((a, b) => a.from - b.from);
    }
  }
  const spans: { start: number; end: number; token: string }[] = [];
  let masked = '';
  let last = 0;
  for (const { from, to, token } of matches) {
    const start = shadow.from[from] as number;
    const end = shadow.to[to - 1] as number;
    // Two matches can never share one normalised cluster, because a word edge is checked on both sides.
    if (start < last || end < start) continue;
    masked += text.slice(last, start) + token;
    spans.push({ start: masked.length - token.length, end: masked.length, token });
    last = end;
  }
  if (last === 0) return { masked: text, spans: [] };
  return { masked: masked + text.slice(last), spans };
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
  return hits;
}

/** Every name of the map that can be read in the text, in any of its readings. */
const namesIn = (text: string, map: MaskMap): string[] => {
  if (text === '') return [];
  // The guard needs no offsets, so it carries no shadow: it looks for every name in each reading of the text.
  const readings = readingsOf(text);
  const hits: string[] = [];
  const seen = new Set<string>();
  const partyKeys = registeredPartyKeys(map);
  const forumHeads: ReadonlySet<string> = new Set((map.forumWords?.heads ?? []).map(keyOf));
  const forumDesignations: ReadonlySet<string> = new Set((map.forumWords?.designations ?? []).map(keyOf));
  // Simple hidden numbers are checked through one generic numeric scan and a set, never a regex per entry.
  const simpleNumericKeys = new Set<string>();
  const simpleByKey = new Map<string, string>();
  for (const entry of map.entries) {
    if (entry.hidden !== true) continue;
    const original = collapse(entry.original);
    if (original === '') continue;
    const simple = simpleHiddenDigits(original, numericDigitsOf(original));
    if (simple !== null) {
      simpleNumericKeys.add(simple);
      simpleByKey.set(keyOf(original), simple);
    }
  }
  let simpleNumericFound: Set<string> | null = null;
  const simpleNumericPresent = (digits: string): boolean => {
    if (simpleNumericFound === null) {
      const foundSet = new Set<string>();
      if (simpleNumericKeys.size > 0) {
        const lengths = [...new Set([...simpleNumericKeys].map((key) => key.length))];
        for (const reading of readings) {
          scanNumericMatches(reading, lengths, (found) => {
            if (simpleNumericKeys.has(found)) foundSet.add(found);
          });
        }
      }
      simpleNumericFound = foundSet;
    }
    return simpleNumericFound.has(digits);
  };
  for (const entry of map.entries) {
    const original = collapse(entry.original);
    if (original === '') continue;
    const key = keyOf(original);
    if (key === '' || seen.has(key)) continue;
    seen.add(key);
    if (entry.hidden === true) {
      const simple = simpleByKey.get(key);
      if (simple !== undefined) {
        if (simpleNumericPresent(simple)) hits.push(entry.original);
        continue;
      }
    }
    const isCommonEntry = isCommonNameKey(key);
    const isForumEntry = entry.hidden === true && entry.forumWord === true && !key.includes(' ');
    if (entry.hidden === true && numericDigitsOf(original) === null && !/\p{N}/u.test(original)) {
      const isPlaceEntry = isPublicPhraseKey(key);
      // The same pattern, flags and context decision as the masker's hidden entry, so the guard reports exactly
      // what the masker hides.
      const pattern = isCommonEntry || isForumEntry
        ? new RegExp(commonNamePattern(key), isForumEntry && !isCommonEntry ? 'gu' : 'giu')
        : new RegExp(namePattern(original), 'giu');
      const found = readings.some((reading) => [...reading.matchAll(new RegExp(pattern.source, pattern.flags))].some((match) => {
        const at = match.index ?? 0;
        const to = at + match[0].length;
        if (partyKeys.has(key)) return !isModalWillOrMay(reading, at, to, key);
        return !hiddenWordIsClear(reading, at, to, key,
          { common: isCommonEntry, forum: isForumEntry, place: isPlaceEntry }, forumHeads, forumDesignations);
      }));
      if (found) hits.push(entry.original);
      continue;
    }
    if (isCommonEntry) {
      const pattern = new RegExp(namePattern(original), 'giu');
      const found = readings.some((reading) => [...reading.matchAll(new RegExp(pattern.source, pattern.flags))].some((match) => {
        const at = match.index ?? 0;
        const to = at + match[0].length;
        return !isModalWillOrMay(reading, at, to, key);
      }));
      if (found) hits.push(entry.original);
      continue;
    }
    // The guard is stronger than the masker on purpose: any non-letter run between the words, joiners anywhere, and
    // an alias's own end punctuation left optional, so "R" alone is reported even when "R." was registered.
    const spellings = [...new Set([original, original.replace(DRAWS_NOTHING, ''), original.normalize('NFKC')])]
      .filter((name) => name.trim() !== '');
    // An address that starts with a number is looked for as typed only: its digits fit too many places in a table.
    // A hidden number is also looked for in any other spacing; what was looked for before stays looked for.
    const hiddenDigits = entry.hidden === true ? numericDigitsOf(original) : null;
    const sources = [...(hiddenDigits === null ? [] : [numericPattern(hiddenDigits, original)]), ...spellings.flatMap((name) =>
      (/^\p{N}/u.test(name) ? [namePattern(name, true)] : [namePattern(name, true), gappedPattern(name), gluedPattern(name)]))];
    const patterns = [...new Set(sources)].filter((source) => source !== null).map((source) => new RegExp(source, 'iu'));
    if (readings.some((reading) => patterns.some((pattern) => pattern.test(reading)))) hits.push(entry.original);
  }
  return hits;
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
const TOKENS_TOGETHER = new RegExp(`\\[\\[PARTY_\\d+\\]\\](?:${BETWEEN_TOKENS}\\[\\[PARTY_\\d+\\]\\])*`, 'gu');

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
  if (names.entries.length === 0) return [];
  const namesMatcher = buildMatcher(names);
  const phrases = new Map<string, string>();
  for (const entry of map.entries) {
    if (entry.hidden !== true || !TOKEN_EXACT.test(entry.token) || !text.includes(entry.token)) continue;
    // A name the phrase holds whole stays a token in it; any other part of the phrase is read again.
    phrases.set(entry.token, replaceNames(entry.original, namesMatcher).masked);
  }
  if (phrases.size === 0) return [];
  const restore = (masked: string): string => masked.replace(TOKEN_REFERENCE, (token) => phrases.get(token) ?? token);
  const suspects = namesIn(restore(text), names);
  if (suspects.length === 0) return [];
  const hidden = new Set(phrases.keys());
  return suspects.filter((name) => {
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
  const phrases = new Map<string, { original: string; key: string; regex: RegExp;
    flags: { common: boolean; forum: boolean; place: boolean } }>();
  const shared = new Set<string>();
  // Round 4 ruling: the guard applies the same context decision as the masker, so a hidden phrase the masker keeps
  // readable ("NAGAR NIGAM") is not reported from a neighbouring registered token.
  const heads: ReadonlySet<string> = new Set((map.forumWords?.heads ?? []).map(keyOf));
  const designations: ReadonlySet<string> = new Set((map.forumWords?.designations ?? []).map(keyOf));
  let reach = 0;
  for (const entry of map.entries) {
    const original = collapse(entry.original);
    if (original === '' || !TOKEN_EXACT.test(entry.token)) continue;
    byToken.set(entry.token, [...(byToken.get(entry.token) ?? []), original]);
    const key = keyOf(original);
    if (entry.hidden !== true || !key.includes(' ') || phrases.has(key)) continue;
    phrases.set(key, {
      original: entry.original, key, regex: new RegExp(namePattern(original), 'giu'),
      flags: { common: false, forum: false, place: isPublicPhraseKey(key) },
    });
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
          if (hiddenWordIsClear(whole, from, to, phrase.key, phrase.flags, heads, designations)) continue;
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

// Splits a tail on commas and semicolons, but keeps a comma that sits between two digits ("1234,5678,9012") as
// part of one number. Parentheses also separate a name from a number in brackets.
const splitTailKeepingNumbers = (text: string, splitParens: boolean): string[] => {
  const pieces: string[] = [];
  let start = 0;
  for (let at = 0; at < text.length; at += 1) {
    const char = text.charAt(at);
    const numericComma = char === ',' && /\p{Nd}/u.test(text.charAt(at - 1)) && /\p{Nd}/u.test(text.charAt(at + 1));
    const separator = char === ';' || (splitParens && (char === '(' || char === ')')) || (char === ',' && !numericComma);
    if (!separator) continue;
    const piece = text.slice(start, at).trim();
    if (piece !== '') pieces.push(piece);
    start = at + 1;
  }
  const rest = text.slice(start).trim();
  if (rest !== '') pieces.push(rest);
  return pieces;
};
const READABLE_REFERENCE_WORD = /^(?:file|no|rs|rupees?|pages?|paras?|paragraphs?|pin|pincode|paid|inr|only|air|scc|online|insc|sc|hc)$/iu;
/** True for a phrase whose only long numbers are references, page lists, dates or amounts: a register tail holding
 *  one of these is no person's name and stays in clear. */
function readableLongNumberPhrase(text: string): boolean {
  const digits = asciiDigitsText(text).replace(/\D/gu, '');
  if (digits.length < LONG_NUMBER_DIGITS) return false;
  if (personalRunsOf(text).length > 0) return false;
  return !text.split(/\s+/u).filter((word) => word !== '').some((word) =>
    /^\p{Lu}\p{Ll}{2,}$/u.test(word) && !READABLE_REFERENCE_WORD.test(word));
}

/**
 * The guardian, proprietor or officer by name behind "through". Every part that is more than a known role or office is
 * taken: a role nobody listed ("through its Zonal Lead, X") then gets a number too, and the person is never left out.
 */
const throughIn = (typed: string): string[] =>
  collapse(typed).split(THROUGH).slice(1).flatMap((part) => {
    const whole = part.split(RELATION_JOINT)[0] ?? '';
    // A comma or semicolon separates independent names and offices ("through Salem, District Court"): each segment
    // is decided on its own, so a whole-tail exemption never crosses a comma.
    return splitTailKeepingNumbers(whole, false).flatMap((segment, segIndex) => {
      if (segment === '') return [];
      if (readableLongNumberPhrase(segment)) return [];
      // A private role in the tail before the comma ("his father, Jagat") keeps a bare word after it a person.
      const partPrivate = PRIVATE_ROLE.test(whole) || THROUGH_POSSESSIVE.test(whole);
      const segPrivate = PRIVATE_ROLE.test(segment) || THROUGH_POSSESSIVE.test(segment);
      const segTitled = TITLE_INSIDE.exec(segment);
      // A complete public body or statute segment stays clear unless a title or private role names a person in it.
      if (segTitled === null && !segPrivate && isPublicBody(segment)) return [];
      return splitTailKeepingNumbers(segment, true).flatMap((piece, index) => {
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
      // One bare word after a comma is a place or a department ("through Collector, Unnao"). A long number is no
      // place: an account or telephone number standing alone in the tail is private and is hidden like any other.
      const longNumber = isLongNumber(name);
      const place = (segIndex > 0 || index > 0) && titled === null && !partPrivate && !segPrivate && !longNumber
        && !/\s/u.test(name);
      // The whole segment is checked too: role stripping takes "Bank of Baroda" down to "Baroda", which alone names
      // no office. Title or private-role evidence wins over any public alias ("its proprietor Rera", "Mr Rera").
      const person = titled !== null || segPrivate || segTitled !== null;
      if (!((longEnough(name) || longNumber) && !place && (person || (!isPublicBody(name) && !isPublicBody(segment))))) return [];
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

export function buildMaskMapFromParties(parties: Pick<Party, 'id' | 'name' | 'aliases' | 'order' | 'hidden'>[]): MaskMap;
export function buildMaskMapFromParties(parties: Pick<Party, 'id' | 'name' | 'aliases' | 'order' | 'hidden'>[]): MaskMap {
  // The parties the advocate registered come first, in register order, then the relatives named inside their entries,
  // then the hidden words, in the order they were hidden, whatever order number one is stored with, and last the
  // aliases that are a proper part of a party's main name. A hidden word therefore takes a number past every party and
  // every relative, so hiding a word never moves a real party's token: the numbers the model reads stay the same.
  const ordered = parties.slice().sort((a, b) => (a.hidden === true ? 1 : 0) - (b.hidden === true ? 1 : 0) || a.order - b.order);
  const real = ordered.filter((party) => party.hidden !== true);
  const entries: MaskEntry[] = [];
  const seen = new Set<string>();
  const add = (raw: string, token: string): boolean => {
    const original = collapse(raw);
    const key = original === '' ? '' : keyOf(original);
    if (key === '' || seen.has(key)) return false;
    seen.add(key);
    entries.push({ original, token, ...(isLongNumber(original) ? { hidden: true as const } : {}) });
    return true;
  };
  const typedOf = (party: Pick<Party, 'name' | 'aliases'>): string[] => [party.name, ...party.aliases].map((raw) => raw ?? '');
  // The main name of every party comes first: unmask puts back the first entry of a token, and another name worked out
  // from one party's field never takes the name of another party.
  // Two parties with one main name ("Union of India through ...") stay apart where the text gives the whole field.
  const mainOf = (party: Pick<Party, 'name'>): string => ownNamesIn(party.name ?? '')[0] ?? party.name ?? '';
  real.forEach((party, index) => {
    if (!add(mainOf(party), tokenFor(index + 1))) add(party.name ?? '', tokenFor(index + 1));
  });
  real.forEach((party, index) => { for (const raw of typedOf(party).flatMap(ownNamesIn)) add(raw, tokenFor(index + 1)); });
  // A relative who is no party gets a number of their own after the parties, so they stay hidden and stay themselves.
  let next = real.length + 1;
  for (const raw of [...real.flatMap(typedOf).flatMap(relativesIn), ...real.flatMap(typedOf).flatMap(throughIn),
    ...real.flatMap(typedOf).flatMap(addressesIn)]) {
    if (add(raw, tokenFor(next))) next += 1;
  }
  // A hidden word is masked whole, word for word as the advocate hid it, and never split into the names it holds: its
  // number comes after every party and every relative, so hiding a word never moves the token of a person.
  for (const party of ordered) {
    if (party.hidden !== true) continue;
    for (const raw of typedOf(party)) {
      if (!add(raw, tokenFor(next))) continue;
      (entries[entries.length - 1] as MaskEntry).hidden = true;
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
  // A hidden number typed across a line break in the register keeps its typed spelling, so unmask restores the break.
  const keptSpellings = ordered.flatMap(typedOf).filter((raw) => raw !== '');
  for (const entry of entries) {
    if (entry.hidden !== true) continue;
    const digits = numericDigitsOf(collapse(entry.original));
    if (digits === null || digits.length < LONG_NUMBER_DIGITS) continue;
    const key = collapse(entry.original);
    for (const raw of keptSpellings) {
      const typed = numberSpellings(raw, entry.original).find((spelling) => collapse(spelling) === key && spelling !== key);
      if (typed !== undefined) { entry.original = typed; break; }
    }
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
  if (matcher.regex === null && matcher.titled.length === 0 && matcher.hidden.length === 0) return value;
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

// A token that would print as it stands, whatever the register holds: 'PARTY_<digits>' in any letter case and with
// any spaces, in one pair of double brackets, in two or in none, plus a pair of double brackets whose words are
// shaped like a token of any other kind ("[[RESPONDENT_2]]"). The register makes no difference here: nothing in the
// export puts a name back, so a token on the page is a name missing from the page, and scrubExportText would leave
// "PARTY_1" printed where the name should be. Words in double brackets that read as words ("[[the note]]") are not
// tokens: the export drops the brackets and the words stand as the advocate wrote them.
const SPACED_TOKEN_NAME = /PARTY[ \t\u00A0]*_[ \t\u00A0]*(\d+)/gi;
const BRACKET_WORDS = /\[\[([^\n[\]]{0,60})\]\]/g;
const TOKEN_WORDS = /^[A-Za-z0-9_]+(?: [A-Za-z0-9_]+){0,2}$/;
// A shape a token has and a name does not: an underscore anywhere, or capitals and digits throughout. "Zorvan
// Quillfeather", "the note" and "Annexure 1" are words, so the export drops their brackets and they print as written.
const tokenShaped = (words: string): boolean => {
  const trimmed = words.trim();
  return TOKEN_WORDS.test(trimmed) && (trimmed.includes('_') || /^[A-Z0-9][A-Z0-9 ]*$/.test(trimmed));
};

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
  return found;
}

export interface MaskPreview { masked: string; spans: { start: number; end: number; token: string }[]; unmaskedHits: string[]; warnings: ('phone' | 'aadhaar_like')[] } // spans index into masked

// A number that looks like a phone or an Aadhaar is only reported, never redacted, and the number itself is not repeated.
// A run of four-digit groups separated by one repeated separator (a comma, a space, a dash, a dot, a slash or a
// line end) is one number however many groups it has, so a 16-digit group is hidden whole; unbroken twelve digits
// stay the other reading. A dash after a hyphen or inside a code-like id does not start a long group run. The run is
// capped at eleven groups (44 digits) so a long list of "1234," never builds a regex the size of the text; the next
// match starts on the next group and every digit stays hidden.
const AADHAAR_LIKE = /(?<![\p{L}\d+])(?:(?<!-)\d{4}( {1,3}|[./\n,-])\d{4}(?:\1\d{4}){1,9}(?!\p{Nd})|\d{4}(?: {1,3}|[./\n,-])?\d{4}(?: {1,3}|[./\n,-])?\d{4}(?!\d))/u;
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
    if (entry.hidden !== true) continue;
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
const LEGAL_NUMBER_CUE = /\b(?:sections?|secs?\.?|u\/s|rules?|articles?|orders?|paras?|paragraphs?|pages?|clauses?|annexures?|chapters?|parts?|regulations?|subsections?|exhibits?|items?|cases?|diary|diaries|suits?|petitions?|appeals?|complaints?|fir|file|files|pin|pincode|pins?|serial|sr\.?\s*no\.?)\b\.?\s*(?:nos?\.?\s*)?[[(]?\s*$/iu;
const CASE_LEGAL_CUE = /\b(?:cases?|diary|diaries|suits?|petitions?|appeals?|complaints?|fir)\b\.?\s*(?:nos?\.?\s*)?[[(]?\s*$/iu;
const AMOUNT_CUE = /(?:₹\s*|\b(?:inr|rs|rupees?|amount(?:ing)?(?:\s+to)?|sum(?:\s+of)?|fee(?:\s+of)?|price|cost|value|valuation|compensation|damages|awarded|payable|drawn|cheque|check)\b\.?\s*(?:of\s+|for\s+|is\s+)?)$/iu;
// A cue after the number: "paid 123456789 rupees", a paise sum ("123456789.00"), a time ("12 03 2026 9 am") or a
// case number with a year ("123456789/2026").
const AFTER_AMOUNT_CUE = /^(?:\s*(?:rupees?|rs\.?|inr|only)\b|\.\p{Nd}{2}(?!\p{Nd}))/iu;
const AFTER_TIME_CUE = /^\s*(?:a\.?m\.?|p\.?m\.?)(?![a-z])/iu;
const AFTER_CASE_YEAR = /^\s*\/\s*\p{Nd}{2,4}(?![\p{Nd}/])/u;
// A number followed by a year ("123456789/2026") is a case reference only behind a case cue. Behind an account,
// card, identity, contact or policy cue the same shape is private and is hidden.
const CASE_NUMBER_CUE = /(?:^|[^\p{L}\p{M}])(?:(?:no|nos|case|cases|petition|petitions|appeal|appeals|suit|suits|writ|application|applications|complaint|complaints)\.?|(?:o\s*\.\s*s|c\s*\.\s*a|c\s*\.\s*r\s*\.\s*l|c\s*\.\s*m\s*\.\s*a|f\s*\.\s*a\s*\.\s*f\s*\.\s*o|w\s*\.\s*p)\.?)\s*(?:(?:nos?|no)\.?\s*)?(?:\([^)]{0,12}\)\s*)?[[(]?\s*$/iu;
const PRIVATE_NUMBER_CUE = /\b(?:accounts?|acct|a\/c|aadhaar|aadhar|uidai|pan|mobile|mobiles|phones?|tel|telephone|whatsapp|contact|call|dial|ph|ifsc|polic(?:y|ies)|folio|folios|passbooks?|cards?|banks?|loans?|upi|vpa|micr|customers?|consumer|meter|bills?|invoices?|receipts?)\.?\s*(?:(?:codes?|numbers?|nos?|no|ids?)\b\.?)?\s*(?:[:#=.-]\s*)?$/iu;
const SPACE_DATE_TIME = /^\p{Nd}{1,2}[ .-]\p{Nd}{1,2}[ .-](?:19|20|21)\p{Nd}{2}(?:[ .-]\p{Nd}{1,4})*$/u;
// Round 4 ruling: only a listed report name makes a long page number a citation. A random capitalised word with an
// earlier year ("SIM 2026 ...", "HDFC 2025 ...") is not a report.
const REPORT_CITATION = /\b(?:SCC(?:\s+OnLine)?|AIR|SCR|All\s+LJ|Cri\s+LJ|MPLJ|INSC)\b/iu;
const citationNumberAt = (before: string): boolean => REPORT_CITATION.test(before);
// A phone-shaped or Aadhaar-shaped run is private against every new reference cue: only a real case word directly
// before it (or a listed report citation or an amount cue main already allowed) keeps it readable.
const isPersonalNumberShape = (match: string): boolean => {
  const base = match.replace(/\/\s*\p{Nd}{2,4}$/u, '');
  const text = plainSeparators(base);
  const digits = asciiDigitsText(text).replace(/\D/gu, '');
  if (phoneShapeOf(text, digits) !== null) return true;
  return digits.length === 12;
};
// A date stands on its own: a dotted mobile's inner groups ("76.54.32") are no date, and a date written before a
// dotted group ("98.76.54.32") is part of a longer dotted number.
const DATE_TEXT = /(?<![\d./-])(?:\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}[./-]\d{1,2}[./-]\d{1,2})\b(?![./-]\d)/u;
const legalNumberAt = (text: string, at: number, match: string, after: string = ''): boolean => {
  const before = text.slice(Math.max(0, at - 40), at);
  if (PRIVATE_NUMBER_CUE.test(before)) return false;
  const personalShape = isPersonalNumberShape(match);
  if (personalShape) {
    // Round 5 ruling: only main's own case words keep a phone- or Aadhaar-shaped run readable; a newer reference word
    // (writ, application, O.S., C.A., Crl.) does not.
    if (CASE_LEGAL_CUE.test(before)) return true;
    if (PHONE_CUE.test(before)) return false;
    if (AMOUNT_CUE.test(before)) return true;
    if (citationNumberAt(before)) return true;
    if (DATE_TEXT.test(match)) return true;
  } else {
    if (LEGAL_NUMBER_CUE.test(before)) return true;
    const caseYear = AFTER_CASE_YEAR.test(after) || /\/\s*\p{Nd}{2,4}$/u.test(match);
    if (caseYear && CASE_NUMBER_CUE.test(before)) return true;
    if (PHONE_CUE.test(before)) return false;
    if (AMOUNT_CUE.test(before)) return true;
    if (citationNumberAt(before)) return true;
    if (AFTER_AMOUNT_CUE.test(after) || AFTER_TIME_CUE.test(after)) return true;
    if (SPACE_DATE_TIME.test(match)) return true;
    if (DATE_TEXT.test(match)) return true;
  }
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

// A run of nine or more digits grouped by spaces, dashes or line-free gaps: a long number in any grouping, in either
// digit script. Letters and other separators (a dot, a slash, a comma) end the run, so dates, sums and citations are
// never read across them.
const LONG_NUMBER_RUN = new RegExp(
  '(?<![\\p{L}\\p{Nd}])\\p{Nd}(?:[ \\t\\u00a0\\u2000-\\u200a\\u202f\\u205f\\u3000\\-\\u2010-\\u2015]{0,5}\\p{Nd}){8,}(?![\\p{L}\\p{Nd}])', 'gu');

interface PersonalRun { raw: string; digits: string | null; start: number }
// The phone-like, Aadhaar-like, bracketed phone, long-number and PAN runs that are not a legal number, as typed and
// as digits. A slash-grouped run needs a group of three digits or more: a section list of two-digit numbers is not a
// telephone.
const personalRunsOf = (source: string): PersonalRun[] => {
  const plain = plainNumbers(source);
  const spans: { start: number; end: number }[] = [];
  const found: PersonalRun[] = [];
  const seenRuns = new Set<string>();
  const runKey = (raw: string, start: number): string => `${String(start)}\u0000${raw}`;
  // The advocate's own spelling is cut from the text when the normalised copy has the same length, so a Devanagari
  // digit or a special dash is hidden and restored exactly as typed.
  const typedAt = (at: number, length: number, fallback: string): string =>
    (plain.length === source.length ? source.slice(at, at + length) : fallback).trim();
  const add = (raw: string, at: number, legal: boolean = true): void => {
    const text = raw.trim();
    const typed = typedAt(at, raw.length, text);
    const digits = asciiDigitsText(text).replace(/\D/gu, '');
    if (typed === '' || digits.length < LONG_NUMBER_DIGITS || seenRuns.has(runKey(typed, at))) return;
    const after = plain.slice(at + raw.length, at + raw.length + 40);
    if (legal && legalNumberAt(plain, at, text, after)) return;
    seenRuns.add(runKey(typed, at));
    found.push({ raw: typed, digits, start: at });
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
  const earlierCount = found.length;
  let lastLongEnd = -1;
  for (const match of source.matchAll(LONG_NUMBER_RUN)) {
    const rawMatch = match[0] ?? '';
    const at = match.index ?? 0;
    if (rawMatch === '' || !isLongNumber(rawMatch)) continue;
    // legalNumberAt reads at most forty characters before the number; do not copy the whole text before it for every
    // number of a long list (a text with thousands of numbers stays linear).
    const from = Math.max(0, at - 40);
    const before = plain.length === source.length ? plain.slice(from, at) : plainNumbers(source.slice(from, at));
    // A number followed by a year stays one run: behind a case cue it is a reference, otherwise the whole
    // "number/year" is private and is hidden whole rather than leaving the year in clear.
    const yearTail = /^\s*\/\s*\p{Nd}{2,4}(?![\p{Nd}/])/u.exec(source.slice(at + rawMatch.length, at + rawMatch.length + 20));
    const raw = yearTail === null ? rawMatch : rawMatch + yearTail[0];
    const end = at + raw.length;
    let overlaps = at < lastLongEnd;
    if (!overlaps) {
      for (let index = 0; index < earlierCount; index += 1) {
        const run = found[index] as PersonalRun;
        if (at < run.start + run.raw.length && run.start < end) { overlaps = true; break; }
      }
    }
    if (overlaps) continue;
    const numeric = asciiDigitsText(raw);
    const after = plain.length === source.length ? plain.slice(end, end + 40) : plainNumbers(source.slice(end, end + 40));
    if (legalNumberAt(before + numeric, before.length, numeric, after)) continue;
    const digits = numeric.replace(/\D/gu, '');
    if (digits.length < LONG_NUMBER_DIGITS || seenRuns.has(runKey(raw, at))) continue;
    seenRuns.add(runKey(raw, at));
    found.push({ raw, digits, start: at });
    lastLongEnd = end;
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
// "Gautam" typed small after a cue is a name; "nagar" is one only as the last word after a cue that brings a person,
// never after "r/o" (an address).
const isLowerCommon = (word: string): boolean => word !== 'gautam' && LOWER_COMMON.has(word);
const leadingName = (text: string, person = false): string => {
  const out: string[] = [];
  for (const token of text.trim().split(/\s+/u).slice(0, 4)) {
    const word = /^([a-z]+)(?:[^A-Za-z].*)?$/u.exec(token)?.[1];
    if (word === 'nagar' && person && out.length > 0 && !NAGAR_LOCALITIES.has(out[0]!)) {
      out.push(word);
      break;
    }
    if (word === undefined || isLowerCommon(word)) break;
    out.push(word);
    if (word.length !== token.length) break;
  }
  return out.length >= 2 ? out.join(' ') : '';
};
const lowerNameRuns = (text: string): string[] => {
  const found: string[] = [];
  const add = (candidate: string, person = false): void => {
    const words = candidate.split(' ');
    if (words.length < 2 || words.length > 4) return;
    if (words.some((word, at) => word.length < 2
      || (isLowerCommon(word) && !(person && word === 'nagar' && at === words.length - 1)))) return;
    if (words.every((word) => AMOUNT_IN_WORDS.has(word))) return;
    if (words.reduce((sum, word) => sum + word.length, 0) < 6) return;
    if (!found.includes(candidate)) found.push(candidate);
  };
  const wholeText = text.trim().replace(/^[^A-Za-z]+|[^A-Za-z]+$/gu, '');
  if (/^[a-z]+(?: [a-z]+){1,3}$/u.test(wholeText)) add(wholeText);
  for (const sentence of text.split(/[.!?;\n]+/u)) {
    let cueAt = -1;
    let cueEnd = 0;
    let person = false;
    for (const match of sentence.matchAll(new RegExp(NAME_CUE.source, 'giu'))) {
      cueAt = match.index ?? 0;
      cueEnd = cueAt + match[0].length;
      person = !/^[rc]\/o/iu.test(match[0]);
    }
    if (cueAt >= 0) add(leadingName(sentence.slice(cueEnd), person), person);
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

// Three words of NOT_A_NAME are people's names as well: Nagar and Date are surnames, Gautam is a first name and a
// surname. Which one it is, the words around it say. When they say nothing it is offered: an extra suggestion costs
// less than a missed real name.
// Localities everybody writes as "... Nagar" (own list, first words only). A first name that is a locality too, such
// as Ashok or Vijay, is not here: only the words around it can tell.
const NAGAR_LOCALITIES: ReadonlySet<string> = new Set(['gomti', 'indira', 'gandhi', 'lajpat', 'sarojini', 'nehru',
  'shastri', 'nirala', 'adarsh', 'model', 'sarvodaya', 'kidwai', 'azad', 'ambedkar', 'tilak', 'malviya', 'jawahar',
  'buddh', 'budh', 'buddha', 'new', 'old', 'greater']);
const PERSON_BEFORE = /(?:\b(?:shri|shree|sri|smt|mr|mrs|ms|dr|prof|late|km|kumari|named|namely|name\s+is|son\s+of|daughter\s+of|wife\s+of|widow\s+of|husband\s+of|signed\s+by|filed\s+by|petitioner|respondent|applicant|plaintiff|defendant|deponent|witness|accused|complainant|advocate)|\b[swdSWD]\/o)\.?[ \t]+$/iu;
const PLACE_BEFORE = /(?:\b(?:at|in|near|opposite|behind|around|mohalla|muhalla|locality|sector|ward|block|area\s+of|resident\s+of|residents\s+of|residing\s+(?:at|in)|living\s+(?:at|in)|house\s+no|plot\s+no)|\br\/o|\d[\w/-]*,?)\.?[ \t]+$/iu;
const PLACE_AFTER = /^[ \t]*,?[ \t]*(?:police|p\.?\s?s\.?(?![\p{L}])|thana|colony|market|metro|sector|block|phase|extension|extn|branch|road|marg|ward|chowk|post|area|locality|tehsil|district|nigam|palika|panchayat|city|scheme|yojana|park|pin(?![\p{L}])|\d)/iu;
const ADDRESS_WORDS: ReadonlySet<string> = new Set(['r/o', 'resident', 'residing', 'mohalla', 'muhalla', 'locality',
  'sector', 'ward', 'block', 'plot', 'flat', 'near', 'opposite', 'behind', 'area', 'sub-tehsil', 'kasba', 'moza', 'mauza']);
const DATE_LABELS: ReadonlySet<string> = new Set(['filing', 'hearing', 'due', 'next', 'last', 'first', 'final', 'birth',
  'joining', 'start', 'starting', 'end', 'effective', 'expiry', 'issue', 'execution', 'registration', 'payment',
  'delivery', 'appointment', 'retirement', 'possession', 'decision', 'listing', 'service', 'receipt', 'agreement',
  'marriage', 'death', 'incident', 'accident', 'closing', 'opening', 'target', 'return', 'renewal', 'invoice', 'bill',
  'cheque', 'notice', 'lease', 'sale', 'deed', 'letter', 'policy', 'commencement', 'completion', 'termination',
  'submission', 'relevant', 'actual', 'original', 'new', 'old', 'correct', 'earlier', 'later', 'said', 'current',
  'today', 'place', 'signature', 'name', 'time', 'serial', 'document', 'disposal', 'institution', 'admission',
  'suspension', 'dismissal', 'knowledge', 'limitation', 'cut-off', 'cutoff', 'maturity', 'loan', 'sanction',
  'examination', 'evidence', 'argument', 'arguments', 'remarks', 'event', 'events', 'particulars', 'description']);
const isNameHere = (text: string, base: string, at: number, end: number, run: readonly { word: string; at: number }[],
  runEnd: number): boolean => {
  const after = text.slice(end, end + 40);
  if (base === 'gautam') return !/^[ \t]+(?:budd?ha?|nagar|marg|vihar|palli)(?![\p{L}])/iu.test(after);
  if (base !== 'nagar' && base !== 'date') return false;
  // A surname stands after a name on the same line, never first.
  if (run.length === 0 || !/^[ \t\u00a0]+$/u.test(text.slice(runEnd, at))) return false;
  const words = run.map((part) => baseWord(part.word));
  if (words.every((word) => HONORIFICS.has(word) || JOB_TITLES.has(word))) return false;
  if (base === 'date') {
    return !/^[ \t]*(?:[:=]|[-\u2013][ \t]*\d|\d)|^[ \t]+(?:of|on|for|fixed)(?![\p{L}])/iu.test(after)
      && !words.some((word) => DATE_LABELS.has(word));
  }
  if (PLACE_AFTER.test(after)) return false;
  // An address word may stand in the run itself, written with a capital: "R/o Ashok Nagar", "Mohalla Vijay Nagar".
  if (words.some((word) => ADDRESS_WORDS.has(word))) return false;
  const before = text.slice(Math.max(0, run[0]!.at - 40), run[0]!.at);
  if (PERSON_BEFORE.test(before)) return true;
  if (words.length === 1 && NAGAR_LOCALITIES.has(words[0]!)) return false;
  if (words.some((word) => PUBLIC_PLACES.has(word) && !PUBLIC_BODY_ALSO_NAMES.has(word))) return false;
  const city = /^[ \t]*,[ \t]*(\p{L}+)/u.exec(after)?.[1]?.toLowerCase();
  if (city !== undefined && PUBLIC_PLACES.has(city)) return false;
  return !PLACE_BEFORE.test(before);
};

// local heuristic; output never leaves the browser
export function suggestNames(text: string): string[];
export function suggestNames(text: string): string[] {
  const suggested: string[] = [];
  const seen = new Set<string>();
  let run: { word: string; at: number }[] = [];
  let runEnd = 0;

  // Round 3 ruling: a word written wholly in capitals is a name even when it is also an ordinary word ("MAY SIGN",
  // "WILL THE COURT AGREE?"), so the suggestion keeps it hidden and the document path remembers its casing.
  // Round 4 ruling: an all-capital common word is offered alone, never with the following verb ("MAY COMPLY" hid
  // COMPLY), and a month between a day number and a year ("1 MAY 2026") is a date, not a name.
  const allCapsCommonName = (word: string): boolean => {
    const base = baseWord(word);
    return word.length >= 3 && word === word.toUpperCase() && COMMON_NAME_WORDS.has(base);
  };
  const betweenDayAndYear = (at: number, end: number): boolean =>
    /\b\d{1,2}\s*$/u.test(text.slice(Math.max(0, at - 12), at))
    && /^\s*(?:19|20|21)\d{2}\b/u.test(text.slice(end, end + 12));
  // A capitalised MAY or WILL after a real subject and before a base verb is the modal, so only that word is
  // offered and the verb after it stays readable. After a blocker ("saw") or another word it is part of a name.
  const capsModalAt = (word: string, at: number, end: number): boolean => {
    const base = baseWord(word);
    if (base !== 'may' && base !== 'will') return false;
    if (!allCapsCommonName(word) || betweenDayAndYear(at, end)) return false;
    const before = /([\p{L}\p{M}]+)\s*$/u.exec(text.slice(Math.max(0, at - 80), at));
    const previous = before?.[1]?.toLowerCase();
    if (previous === undefined || MODAL_BLOCKERS.has(previous)) return false;
    const after = /^\s+([\p{L}\p{M}]+)/u.exec(text.slice(end, end + 80));
    if (after === null) return false;
    const next = baseWord(after[1] as string);
    return next === 'be' || next === 'not' || next === 'have' || BASE_VERBS.has(next);
  };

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
    if (words.length === 0 || (words.length < 2 && !allCapsCommonName(words[0]!.word))) return;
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
    const capsModal = capsModalAt(word, at, at + word.length);
    // Round 4 ruling: an ALL-CAPS modal before a base verb ("WILL FILE", "MAY COMPLY") is ordinary prose and no name,
    // as on main; a registered party of that name still hides through the register map.
    const capsCommon = allCapsCommonName(word) && !betweenDayAndYear(at, at + word.length) && !capsModal;
    const eligible = /^\p{Lu}/u.test(word) && (base.length >= 2 || INITIAL_WORD.test(word))
      && (!NOT_A_NAME.has(base) || isNameHere(text, base, at, at + word.length, run, runEnd)
        || capsCommon);
    if (!eligible) {
      flush();
      continue;
    }
    if (capsModal) {
      flush();
      run = [{ word, at }];
      runEnd = at + word.length;
      flush();
      continue;
    }
    const gap = text.slice(runEnd, at);
    // A name run ends at a line break: two names on two lines are two names, never one run across the break.
    const joined = !/[\r\n\u2028\u2029]/u.test(gap)
      && (/^\s+$/u.test(gap) || (run.length > 0 && /^\s+&\s+$/u.test(gap)));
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
export function visibleNameParts(masked: string, parties: Pick<Party, 'id' | 'name' | 'aliases' | 'hidden'>[]): VisibleNamePart[];
export function visibleNameParts(masked: string, parties: Pick<Party, 'id' | 'name' | 'aliases' | 'hidden'>[]): VisibleNamePart[] {
  if (masked === '') return [];
  // word key -> the parties whose name holds it, each with the register's own spelling of the word
  const owners = new Map<string, Map<string, string>>();
  for (const party of parties) {
    // A hidden word is no name of a person (hiddenWords.ts): it is masked as one whole phrase, so a single word of it
    // left elsewhere in the text ("the Vidyalaya bell") is never offered as the visible part of a name.
    if (party.hidden === true) continue;
    for (const raw of [party.name, ...party.aliases]) {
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
