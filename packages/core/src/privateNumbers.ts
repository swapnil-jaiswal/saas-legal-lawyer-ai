import type { MaskEntry, MaskMap } from './masking';

/**
 * Long private numbers as an added pass. Main's masking runs first and stays exactly as it is; this pass
 * reads the text main left readable and replaces a long digit run with its own token, added to the same
 * map so unmask puts back the very characters that were typed. Nothing main hid is ever shown again.
 *
 * A run is 9 to 18 digits, in ASCII or Devanagari digits, alone or in groups joined by one space or one dash
 * ("1234 5678 9012", "1234-5678-9012"). A 16-digit card number is hidden whole, as one token. Amounts
 * (with commas, or after Rs. or the rupee sign), dates, years, citations, case numbers, section or article
 * numbers and khasra numbers are left as main left them.
 */

const DIGIT = '0-9\\u0966-\\u096f';
const RUN = new RegExp(`(?<![\\p{L}\\p{N}])[${DIGIT}]+(?:[ -][${DIGIT}]+)*(?![\\p{L}\\p{N}])`, 'gu');
const DIGIT_GROUP = new RegExp(`[${DIGIT}]+`, 'gu');
const TOKEN_REFERENCE = /\[\[PARTY_\d+\]\]/g;
const TOKEN_EXACT = /^\[\[PARTY_(\d+)\]\]$/;
const MIN_DIGITS = 9;
const MAX_DIGITS = 18;
const MIN_GROUP = 2;
const MAX_GROUP = 6;

interface Span { start: number; end: number }

/** The long runs in one chain of digit groups, as spans in the masked text. A chain never crosses a comma. */
const chainSpans = (text: string, offset: number, run: string): Span[] => {
  const groups: { start: number; end: number; length: number }[] = [];
  for (const match of run.matchAll(DIGIT_GROUP)) {
    const at = offset + (match.index ?? 0);
    groups.push({ start: at, end: at + match[0].length, length: match[0].length });
  }
  const spans: Span[] = [];
  const alone = (group: { start: number; end: number; length: number }): boolean =>
    group.length >= MIN_DIGITS && group.length <= MAX_DIGITS;
  if (groups.length === 1) {
    const one = groups[0] as { start: number; end: number; length: number };
    if (alone(one)) spans.push({ start: one.start, end: one.end });
    return spans;
  }
  let at = 0;
  while (at < groups.length) {
    const group = groups[at] as { start: number; end: number; length: number };
    if (group.length > MAX_GROUP) {
      if (alone(group)) spans.push({ start: group.start, end: group.end });
      at += 1;
      continue;
    }
    if (group.length < MIN_GROUP) {
      at += 1;
      continue;
    }
    let last = at;
    let total = 0;
    while (last < groups.length) {
      const next = groups[last] as { start: number; end: number; length: number };
      if (next.length < MIN_GROUP || next.length > MAX_GROUP || total + next.length > MAX_DIGITS) break;
      total += next.length;
      last += 1;
    }
    if (last - at >= 2 && total >= MIN_DIGITS) {
      spans.push({ start: group.start, end: (groups[last - 1] as { start: number; end: number }).end });
      at = last;
      continue;
    }
    // One group of a chain can still be a long number on its own ("dated 2025 123456789").
    if (alone(group)) spans.push({ start: group.start, end: group.end });
    at += 1;
  }
  return spans;
};

/** The long digit runs in a text, before any cue is read: what the pass would look at. */
export const longNumberSpans = (text: string): Span[] => {
  const spans: Span[] = [];
  if (text === '') return spans;
  for (const match of text.matchAll(new RegExp(RUN.source, RUN.flags))) spans.push(...chainSpans(text, match.index ?? 0, match[0]));
  return spans;
};

const AMOUNT_WORD = '(?:rs\\.?|inr|rupees?|amount(?:ing)?|sum|fee|price|cost|value|valuation|compensation|damages|awarded|payable|drawn|cheque|check)';
const LEGAL_WORD = '(?:sections?|secs?\\.?|sec\\.?|u\\/s|rules?|articles?|orders?|paras?|paragraphs?|clauses?|annexures?|chapters?|parts?|regulations?|subsections?|exhibits?|items?|cases?|diary|diaries|suits?|petitions?|appeals?|complaints?|fir|serial|schedules?|applications?|misc\\.?|execution|revision|review|writ|khasra|khata|khatoni|khewat|gata|survey|plot|ref|refs|reference|'
  + 'scc|scr|insc|mplj|air|lj|cri\\.?\\s+lj|crl\\.?(?:\\s*lj)?|online(?:\\s+[\\p{L}]{2,12}){0,2}|'
  + 'w\\.p\\.?|c\\.a\\.?|c\\.m\\.a\\.?|o\\.s\\.?|f\\.a\\.f\\.o\\.?|slp|cwp|rsa|lpa|crp|mact|i\\.a\\.?|o\\.a\\.?|c\\.c\\.?|m\\.a\\.?|cr\\.?|'
  + 'खसरा|खाता|धारा|अनुच्छेद|नियम|आदेश|कंडिका)';
const NO_MARK = '(?:(?:nos?|no\\.?|number)\\.?\\s*)?';
const CUE = new RegExp(`(?:^|[^\\p{L}\\p{M}.])(?:₹|${AMOUNT_WORD}|${LEGAL_WORD})(?:\\s+(?:of|for|is))?\\s*${NO_MARK}[:#=.-]?\\s*$`, 'iu');
const DATE_CUE = /(?:\d{1,4}[./-]\d{1,2}[./-]\d{1,4}|\b(?:dated|date|dtd|w\.e\.f\.?)\b\.?)\s*[:.,-]?\s*$/iu;

const beforeOnLine = (text: string, at: number): string => {
  const slice = text.slice(Math.max(0, at - 100), at);
  const line = Math.max(slice.lastIndexOf('\n'), slice.lastIndexOf('\r'));
  return line < 0 ? slice : slice.slice(line + 1);
};

const restoreTokens = (text: string, lookup: ReadonlyMap<string, string>): string =>
  text.replace(TOKEN_REFERENCE, (token) => lookup.get(token) ?? token);

const insideBraces = (text: string, at: number): boolean => {
  const open = text.lastIndexOf('{{', at);
  return open !== -1 && open > text.lastIndexOf('}}', at);
};

const badBefore = (text: string, start: number): boolean => {
  const prev = text[start - 1] ?? '';
  if (prev === '.' || prev === '/' || prev === '\\' || prev === ':') return true;
  return prev === '-' && /[0-9\u0966-\u096f]/.test(text[start - 2] ?? '');
};

const badAfter = (text: string, end: number): boolean => {
  const next = text[end] ?? '';
  if (next === '/' || next === '\\' || next === '_' || next === ':') return true;
  if ((next === '.' || next === ',') && /[0-9\u0966-\u096f]/.test(text[end + 1] ?? '')) return true;
  return false;
};

/** True when the words just before the run name a sum, a date, a citation, a case or a statutory number. */
const cueBefore = (text: string, start: number, lookup: ReadonlyMap<string, string>): boolean => {
  const before = restoreTokens(beforeOnLine(text, start), lookup);
  if (CUE.test(before) || DATE_CUE.test(before)) return true;
  // A list after one cue ("Ref 123456789, 987654321,"): the cue stands before the whole list.
  let at = start;
  while (at > 0 && /[\s,;0-9\u0966-\u096f]/.test(text[at - 1] as string)) at -= 1;
  if (at < start) {
    const listBefore = restoreTokens(beforeOnLine(text, at), lookup);
    if (CUE.test(listBefore) || DATE_CUE.test(listBefore)) return true;
  }
  return false;
};

interface PassState {
  map: MaskMap;
  lookup: Map<string, string>;
  byOriginal: Map<string, string>;
  next: number;
}

const hideInText = (text: string, state: PassState): string => {
  if (text === '') return text;
  let out = '';
  let last = 0;
  for (const match of text.matchAll(new RegExp(RUN.source, RUN.flags))) {
    const runStart = match.index ?? 0;
    for (const span of chainSpans(text, runStart, match[0])) {
      if (span.start < last) continue;
      if (insideBraces(text, span.start)) continue;
      if (badBefore(text, span.start) || badAfter(text, span.end) || cueBefore(text, span.start, state.lookup)) continue;
      const original = text.slice(span.start, span.end);
      let token = state.byOriginal.get(original);
      if (token === undefined) {
        state.next += 1;
        token = `[[PARTY_${String(state.next)}]]`;
        const entry: MaskEntry = { original, token, hidden: true };
        state.map.entries.push(entry);
        state.byOriginal.set(original, token);
        state.lookup.set(token, original);
      }
      out += text.slice(last, span.start) + token;
      last = span.end;
    }
  }
  return last === 0 ? text : out + text.slice(last);
};

const isPlainObject = (value: object): boolean => {
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
};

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

/**
 * The added pass for one already-masked value: every long private number main left readable in a string
 * value is replaced by a token of its own. The new entries are added to the map the caller holds, so the
 * same map unmasks the reply back to the exact characters typed.
 */
export const addPrivateNumbers = <T>(value: T, map: MaskMap): T => {
  if (typeof map !== 'object' || map === null || !Array.isArray(map.entries)) return value;
  const lookup = new Map<string, string>();
  const byOriginal = new Map<string, string>();
  let next = 0;
  for (const entry of map.entries) {
    if (typeof entry.token !== 'string' || typeof entry.original !== 'string') continue;
    if (!lookup.has(entry.token)) lookup.set(entry.token, entry.original);
    const key = entry.original.trim();
    if (key !== '' && !byOriginal.has(key)) byOriginal.set(key, entry.token);
    const number = TOKEN_EXACT.exec(entry.token);
    if (number !== null) next = Math.max(next, Number(number[1]));
  }
  const state: PassState = { map, lookup, byOriginal, next };
  return walkStrings(value, (text) => hideInText(text, state)) as T;
};
