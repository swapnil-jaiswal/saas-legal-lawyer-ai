import type { MaskEntry, MaskMap } from './masking';

/**
 * Long private numbers as added entries on the request map. Main's name and contact masking keeps its own map
 * entries; this pass only adds hidden entries for the long numbers main leaves readable. The returned map is a new
 * map, so the caller's map and the register map are never changed.
 *
 * A run is 9 to 18 digits, in ASCII or Devanagari digits, alone or in groups joined by one space or one dash
 * ("1234 5678 9012", "1234-5678-9012"). A 16-digit card number is one run, hidden whole. The decision is per number
 * over all the texts given: compared by digits only (spaces and dashes dropped, Devanagari digits read as ASCII), if
 * the number stands anywhere with a cue that keeps it readable, no entry is added for it; otherwise one entry hides
 * it everywhere. Amounts, invoice, receipt, registry, registration, crime, challan, CNR and policy numbers, वाद
 * संख्या, खसरा संख्या, plots, numbers, Nos., year lists, PIN code lists and chains of 1 to 3 digit groups stay
 * readable, as main leaves them.
 */

const MIN_DIGITS = 9;
const MAX_DIGITS = 18;
const MAX_GROUP = 6;
const MIN_GROUP = 2;
const TOKEN_EXACT = /^\[\[PARTY_(\d+)\]\]$/;
const WORD = /[\p{L}\p{M}]+/gu;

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

/** Shapes main leaves readable: year lists, PIN code lists, chains of 1 to 3 digit groups. */
const readableShape = (groups: readonly Group[], text: string): boolean => {
  if (groups.length <= 1) return false;
  if (groups.every((group) => group.length <= 3)) return true;
  if (groups.every((group) => group.length === 4 && yearLike(text.slice(group.start, group.end)))) return true;
  if (groups.every((group) => group.length === 6)) return true;
  return false;
};

const wordsIn = (slice: string): string[] => {
  const out: string[] = [];
  for (const match of slice.matchAll(WORD)) out.push(match[0].normalize('NFC').toLowerCase());
  return out;
};

const beforeWindow = (text: string, start: number): string => {
  const sliced = text.slice(Math.max(0, start - 120), start);
  const line = Math.max(sliced.lastIndexOf('\n'), sliced.lastIndexOf('\r'));
  return line < 0 ? sliced : sliced.slice(line + 1);
};
const afterWindow = (text: string, end: number): string => {
  const sliced = text.slice(end, Math.min(text.length, end + 80));
  const line = sliced.search(/[\r\n]/u);
  return line < 0 ? sliced : sliced.slice(0, line);
};

const CURRENCY: ReadonlySet<string> = new Set(['rs', 'inr', 'rupee', 'rupees', 'रुपये', 'रु', 'राशि']);
const NUMBER_WORDS: ReadonlySet<string> = new Set(['no', 'nos', 'number', 'numbers', 'plot', 'plots']);
const CUE_BEFORE: ReadonlySet<string> = new Set([
  'invoice', 'invoices', 'receipt', 'receipts', 'registry', 'registration', 'registrations',
  'crime', 'challan', 'challans', 'cnr', 'policy', 'policies',
  // Case, citation, section, article and khasra numbers stay as main leaves them.
  'section', 'sections', 'sec', 'article', 'articles', 'rule', 'rules', 'regulation', 'regulations',
  'order', 'orders', 'para', 'paragraph', 'paragraphs', 'clause', 'clauses', 'annexure', 'annexures',
  'exhibit', 'exhibits', 'item', 'items', 'case', 'cases', 'suit', 'suits', 'petition', 'petitions',
  'appeal', 'appeals', 'complaint', 'complaints', 'fir', 'scc', 'air', 'cri', 'crl', 'lj', 'insc', 'scr',
  'wp', 'ca', 'cma', 'slp', 'cwp', 'rsa', 'lpa', 'crp', 'mact', 'khasra', 'khata', 'khatoni', 'khewat',
  'gata', 'survey', 'खसरा', 'खाता', 'धारा', 'अनुच्छेद', 'नियम', 'आदेश', 'कंडिका',
]);
const CUE_PAIR: ReadonlySet<string> = new Set(['वाद', 'खसरा']);
const SANCTION_LOAN: ReadonlySet<string> = new Set(['sanction', 'sanctioned', 'sanctioning', 'loan', 'loans']);
const LOAN_OBJECT: ReadonlySet<string> = new Set(['account', 'accounts', 'no', 'nos', 'number', 'numbers']);

const beforeCue = (text: string, start: number): boolean => {
  const words = wordsIn(beforeWindow(text, start));
  // A rupee sign directly before the run, with spaces allowed.
  let at = start - 1;
  while (at >= 0 && (text[at] === ' ' || text[at] === '\t')) at -= 1;
  if (at >= 0 && text[at] === '₹') return true;
  if (words.length === 0) return false;
  const last = words[words.length - 1] as string;
  const prev = words[words.length - 2] ?? '';
  const third = words[words.length - 3] ?? '';
  if (CURRENCY.has(last)) return true;
  if (CUE_BEFORE.has(last)) return true;
  if (NUMBER_WORDS.has(last)) return true;
  if (last === 'संख्या' && CUE_PAIR.has(prev)) return true;
  if (CUE_BEFORE.has(prev) && (last === 'no' || last === 'nos' || last === 'number' || last === 'numbers')) return true;
  // "Sanctioned amount", "loan amount", "loan of", "bank sanctioned", "loan" directly before.
  if (SANCTION_LOAN.has(last)) {
    if (last === 'loan' && LOAN_OBJECT.has(prev)) return false;
    return true;
  }
  if (SANCTION_LOAN.has(prev)) {
    if (prev === 'loan' && LOAN_OBJECT.has(last)) return false;
    return true;
  }
  if (SANCTION_LOAN.has(third) && (last === 'amount' || last === 'sum' || last === 'of')) return true;
  return false;
};

const afterCue = (text: string, end: number): boolean => {
  let at = end;
  while (at < text.length && (text[at] === ' ' || text[at] === '\t')) at += 1;
  if (at < text.length && text[at] === '₹') return true;
  const words = wordsIn(afterWindow(text, end));
  if (words.length === 0) return false;
  const first = words[0] as string;
  const second = words[1] ?? '';
  if (CURRENCY.has(first)) return true;
  if (SANCTION_LOAN.has(first) && first !== 'loan') return true;
  if (SANCTION_LOAN.has(second) && (first === 'was' || first === 'is' || first === 'were')) return true;
  return false;
};

const tokenOrBrace = (text: string, at: number): number => {
  if (text.startsWith('[[PARTY_', at)) {
    const close = text.indexOf(']]', at + 9);
    if (close !== -1) return close + 2;
  }
  if (text.startsWith('{{', at)) {
    const close = text.indexOf('}}', at + 2);
    if (close !== -1) return close + 2;
  }
  return at;
};

const isWordChar = (char: string | undefined): boolean => {
  if (char === undefined) return false;
  return /[\p{L}\p{N}]/u.test(char);
};

/** One left-to-right scan of a text: every numeric run that can be a long private number, with its groups. */
const scanText = (text: string, keepRanges: readonly { start: number; end: number }[]): Occurrence[] => {
  const out: Occurrence[] = [];
  const length = text.length;
  if (length === 0) return out;
  const insideKeep = (start: number, end: number): boolean => {
    for (const range of keepRanges) {
      if (range.start < end && range.end > start) return true;
      if (range.start >= end) break;
    }
    return false;
  };
  let at = 0;
  while (at < length) {
    const skipped = tokenOrBrace(text, at);
    if (skipped !== at) { at = skipped; continue; }
    const char = text[at] as string;
    if (!isDigitChar(char)) {
      const code = text.codePointAt(at) as number;
      at += code > 0xffff ? 2 : 1;
      continue;
    }
    if (at > 0 && isWordChar(text[at - 1])) { at += 1; continue; }
    const chainStart = at;
    const groups: Group[] = [];
    let pos = at;
    while (pos < length) {
      const groupStart = pos;
      while (pos < length && isDigitChar(text[pos] as string)) pos += 1;
      groups.push({ start: groupStart, end: pos, length: pos - groupStart });
      if (pos + 1 < length && (text[pos] === ' ' || text[pos] === '-') && isDigitChar(text[pos + 1] as string)) {
        pos += 1;
        continue;
      }
      break;
    }
    const chainEnd = pos;
    at = chainEnd;
    const pushSegment = (segment: readonly Group[]): void => {
      if (segment.length === 0) return;
      if (segment.length === 1) {
        const one = segment[0] as Group;
        if (one.length < MIN_DIGITS || one.length > MAX_DIGITS) return;
      } else {
        if (segment.some((group) => group.length < MIN_GROUP)) return;
        const total = segment.reduce((sum, group) => sum + group.length, 0);
        if (total < MIN_DIGITS || total > MAX_DIGITS) return;
      }
      const start = (segment[0] as Group).start;
      const end = (segment[segment.length - 1] as Group).end;
      const after = text[end];
      if (after === '/' || after === '\\' || after === '_' || after === ':') return;
      if ((after === '.' || after === ',') && isDigitChar(text[end + 1] ?? '')) return;
      if (isWordChar(after)) return;
      if (start > 0) {
        const prev = text[start - 1] as string;
        if (prev === '.' || prev === '/' || prev === '\\' || prev === ':') return;
        if (prev === '-' && isDigitChar(text[start - 2] ?? '')) return;
      }
      const original = text.slice(start, end);
      out.push({ start, end, original, key: digitKey(original), groups: [...segment] });
    };
    let segment: Group[] = [];
    for (const group of groups) {
      if (group.length > MAX_GROUP || group.length < MIN_GROUP) {
        pushSegment(segment);
        segment = [];
        if (group.length > MAX_GROUP) pushSegment([group]);
        continue;
      }
      segment.push(group);
    }
    pushSegment(segment);
    if (at === chainStart) at += 1;
    if (keepRanges.length > 0 && insideKeep(chainStart, chainEnd)) {
      // The run stands inside a kept id or marker; it was collected above only to move on.
      while (out.length > 0 && (out[out.length - 1] as Occurrence).start >= chainStart
        && (out[out.length - 1] as Occurrence).end <= chainEnd) out.pop();
    }
  }
  return out;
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
  // Any UUID-shaped app code is never private number text.
  for (const match of text.matchAll(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/giu)) {
    const at = match.index ?? 0;
    ranges.push({ start: at, end: at + match[0].length });
  }
  return ranges.sort((a, b) => a.start - b.start);
};

interface Span { start: number; end: number }

/** The long digit runs in one text, before any cue is read. */
export const longNumberSpans = (text: string): Span[] =>
  scanText(text, []).map((occurrence) => ({ start: occurrence.start, end: occurrence.end }));

const readMap = (map: MaskMap): { entries: MaskEntry[]; keepIds: string[] } => {
  if (typeof map !== 'object' || map === null || !Array.isArray(map.entries)) return { entries: [], keepIds: [] };
  return {
    entries: map.entries.filter((entry) => typeof entry === 'object' && entry !== null),
    keepIds: Array.isArray(map.keepIds) ? map.keepIds : [],
  };
};

/**
 * The map with hidden entries for the long private numbers in all the texts. The given map and its entries are
 * never changed; the result is a new map holding the original entries and the added hidden entries.
 */
export const withPrivateNumbersHidden = (map: MaskMap, texts: readonly string[]): MaskMap => {
  const { entries, keepIds } = readMap(map);
  const baseEntries = entries.map((entry) => ({ ...entry }));
  const result: MaskMap = { ...map, entries: baseEntries };
  if (texts.length === 0) return result;

  const existingKeys = new Set<string>();
  let next = 0;
  for (const entry of entries) {
    if (typeof entry.original === 'string') existingKeys.add(digitKey(entry.original));
    const token = typeof entry.token === 'string' ? TOKEN_EXACT.exec(entry.token) : null;
    if (token !== null) next = Math.max(next, Number(token[1]));
  }

  const readableKeys = new Set<string>();
  const hiddenByKey = new Map<string, string>();
  for (const text of texts) {
    if (typeof text !== 'string' || text === '') continue;
    const keepRanges = keepRangesOf(text, keepIds);
    let previousEnd = -1;
    let previousReadable = false;
    for (const occurrence of scanText(text, keepRanges)) {
      const listGap = previousEnd >= 0 && /^[\s,;]*$/u.test(text.slice(previousEnd, occurrence.start));
      const readable: boolean = readableShape(occurrence.groups, text) || beforeCue(text, occurrence.start)
        || afterCue(text, occurrence.end) || (listGap && previousReadable);
      if (readable) {
        readableKeys.add(occurrence.key);
      } else if (!hiddenByKey.has(occurrence.key)) {
        hiddenByKey.set(occurrence.key, occurrence.original);
      }
      previousEnd = occurrence.end;
      previousReadable = readable;
    }
  }

  const added: MaskEntry[] = [];
  for (const [key, original] of hiddenByKey) {
    if (readableKeys.has(key) || existingKeys.has(key)) continue;
    next += 1;
    added.push({ original, token: `[[PARTY_${String(next)}]]`, hidden: true });
  }
  if (added.length > 0) result.entries = [...baseEntries, ...added];
  return result;
};
