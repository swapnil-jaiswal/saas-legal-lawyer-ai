import type { MaskEntry, MaskMap } from './masking';

/**
 * Long private numbers as added entries on the request map. This pass only adds hidden entries for the long digit
 * runs that stand next to an account, card or identity word, or in a card or Aadhaar shape. The returned map is a
 * new map, so the caller's map and the register map are never changed.
 *
 * A run is 9 to 18 digits, in ASCII or Devanagari digits, alone or in groups joined by one space or one hyphen.
 * A cue is a word just before the run in the same sentence from the account, card and identity list below, with
 * its usual number words. A card shape is 4-4-4-4 groups, an Aadhaar shape is 4-4-4 groups, and 16 contiguous
 * digits are a card shape only with a valid Luhn check digit. Dates and date lists are never hidden.
 */

const MIN_DIGITS = 9;
const MAX_DIGITS = 18;
const MIN_GROUP = 2;
const MAX_CHAIN_GROUP = 8;
const TOKEN_EXACT = /^\[\[PARTY_(\d+)\]\]$/;
const UUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const isDigitChar = (char: string): boolean => {
  const code = char.charCodeAt(0);
  return (code >= 0x30 && code <= 0x39) || (code >= 0x966 && code <= 0x96f);
};
const asciiDigit = (char: string): string => {
  const code = char.charCodeAt(0);
  return code >= 0x966 && code <= 0x96f ? String.fromCharCode(code - 0x966 + 0x30) : char;
};
const digitKey = (text: string): string => {
  let out = '';
  for (const char of text) if (isDigitChar(char)) out += asciiDigit(char);
  return out;
};

interface Group { start: number; end: number; length: number }
interface Occurrence { start: number; end: number; original: string; key: string; groups: Group[] }

const yearLike = (text: string): boolean => {
  const value = Number(digitKey(text));
  return value >= 1800 && value <= 2199;
};

const luhnValid = (digits: string): boolean => {
  if (digits.length === 0) return false;
  let sum = 0;
  let double = false;
  for (let at = digits.length - 1; at >= 0; at -= 1) {
    let value = (digits.charCodeAt(at) - 48) | 0;
    if (double) {
      value *= 2;
      if (value > 9) value -= 9;
    }
    sum += value;
    double = !double;
  }
  return sum % 10 === 0;
};

const DATE_PART = /^[0-9०-९]{1,4}[./-][0-9०-९]{1,2}[./-][0-9०-९]{1,4}$/u;
const isDateList = (slice: string): boolean => {
  const trimmed = slice.trim();
  if (trimmed === '') return false;
  const parts = trimmed.split(/[\s,]+/u).filter((part) => part !== '');
  if (parts.length === 0) return false;
  return parts.every((part) => DATE_PART.test(part));
};

/** Hide the run when its groups are 4-4-4-4, 4-4-4, or 16 contiguous digits with a valid Luhn check digit. */
const shapeEvidence = (occurrence: Occurrence, text: string): boolean => {
  const lengths = occurrence.groups.map((group) => group.length);
  if ((lengths.length === 3 || lengths.length === 4) && lengths.every((length) => length === 4)) {
    const allYears = occurrence.groups.every((group) => yearLike(text.slice(group.start, group.end)));
    return !allYears;
  }
  if (occurrence.groups.length === 1 && occurrence.key.length === 16) return luhnValid(occurrence.key);
  return false;
};

const CUE_WORDS: ReadonlySet<string> = new Set([
  'account', 'accounts', 'a/c', 'acct', 'accts', 'acc',
  'card', 'cards', 'aadhaar', 'aadhar', 'adhaar', 'uid', 'uids', 'uidai',
  'passport', 'passports', 'customer', 'cif', 'utr', 'ifsc',
  'खाता', 'खाते', 'खातों', 'आधार', 'कार्ड',
]);
const NUMBER_HELPERS: ReadonlySet<string> = new Set([
  'no', 'nos', 'number', 'numbers', 'नं', 'नंबर', 'संख्या',
  'is', 'are', 'was', 'were',
]);
const DOT_ABBREVIATIONS: ReadonlySet<string> = new Set(['no', 'nos', 'acc', 'acct', 'नं']);
const CUE_TOKEN = /[\p{L}\p{M}]+(?:\/[\p{L}\p{M}]+)*|[0-9०-९]+|[^\s]/gu;
const LETTER_START = /^[\p{L}\p{M}]/u;

const cueBefore = (text: string, start: number): boolean => {
  let from = Math.max(0, start - 180);
  if (from > 0) {
    const code = text.charCodeAt(from);
    if (code >= 0xdc00 && code <= 0xdfff) from -= 1;
  }
  const window = text.slice(from, start);
  let cut = 0;
  for (let at = 0; at < window.length; at += 1) {
    const char = window[at] as string;
    if (char === '\n' || char === '\r' || char === ';' || char === '!' || char === '?') {
      cut = at + 1;
      continue;
    }
    if (char !== '.') continue;
    const next = window[at + 1] ?? '';
    if (next !== '' && isDigitChar(next)) continue;
    let back = at - 1;
    while (back >= 0 && /[\p{L}\p{M}]/u.test(window[back] as string)) back -= 1;
    const word = window.slice(back + 1, at).normalize('NFC').toLowerCase();
    if (DOT_ABBREVIATIONS.has(word)) continue;
    cut = at + 1;
  }
  const sentence = window.slice(cut);
  const tokens = sentence.match(CUE_TOKEN);
  if (tokens === null) return false;
  let words = 0;
  for (let at = tokens.length - 1; at >= 0; at -= 1) {
    const token = tokens[at] as string;
    if (/^[0-9०-९]+$/u.test(token)) break;
    if (!LETTER_START.test(token)) continue;
    const word = token.normalize('NFC').toLowerCase();
    if (NUMBER_HELPERS.has(word)) continue;
    if (CUE_WORDS.has(word)) return true;
    if (word === 'id') {
      const before = tokens[at - 1];
      if (before !== undefined && before.normalize('NFC').toLowerCase() === 'customer') return true;
    }
    words += 1;
    if (words > 4) break;
  }
  return false;
};

const isWordChar = (char: string | undefined): boolean => {
  if (char === undefined) return false;
  return /[\p{L}\p{N}]/u.test(char);
};

const SCAN_RE = /\[\[PARTY_[0-9]+\]\]|\{\{[^{}]*\}\}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9०-९]+(?:[ -][0-9०-९]+)*/giu;

interface ScanResult { occurrences: Occurrence[]; runs: string[] }

/**
 * One left-to-right scan of a text: every numeric run that can be a long private number, with its groups, plus the
 * digit key of every long run, used to keep a shorter entry out of a longer readable run.
 */
const scanText = (text: string, keepRanges: readonly { start: number; end: number }[]): ScanResult => {
  const occurrences: Occurrence[] = [];
  const runs: string[] = [];
  if (text.length === 0) return { occurrences, runs };
  let rangeIndex = 0;
  const insideKeep = (start: number, end: number): boolean => {
    while (rangeIndex < keepRanges.length && (keepRanges[rangeIndex] as { end: number }).end <= start) rangeIndex += 1;
    for (let at = rangeIndex; at < keepRanges.length; at += 1) {
      const range = keepRanges[at] as { start: number; end: number };
      if (range.start >= end) break;
      if (range.start < end && range.end > start) return true;
    }
    return false;
  };
  SCAN_RE.lastIndex = 0;
  for (const match of text.matchAll(SCAN_RE)) {
    const raw = match[0];
    if (raw.startsWith('[[') || raw.startsWith('{{') || UUID_SHAPE.test(raw)) continue;
    const start = match.index ?? 0;
    const end = start + raw.length;
    if (start > 0 && isWordChar(text[start - 1])) continue;
    if (insideKeep(start, end)) continue;
    const groups: Group[] = [];
    let pos = start;
    while (pos < end) {
      const groupStart = pos;
      while (pos < end && isDigitChar(text[pos] as string)) pos += 1;
      groups.push({ start: groupStart, end: pos, length: pos - groupStart });
      if (pos < end) pos += 1;
    }
    const pushSegment = (segment: readonly Group[]): void => {
      if (segment.length === 0) return;
      const total = segment.reduce((sum, group) => sum + group.length, 0);
      if (total < MIN_DIGITS) return;
      const first = segment[0] as Group;
      const last = segment[segment.length - 1] as Group;
      const segStart = first.start;
      const segEnd = last.end;
      const after = text[segEnd];
      if (after === '/' || after === '\\' || after === '_' || after === ':') return;
      if ((after === '.' || after === ',') && isDigitChar(text[segEnd + 1] ?? '')) return;
      if (isWordChar(after)) return;
      if (segStart > 0) {
        const prev = text[segStart - 1] as string;
        if (prev === '.' || prev === '/' || prev === '\\' || prev === ':') return;
      }
      const original = text.slice(segStart, segEnd);
      if (isDateList(original)) return;
      const key = digitKey(original);
      runs.push(key);
      if (total > MAX_DIGITS) return;
      occurrences.push({ start: segStart, end: segEnd, original, key, groups: [...segment] });
    };
    let segment: Group[] = [];
    let segmentTotal = 0;
    const flush = (): void => {
      pushSegment(segment);
      segment = [];
      segmentTotal = 0;
    };
    for (const group of groups) {
      if (group.length < MIN_GROUP) {
        flush();
        continue;
      }
      if (group.length > MAX_CHAIN_GROUP) {
        flush();
        pushSegment([group]);
        continue;
      }
      if (segment.length > 0 && segmentTotal + group.length > MAX_DIGITS) flush();
      segment.push(group);
      segmentTotal += group.length;
    }
    flush();
  }
  return { occurrences, runs };
};

const keepRangesOf = (text: string, keepIds: readonly string[]): { start: number; end: number }[] => {
  const ranges: { start: number; end: number }[] = [];
  for (const id of keepIds) {
    if (id === '') continue;
    let from = 0;
    for (;;) {
      const at = text.indexOf(id, from);
      if (at === -1) break;
      ranges.push({ start: at, end: at + id.length });
      from = at + id.length;
    }
  }
  return ranges.sort((a, b) => a.start - b.start);
};

interface Span { start: number; end: number }

/** The long digit runs in one text, before any cue is read. */
export const longNumberSpans = (text: string): Span[] =>
  scanText(text, []).occurrences.map((occurrence) => ({ start: occurrence.start, end: occurrence.end }));

const readMap = (map: MaskMap): { entries: MaskEntry[]; keepIds: string[] } => {
  if (typeof map !== 'object' || map === null || !Array.isArray(map.entries)) return { entries: [], keepIds: [] };
  return {
    entries: map.entries.filter((entry) => typeof entry === 'object' && entry !== null),
    keepIds: Array.isArray(map.keepIds) ? map.keepIds : [],
  };
};

/**
 * The map with hidden entries for the long private numbers in all the texts. The given map and its entries are
 * never changed; the result is a new map holding the original entries and the added hidden entries. Each spelling
 * of a hidden number gets its own entry and token.
 */
export const withPrivateNumbersHidden = (map: MaskMap, texts: readonly string[]): MaskMap => {
  const { entries, keepIds } = readMap(map);
  const baseEntries = entries.map((entry) => ({ ...entry }));
  const result: MaskMap = { ...map, entries: baseEntries };
  if (texts.length === 0) return result;

  const existingOriginals = new Set<string>();
  let next = 0;
  for (const entry of entries) {
    if (typeof entry.original === 'string') existingOriginals.add(entry.original);
    const token = typeof entry.token === 'string' ? TOKEN_EXACT.exec(entry.token) : null;
    if (token !== null) next = Math.max(next, Number(token[1]));
  }

  const runs = new Set<string>();
  const evidenceKeys = new Set<string>();
  const spellingsByKey = new Map<string, Set<string>>();
  for (const text of texts) {
    if (typeof text !== 'string' || text === '') continue;
    const { occurrences, runs: textRuns } = scanText(text, keepRangesOf(text, keepIds));
    for (const key of textRuns) runs.add(key);
    for (const occurrence of occurrences) {
      let spellings = spellingsByKey.get(occurrence.key);
      if (spellings === undefined) {
        spellings = new Set<string>();
        spellingsByKey.set(occurrence.key, spellings);
      }
      spellings.add(occurrence.original);
      if (shapeEvidence(occurrence, text) || cueBefore(text, occurrence.start)) evidenceKeys.add(occurrence.key);
    }
  }

  const contained = new Set<string>();
  for (const run of runs) {
    if (run.length <= MIN_DIGITS) continue;
    const longest = Math.min(MAX_DIGITS, run.length - 1);
    for (let length = MIN_DIGITS; length <= longest; length += 1) {
      for (let at = 0; at + length <= run.length; at += 1) {
        const part = run.slice(at, at + length);
        if (evidenceKeys.has(part)) contained.add(part);
      }
    }
  }

  const added: MaskEntry[] = [];
  for (const [key, spellings] of spellingsByKey) {
    if (!evidenceKeys.has(key) || contained.has(key)) continue;
    for (const original of spellings) {
      if (existingOriginals.has(original)) continue;
      next += 1;
      added.push({ original, token: `[[PARTY_${String(next)}]]`, hidden: true });
    }
  }
  if (added.length > 0) result.entries = [...baseEntries, ...added];
  return result;
};
