// A detail the advocate entered in a fact or in the notes, and the drafted facts do not say again.
// Pure: no I/O, no clock, no screen words (those live in i18n-areas/fact_details.ts), no network, nothing sent.
//
// Two questions decide the list, and the brief puts the second first: a detail is reported only when it is plainly a
// detail, and only when the draft does not hold it. A line the advocate does not need costs more than a detail left
// unfound, so every reader here errs towards silence:
//
//   - a date, a sum, a place and a person are read by the readers this app already trusts: statedDates, statedSums and
//     figureValues of grounding.ts read the dates and sums of both sides by value, the masker's own readers of
//     masking.ts and hiddenWords.ts (compareForm, suggestNames, suggestPlaces, isCommonWord) read a name;
//   - a word at the start of a sentence is never a detail, because it is capitalised for grammar and not as a name;
//   - a court, a law, a month, a title and every ordinary word is no detail: the masker's own lists (NOT_A_NAME,
//     MONTHS, JOB_TITLES, through isCommonWord) say which words those are, so the two readers never disagree;
//   - a name the party register already holds is no detail either: the draft rightly calls that party "the petitioner",
//     and the register carries the name in the cause title;
//   - a number is a detail only where the text gives it a meaning (khasra, plot, FIR, case, cheque, account, phone,
//     vehicle and their Hindi words), never a serial, a page or a paragraph number.
//
// Values are compared, never spellings: a date by the parts it states, a sum by its value in paise, a number by the
// letters and digits it holds in either script and past every separator, a name in the form masking.ts compares
// two spellings of one name in.
// The same reading serves the fact and the draft, so 'March 15, 2031' holds '15 March 2031' and 'Rs 1,20,000' holds
// 'रुपये एक लाख बीस हजार'. Nothing here changes a word of the draft and nothing here blocks the download.
import { figureValues, plainForReading, statedDates, statedSums } from './grounding';
import type { ParsedDate } from './grounding';
import { compareForm, isCommonWord, suggestNames } from './masking';
import { suggestPlaces } from './hiddenWords';
import { KNOWN_PUBLIC_PLACE_PHRASES, PUBLIC_PLACES } from './publicBodies';
import { sha256Hex } from './hash';
import { foldPastedPunctuation } from './pastedText';
import type { Fact } from './matter';

/** What a detail is, as the panel groups it. The value is never translated; the words of the screen are. */
export type DetailKind = 'date' | 'amount' | 'number' | 'place' | 'person';

/** The order the panel draws the kinds in: the hard facts first, the names after them. */
export const DETAIL_KIND_ORDER: readonly DetailKind[] = ['date', 'amount', 'number', 'place', 'person'];

/** A fact of the matter, as the check reads it: a confirmed fact is compared, and a proposed one too so the panel can offer the way to confirm it. */
export interface DetailFact { id: string; text: string; status: Fact['status'] }

/** One detail the facts hold and the drafted facts do not. */
export interface DetailGap {
  /** Stable while the detail and the fact it came from stay as they are; a dismissal is remembered by it. */
  key: string;
  kind: DetailKind;
  /** The detail as the fact writes it, read back to the advocate. Real names are shown here, as they are on screen. */
  detail: string;
  /** The fact it comes from, shortened to the words around the detail; empty for a detail of the notes. */
  from: string;
  /** The id of the fact it comes from, or null when it comes from the notes. */
  factId: string | null;
  /** A fingerprint of the fact as it stands now: a dismissal lapses when the fact changes by one letter. */
  fingerprint: string;
}

/** A detail the advocate chose to leave out of this draft, with the fact as it stood when they chose it. */
export interface DetailLeftOut { key: string; fingerprint: string }

export interface DetailCheckInput {
  /** The facts of the matter. A confirmed fact is compared; a proposed one is read too, so its detail offers the way to confirm it. */
  facts: readonly DetailFact[];
  /** The advocate's own notes, the bare facts they pasted. Absent or blank: nothing is read from them. */
  notes?: string | null;
  /** The text of the drafted Facts section, its paragraphs joined. Absent or blank: the check says nothing. */
  draft?: string | null;
  /** The rows of the list of dates the document prints, if the document has one, as its text. */
  listOfDates?: readonly string[] | null;
  /** The names the party register holds. A name the draft may rightly call "the petitioner" is no detail. */
  heldNames?: readonly string[];
  /** What the advocate left out of this draft already. */
  leftOut?: readonly DetailLeftOut[];
}

const collapse = (text: string): string => text.replace(/\s+/g, ' ').trim();

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

// The reading copy with the place each of its characters came from in the text as written, so a detail read in
// the folded form can be quoted back with its own Devanagari digits, nukta and joiners.
interface PlainText {
  readonly plain: string;
  readonly starts: readonly number[];
  readonly ends: readonly number[];
}

const asciiOnly = (text: string): boolean => {
  for (let at = 0; at < text.length; at += 1) if (text.charCodeAt(at) > 0x7F) return false;
  return true;
};
const plainTextOf = (text: string): PlainText => {
  // Plain ASCII folds to itself: no character decomposes, no joiner or Devanagari digit is dropped.
  if (asciiOnly(text)) {
    const starts = new Array<number>(text.length);
    const ends = new Array<number>(text.length);
    for (let at = 0; at < text.length; at += 1) {
      starts[at] = at;
      ends[at] = at + 1;
    }
    return { plain: text, starts, ends };
  }
  let plain = '';
  const starts: number[] = [];
  const ends: number[] = [];
  // Smart quotes and non-breaking spaces of a paste read as plain signs, one character for one, so every place in
  // the reading copy still points at the same character of the advocate's text.
  const folded = foldPastedPunctuation(text).replace(/[\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/g, ' ');
  text = folded;
  let index = 0;
  for (const char of text) {
    const width = char.length;
    for (const piece of char.normalize('NFD')) {
      // Joiners, nukta and every other format character (a soft hyphen or zero-width space from a paste) print
      // nothing and are dropped from the reading copy, as plainForReading drops them.
      if (/[\p{Cf}\p{Default_Ignorable_Code_Point}\u2800]/u.test(piece) || piece === '\u093C') continue;
      const out = piece >= '\u0966' && piece <= '\u096F'
        ? String(piece.charCodeAt(0) - 0x0966)
        : piece;
      for (let at = 0; at < out.length; at += 1) {
        plain += out.charAt(at);
        starts.push(index);
        ends.push(index + width);
      }
    }
    index += width;
  }
  return { plain, starts, ends };
};

const originalSlice = (text: string, map: PlainText, start: number, end: number): string => {
  if (start < 0 || end <= start || start >= map.starts.length) return '';
  const last = Math.min(end, map.ends.length) - 1;
  return text.slice(map.starts[start] ?? 0, map.ends[last] ?? text.length);
};

const writtenInOriginal = (text: string, map: PlainText, written: string): { detail: string; at: number } => {
  if (written === '') return { detail: written, at: 0 };
  let start = map.plain.indexOf(written);
  let end = start >= 0 ? start + written.length : -1;
  if (start < 0) {
    const words = written.split(/\s+/u).filter((word) => word !== '');
    if (words.length > 0) {
      const match = new RegExp(words.map(escapeRegExp).join('\\s+'), 'u').exec(map.plain);
      if (match !== null) {
        start = match.index;
        end = start + match[0].length;
      }
    }
  }
  if (start < 0 || end <= start) return { detail: written, at: 0 };
  return {
    detail: collapse(originalSlice(text, map, start, end)),
    at: map.starts[start] ?? 0,
  };
};

// ---- what a word may be ---------------------------------------------------------------------------------------------

// A place word that is also an ordinary English word: 'Old', 'New', 'Greater'. It names a place only together with
// the place it belongs to: 'Old' alone is no place, and 'New Delhi' is one place. A one-word city that is also an
// ordinary word ('Thane', 'Erode') is a place on its own.
const ORDINARY_PLACE_WORDS: ReadonlySet<string> = new Set(['new', 'old', 'greater']);

// The words that make a phrase a place or an office, in either case: the masker's own list, not a second one that
// could drift from it.
const PLACE_WORDS: ReadonlySet<string> = new Set(['school', 'college', 'university', 'hospital', 'bank', 'company',
  'limited', 'ltd', 'corporation', 'trust', 'society', 'mill', 'factory', 'hotel', 'temple', 'branch', 'board', 'nigam',
  'vidyalaya']);

// A capitalised word followed by one of these is a court, a law or an office, and names no place and no person:
// 'Allahabad High Court', 'Uttar Pradesh Government', 'State Bank'.
const OFFICIAL_WORDS: ReadonlySet<string> = new Set(['high', 'supreme', 'court', 'bench', 'tribunal', 'commission',
  'commissioner', 'act', 'code', 'section', 'article', 'rule', 'rules', 'order', 'government', 'state', 'department',
  'police', 'station', 'authority', 'board', 'bank', 'municipal', 'municipality', 'panchayat', 'tehsil', 'district',
  'ministry', 'office', 'officer', 'council', 'committee', 'limited', 'ltd', 'corporation', 'company', 'nigam',
  'vidyalaya', 'jila', 'जिला', 'थाना', 'न्यायालय', 'सरकार', 'विभाग', 'बैंक', 'नगर', 'पंचायत', 'अधिकारी']);

// A title stands before a name and is never a name of its own: 'Shri', 'Smt', 'Sri'.
const TITLES: ReadonlySet<string> = new Set(['shri', 'sri', 'shree', 'smt', 'shrimati', 'srimati', 'km', 'kumari', 'mr',
  'mrs', 'ms', 'miss', 'dr', 'prof', 'late', 'master', 'adv', 'advocate', 'justice', 'श्री', 'श्रीमती', 'स्व',
  'कुमारी']);

// The words a pleading hangs before a name: 'village Rampur', 'district Lucknow'. They are no detail, and a word after
// one of them is a place or a person even where it does not look like one ('village-exampur' as the notes write it).
const BEFORE_NAME: ReadonlySet<string> = new Set(['village', 'villages', 'gram', 'tehsil', 'district', 'distt', 'block',
  'police', 'station', 'thana', 'city', 'town', 'mauza', 'mauje', 'pargana', 'sultanpur', 'गाँव', 'गांव', 'ग्राम',
  'तहसील', 'जिला', 'थाना', 'नगर', 'मौजा', 'परगना']);

// An ordinal word in either language is no place on its own: 'Second', 'दूसरा', 'first'.
const ORDINAL_WORDS: ReadonlySet<string> = new Set(['first', 'second', 'third', 'fourth', 'fifth', 'sixth',
  'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth',
  'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth', 'twentieth', 'thirtieth', 'fortieth', 'fiftieth',
  'sixtieth', 'seventieth', 'eightieth', 'ninetieth', 'hundredth', 'thousandth', 'last']);
const HINDI_ORDINAL: RegExp = /^(?:पहल|दूसर|तीसर|चौथ|पाँचव|पांचव|छठ|सातव|आठव|नौव|दसव|ग्यारहव|बारहव|तेरहव|चौदहव|पंद्रहव|सोलहव|सत्रहव|अठारहव|उन्नीसव|बीसव)(?:ा|ी|े|ीं|ें|ाँ|ां)?$|^(?:प्रथम|द्वितीय|तृतीय|चतुर्थ|पंचम|षष्ठ|सप्तम|अष्टम|नवम|दशम|अंतिम|अन्तिम)$/u;
const isOrdinalWord = (word: string): boolean => {
  const plain = plainForReading(word).toLowerCase();
  return ORDINAL_WORDS.has(plain) || HINDI_ORDINAL.test(plain);
};
// The words a place follows: 'in Lucknow', 'at Kanpur', 'of Lucknow'.
const PLACE_PREPOSITIONS: ReadonlySet<string> = new Set(['in', 'at', 'of']);

// A money mark stands beside a sum, never inside a name: a run holding one is the amount reader's, not a person's.
const MONEY_WORDS: ReadonlySet<string> = new Set(['rs', 'rupee', 'rupees', 'inr', 'रुपये', 'रुपए', 'रुपया', 'रु']
  .map((word) => plainForReading(word).toLowerCase()));

const WORD = /[\p{L}\p{M}](?:[\p{L}\p{M}]|[\u200c-\u200d\u2060\u00ad])*/gu;

// A capitalised word is a name only where a sentence does not need it: the first word of a sentence is capitalised for
// grammar. A sentence starts the text, after its full stop, after a Devanagari danda, after a colon or a line end, and
// after the number or letter a pleading begins a point with.
const AT_SENTENCE_START = /(?:^|[.;:!?\u0964\n]|\(\w{1,3}\)|\b\d{1,3}[.)])\s*$/u;

const startsSentence = (text: string, at: number): boolean =>
  AT_SENTENCE_START.test(text.slice(Math.max(0, at - 48), at));

// ---- names -----------------------------------------------------------------------------------------------------------

/** The run of words around a detail, so the line can say which fact it comes from without quoting a whole paragraph. */
const around = (text: string, at: number, length: number): string => {
  const from = Math.max(0, at - 40);
  const to = Math.min(text.length, at + length + 40);
  const head = from === 0 ? '' : '…';
  const tail = to === text.length ? '' : '…';
  return `${head}${collapse(text.slice(from, to))}${tail}`;
};

interface Found { kind: DetailKind; detail: string; at: number; key: string; from: string }

/** The form two spellings of one name are compared in: the masker's own (case, spacing, joiners, address separators). */
const nameKey = (name: string): string => compareForm(name).replace(/\s+/g, ' ').trim();

// A name is held as a whole word of the draft, never as the inside of a longer one: 'Exampur' is not held by
// 'Exampurpur', which is the whole point of the check.
const holdsWord = (target: string, key: string): boolean => key !== '' &&
  new RegExp(`(?<![\\p{L}\\p{M}])${escapeRegExp(key).replace(/ /gu, '\\s+')}(?![\\p{L}\\p{M}])`, 'u').test(target);

const heldName = (drawn: Drawn, name: string): boolean => {
  const key = nameKey(name);
  if (key === '') return true;
  const kept = drawn.nameHeld.get(key);
  if (kept !== undefined) return kept;
  let held = holdsWord(drawn.nameKey, key);
  if (!held) {
    // A draft may carry only the last word of a name it was given in full ('Ramesh Kumar' as 'Kumar'): that is the name
    // still said, so it is no line.
    const words = key.split(' ').filter((word) => word.length >= 4);
    const last = words[words.length - 1] ?? '';
    held = words.length > 1 && words.some((word) => holdsWord(drawn.nameKey, word)) && holdsWord(drawn.nameKey, last);
  }
  drawn.nameHeld.set(key, held);
  return held;
};

// One capitalised word in the middle of a sentence that is plainly a place and not a legal word, a month, a title or
// the ordinary capital the sentence needed. Hindi carries no capital, so a Hindi phrase is never read this way; it is
// read where the notes write it after 'गाँव' or 'ग्राम', and there the English rule below finds it too because the word
// after the place word is read whatever its capital.
const barePlaces = (text: string, personWords: ReadonlySet<string>): { name: string; at: number }[] => {
  const found: { name: string; at: number }[] = [];
  const words = [...text.matchAll(WORD)].map((match) => ({ word: match[0], at: match.index ?? 0 }));
  for (let index = 0; index < words.length; index += 1) {
    const word = words[index]?.word ?? '';
    const at = words[index]?.at ?? 0;
    if (!/^\p{Lu}/u.test(word)) continue;
    const key = compareForm(word);
    if (key.length < 3) continue;
    if (isOrdinalWord(word)) continue;
    const nextWord = words[index + 1]?.word ?? '';
    const nextAt = words[index + 1]?.at ?? 0;
    const nextKey = compareForm(nextWord);
    // 'Old. Delhi', 'Old, Delhi': a place joined only where nothing but a space stands between the two words.
    const gap = text.slice(at + word.length, nextAt);
    // Two words of the list's two-word places ('Uttar Pradesh') are one place, joined only across a space.
    const phrase = /^\p{Lu}/u.test(nextWord) && /^[ \t]+$/u.test(gap) && KNOWN_PUBLIC_PLACE_PHRASES.has(`${key} ${nextKey}`)
      ? `${word} ${nextWord}` : null;
    // A word of the app's own list of places is a real place even where its capital is also a common word's.
    const knownPlace = PUBLIC_PLACES.has(key) || KNOWN_PUBLIC_PLACE_PHRASES.has(key) || phrase !== null;
    if (phrase === null && ((isCommonWord(key) && !knownPlace) || TITLES.has(key) || PLACE_WORDS.has(key) || LABEL_KEYS.has(key))) continue;
    // A word of a person's name the masker's reader found above is that person, never a place.
    if (personWords.has(key)) continue;
    if (phrase !== null) {
      if (personWords.has(nextKey)) { index += 1; continue; }
      // 'Uttar Pradesh High Court' is a court, not a place of the matter.
      if (OFFICIAL_WORDS.has(compareForm(words[index + 2]?.word ?? ''))) { index += 1; continue; }
      found.push({ name: phrase, at });
      index += 1;
      continue;
    }
    // A word that is also an ordinary word is a place only together with the place it belongs to ('New Delhi' is
    // one place); alone ('Old records were produced.') it names none.
    if (ORDINARY_PLACE_WORDS.has(key)) {
      if (!/^[ \t]+$/u.test(gap) || !/^\p{Lu}/u.test(nextWord) || !PUBLIC_PLACES.has(nextKey)) continue;
      // 'New Delhi High Court' is a court, not a place of the matter.
      if (OFFICIAL_WORDS.has(compareForm(words[index + 2]?.word ?? ''))) continue;
      found.push({ name: `${word} ${nextWord}`, at });
      index += 1;
      continue;
    }
    // Two capital letters or more with no lower-case letter in them are a code, not a name: 'UP', 'FIR', 'PIL'.
    if (/^\p{Lu}{2,}$/u.test(word)) continue;
    const next = compareForm(words[index + 1]?.word ?? '');
    // 'Allahabad High Court', 'Uttar Pradesh Government': a court, a law or an office, and no place of the matter.
    if (OFFICIAL_WORDS.has(next)) continue;
    // 'Khasra 123/2', 'FIR No. 45': a word a number answers to is a label, and the number is read below.
    if (LABEL_GAP_WORDS.has(next) || /^[0-9\u0966-\u096F]/.test(words[index + 1]?.word ?? '')) continue;
    const previous = compareForm(words[index - 1]?.word ?? '');
    // 'Shri Vakil' names a person, and a title alone names nobody.
    if (TITLES.has(previous)) continue;
    // 'village Exampur', 'गाँव Exampur': the word after a place word is a place even at the start of a sentence.
    const leadIn = BEFORE_NAME.has(previous) || PLACE_PREPOSITIONS.has(previous);
    // Otherwise a word at the start of a sentence is capitalised by grammar, unless it is a known place: a known
    // place that opens any sentence, or comes after leading whitespace ('Lucknow is where the land lies.'), is one.
    if (!leadIn && startsSentence(text, at) && !knownPlace) continue;
    found.push({ name: word, at });
  }
  return found;
};

// The masker's readers scan a whole text each time they run. The same confirmed fact is read again on every key typed
// in the notes, though its text did not change, so the suggestions for one text are kept; a text is never rewritten,
// so a text string is its own key. Bounded, so a long sitting cannot hold every draft ever typed. The bound follows
// the size of the draft being read: a bound below its number of facts would forget every one before it is met again.
const suggestionCache = new Map<string, { places: string[]; names: string[] }>()
/** Forgets every kept text and its suggestions: on sign-out and when another draft opens, so no fact outlives it. */
export const clearFactDetailCache = (): void => {
  suggestionCache.clear()
}
/** How many texts are kept now; for tests only. */
export const factDetailCacheSize = (): number => suggestionCache.size
const suggestionsOf = (text: string, room: number): { places: string[]; names: string[] } => {
  const cached = suggestionCache.get(text)
  if (cached !== undefined) return cached
  const made = { places: suggestPlaces(text), names: suggestNames(text) }
  if (suggestionCache.size >= room) suggestionCache.clear()
  suggestionCache.set(text, made)
  return made
}

const namesIn = (text: string, heldKeys: ReadonlySet<string>, room: number): Found[] => {
  const suggested = suggestionsOf(text, room)
  const found: Found[] = [];
  const seen = new Set<string>();
  const push = (kind: DetailKind, name: string, at: number): void => {
    // A sum written in words, or a run that carries a money mark, is the sum the amount reader names: never a person
    // or a place ('Rupees Five Lakh only', 'Paid Rs').
    const words = name.split(/\s+/u).filter((one) => one !== '')
      .map((one) => plainForReading(one).toLowerCase().replace(/\.+$/u, ''));
    if (words.some((one) => MONEY_WORDS.has(one)) || statedSums(name).length > 0) return;
    const key = nameKey(name);
    if (key === '' || seen.has(`${kind}|${key}`)) return;
    if (heldKeys.has(key)) return;
    seen.add(`${kind}|${key}`);
    found.push({ kind, detail: collapse(name), at, key: `${kind}|${key}`, from: around(text, at, name.length) });
  };
  // A place the masker's own reader finds: one or more capitalised words before a place or an office word.
  for (const place of suggested.places) {
    const at = text.indexOf(place);
    push('place', place, at < 0 ? 0 : at);
  }
  // A person the masker's own reader finds: a run of capitalised words with the titles taken off the front. The reader
  // joins a run across a full stop ('Basti. Land'), so a word after the first that begins a sentence is no part of a
  // name and the suggestion is dropped: a person's name as a whole sentence begins with its first word, never its
  // second.
  const personWords = new Set<string>();
  for (const name of suggested.names) {
    const at = Math.max(0, text.indexOf(name));
    let cursor = at;
    let broken = false;
    for (const word of name.split(/\s+/u)) {
      const found = text.indexOf(word, cursor);
      if (found < 0) continue;
      if (found !== at && startsSentence(text, found)) broken = true;
      cursor = found + word.length;
    }
    if (broken) continue;
    for (const word of name.split(/\s+/u)) personWords.add(compareForm(word));
    push('person', name, at);
  }
  for (const place of barePlaces(text, personWords)) push('place', place.name, place.at);
  return found;
};

// ---- dates ----------------------------------------------------------------------------------------------------------

const dateKey = (date: ParsedDate): string => `${date.year ?? ''}-${date.month}-${date.day ?? ''}`;

// A date is held when every part the draft states agrees with it: a fact's '15 March 2031' is not held by a draft's
// '15 March', and a fact's 'March 2031' is held by a draft's '15 March 2031'.
const dateHeld = (drawn: readonly ParsedDate[], wanted: ParsedDate): boolean =>
  drawn.some((one) => one.month === wanted.month
    && (wanted.year === null || one.year === wanted.year)
    && (wanted.day === null || one.day === wanted.day));

// ---- numbers with a meaning -----------------------------------------------------------------------------------------

// The words a pleading gives a number its meaning with. The value of such a number is a detail of the matter: a
// khasra, a plot, a FIR, a case, a cheque, an account, a phone, a vehicle.
const MEANING_LABELS: readonly string[] = ['khasra', 'खसरा', 'khatauni', 'खतौनी', 'plot', 'प्लॉट', 'gat number', 'गाटा',
  'survey', 'सर्वे', 'fir', 'एफआईआर', 'एफ आई आर', 'case', 'मुकदमा', 'वाद', 'cheque', 'चेक', 'account', 'खाता', 'phone',
  'फोन', 'मोबाइल', 'vehicle', 'वाहन', 'registration', 'पंजीकरण', 'policy', 'पॉलिसी', 'receipt', 'रसीद', 'bill', 'बिल',
  'complaint', 'शिकायत', 'loan', 'ऋण', 'deed', 'विलेख', 'mutation', 'दाखिल खारिज',
  'writ petition', 'writ', 'wp', 'रिट याचिका', 'रिट', 'याचिका',
  'bail application', 'bail', 'जमानत आवेदन', 'जमानत', 'अर्जी', 'application', 'आवेदन',
  'crime', 'अपराध', 'ifsc', 'आईएफएससी', 'pin code', 'pin', 'पिन कोड', 'पिन', 'letter', 'पत्र',
  'mobile', 'गाड़ी'];

// The text as one spelling for a word of a label or a number: nukta and joiners dropped, Hindi digits as digits.
const normWord = (word: string): string => plainForReading(word).toLowerCase();

// The same labels as the one word the reader may meet in prose ('Khasra', 'Cheque'), so a capitalised label is never
// taken for a place.
const LABEL_KEYS: ReadonlySet<string> = new Set(MEANING_LABELS.map((label) => compareForm(label)));

// The words a pleading puts between a label and its number: 'Khasra No. 123', 'FIR क्रमांक 45', 'cheque number 9',
// 'IFSC Code SBIN0001234'. 'of', 'सन्' and 'वर्ष' are no gap words: 'a letter of 9 March' names no number.
const LABEL_GAP_WORDS: ReadonlySet<string> = new Set(['no', 'nos', 'number', 'num', 'numbered', 'bearing', 'code',
  'संख्या', 'नंबर', 'नं०', 'नम्बर', 'क्रमांक', 'क्र०', 'क्र'].map(normWord));

// Words a number and its year may be told apart by on either side, and words a pleading puts before a number.
const YEAR_SEPARATOR_WORDS: ReadonlySet<string> = new Set([...LABEL_GAP_WORDS, 'of', 'सन्', 'सन', 'वर्ष'].map(normWord));
const YEAR_SEPARATOR_LIST: readonly string[] = [...YEAR_SEPARATOR_WORDS].sort((a, b) => b.length - a.length);
// Words that may stand between a label and its number as plain grammar: 'the cheque number is 445566'.
const LEAD_WORDS: ReadonlySet<string> = new Set([...LABEL_GAP_WORDS, 'is', 'are', 'was', 'were', 'be', 'being']
  .map(normWord));

// A dot inside a run of letters joins an abbreviation: F.I.R. and W.P. read as FIR and WP.
const foldDots = (text: string): string => text.replace(/(?<=\p{L})\.(?=\p{L})/gu, '');
const wordKey = (word: string): string => foldDots(normWord(word));

// Single-letter abbreviations written with dots or with a dot and a space: F.I.R., W.P., F. I. R., IFSC, PIN.
const ACRONYM_LABELS: ReadonlySet<string> = new Set(['wp', 'fir', 'ifsc', 'pin', 'एफआईआर', 'आईएफएससी', 'पिन']
  .map(normWord));

const labelPatternFor = (label: string): string => {
  const words = normWord(label).trim().split(/\s+/u).filter((word) => word !== '');
  return words.map((word) => {
    if (ACRONYM_LABELS.has(word)) {
      return [...word].map((char) => escapeRegExp(char)).join('(?:\\.\\s*)?');
    }
    return escapeRegExp(word);
  }).join('[\\s.-]+');
};

const LABEL_PATTERN = new RegExp([...new Set(MEANING_LABELS.map(normWord))]
  .filter((label) => label !== '')
  .sort((a, b) => b.length - a.length)
  .map(labelPatternFor)
  .join('|'), 'giu');

// A raw run of a value: letters, marks and digits with a dot, slash or dash between its parts, as '123/2',
// 'UP32AB1234', 'F.I.R' and '12-2021'.
const RAW_TOKEN = /[\p{L}\p{M}\p{N}]+(?:[./-][\p{L}\p{M}\p{N}]+)*/gu;
const DIGIT_ANY = /[0-9\u0966-\u096F]/u;
const hasDigit = (raw: string): boolean => /[0-9]/u.test(plainForReading(raw));

// The words a value may meet before any digit and never belongs to it: 'Writ Petition', 'Bail Application', 'FIR',
// 'WP', 'Case' and their Hindi spellings.
const KIND_WORDS: ReadonlySet<string> = new Set(['wp', 'writ', 'petition', 'fir', 'case', 'bail', 'application',
  'crime', 'रिट', 'याचिका', 'मुकदमा', 'वाद', 'एफआईआर', 'आवेदन', 'जमानत', 'अर्जी', 'अपराध'].map(normWord));

// Short ordinary words that may follow a number in a pleading sentence and are never part of a code or a number.
const STOP_WORDS: ReadonlySet<string> = new Set(['dt', 'dtd', 'rs', 're', 'paid', 'pay', 'sent', 'made', 'given',
  'taken', 'due', 'age', 'aged', 'son', 'wife', 'widow', 'year', 'years', 'month', 'months', 'since', 'till',
  'upto', 'only', 'vide', 'time', 'near', 'opp', 'site', 'plot', 'room', 'shop', 'flat', 'gate', 'floor']
  .map(normWord));

// A run of two to six capital letters that is not an ordinary word is a code ('UP', 'AB', 'SBIN', 'HDFC').
const isAcronym = (raw: string): boolean => {
  const letters = raw.replace(/[./-]+/gu, '');
  if (!/^\p{Lu}{2,6}$/u.test(letters)) return false;
  return !isCommonWord(wordKey(letters));
};

// A short word beside digits with no capital is an identifier part too: 'up 32 ab 1234'.
const isShortChunk = (raw: string, key: string): boolean => {
  if (!/^[\p{L}\p{M}]{2,4}$/u.test(raw)) return false;
  return !isCommonWord(key) && !STOP_WORDS.has(key);
};

interface RawToken { raw: string; start: number; end: number }

const rawTokens = (plain: string): RawToken[] =>
  [...plain.matchAll(RAW_TOKEN)].map((match) => ({
    raw: match[0], start: match.index ?? 0, end: (match.index ?? 0) + match[0].length }));

const tokenIndexAt = (tokens: readonly RawToken[], from: number): number => {
  let low = 0;
  let high = tokens.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if ((tokens[mid]?.start ?? 0) < from) low = mid + 1;
    else high = mid;
  }
  return low;
};

// The whole value after a label: an uppercase or short-letter prefix ('UP 32 AB 1234', 'SBIN 0001 2345'),
// a kind word ('Writ Petition No. 123 of 2026') or a number with year separators. It ends at the first word that
// cannot belong to a value.
const readValue = (plain: string, tokens: readonly RawToken[], from: number): { text: string; start: number; end: number } | null => {
  let i = tokenIndexAt(tokens, from);
  let skipped = 0;
  while (i < tokens.length && skipped < 4) {
    const token = tokens[i]!;
    if (token.start - from > 30) return null;
    const key = wordKey(token.raw);
    if (LEAD_WORDS.has(key)) {
      i += 1;
      skipped += 1;
      continue;
    }
    break;
  }
  if (i >= tokens.length) return null;
  const first = tokens[i]!;
  if (first.start - from > 30) return null;
  const firstKey = wordKey(first.raw);
  const starts = hasDigit(first.raw) || KIND_WORDS.has(firstKey) || isAcronym(first.raw)
    || isShortChunk(first.raw, firstKey);
  if (!starts) return null;
  const start = first.start;
  let end = first.end;
  let digitSeen = hasDigit(first.raw);
  let previousEnd = first.end;
  let count = 1;
  i += 1;
  while (i < tokens.length && count < 12) {
    const token = tokens[i]!;
    if (token.start - previousEnd > 8) break;
    if (token.end - start > 60) break;
    const raw = token.raw;
    const key = wordKey(raw);
    if (hasDigit(raw)) {
      end = token.end;
      digitSeen = true;
      previousEnd = token.end;
      count += 1;
      i += 1;
      continue;
    }
    if (KIND_WORDS.has(key) && !digitSeen) {
      end = token.end;
      previousEnd = token.end;
      count += 1;
      i += 1;
      continue;
    }
    if (YEAR_SEPARATOR_WORDS.has(key)) {
      const next = tokens[i + 1];
      if (next !== undefined && hasDigit(next.raw) && next.start - token.end <= 8) {
        if (digitSeen) end = token.end;
        previousEnd = token.end;
        count += 1;
        i += 1;
        continue;
      }
      break;
    }
    if (isAcronym(raw)) {
      end = token.end;
      previousEnd = token.end;
      count += 1;
      i += 1;
      continue;
    }
    if (isShortChunk(raw, key)) {
      const next = tokens[i + 1];
      if (next !== undefined && hasDigit(next.raw) && next.start - token.end <= 8) {
        end = token.end;
        previousEnd = token.end;
        count += 1;
        i += 1;
        continue;
      }
    }
    break;
  }
  if (!digitSeen) return null;
  return { text: plain.slice(start, end), start, end };
};

interface StatedNumber { label: string; value: string; at: number }

const numbersIn = (text: string, given?: PlainText): StatedNumber[] => {
  const map = given ?? plainTextOf(text);
  const plain = map.plain;
  const tokens = rawTokens(plain);
  const found: StatedNumber[] = [];
  for (const match of plain.matchAll(LABEL_PATTERN)) {
    const at = match.index ?? 0;
    const labelPlain = match[0];
    // The label must stand as a word: 'case' is no label inside 'showcase'.
    const before = plain.slice(Math.max(0, at - 1), at);
    const after = plain.slice(at + labelPlain.length, at + labelPlain.length + 1);
    if (before !== '' && /[\p{L}\p{M}\p{N}]/u.test(before)) continue;
    if (after !== '' && /[\p{L}\p{M}\p{N}]/u.test(after)) continue;
    const read = readValue(plain, tokens, at + labelPlain.length);
    if (read === null || !DIGIT_ANY.test(read.text)) continue;
    const dotted = plain.slice(at + labelPlain.length, at + labelPlain.length + 1) === '.'
      && ACRONYM_LABELS.has(wordKey(labelPlain));
    const label = collapse(originalSlice(text, map, at, at + labelPlain.length));
    const value = collapse(originalSlice(text, map, read.start, read.end));
    found.push({ label: dotted ? `${label}.` : label, value, at: map.starts[at] ?? 0 });
  }
  return found;
};

// The value in the one form both sides are compared in: letters, digits and their order, without spaces, dots,
// hyphens and slashes, Hindi digits as digits, the kind words of a case or a writ left out, and the words that
// separate a number from its year left out. 'WP-123/2026', 'WP 123 of 2026' and 'Writ Petition 123 of 2026' all
// read as '1232026'; 'UP 32 AB 1234' reads as 'up32ab1234' and 'SBIN 0001 2345' as 'sbin00012345'.
const VALUE_SPLIT = /[\p{L}\p{M}]+|[0-9]+/gu;
interface CanonicalNumber { text: string; hasLetter: boolean }

const canonicalNumber = (value: string): CanonicalNumber => {
  const plain = foldDots(plainForReading(value).toLowerCase());
  const tokens = plain.match(VALUE_SPLIT) ?? [];
  const kept = tokens.filter((token) => !KIND_WORDS.has(token) && !YEAR_SEPARATOR_WORDS.has(token));
  return { text: kept.join(''), hasLetter: kept.some((token) => /[\p{L}\p{M}]/u.test(token)) };
};

// Punctuation and space that may stand between the parts of a value on the page.
const VALUE_SPACE = '[\\s.,:;/\\\\|#()_\\-–—]*';
const SEPARATOR_PATTERN = YEAR_SEPARATOR_LIST.map(escapeRegExp).join('|');

const valuePattern = (canonical: CanonicalNumber): RegExp => {
  const chars = [...canonical.text];
  let body = '';
  for (let index = 0; index < chars.length; index += 1) {
    const char = chars[index]!;
    if (index === 0) {
      body += escapeRegExp(char);
      continue;
    }
    const prev = chars[index - 1]!;
    const bothDigits = /[0-9]/.test(prev) && /[0-9]/.test(char);
    body += bothDigits
      ? `${VALUE_SPACE}(?:(?:${SEPARATOR_PATTERN})${VALUE_SPACE})?`
      : VALUE_SPACE;
    body += escapeRegExp(char);
  }
  return new RegExp(body, 'giu');
};

// The punctuation that may join the parts of one identifier: a number that stands inside a longer one across
// '123/2', '123-4', '123.4' or '1,123' is a part of that identifier, not the whole of it. A full stop, a comma, a
// bracket or a dash that only ends the words is no continuation, so '123.' and '123, the sale' still hold 123.
// A dot or a comma joins digits only; a slash, a backslash, a hash, an underscore or a hyphen joins any part of the
// identifier; a bracket or a long dash only ends the words.
const DIGIT_JOIN = /[.,:]/u;
const WORD_JOIN = /[/\\|#_-]/u;
const ALPHANUMERIC = /[\p{L}\p{M}\p{N}]/u;
const DIGIT_CHAR = /[0-9]/u;
const LETTER = /[\p{L}\p{M}]/u;

// The word before a separator, with abbreviation dots folded: 'No.' reads as 'no', 'F.I.R.' as 'fir'.
const wordBeforeSeparator = (text: string, end: number): string => {
  let at = end;
  while (at > 0 && /[\p{L}\p{M}.]/u.test(text[at - 1] ?? '')) at -= 1;
  return wordKey(text.slice(at, end));
};

// A label or kind word the canonical form leaves out may stand before the number joined to it by a full stop or a
// dash: 'No.123', 'WP-123/2026'. Any other word joined straight to the number is a longer identifier.
const PREFIX_WORDS: ReadonlySet<string> = new Set([...KIND_WORDS, ...LABEL_GAP_WORDS]);

const wholeIdentifier = (target: string, start: number, end: number): boolean => {
  const before = target[start - 1] ?? '';
  if (before !== '' && ALPHANUMERIC.test(before)) return false;
  const previous = target[start - 2] ?? '';
  if (before !== '' && DIGIT_JOIN.test(before)) {
    if (previous !== '' && DIGIT_CHAR.test(previous)) return false;
    if (before === '.' && LETTER.test(previous) && !PREFIX_WORDS.has(wordBeforeSeparator(target, start - 1))) {
      return false;
    }
  } else if (before !== '' && WORD_JOIN.test(before)) {
    if (previous === '') return false;
    if (LETTER.test(previous)) {
      if (!PREFIX_WORDS.has(wordBeforeSeparator(target, start - 1))) return false;
    } else if (ALPHANUMERIC.test(previous)) {
      return false;
    }
  }
  const after = target[end] ?? '';
  if (after !== '' && ALPHANUMERIC.test(after)) return false;
  if (/^\s*[/\\]\s*[0-9]/u.test(target.slice(end))) return false;
  if (/[0-9]\s*[/\\]\s*$/u.test(target.slice(0, start))) return false;
  if (/^\s*[-–—]\s*[0-9]/u.test(target.slice(end))) return false;
  if (/[0-9]\s*[-–—]\s*$/u.test(target.slice(0, start))) return false;
  const next = target[end + 1] ?? '';
  if (after !== '' && DIGIT_JOIN.test(after)) {
    if (next !== '' && DIGIT_CHAR.test(next)) return false;
  } else if (after !== '' && WORD_JOIN.test(after)) {
    if (next !== '' && ALPHANUMERIC.test(next)) return false;
  }
  return true;
};

const numberHeld = (targetPlain: string, value: string): boolean => {
  const canonical = canonicalNumber(value);
  if (canonical.text === '') return true;
  for (const match of targetPlain.matchAll(valuePattern(canonical))) {
    const start = match.index ?? 0;
    if (wholeIdentifier(targetPlain, start, start + match[0].length)) return true;
  }
  return false;
};

const numberKey = (value: string): string => canonicalNumber(value).text;

// ---- the check ------------------------------------------------------------------------------------------------------

interface Source { id: string | null; text: string }

const sourceOf = (id: string | null, text: string): Source => ({ id, text });
// The fingerprint of a fact, made only when a detail of it is reported or a dismissal has to be read against it.
const fingerprintOf = (text: string): string => sha256Hex(collapse(text)).slice(0, 16);

// The details of one text that the draft does not hold, in the order the text states them.
const gapsOf = (source: Source, drawn: Drawn): Found[] => {
  const found: Found[] = [];
  const seen = new Set<string>();
  const push = (kind: DetailKind, detail: string, key: string, at: number): void => {
    if (seen.has(key)) return;
    seen.add(key);
    found.push({ kind, detail, at, key, from: source.id === null ? '' : around(source.text, at, detail.length) });
  };

  const map = plainTextOf(source.text);
  for (const stated of statedDates(source.text)) {
    if (stated.date === null) continue;
    if (dateHeld(drawn.dates, stated.date)) continue;
    const written = writtenInOriginal(source.text, map, stated.written);
    push('date', written.detail, `date|${dateKey(stated.date)}`, written.at);
  }

  for (const sum of statedSums(source.text)) {
    if (drawn.sums.has(sum.value)) continue;
    const written = writtenInOriginal(source.text, map, sum.written);
    push('amount', written.detail, `amount|${String(sum.value)}`, written.at);
  }

  for (const number of numbersIn(source.text, map)) {
    const key = numberKey(number.value);
    if (!drawn.numberChecks.has(key)) drawn.numberChecks.set(key, numberHeld(drawn.plain, number.value));
    if (drawn.numberChecks.get(key) === true) continue;
    push('number', `${number.label} ${number.value}`.trim(), `number|${key}`, number.at);
  }

  for (const name of namesIn(source.text, drawn.heldKeys, drawn.room)) {
    if (heldName(drawn, name.detail)) continue;
    push(name.kind, name.detail, name.key, name.at);
  }

  return found;
};

interface Drawn {
  dates: ParsedDate[];
  sums: Set<number>;
  plain: string;
  nameKey: string;
  nameHeld: Map<string, boolean>;
  heldKeys: ReadonlySet<string>;
  numberChecks: Map<string, boolean>;
  /** How many read texts may be kept. */
  room: number;
}

const drawnFrom = (input: DetailCheckInput): Omit<Drawn, 'room'> => {
  const parts = [input.draft ?? '', ...(input.listOfDates ?? [])].filter((part) => typeof part === 'string');
  const sums = new Set<number>();
  const dates: ParsedDate[] = [];
  for (const part of parts) {
    for (const value of figureValues(part)) sums.add(value);
    for (const stated of statedDates(part)) if (stated.date !== null) dates.push(stated.date);
  }
  return {
    dates,
    sums,
    plain: plainForReading(parts.join(' ')),
    nameKey: parts.map((part) => nameKey(part)).join(' '),
    nameHeld: new Map<string, boolean>(),
    heldKeys: new Set((input.heldNames ?? []).map((name) => nameKey(name))),
    numberChecks: new Map<string, boolean>(),
  };
};

/**
 * The details the approved facts and the notes hold that the drafted Facts section (and the list of dates, where the
 * document has one) do not say. Pure, on the device, and silent when there is no draft to compare against. A detail the
 * advocate left out already is not shown again until the fact it came from changes by one letter.
 */
export const detailGaps = (input: DetailCheckInput): DetailGap[] => {
  const draft = collapse(input.draft ?? '');
  if (draft === '') return [];
  let hidden = new Set<string>();
  if ((input.leftOut ?? []).length > 0) {
    hidden = new Set((input.leftOut ?? []).map((entry) => `${entry.key}@${entry.fingerprint}`));
  }
  const read = drawnFrom(input);
  const sources: Source[] = [];
  // A proposed fact is read after every confirmed one: its detail is shown with the way to the fact to confirm it,
  // never sent to a draft on its own.
  const ordered = [...input.facts.filter((fact) => fact.status === 'confirmed'),
    ...input.facts.filter((fact) => fact.status !== 'confirmed')];
  for (const fact of ordered) {
    if (typeof fact.text !== 'string' || fact.text.trim() === '') continue;
    sources.push(sourceOf(fact.id, fact.text));
  }
  const notes = typeof input.notes === 'string' ? input.notes.trim() : '';
  if (notes !== '') sources.push(sourceOf(null, notes));

  // Twice the texts read, so that the letters typed into one of them have room before all are read again.
  const drawn: Drawn = { ...read, room: Math.max(64, sources.length * 2) };

  const gaps: DetailGap[] = [];
  const taken = new Set<string>();
  for (const source of sources) {
    let fingerprint: string | null = null;
    const prints = (): string => (fingerprint ??= fingerprintOf(source.text));
    for (const found of gapsOf(source, drawn)) {
      // The same detail from two sources is one line, and the first source is the one it is said to come from: the
      // facts are read before the notes, so a detail a confirmed fact holds is quoted from that fact.
      if (taken.has(found.key)) continue;
      if (hidden.size > 0 && hidden.has(`${found.key}@${prints()}`)) continue;
      taken.add(found.key);
      gaps.push({ key: found.key, kind: found.kind, detail: found.detail, from: found.from,
        factId: source.id, fingerprint: prints() });
    }
  }
  const rank = (kind: DetailKind): number => DETAIL_KIND_ORDER.indexOf(kind);
  return gaps.sort((a, b) => rank(a.kind) - rank(b.kind));
};

/** The entry a dismissal writes: the detail, and the fact as it stood, so a changed fact asks again. */
export const leftOutEntry = (gap: DetailGap): DetailLeftOut => ({ key: gap.key, fingerprint: gap.fingerprint });

/** True while the entry still hides the gap: the fact has not changed since the advocate chose to leave it out. */
export const holdsLeftOut = (leftOut: readonly DetailLeftOut[], gap: DetailGap): boolean =>
  leftOut.some((entry) => entry.key === gap.key && entry.fingerprint === gap.fingerprint);
