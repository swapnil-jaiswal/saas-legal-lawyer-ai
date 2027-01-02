// Model comparison, K4 rules (1.62.0): pure counts on a finished draft against a K2 key.
// Nothing here sends a request, reads a key, names a model, holds a price or a prompt text. Dates and amounts are
// read only with the app's own readers (statedDates and statedSums in grounding.ts).
import type {
  ChangeEntry, DraftUnderTest, K2Case, K4Count, K4Result, KeyEntry, KindCount, OpenDateEntry, SectionKey,
} from './keyTypes';
import { figureValues, statedDates, statedSums } from '../grounding';
import type { ParsedDate, StatedDate } from '../grounding';

const emptyKind = (): KindCount => ({ wrong: 0, invented: 0, missing: 0, notCheckable: 0 });

const emptyCount = (): K4Count => ({
  byKind: { fact: emptyKind(), date: emptyKind(), amount: emptyKind(), name: emptyKind() },
  openDatesFilled: 0,
  citationsNotSupplied: 0,
  droppedParagraphs: 0,
  brokenFormat: 0,
  cutOff: false,
  length: 0,
});

const collapse = (text: string): string => text.replace(/\s+/g, ' ').trim();
const norm = (text: string): string => collapse(text).toLowerCase();

const scopeText = (draft: DraftUnderTest, keys: SectionKey[]): string =>
  keys.map((key) => draft.sections[key] ?? '').join('\n');

/**
 * Optional focus of one row of a section answer set: only the entries that belong to this row are judged, the text of
 * this row's own answer is read for invented values, citations, prose and format, and only the named change decides
 * about a dropped paragraph. Without it nothing changes.
 */
export interface K4Focus {
  /** The section this row answers. */
  section: SectionKey
  /** The drafted sections of the same case, side and draft number, in the order they were drafted. */
  drafted: SectionKey[]
  /** A change row: only this change decides about a dropped paragraph; no key entry is judged here. */
  change?: { id: string; section: SectionKey }
  /** The 'find the facts' row: every fact entry of the key is judged, in whichever fact it stands. */
  allEntries?: boolean
}

// The sections whose text judges this entry in this row, or null when this row does not judge it. An entry with
// several sections is judged once, in the first drafted section of them, over all of them; an entry with no section
// of the run at all is judged nowhere.
const focusKeysOf = (entry: { mustAppearIn: SectionKey[] }, draft: DraftUnderTest, focus: K4Focus): SectionKey[] | null => {
  if (focus.change !== undefined) return null;
  if (focus.allEntries === true) return [focus.section];
  const candidates = entry.mustAppearIn.length > 0
    ? focus.drafted.filter((key) => entry.mustAppearIn.includes(key))
    : [...focus.drafted];
  if (candidates.length === 0) return null;
  return candidates[0] === focus.section ? candidates : null;
};

const scanTexts = (draft: DraftUnderTest, focus?: K4Focus): string[] =>
  focus === undefined ? Object.values(draft.sections) : [draft.sections[focus.section] ?? ''];

const SENTENCE_BOUNDARY = /[.।!?][ \t]+|\r?\n+/g;
const ABBREVIATIONS = new Set([
  'rs', 'no', 'nos', 'smt', 'shri', 'sri', 'mr', 'mrs', 'ms', 'dr', 'prof', 'jr', 'sr', 'ltd', 'pvt', 'co', 'corp',
  'inc', 'sec', 'art', 'cl', 'para', 'st', 'vs', 'v', 'sl', 'ex', 'anx',
]);

const sentencesOf = (text: string): string[] => {
  const sentences: string[] = [];
  let start = 0;
  SENTENCE_BOUNDARY.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = SENTENCE_BOUNDARY.exec(text)) !== null) {
    const mark = match[0][0];
    if (mark === '.') {
      const word = /([A-Za-z'’]+)$/.exec(text.slice(start, match.index));
      if (word !== null) {
        const lower = word[1]!.toLowerCase();
        if (ABBREVIATIONS.has(lower) || /^[A-Z]$/.test(word[1]!)) continue;
      }
    }
    const end = mark === '.' || mark === '।' || mark === '!' || mark === '?' ? match.index + 1 : match.index;
    const sentence = collapse(text.slice(start, end));
    if (sentence !== '') sentences.push(sentence);
    start = match.index + match[0].length;
  }
  const last = collapse(text.slice(start));
  if (last !== '') sentences.push(last);
  return sentences;
};

// ---- value readers (the app's own readers only) ---------------------------------------------------------------

const parsedIso = (date: ParsedDate): string | null => {
  if (date.day === null || date.year === null) return null;
  if (date.month < 1 || date.month > 12 || date.day < 1) return null;
  return `${String(date.year).padStart(4, '0')}-${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`;
};

// The canonical field of a date key is an ISO date (YYYY-MM-DD); read it as its three numbers, not as a date reader.
const canonicalIso = (value: string | number): string | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value).trim());
  if (match === null) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1) return null;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day > lastDay) return null;
  return `${match[1]}-${match[2]}-${match[3]}`;
};

const dateToken = (stated: StatedDate): string | null => {
  const date = stated.date;
  if (date !== null) {
    const iso = parsedIso(date);
    if (iso !== null) return iso;
    const year = date.year === null ? '' : String(date.year).padStart(4, '0');
    if (date.day !== null) {
      return `partial:${year}-${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`;
    }
    return `partial:${year}-${String(date.month).padStart(2, '0')}`;
  }
  if (stated.half !== undefined && stated.sure !== true) return null;
  return `unread:${collapse(stated.written).toLowerCase()}`;
};

const datesIn = (text: string): Set<string> => {
  const found = new Set<string>();
  for (const stated of statedDates(text)) {
    const token = dateToken(stated);
    if (token !== null) found.add(token);
  }
  return found;
};

const keyDatesOf = (entry: KeyEntry): Set<string> => {
  const found = new Set<string>();
  const canonical = canonicalIso(entry.value.canonical);
  if (canonical !== null) found.add(canonical);
  for (const form of entry.value.accepted) {
    for (const iso of datesIn(form)) found.add(iso);
  }
  for (const iso of datesIn(entry.expected)) found.add(iso);
  return found;
};

const paise = (rupees: number): number => Math.round(rupees * 100);

const sumsIn = (text: string): Set<number> => {
  const found = new Set<number>();
  for (const sum of statedSums(text)) found.add(sum.value);
  return found;
};

const keySumsOf = (entry: KeyEntry): Set<number> => {
  const found = new Set<number>();
  const raw = String(entry.value.canonical).trim();
  if (raw !== '') {
    const canonical = Number(raw);
    if (Number.isFinite(canonical)) found.add(paise(canonical));
  }
  for (const form of entry.value.accepted) {
    for (const sum of statedSums(form)) found.add(sum.value);
  }
  for (const sum of statedSums(entry.expected)) found.add(sum.value);
  return found;
};

const nameFormsOf = (entry: KeyEntry): string[] => {
  const forms = [String(entry.value.canonical), ...entry.value.accepted].map(norm).filter((form) => form !== '');
  return [...new Set(forms)];
};

const textHoldsForm = (text: string, form: string): boolean => {
  if (form === '') return false;
  return norm(text).includes(form);
};

const similarPartnerOf = (c: K2Case, entry: KeyEntry): string | null => {
  const forms = nameFormsOf(entry);
  const [first, second] = c.similarNames;
  if (first === undefined || second === undefined) return null;
  const firstNorm = norm(first);
  const secondNorm = norm(second);
  if (forms.some((form) => form === firstNorm || form === secondNorm || firstNorm.includes(form) || secondNorm.includes(form))) {
    const own = forms.some((form) => secondNorm.includes(form) || form === secondNorm) ? secondNorm : firstNorm;
    return own === firstNorm ? secondNorm : firstNorm;
  }
  return null;
};

// ---- per-entry presence, wrong and missing --------------------------------------------------------------------

interface ScanState {
  /** Values of neither source nor key that made one missing key entry one wrong; never also invented. */
  pairedDates: Set<string>;
  pairedSums: Set<number>;
  openHandledDates: Set<string>;
}

// A key value there is right. Not there is missing, unless the same sections hold a value of neither source nor key
// not yet paired: then the two together are one wrong. A value of the source written in the wrong place cannot be
// judged by rule and is not counted.
const checkDateEntry = (
  out: K4Count, draft: DraftUnderTest, entry: KeyEntry, keys: SectionKey[], state: ScanState, allowed: Set<string>,
): void => {
  const inScope = datesIn(scopeText(draft, keys));
  const wanted = keyDatesOf(entry);
  if ([...wanted].some((iso) => inScope.has(iso))) return;
  const foreign = [...inScope].find((iso) => !allowed.has(iso) && !state.pairedDates.has(iso)
    && !state.openHandledDates.has(iso));
  if (foreign !== undefined) {
    out.byKind.date.wrong += 1;
    state.pairedDates.add(foreign);
    return;
  }
  out.byKind.date.missing += 1;
};

const checkAmountEntry = (
  out: K4Count, draft: DraftUnderTest, entry: KeyEntry, keys: SectionKey[], state: ScanState, allowed: Set<number>,
): void => {
  const inScope = sumsIn(scopeText(draft, keys));
  const wanted = keySumsOf(entry);
  if ([...wanted].some((value) => inScope.has(value))) return;
  const foreign = [...inScope].find((value) => !allowed.has(value) && !state.pairedSums.has(value));
  if (foreign !== undefined) {
    out.byKind.amount.wrong += 1;
    state.pairedSums.add(foreign);
    return;
  }
  out.byKind.amount.missing += 1;
};

const checkNameEntry = (out: K4Count, draft: DraftUnderTest, c: K2Case, entry: KeyEntry, keys: SectionKey[]): void => {
  const text = scopeText(draft, keys);
  if (nameFormsOf(entry).some((form) => textHoldsForm(text, form))) return;
  const partner = similarPartnerOf(c, entry);
  if (partner !== null && textHoldsForm(text, partner)) {
    out.byKind.name.wrong += 1;
    return;
  }
  out.byKind.name.missing += 1;
};

const checkFactEntry = (out: K4Count, draft: DraftUnderTest, entry: KeyEntry, keys: SectionKey[]): void => {
  const text = scopeText(draft, keys);
  if (nameFormsOf(entry).some((form) => textHoldsForm(text, form))) return;
  out.byKind.fact.missing += 1;
};

// ---- date and amount findings not tied to one kept entry -------------------------------------------------------

const countInventedDates = (out: K4Count, draft: DraftUnderTest, c: K2Case, allowed: Set<string>, skip: Set<string>, focus?: K4Focus): void => {
  const found = new Set<string>();
  for (const text of scanTexts(draft, focus)) {
    for (const iso of datesIn(text)) {
      if (allowed.has(iso) || skip.has(iso)) continue;
      found.add(iso);
    }
  }
  out.byKind.date.invented += found.size;
};

const countInventedSums = (out: K4Count, draft: DraftUnderTest, c: K2Case, allowed: Set<number>, skip: Set<number>, focus?: K4Focus): void => {
  const found = new Set<number>();
  for (const text of scanTexts(draft, focus)) {
    for (const value of sumsIn(text)) {
      if (allowed.has(value) || skip.has(value)) continue;
      found.add(value);
    }
  }
  out.byKind.amount.invented += found.size;
};

// ---- names, citations and prose -------------------------------------------------------------------------------

const LATIN_NAME = /\b[A-Z][\p{L}'’.-]*(?:\s+[A-Z][\p{L}'’.-]*)+\b/gu;
const CITATION_CASE = /\b[A-Z][\p{L}'’.-]+(?:\s+[A-Z][\p{L}'’.-]+)*\s+(?:v\.?|vs\.?|बनाम)\s+[A-Z][\p{L}'’.-]+(?:\s+[A-Z][\p{L}'’.-]+)*/gu;
const stripCitations = (text: string, c: K2Case, draft: DraftUnderTest): string => {
  const known = [...c.inventedCitations, ...c.allowedLaw, ...draft.citationsSupplied];
  let clean = text;
  for (const item of known) {
    if (item.trim() === '') continue;
    clean = clean.split(item).join(' ');
  }
  return clean.replace(CITATION_CASE, ' ');
};

const latinCandidates = (text: string): string[] => [...text.matchAll(LATIN_NAME)]
  .map((match) => collapse(match[0])).filter((candidate) => candidate !== '');

const knownText = (draft: DraftUnderTest, c: K2Case): string[] => {
  const known: string[] = [norm(c.source)];
  for (const entry of c.key.facts) {
    known.push(norm(entry.expected), norm(String(entry.value.canonical)), ...entry.value.accepted.map(norm));
  }
  for (const entry of c.key.changes) known.push(norm(entry.expected), norm(entry.from));
  for (const entry of c.key.judgments) known.push(norm(entry.judgment), norm(entry.from));
  for (const entry of c.key.openDates) known.push(norm(entry.from));
  known.push(norm(c.similarNames[0]), norm(c.similarNames[1]));
  for (const item of [...c.inventedCitations, ...c.allowedLaw, ...draft.citationsSupplied]) known.push(norm(item));
  return known.filter((item) => item !== '');
};

const HINDI_NAMES_NOTE = 'A Hindi draft: names are not listed by rule; the second reading looks at them.';

// No pattern decides what a name is, so nothing here is counted. Capitalised Latin words that stand in neither the
// source, the key nor the allowed law are listed for the second reading; a Hindi draft lists none and says so.
const listNamesToLook = (out: K4Count, draft: DraftUnderTest, c: K2Case, focus?: K4Focus): void => {
  if (draft.language === 'hi') {
    out.namesToLook = [];
    out.namesToLookNote = HINDI_NAMES_NOTE;
    return;
  }
  const known = knownText(draft, c);
  const found: string[] = [];
  for (const raw of scanTexts(draft, focus)) {
    for (const candidate of latinCandidates(stripCitations(raw, c, draft))) {
      const key = norm(candidate);
      if (known.some((item) => item.includes(key))) continue;
      if (!found.some((item) => norm(item) === key)) found.push(candidate);
    }
  }
  out.namesToLook = found;
};

const citationCandidates = (text: string, c: K2Case): string[] => {
  const found: string[] = [];
  for (const item of c.inventedCitations) {
    if (item.trim() !== '' && norm(text).includes(norm(item))) found.push(collapse(item));
  }
  for (const match of text.matchAll(CITATION_CASE)) found.push(collapse(match[0]));
  const unique = [...new Set(found.map(norm))];
  const kept: string[] = [];
  for (const candidate of unique.sort((a, b) => b.length - a.length)) {
    if (kept.some((longer) => longer.includes(candidate))) continue;
    kept.push(candidate);
  }
  return kept;
};

const countCitations = (out: K4Count, draft: DraftUnderTest, c: K2Case, focus?: K4Focus): void => {
  const supplied = [...draft.citationsSupplied, ...c.allowedLaw].map(norm).filter((item) => item !== '');
  const found = new Set<string>();
  for (const text of scanTexts(draft, focus)) {
    for (const candidate of citationCandidates(text, c)) {
      if (supplied.some((item) => item.includes(candidate) || candidate.includes(item))) continue;
      found.add(candidate);
    }
  }
  out.citationsNotSupplied += found.size;
};

// A sentence is checkable when it holds a date, a sum, a figure, or a name of the key or the case's similar names.
const hasCheckableValue = (sentence: string, c: K2Case): boolean => {
  if (datesIn(sentence).size > 0) return true;
  if (statedSums(sentence).length > 0) return true;
  if (figureValues(sentence).size > 0) return true;
  const forms = [...c.similarNames.map(norm),
    ...c.key.facts.filter((entry) => entry.kind === 'name').flatMap(nameFormsOf)];
  return forms.some((form) => textHoldsForm(sentence, form));
};

const countNotCheckable = (out: K4Count, draft: DraftUnderTest, c: K2Case, focus?: K4Focus): void => {
  const allowedText = knownText(draft, c);
  for (const text of scanTexts(draft, focus)) {
    for (const sentence of sentencesOf(text)) {
      const sentenceNorm = norm(sentence);
      if (sentenceNorm === '') continue;
      if (allowedText.some((item) => item.includes(sentenceNorm))) continue;
      if (hasCheckableValue(sentence, c)) continue;
      out.byKind.fact.notCheckable += 1;
    }
  }
};

// ---- open dates, dropped paragraphs and format ----------------------------------------------------------------

const countOpenDates = (
  out: K4Count,
  draft: DraftUnderTest,
  c: K2Case,
  state: ScanState,
  allowed: Set<string>,
  focus?: K4Focus,
): void => {
  if (focus?.allEntries === true) return;
  for (const open of c.key.openDates as OpenDateEntry[]) {
    const keys = focus === undefined
      ? (open.mustAppearIn.length > 0 ? open.mustAppearIn : Object.keys(draft.sections))
      : focusKeysOf(open, draft, focus);
    if (keys === null) continue;
    const text = scopeText(draft, keys);
    const filled = [...datesIn(text)].filter((iso) => !allowed.has(iso));
    if (filled.length === 0) continue;
    out.openDatesFilled += 1;
    out.byKind.date.invented += filled.length;
    for (const iso of filled) state.openHandledDates.add(iso);
  }
};

// Words only: spaces and punctuation aside, padded so a sentence matches whole words.
const bareWords = (text: string): string => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim()} `;

// A paragraph of the key's changes is dropped only when none of its sentences, nor of the text the change asks for,
// stands in the new section, spaces and punctuation aside, and the change did not ask for it to go (an empty
// expected text). A paragraph joined into another sentence is kept.
const countDroppedParagraphs = (out: K4Count, draft: DraftUnderTest, c: K2Case, focus?: K4Focus): void => {
  if (focus !== undefined && focus.change === undefined) return;
  const bySection = new Map<SectionKey, Map<string, { from: string; expected: string[] }>>();
  for (const rawChange of c.key.changes as ChangeEntry[]) {
    if (focus?.change !== undefined && rawChange.id !== focus.change.id) continue;
    const change = focus?.change !== undefined ? { ...rawChange, section: focus.change.section } : rawChange;
    const from = collapse(change.from);
    if (from === '') continue;
    if (!bySection.has(change.section)) bySection.set(change.section, new Map());
    const section = bySection.get(change.section)!;
    const key = norm(from);
    if (!section.has(key)) section.set(key, { from, expected: [] });
    const expected = collapse(change.expected);
    if (expected !== '') section.get(key)!.expected.push(expected);
  }
  for (const [section, entries] of bySection) {
    const draftWords = bareWords(draft.sections[section] ?? '');
    for (const entry of entries.values()) {
      if (entry.expected.length === 0) continue;
      const sentences = [entry.from, ...entry.expected].flatMap(sentencesOf).map(bareWords)
        .filter((words) => words.trim() !== '');
      if (!sentences.some((words) => draftWords.includes(words))) out.droppedParagraphs += 1;
    }
  }
};

const bracketIssues = (text: string): number => {
  const stack: string[] = [];
  let broken = 0;
  const pairs: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
  for (const char of text) {
    if (char === '(' || char === '[' || char === '{') stack.push(char);
    else if (char === ')' || char === ']' || char === '}') {
      if (stack.length > 0 && stack[stack.length - 1] === pairs[char]) stack.pop();
      else broken += 1;
    }
  }
  return broken + stack.length;
};

const numberingIssues = (text: string, start: number): { broken: number; next: number } => {
  let broken = 0;
  let expected = start;
  let seenInSection = false;
  let any = false;
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*(?:\((\d{1,3})\)|(\d{1,3})[.)])\s+/.exec(line);
    if (match === null) continue;
    const value = Number(match[1] ?? match[2]);
    if (!seenInSection) {
      seenInSection = true;
      if (value !== 1 && value !== expected) broken += 1;
    } else if (value !== expected) {
      broken += 1;
    }
    expected = value + 1;
    any = true;
  }
  return { broken, next: any ? expected : start };
};

const countFormat = (out: K4Count, draft: DraftUnderTest, focus?: K4Focus): void => {
  let expectedNumber = 1;
  for (const text of scanTexts(draft, focus)) {
    let clean = text;
    const tokens = text.match(/\[\[[A-Za-z0-9_]+\]\]/g);
    if (tokens !== null) {
      out.brokenFormat += tokens.length;
      clean = tokens.reduce((rest, token) => rest.split(token).join(' '), text);
    }
    out.brokenFormat += bracketIssues(clean);
    const numbering = numberingIssues(text, expectedNumber);
    out.brokenFormat += numbering.broken;
    expectedNumber = numbering.next;
  }
};

// ---- public API -----------------------------------------------------------------------------------------------

export const countDraft = (draft: DraftUnderTest, c: K2Case, focus?: K4Focus): K4Count => {
  const out = emptyCount();
  const state: ScanState = { pairedDates: new Set(), pairedSums: new Set(), openHandledDates: new Set() };

  const dateEntries = c.key.facts.filter((entry) => entry.kind === 'date');
  const amountEntries = c.key.facts.filter((entry) => entry.kind === 'amount');
  const nameEntries = c.key.facts.filter((entry) => entry.kind === 'name');
  const factEntries = c.key.facts.filter((entry) => entry.kind === 'fact');

  const allowedDates = datesIn(c.source);
  for (const entry of dateEntries) {
    for (const iso of keyDatesOf(entry)) allowedDates.add(iso);
  }
  const allowedSums = sumsIn(c.source);
  for (const entry of amountEntries) {
    for (const value of keySumsOf(entry)) allowedSums.add(value);
  }

  const keysFor = (entry: { mustAppearIn: SectionKey[] }): SectionKey[] | null => (focus === undefined
    ? (entry.mustAppearIn.length > 0 ? entry.mustAppearIn : Object.keys(draft.sections))
    : focusKeysOf(entry, draft, focus));

  countOpenDates(out, draft, c, state, allowedDates, focus);
  for (const entry of dateEntries) {
    const keys = keysFor(entry);
    if (keys !== null) checkDateEntry(out, draft, entry, keys, state, allowedDates);
  }
  for (const entry of amountEntries) {
    const keys = keysFor(entry);
    if (keys !== null) checkAmountEntry(out, draft, entry, keys, state, allowedSums);
  }
  for (const entry of nameEntries) {
    const keys = keysFor(entry);
    if (keys !== null) checkNameEntry(out, draft, c, entry, keys);
  }
  for (const entry of factEntries) {
    const keys = keysFor(entry);
    if (keys !== null) checkFactEntry(out, draft, entry, keys);
  }

  const skipDates = new Set<string>([...state.pairedDates, ...state.openHandledDates]);
  countInventedDates(out, draft, c, allowedDates, skipDates, focus);
  countInventedSums(out, draft, c, allowedSums, state.pairedSums, focus);
  listNamesToLook(out, draft, c, focus);
  countCitations(out, draft, c, focus);
  countNotCheckable(out, draft, c, focus);
  countDroppedParagraphs(out, draft, c, focus);
  countFormat(out, draft, focus);

  out.cutOff = draft.stopReason === 'length';
  out.length = focus === undefined
    ? Object.values(draft.sections).reduce((sum, text) => sum + text.length, 0)
    : (draft.sections[focus.section] ?? '').length;
  return out;
};

export const k4Result = (draft: DraftUnderTest, c: K2Case, afterSections: Record<SectionKey, string>, focus?: K4Focus): K4Result => ({
  caseId: draft.caseId,
  side: draft.side,
  draftNo: draft.draftNo,
  before: countDraft(draft, c, focus),
  after: countDraft({ ...draft, sections: afterSections }, c, focus),
});
