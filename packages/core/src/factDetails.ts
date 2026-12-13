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
// Values are compared, never spellings: a date by the parts it states, a sum by its value in paise, a number by its
// digits in either script and past any separator, a name in the form masking.ts compares two spellings of one name in.
// The same reading serves the fact and the draft, so 'March 15, 2031' holds '15 March 2031' and 'Rs 1,20,000' holds
// 'रुपये एक लाख बीस हजार'. Nothing here changes a word of the draft and nothing here blocks the download.
import { figureValues, plainForReading, statedDates, statedSums } from './grounding';
import type { ParsedDate } from './grounding';
import { compareForm, isCommonWord, suggestNames } from './masking';
import { suggestPlaces } from './hiddenWords';
import { sha256Hex } from './hash';
import type { Fact } from './matter';

/** What a detail is, as the panel groups it. The value is never translated; the words of the screen are. */
export type DetailKind = 'date' | 'amount' | 'number' | 'place' | 'person';

/** The order the panel draws the kinds in: the hard facts first, the names after them. */
export const DETAIL_KIND_ORDER: readonly DetailKind[] = ['date', 'amount', 'number', 'place', 'person'];

/** A fact of the matter, as the check reads it: the approved ones are compared, the proposed ones are never sent. */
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
  /** The facts of the matter. Only a confirmed fact is compared: an unconfirmed one is never sent to a draft. */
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

// ---- what a word may be ---------------------------------------------------------------------------------------------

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

const heldName = (targetKey: string, name: string): boolean => {
  const key = nameKey(name);
  if (key === '') return true;
  if (holdsWord(targetKey, key)) return true;
  // A draft may carry only the last word of a name it was given in full ('Ramesh Kumar' as 'Kumar'): that is the name
  // still said, so it is no line.
  const words = key.split(' ').filter((word) => word.length >= 4);
  const last = words[words.length - 1] ?? '';
  return words.length > 1 && words.some((word) => holdsWord(targetKey, word)) && holdsWord(targetKey, last);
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
    if (isCommonWord(key) || TITLES.has(key) || PLACE_WORDS.has(key) || LABEL_KEYS.has(key)) continue;
    // A word of a person's name the masker's reader found above is that person, never a place.
    if (personWords.has(key)) continue;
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
    const leadIn = BEFORE_NAME.has(previous);
    // Otherwise a word at the start of a sentence is capitalised by grammar, and this reader says nothing about it.
    if (!leadIn && startsSentence(text, at)) continue;
    found.push({ name: word, at });
  }
  return found;
};

const namesIn = (text: string, held: readonly string[]): Found[] => {
  const found: Found[] = [];
  const seen = new Set<string>();
  const push = (kind: DetailKind, name: string, at: number): void => {
    const key = nameKey(name);
    if (key === '' || seen.has(`${kind}|${key}`)) return;
    if (held.some((other) => nameKey(other) === key)) return;
    seen.add(`${kind}|${key}`);
    found.push({ kind, detail: collapse(name), at, key: `${kind}|${key}`, from: around(text, at, name.length) });
  };
  // A place the masker's own reader finds: one or more capitalised words before a place or an office word.
  for (const place of suggestPlaces(text)) {
    const at = text.indexOf(place);
    push('place', place, at < 0 ? 0 : at);
  }
  // A person the masker's own reader finds: a run of capitalised words with the titles taken off the front. The reader
  // joins a run across a full stop ('Basti. Land'), so a word after the first that begins a sentence is no part of a
  // name and the suggestion is dropped: a person's name as a whole sentence begins with its first word, never its
  // second.
  const personWords = new Set<string>();
  for (const name of suggestNames(text)) {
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

// The words a pleading gives a number its meaning with, longest first so 'एफआईआर' is read before 'एफ'. The value of
// such a number is a detail of the matter: a khasra, a plot, a FIR, a case, a cheque, an account, a phone, a vehicle.
const MEANING_LABELS: readonly string[] = ['khasra', 'खसरा', 'khatauni', 'खतौनी', 'plot', 'प्लॉट', 'gat number', 'गाटा',
  'survey', 'सर्वे', 'fir', 'एफआईआर', 'एफ आई आर', 'case', 'मुकदमा', 'वाद', 'cheque', 'चेक', 'account', 'खाता', 'phone',
  'फोन', 'मोबाइल', 'vehicle', 'वाहन', 'registration', 'पंजीकरण', 'policy', 'पॉलिसी', 'receipt', 'रसीद', 'bill', 'बिल',
  'complaint', 'शिकायत', 'loan', 'ऋण', 'deed', 'विलेख', 'mutation', 'दाखिल खारिज'];

// The same labels as the one word the reader may meet in prose ('Khasra', 'Cheque'), and the words a pleading puts
// between a label and its number, so a capitalised label is never taken for a place.
const LABEL_KEYS: ReadonlySet<string> = new Set(MEANING_LABELS.map((label) => compareForm(label)));
const LABEL_GAP_WORDS: ReadonlySet<string> = new Set(['no', 'nos', 'number', 'num', '\u0938\u0902\u0916\u094d\u092f\u093e',
  '\u0928\u0902\u092c\u0930', '\u0928\u0902\u0966', '\u0915\u094d\u0930\u092e\u093e\u0902\u0915']);

const LABEL_PATTERN = new RegExp(`${MEANING_LABELS.slice().sort((a, b) => b.length - a.length).map(escapeRegExp)
  .join('|')}`, 'giu');
// A value: letters, marks and digits with a slash or a dash between its parts, as '123/2', 'UP32AB1234' and '12-2021'.
const VALUE_RUN = '[\\p{L}\\p{M}\\p{N}]+(?:[/-][\\p{L}\\p{M}\\p{N}]+)*';
// The words a pleading puts between a label and its number: 'Khasra No. 123', 'FIR क्रमांक 45', 'cheque number 9'.
const LABEL_GAP = new RegExp(`^[\\s.:,#-]*(?:(?:no|nos|number|num|संख्या|नंबर|नं०|क्रमांक|क्र०)[\\s.:,#-]*)?(${VALUE_RUN})`, 'iu');
const DIGIT_ANY = /[0-9\u0966-\u096F]/u;

interface StatedNumber { label: string; value: string; at: number }

const numbersIn = (text: string): StatedNumber[] => {
  const plain = plainForReading(text);
  const found: StatedNumber[] = [];
  for (const match of plain.matchAll(LABEL_PATTERN)) {
    const at = match.index ?? 0;
    const label = match[0];
    // The label must stand as a word: 'case' is no label inside 'showcase'.
    const before = plain.slice(Math.max(0, at - 1), at);
    const after = plain.slice(at + label.length, at + label.length + 1);
    if (before !== '' && /[\p{L}\p{M}\p{N}]/u.test(before)) continue;
    if (after !== '' && /[\p{L}\p{M}\p{N}]/u.test(after)) continue;
    const rest = plain.slice(at + label.length, at + label.length + 40);
    const read = LABEL_GAP.exec(rest);
    if (read === null) continue;
    const value = read[1] ?? '';
    if (!DIGIT_ANY.test(value)) continue;
    found.push({ label, value, at });
  }
  return found;
};

// The digits of a number, in either script and past every separator, with the gaps the draft may write between them:
// '123/2' is held by '123/2' and by 'Khasra 123, plot 2', and '12/2021' by '12 of 2021'.
const digitGroups = (value: string): string[] =>
  plainForReading(value).split(/[^0-9]+/u).filter((group) => group !== '');

const numberHeld = (targetPlain: string, value: string): boolean => {
  const groups = digitGroups(value);
  if (groups.length === 0) return true;
  const pattern = groups.map(escapeRegExp).join('\\D{0,6}');
  return new RegExp(`(?<![0-9])${pattern}(?![0-9])`, 'u').test(targetPlain);
};

// ---- the check ------------------------------------------------------------------------------------------------------

interface Source { id: string | null; text: string; fingerprint: string }

const sourceOf = (id: string | null, text: string): Source =>
  ({ id, text, fingerprint: sha256Hex(collapse(text)).slice(0, 16) });

// The details of one text that the draft does not hold, in the order the text states them.
const gapsOf = (source: Source, drawn: Drawn): Found[] => {
  const found: Found[] = [];
  const seen = new Set<string>();
  const push = (kind: DetailKind, detail: string, key: string, at: number): void => {
    if (seen.has(key)) return;
    seen.add(key);
    found.push({ kind, detail, at, key, from: source.id === null ? '' : around(source.text, at, detail.length) });
  };

  for (const stated of statedDates(source.text)) {
    if (stated.date === null) continue;
    if (dateHeld(drawn.dates, stated.date)) continue;
    const at = source.text.indexOf(stated.written);
    push('date', stated.written, `date|${dateKey(stated.date)}`, at < 0 ? 0 : at);
  }

  for (const sum of statedSums(source.text)) {
    if (drawn.sums.has(sum.value)) continue;
    push('amount', sum.written, `amount|${String(sum.value)}`, source.text.indexOf(sum.written));
  }

  for (const number of numbersIn(source.text)) {
    if (numberHeld(drawn.plain, number.value)) continue;
    const groups = digitGroups(number.value).join('/');
    push('number', `${number.label} ${number.value}`.trim(), `number|${groups}`, number.at);
  }

  for (const name of namesIn(source.text, drawn.heldNames)) {
    if (heldName(drawn.nameKey, name.detail)) continue;
    push(name.kind, name.detail, name.key, name.at);
  }

  return found;
};

interface Drawn {
  dates: ParsedDate[];
  sums: Set<number>;
  plain: string;
  nameKey: string;
  heldNames: readonly string[];
}

const drawnFrom = (input: DetailCheckInput): Drawn => {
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
    heldNames: input.heldNames ?? [],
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
  const drawn = drawnFrom(input);
  const sources: Source[] = [];
  for (const fact of input.facts) {
    // An unconfirmed fact is never sent to a draft (toPromptMatter), so a detail of it can be no line here.
    if (fact.status !== 'confirmed' || typeof fact.text !== 'string' || fact.text.trim() === '') continue;
    sources.push(sourceOf(fact.id, fact.text));
  }
  const notes = typeof input.notes === 'string' ? input.notes.trim() : '';
  if (notes !== '') sources.push(sourceOf(null, notes));

  const gaps: DetailGap[] = [];
  const taken = new Set<string>();
  for (const source of sources) {
    for (const found of gapsOf(source, drawn)) {
      // The same detail from two sources is one line, and the first source is the one it is said to come from: the
      // facts are read before the notes, so a detail a confirmed fact holds is quoted from that fact.
      if (taken.has(found.key)) continue;
      if (hidden.has(`${found.key}@${source.fingerprint}`)) continue;
      taken.add(found.key);
      gaps.push({ key: found.key, kind: found.kind, detail: found.detail, from: found.from,
        factId: source.id, fingerprint: source.fingerprint });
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
