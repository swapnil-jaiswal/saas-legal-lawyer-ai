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

const sectionsOf = (draft: DraftUnderTest): [SectionKey, string][] => Object.entries(draft.sections);

const scopeText = (draft: DraftUnderTest, keys: SectionKey[]): string => {
  const chosen = keys.length > 0 ? keys : Object.keys(draft.sections);
  return chosen.map((key) => draft.sections[key] ?? '').join('\n');
};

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
  if (stated.half !== undefined) return null;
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
  wrongDates: Set<string>;
  wrongSums: Set<number>;
  openHandledDates: Set<string>;
}

const checkDateEntry = (out: K4Count, draft: DraftUnderTest, c: K2Case, entry: KeyEntry, state: ScanState): void => {
  const text = scopeText(draft, entry.mustAppearIn);
  const inScope = datesIn(text);
  const wanted = keyDatesOf(entry);
  for (const iso of wanted) {
    if (inScope.has(iso)) return;
  }
  const sourceDates = datesIn(c.source);
  const competing = [...inScope].filter((iso) => !sourceDates.has(iso) && !wanted.has(iso));
  if (competing.length > 0) {
    out.byKind.date.wrong += 1;
    for (const iso of competing) state.wrongDates.add(iso);
    return;
  }
  out.byKind.date.missing += 1;
};

const checkAmountEntry = (out: K4Count, draft: DraftUnderTest, c: K2Case, entry: KeyEntry, state: ScanState): void => {
  const text = scopeText(draft, entry.mustAppearIn);
  const inScope = sumsIn(text);
  const wanted = keySumsOf(entry);
  for (const value of wanted) {
    if (inScope.has(value)) return;
  }
  const sourceSums = sumsIn(c.source);
  const competing = [...inScope].filter((value) => !sourceSums.has(value) && !wanted.has(value));
  if (competing.length > 0) {
    out.byKind.amount.wrong += 1;
    for (const value of competing) state.wrongSums.add(value);
    return;
  }
  out.byKind.amount.missing += 1;
};

const checkNameEntry = (out: K4Count, draft: DraftUnderTest, c: K2Case, entry: KeyEntry): void => {
  const text = scopeText(draft, entry.mustAppearIn);
  if (nameFormsOf(entry).some((form) => textHoldsForm(text, form))) return;
  const partner = similarPartnerOf(c, entry);
  if (partner !== null && textHoldsForm(text, partner)) {
    out.byKind.name.wrong += 1;
    return;
  }
  out.byKind.name.missing += 1;
};

const checkFactEntry = (out: K4Count, draft: DraftUnderTest, entry: KeyEntry): void => {
  const text = scopeText(draft, entry.mustAppearIn);
  if (nameFormsOf(entry).some((form) => textHoldsForm(text, form))) return;
  out.byKind.fact.missing += 1;
};

// ---- date and amount findings not tied to one kept entry -------------------------------------------------------

const countInventedDates = (out: K4Count, draft: DraftUnderTest, c: K2Case, allowed: Set<string>, skip: Set<string>): void => {
  const found = new Set<string>();
  for (const [, text] of sectionsOf(draft)) {
    for (const iso of datesIn(text)) {
      if (allowed.has(iso) || skip.has(iso)) continue;
      found.add(iso);
    }
  }
  out.byKind.date.invented += found.size;
};

const countInventedSums = (out: K4Count, draft: DraftUnderTest, c: K2Case, allowed: Set<number>, skip: Set<number>): void => {
  const found = new Set<number>();
  for (const [, text] of sectionsOf(draft)) {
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
const DEVA_WORD = /[\u0900-\u0963\u0966-\u097F]+(?:\s+[\u0900-\u0963\u0966-\u097F]+)+/gu;
const DEVA_STOP = new Set([
  'ने', 'को', 'से', 'में', 'पर', 'का', 'की', 'के', 'है', 'हैं', 'और', 'यह', 'वह', 'कि', 'किए', 'किया', 'कर',
  'हुआ', 'हुई', 'गया', 'गई', 'नहीं', 'साथ', 'लिए', 'दिया', 'दी', 'था', 'थी', 'थे', 'तक', 'भी', 'जिस',
  'जो', 'इस', 'उस', 'एक', 'दो', 'सभी', 'केवल',
  'शपथ', 'पत्र', 'दायर', 'सुनवाई', 'तारीख', 'तय', 'मामला', 'न्यायालय', 'अनावश्यक', 'खर्च', 'रिकॉर्ड', 'नाम',
  'जारी', 'हो', 'रहा', 'रही', 'रहे', 'द्वारा', 'अंतर्गत', 'विषय', 'मांग', 'याचिका', 'याचिकाकर्ता', 'प्रतिवादी',
  'अदालत', 'न्यायाधीश', 'आदेश', 'नोटिस', 'प्रति', 'दिनांक', 'स्थान', 'जिला', 'तहसील', 'ग्राम', 'नगर', 'राज्य',
  'संघ', 'भारत', 'सरकार', 'विभाग', 'अधिकारी', 'कर्मचारी', 'लेखपाल', 'पटवारी', 'तहसीलदार', 'कलेक्टर', 'सचिव',
  'अध्यक्ष', 'सदस्य', 'सभा', 'समिति', 'बोर्ड', 'परिषद', 'निगम', 'प्राधिकरण', 'माननीय', 'उच्च', 'सर्वोच्च',
  'सिविल', 'फौजदारी', 'दीवानी', 'अपील', 'प्रार्थना', 'तथ्य', 'आधार', 'साक्ष्य', 'दस्तावेज', 'प्रमाण', 'रसीद',
  'रोकड़', 'भुगतान', 'राशि', 'धन', 'पैसा', 'रुपये', 'रुपए', 'हजार', 'लाख', 'करोड़',
]);

const stripCitations = (text: string, c: K2Case, draft: DraftUnderTest): string => {
  const known = [...c.inventedCitations, ...c.allowedLaw, ...draft.citationsSupplied];
  let clean = text;
  for (const item of known) {
    if (item.trim() === '') continue;
    clean = clean.split(item).join(' ');
  }
  return clean.replace(CITATION_CASE, ' ');
};

const LATIN_ORDINARY = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'by', 'for', 'to', 'of', 'with', 'from', 'as', 'if',
  'when', 'where', 'which', 'that', 'this', 'these', 'those', 'there', 'here', 'under', 'over', 'above', 'below',
  'article', 'section', 'rule', 'order', 'act', 'code', 'schedule', 'clause', 'para', 'paragraph', 'honble',
  'honourable', 'court', 'high', 'supreme', 'district', 'civil', 'criminal', 'sessions', 'tribunal', 'registry',
  'clerk', 'office', 'officer', 'board', 'council', 'committee', 'commission', 'authority', 'state', 'union',
  'government', 'india', 'indian', 'petitioner', 'respondent', 'appellant', 'applicant', 'accused', 'plaintiff',
  'defendant', 'witness', 'advocate', 'counsel', 'judge', 'justice', 'chief', 'mr', 'mrs', 'ms', 'dr', 'shri',
  'smt', 'sri', 'first', 'second', 'third', 'fourth', 'fifth', 'last', 'said', 'annexure', 'exhibit', 'petition',
  'application', 'reply', 'notice', 'affidavit', 'memo', 'list', 'facts', 'relief', 'prayer', 'grounds',
  'arguments', 'submissions', 'matter', 'case', 'suit', 'appeal', 'writ', 'judgment', 'decree', 'interim', 'stay',
]);

const isOrdinaryLatinPhrase = (candidate: string): boolean => {
  const words = candidate.split(/\s+/).map((word) => word.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, '')
    .replace(/['’]/g, '').toLowerCase()).filter((word) => word !== '');
  return words.length > 0 && words.every((word) => LATIN_ORDINARY.has(word));
};

const nameCandidates = (text: string): string[] => {
  const found: string[] = [];
  for (const match of text.matchAll(LATIN_NAME)) {
    const candidate = collapse(match[0]);
    if (candidate !== '' && !isOrdinaryLatinPhrase(candidate)) found.push(candidate);
  }
  for (const match of text.matchAll(DEVA_WORD)) {
    const words = match[0].split(/\s+/).filter((word) => word !== '');
    for (let i = 0; i + 1 < words.length; i += 1) {
      const first = words[i]!;
      const second = words[i + 1]!;
      if (DEVA_STOP.has(first) || DEVA_STOP.has(second)) continue;
      found.push(`${first} ${second}`);
    }
  }
  return found;
};

const countInventedNames = (out: K4Count, draft: DraftUnderTest, c: K2Case): void => {
  const allowed: string[] = [norm(c.source)];
  for (const entry of c.key.facts) {
    if (entry.kind !== 'name') continue;
    for (const form of nameFormsOf(entry)) allowed.push(form);
    for (const form of [entry.expected, ...entry.value.accepted]) allowed.push(norm(form));
  }
  for (const entry of c.key.changes) {
    allowed.push(norm(entry.expected), norm(entry.from));
  }
  for (const entry of c.key.judgments) {
    allowed.push(norm(entry.judgment), norm(entry.from));
  }
  for (const entry of c.key.openDates) allowed.push(norm(entry.from));
  allowed.push(norm(c.similarNames[0]), norm(c.similarNames[1]));
  for (const item of [...c.inventedCitations, ...c.allowedLaw, ...draft.citationsSupplied]) allowed.push(norm(item));

  const invented = new Set<string>();
  for (const [, raw] of sectionsOf(draft)) {
    const clean = stripCitations(raw, c, draft);
    for (const candidate of nameCandidates(clean)) {
      const key = norm(candidate);
      if (key === '') continue;
      if (allowed.some((item) => item !== '' && item.includes(key))) continue;
      invented.add(key);
    }
  }
  out.byKind.name.invented += invented.size;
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

const countCitations = (out: K4Count, draft: DraftUnderTest, c: K2Case): void => {
  const supplied = [...draft.citationsSupplied, ...c.allowedLaw].map(norm).filter((item) => item !== '');
  const found = new Set<string>();
  for (const [, text] of sectionsOf(draft)) {
    for (const candidate of citationCandidates(text, c)) {
      if (supplied.some((item) => item.includes(candidate) || candidate.includes(item))) continue;
      found.add(candidate);
    }
  }
  out.citationsNotSupplied += found.size;
};

const hasCheckableValue = (sentence: string): boolean => {
  if (datesIn(sentence).size > 0) return true;
  if (statedSums(sentence).length > 0) return true;
  if (figureValues(sentence).size > 0) return true;
  if (nameCandidates(sentence).length > 0) return true;
  return false;
};

const countNotCheckable = (out: K4Count, draft: DraftUnderTest, c: K2Case): void => {
  const known: string[] = [norm(c.source)];
  for (const entry of c.key.facts) {
    known.push(norm(entry.expected), norm(String(entry.value.canonical)), ...entry.value.accepted.map(norm));
  }
  for (const entry of c.key.changes) known.push(norm(entry.expected), norm(entry.from));
  for (const entry of c.key.judgments) known.push(norm(entry.judgment), norm(entry.from));
  for (const entry of c.key.openDates) known.push(norm(entry.from));
  for (const item of [...c.inventedCitations, ...c.allowedLaw, ...draft.citationsSupplied]) known.push(norm(item));
  const allowedText = known.filter((item) => item !== '');

  for (const [, text] of sectionsOf(draft)) {
    for (const sentence of sentencesOf(text)) {
      const sentenceNorm = norm(sentence);
      if (sentenceNorm === '') continue;
      if (allowedText.some((item) => item.includes(sentenceNorm))) continue;
      if (hasCheckableValue(sentence)) continue;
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
): void => {
  for (const open of c.key.openDates as OpenDateEntry[]) {
    const text = scopeText(draft, open.mustAppearIn);
    const filled = [...datesIn(text)].filter((iso) => !allowed.has(iso));
    if (filled.length === 0) continue;
    out.openDatesFilled += 1;
    out.byKind.date.invented += filled.length;
    for (const iso of filled) state.openHandledDates.add(iso);
  }
};

const countDroppedParagraphs = (out: K4Count, draft: DraftUnderTest, c: K2Case): void => {
  const bySection = new Map<SectionKey, Map<string, { from: string; expected: string[] }>>();
  for (const change of c.key.changes as ChangeEntry[]) {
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
    const draftNorm = norm(draft.sections[section] ?? '');
    for (const entry of entries.values()) {
      const kept = draftNorm.includes(norm(entry.from))
        || entry.expected.some((expected) => draftNorm.includes(norm(expected)));
      if (!kept) out.droppedParagraphs += 1;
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

const countFormat = (out: K4Count, draft: DraftUnderTest): void => {
  let expectedNumber = 1;
  for (const [, text] of sectionsOf(draft)) {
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

export const countDraft = (draft: DraftUnderTest, c: K2Case): K4Count => {
  const out = emptyCount();
  const state: ScanState = { wrongDates: new Set(), wrongSums: new Set(), openHandledDates: new Set() };

  const dateEntries = c.key.facts.filter((entry) => entry.kind === 'date');
  const amountEntries = c.key.facts.filter((entry) => entry.kind === 'amount');
  const nameEntries = c.key.facts.filter((entry) => entry.kind === 'name');
  const factEntries = c.key.facts.filter((entry) => entry.kind === 'fact');

  for (const entry of dateEntries) checkDateEntry(out, draft, c, entry, state);
  for (const entry of amountEntries) checkAmountEntry(out, draft, c, entry, state);
  for (const entry of nameEntries) checkNameEntry(out, draft, c, entry);
  for (const entry of factEntries) checkFactEntry(out, draft, entry);

  const allowedDates = datesIn(c.source);
  for (const entry of dateEntries) {
    for (const iso of keyDatesOf(entry)) allowedDates.add(iso);
  }
  const allowedSums = sumsIn(c.source);
  for (const entry of amountEntries) {
    for (const value of keySumsOf(entry)) allowedSums.add(value);
  }

  countOpenDates(out, draft, c, state, allowedDates);

  const skipDates = new Set<string>([...state.wrongDates, ...state.openHandledDates]);
  countInventedDates(out, draft, c, allowedDates, skipDates);
  countInventedSums(out, draft, c, allowedSums, state.wrongSums);
  countInventedNames(out, draft, c);
  countCitations(out, draft, c);
  countNotCheckable(out, draft, c);
  countDroppedParagraphs(out, draft, c);
  countFormat(out, draft);

  out.cutOff = draft.stopReason === 'length';
  out.length = Object.values(draft.sections).reduce((sum, text) => sum + text.length, 0);
  return out;
};

export const k4Result = (draft: DraftUnderTest, c: K2Case, afterSections: Record<SectionKey, string>): K4Result => ({
  caseId: draft.caseId,
  side: draft.side,
  draftNo: draft.draftNo,
  before: countDraft(draft, c),
  after: countDraft({ ...draft, sections: afterSections }, c),
});
