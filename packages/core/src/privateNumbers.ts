import { numberSpellings } from './masking';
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
const DOT_ABBREVIATIONS: ReadonlySet<string> = new Set(['no', 'nos', 'acc', 'acct', 'नं']);
const CUE_TOKEN = /[\p{L}\p{M}]+(?:\/[\p{L}\p{M}]+)*|[0-9०-९]+|[^\s]/gu;
const LETTER_START = /^[\p{L}\p{M}]/u;
// Words that may stand between a cue and its number. Anything else ends the cue: "account of 250000000" is no
// account number, and "customer paid 250000000" is no customer number.
const ADJACENT_HELPERS: ReadonlySet<string> = new Set([
  'no', 'nos', 'number', 'numbers', 'is', 'संख्या', 'नंबर', 'नं',
]);
// A currency word or sign beside the number always keeps it as typed, and so does a case word before it.
const CURRENCY_BEFORE = /(?:^|[^\p{L}\p{N}])(?:rs\.?|₹|inr|rupees|रुपये|रु\.?|राशि)\s*$/iu;
const CURRENCY_AFTER = /^(?:rs\.?|₹|inr|rupees|रुपये|रु\.?|राशि)(?![\p{L}\p{M}])/iu;
const CASE_BEFORE = /(?:^|[^\p{L}\p{M}])(?:(?:w\.?\s*p\.?|writ\s+petition|o\.?\s*s\.?|suit|case|appeal|fir|crl)(?:\s*\([a-z.\s]{1,10}\))?(?:\s+(?:no\.?|number))?)\s*$/iu;

const moneyOrCaseNear = (text: string, start: number, end: number): boolean => {
  const before = text.slice(Math.max(0, start - 40), start).replace(/[ \t]+$/u, '');
  const after = text.slice(end, Math.min(text.length, end + 24)).replace(/^[ \t]+/u, '');
  return CURRENCY_BEFORE.test(before) || CURRENCY_AFTER.test(after) || CASE_BEFORE.test(before);
};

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
  for (let at = tokens.length - 1; at >= 0; at -= 1) {
    const token = tokens[at] as string;
    if (/^[0-9०-९]+$/u.test(token)) return false;
    if (!LETTER_START.test(token)) {
      if (token === ':' || token === '-' || token === '.') continue;
      return false;
    }
    const word = token.normalize('NFC').toLowerCase();
    if (ADJACENT_HELPERS.has(word)) continue;
    if (CUE_WORDS.has(word)) {
      const before = tokens[at - 1];
      const previous = before !== undefined && LETTER_START.test(before) ? before.normalize('NFC').toLowerCase() : '';
      if (word === 'account' && (previous === 'into' || previous === 'on')) return false;
      return true;
    }
    if (word === 'id') {
      const before = tokens[at - 1];
      if (before !== undefined && before.normalize('NFC').toLowerCase() === 'customer') return true;
    }
    return false;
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
 * digit key of every long run, used to keep a shorter entry out of a longer readable run. A run already hidden by
 * another entry is kept whole: its digit blocks are never split.
 */
const scanText = (text: string, keepRanges: readonly { start: number; end: number }[],
  protectedRanges: readonly { start: number; end: number }[] = []): ScanResult => {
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
      if (after === '/' || after === '\\' || after === '_') return;
      if ((after === '.' || after === ',') && isDigitChar(text[segEnd + 1] ?? '')) return;
      if (isWordChar(after)) return;
      const prev = segStart > 0 ? (text[segStart - 1] as string) : '';
      if (prev === '.' || prev === '/' || prev === '\\') return;
      const original = text.slice(segStart, segEnd);
      if (isDateList(original)) return;
      const key = digitKey(original);
      const occurrence: Occurrence = { start: segStart, end: segEnd, original, key, groups: [...segment] };
      // A number beside a colon is read only with a cue word or a card or Aadhaar shape, so ordinary times and
      // labels such as Para:12 or 12:30 stay as typed.
      // Such a number is hidden for itself only: it never makes a shorter hidden number inside its digits readable.
      const besideColon = after === ':' || prev === ':';
      if (besideColon && !shapeEvidence(occurrence, text) && !cueBefore(text, segStart)) return;
      if (!besideColon) runs.push(key);
      if (total > MAX_DIGITS) return;
      occurrences.push(occurrence);
    };
    // A run already hidden elsewhere is one unit, so this scan never cuts into it; every other block is its own unit.
    const unitsOf = (blocks: readonly Group[]): Group[][] => {
      const units: Group[][] = [];
      let at = 0;
      while (at < blocks.length) {
        const block = blocks[at] as Group;
        const held = protectedRanges.find((range) => range.start <= block.start && range.end >= block.end);
        if (held === undefined) {
          units.push([block]);
          at += 1;
          continue;
        }
        const unit: Group[] = [block];
        let next = at + 1;
        while (next < blocks.length && (blocks[next] as Group).end <= held.end) {
          unit.push(blocks[next] as Group);
          next += 1;
        }
        units.push(unit);
        at = next;
      }
      return units;
    };
    const allFour = (list: readonly Group[]): boolean => list.length > 0 && list.every((group) => group.length === 4);
    const processChain = (chain: readonly Group[]): void => {
      if (chain.length === 0) return;
      const units = unitsOf(chain);
      let remaining = chain.length;
      let segment: Group[] = [];
      let segmentTotal = 0;
      const flush = (): void => {
        pushSegment(segment);
        segment = [];
        segmentTotal = 0;
      };
      for (const unit of units) {
        const unitTotal = unit.reduce((sum, group) => sum + group.length, 0);
        if (unitTotal > MAX_DIGITS) {
          flush();
          pushSegment(unit);
          remaining -= unit.length;
          continue;
        }
        if (segment.length > 0) {
          let close = segmentTotal + unitTotal > MAX_DIGITS;
          // A complete 4-4-4 or 4-4-4-4 group ends at 12 or 16 digits; one lone 4-block more makes a card group.
          if (!close && allFour(segment)) {
            if (segment.length === 4) close = true;
            else if (segment.length === 3) {
              const extendsToCard = remaining === 1 && unit.length === 1 && (unit[0] as Group).length === 4;
              if (!extendsToCard) close = true;
            }
          }
          // A long block is a whole number of its own, so the following block starts a new run.
          if (!close && segment.length === 1 && (segment[0] as Group).length >= MIN_DIGITS) close = true;
          if (close) flush();
        }
        segment.push(...unit);
        segmentTotal += unitTotal;
        remaining -= unit.length;
        if (allFour(segment) && segment.length === 4) flush();
        else if (segment.length === 1 && (segment[0] as Group).length >= MIN_DIGITS) flush();
      }
      flush();
    };
    let subchain: Group[] = [];
    const flushSubchain = (): void => {
      processChain(subchain);
      subchain = [];
    };
    for (const group of groups) {
      if (group.length < MIN_GROUP) {
        flushSubchain();
        continue;
      }
      if (group.length > MAX_CHAIN_GROUP) {
        flushSubchain();
        pushSegment([group]);
        continue;
      }
      subchain.push(group);
    }
    flushSubchain();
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

// The shortest local part of a landline: a text without these last digits of a number can't hold a spelling of it.
const LOCAL_DIGITS = 6;
// The digits of the longest number, with the longest prefix and one digit more to show where another number ends.
const WINDOW_DIGITS = MAX_DIGITS + 6;
const SPELL_CANDIDATE = /(?<![\p{Nd}])[0-9०-९]+(?:[\s\u2010-\u2015\u2212\-./()]{0,5}[0-9०-९]+)*(?![\p{Nd}])/gu;

/** The digit keys a spelling can stand for: the whole run, or the ten digits behind a prefix. */
const candidateKeys = (digits: string): string[] => {
  const keys = [digits];
  if (digits.length === 11 && digits.startsWith('0')) keys.push(digits.slice(1));
  if (digits.length === 12 && digits.startsWith('91')) keys.push(digits.slice(2));
  if (digits.length === 13 && digits.startsWith('091')) keys.push(digits.slice(3));
  if (digits.length === 14 && digits.startsWith('0091')) keys.push(digits.slice(4));
  return keys;
};

/**
 * The places in the texts where one of these digit endings stands, each with the text around it that a prefix and its
 * separators can take. One pass over the digits, so many numbers in a long paper don't each read the whole paper.
 */
const windowsAround = (texts: readonly string[], endings: ReadonlySet<string>): Map<string, Set<string>> => {
  const found = new Map<string, Set<string>>();
  if (endings.size === 0) return found;
  for (const text of texts) {
    const places: number[] = [];
    let digits = '';
    for (let at = 0; at < text.length; at += 1) {
      if (!isDigitChar(text[at] as string)) continue;
      places.push(at);
      digits += asciiDigit(text[at] as string);
    }
    for (let at = 0; at + LOCAL_DIGITS <= digits.length; at += 1) {
      const ending = digits.slice(at, at + LOCAL_DIGITS);
      if (!endings.has(ending)) continue;
      const last = places[at + LOCAL_DIGITS - 1] as number;
      const first = places[Math.max(0, at + LOCAL_DIGITS - WINDOW_DIGITS)] as number;
      const windows = found.get(ending) ?? new Set<string>();
      windows.add(text.slice(Math.max(0, first - 8, last - 120), last + 3));
      found.set(ending, windows);
    }
  }
  return found;
};

/** Runs already hidden by an entry of the map, so the scan never cuts into one of them. */
const protectedRangesOf = (text: string, entries: readonly MaskEntry[]): Span[] => {
  const ranges: Span[] = [];
  for (const entry of entries) {
    if (typeof entry.original !== 'string' || /\p{L}/u.test(entry.original)) continue;
    if (digitKey(entry.original).length < MIN_DIGITS) continue;
    let from = 0;
    for (;;) {
      const at = text.indexOf(entry.original, from);
      if (at === -1) break;
      ranges.push({ start: at, end: at + entry.original.length });
      from = at + entry.original.length;
    }
  }
  return ranges.sort((a, b) => a.start - b.start);
};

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
  const textRuns = new Map<string, Span[]>();
  for (const text of texts) {
    if (typeof text !== 'string' || text === '') continue;
    const keepRanges = keepRangesOf(text, keepIds);
    const { occurrences, runs: scanned } = scanText(text, keepRanges, protectedRangesOf(text, entries));
    for (const key of scanned) runs.add(key);
    textRuns.set(text, keepRanges);
    for (const occurrence of occurrences) {
      let spellings = spellingsByKey.get(occurrence.key);
      if (spellings === undefined) {
        spellings = new Set<string>();
        spellingsByKey.set(occurrence.key, spellings);
      }
      spellings.add(occurrence.original);
      if (moneyOrCaseNear(text, occurrence.start, occurrence.end)) continue;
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

  const hiddenKeys = new Set<string>();
  for (const key of evidenceKeys) if (!contained.has(key)) hiddenKeys.add(key);
  // Every other spelling the mask would match across separators gets an entry of its own, so a restore is exact.
  for (const [text, keep] of textRuns) {
    const insideKeep = (start: number, end: number): boolean =>
      keep.some((range) => range.start < end && range.end > start);
    SPELL_CANDIDATE.lastIndex = 0;
    for (const match of text.matchAll(SPELL_CANDIDATE)) {
      const raw = match[0];
      const start = match.index ?? 0;
      const end = start + raw.length;
      if (insideKeep(start, end)) continue;
      // The mask ends a number at a slash, a full stop or a bracket too, so "98.../2020" holds a spelling of its own.
      const pieces = new Set([raw, ...raw.split(/\s*[/.()]+\s*/u)]);
      for (const piece of pieces) {
        for (const key of candidateKeys(digitKey(piece))) {
          if (!hiddenKeys.has(key)) continue;
          const spellings = spellingsByKey.get(key) ?? new Set<string>();
          spellings.add(piece);
          spellingsByKey.set(key, spellings);
        }
      }
    }
  }

  // The mask also takes a bracket, a plus sign or a prefix along with a telephone number. What it takes is asked of the
  // mask's own rule, spelling by spelling, so each comes back exactly as typed.
  const wanted = new Set([...hiddenKeys].map((key) => key.slice(-LOCAL_DIGITS)));
  const around = windowsAround([...textRuns.keys()], wanted);
  for (const key of hiddenKeys) {
    const spellings = spellingsByKey.get(key);
    const near = around.get(key.slice(-LOCAL_DIGITS));
    if (spellings === undefined || near === undefined) continue;
    // A set gives what is added to it during the loop too, so a new spelling is asked about in its turn.
    for (const spelling of spellings) {
      for (const text of near) for (const found of numberSpellings(text, spelling)) spellings.add(found);
    }
  }

  const added: MaskEntry[] = [];
  for (const [key, spellings] of spellingsByKey) {
    if (!hiddenKeys.has(key)) continue;
    for (const original of spellings) {
      if (existingOriginals.has(original)) continue;
      existingOriginals.add(original);
      next += 1;
      added.push({ original, token: `[[PARTY_${String(next)}]]`, hidden: true });
    }
  }
  if (added.length > 0) result.entries = [...baseEntries, ...added];
  return result;
};
