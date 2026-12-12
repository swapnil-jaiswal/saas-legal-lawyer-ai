import type { Party } from './matter';
// Stage-2 stubs. Each contract line is kept word for word as an overload signature.
export interface MaskEntry { original: string; token: string }   // token format: [[PARTY_<n>]]
export interface MaskMap { entries: MaskEntry[] }

const TOKEN_PREFIX = '[[PARTY_';
const TOKEN_SUFFIX = ']]';
const TOKEN_EXACT = /^\[\[PARTY_\d+\]\]$/;
const TOKEN_REFERENCE = /\[\[PARTY_\d+\]\]/g;
const TOKEN_NAME = /PARTY_(\d+)/gi;
const POSSESSIVE_TAIL = /['’]s$/;
const WHITESPACE_RUN = /\s+/gu;
const WORD_START = /^[\p{L}\p{N}]/u;
const WORD_END = /[\p{L}\p{N}]$/u;
const LETTER_WORD = /[\p{L}][\p{L}'’.-]*/gu;

const tokenFor = (n: number): string => `${TOKEN_PREFIX}${String(n)}${TOKEN_SUFFIX}`;

// Two spellings of one name differ only in case and runs of whitespace, so both sides are compared in this form.
const collapse = (text: string): string => text.normalize('NFC').replace(WHITESPACE_RUN, ' ').trim();
const keyOf = (text: string): string => collapse(text).toLowerCase();

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

// A name matches as a whole word, whatever way its spaces are typed. A name is not a prefix of a longer word.
const namePattern = (original: string): string => {
  const pattern = original.split(' ').filter((word) => word !== '').map(escapeRegExp).join('[\\s\\u00a0]+');
  const head = WORD_START.test(original) ? '(?<![\\p{L}\\p{N}])' : '';
  const tail = WORD_END.test(original) ? '(?![\\p{L}\\p{N}])' : '';
  return head + pattern + tail;
};

interface Matcher { regex: RegExp | null; byKey: Map<string, string> }

// Longest first, so a full name is tried before a name that is part of it. A repeated name keeps its first token.
const buildMatcher = (map: MaskMap): Matcher => {
  const byKey = new Map<string, string>();
  const patterns: { key: string; pattern: string; weight: number }[] = [];
  for (const entry of map.entries) {
    const original = collapse(entry.original);
    if (original === '' || !TOKEN_EXACT.test(entry.token)) continue;
    const key = original.toLowerCase();
    if (byKey.has(key)) continue;
    byKey.set(key, entry.token);
    const words = original.split(' ').filter((word) => word !== '');
    if (words.length === 0) continue;
    patterns.push({ key, pattern: namePattern(original), weight: words.length * 100_000 + original.length });
  }
  if (patterns.length === 0) return { regex: null, byKey };
  patterns.sort((a, b) => b.weight - a.weight || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const alternation = patterns.map((p) => p.pattern).join('|');
  return { regex: new RegExp(`(?:${alternation})(?:['’]s)?`, 'giu'), byKey };
};

// The possessive of a masked name stays outside the token: "Ram Kumar's" becomes "[[PARTY_1]]'s".
const replaceNames = (text: string, matcher: Matcher): { masked: string; spans: { start: number; end: number; token: string }[] } => {
  if (matcher.regex === null || text === '') return { masked: text, spans: [] };
  const spans: { start: number; end: number; token: string }[] = [];
  let masked = '';
  let last = 0;
  const regex = new RegExp(matcher.regex.source, matcher.regex.flags);
  for (const match of text.matchAll(regex)) {
    const raw = match[0];
    const at = match.index ?? 0;
    const isPossessive = POSSESSIVE_TAIL.test(raw);
    const tail = isPossessive ? raw.slice(-2) : '';
    const bare = isPossessive ? raw.slice(0, -2) : raw;
    const token = matcher.byKey.get(keyOf(bare));
    if (token === undefined) continue;
    masked += text.slice(last, at) + token + tail;
    spans.push({ start: masked.length - tail.length - token.length, end: masked.length - tail.length, token });
    last = at + raw.length;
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
    const key = original.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push({ original, token: tokenFor(entries.length + 1) });
  }
  return { entries };
}

export function mask(text: string, map: MaskMap): string;
export function mask(text: string, map: MaskMap): string {
  return replaceNames(text, buildMatcher(map)).masked;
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
  if (text === '') return [];
  const hits: string[] = [];
  const seen = new Set<string>();
  for (const entry of map.entries) {
    const original = collapse(entry.original);
    if (original === '') continue;
    const key = original.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    if (new RegExp(namePattern(original), 'iu').test(text)) hits.push(entry.original);
  }
  return hits;
}

// Matching is whole-word, case-insensitive, whitespace-tolerant, longest first; possessive 's stays outside the token;
// unmask restores the first entry for each token.
// n = 1.. over ALL parties by order; aliases share the token; blank names and aliases are skipped.
// The same map feeds maskDeep and the last guard (findUnmasked), so every register name is masked and checked.
export function buildMaskMapFromParties(parties: Pick<Party, 'id' | 'name' | 'aliases' | 'order'>[]): MaskMap;
export function buildMaskMapFromParties(parties: Pick<Party, 'id' | 'name' | 'aliases' | 'order'>[]): MaskMap {
  const ordered = parties.slice().sort((a, b) => a.order - b.order);
  const entries: MaskEntry[] = [];
  const seen = new Set<string>();
  ordered.forEach((party, index) => {
    const token = tokenFor(index + 1);
    for (const raw of [party.name, ...party.aliases]) {
      const original = collapse(raw ?? '');
      if (original === '') continue;
      const key = original.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      entries.push({ original, token });
    }
  });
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
  if (matcher.regex === null) return value;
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

export interface MaskPreview { masked: string; spans: { start: number; end: number; token: string }[]; unmaskedHits: string[]; warnings: ('phone' | 'aadhaar_like')[] } // spans index into masked

// A number that looks like a phone or an Aadhaar is only reported, never redacted, and the number itself is not repeated.
const AADHAAR_LIKE = /\b\d{4}[ -]?\d{4}[ -]?\d{4}\b/;
const PHONE_LIKE = /(?:\+\s?91[ -]?)?\b[6-9]\d{4}[ -]?\d{5}\b/;

const numberWarnings = (text: string): ('phone' | 'aadhaar_like')[] => {
  const spans: { start: number; end: number }[] = [];
  const found: { at: number; kind: 'phone' | 'aadhaar_like' }[] = [];
  for (const match of text.matchAll(new RegExp(AADHAAR_LIKE.source, 'g'))) {
    const at = match.index ?? 0;
    spans.push({ start: at, end: at + match[0].length });
    found.push({ at, kind: 'aadhaar_like' });
  }
  for (const match of text.matchAll(new RegExp(PHONE_LIKE.source, 'g'))) {
    const at = match.index ?? 0;
    const end = at + match[0].length;
    if (spans.some((span) => at >= span.start && end <= span.end)) continue;
    found.push({ at, kind: 'phone' });
  }
  found.sort((a, b) => a.at - b.at);
  const kinds: ('phone' | 'aadhaar_like')[] = [];
  for (const hit of found) if (!kinds.includes(hit.kind)) kinds.push(hit.kind);
  return kinds;
};

export function previewMask(text: string, map: MaskMap): MaskPreview;
export function previewMask(text: string, map: MaskMap): MaskPreview {
  const { masked, spans } = replaceNames(text, buildMatcher(map));
  return { masked, spans, unmaskedHits: findUnmasked(masked, map), warnings: numberWarnings(masked) };
}

const HONORIFICS = new Set(['shri', 'sri', 'smt', 'mr', 'mrs', 'ms', 'dr', 'prof', 'late', 'master']);
// Words that are capitalized by grammar, not because they name a person.
const NOT_A_NAME = new Set([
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
  'allahabad', 'lucknow', 'uttar', 'pradesh', 'delhi', 'kanpur', 'noida', 'gautam', 'buddh',
  'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november',
  'december', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
]);

const baseWord = (word: string): string => word.replace(/[.'’.-]+$/u, '').toLowerCase();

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
    if (words.length > 0 && HONORIFICS.has(baseWord(words[0]!.word))) words = words.slice(1);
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
    const eligible = /^\p{Lu}/u.test(word) && base.length >= 2 && !NOT_A_NAME.has(base);
    if (!eligible) {
      flush();
      continue;
    }
    if (run.length === 0) {
      run = [{ word, at }];
    } else if (!/^\s+$/u.test(text.slice(runEnd, at))) {
      flush();
      run = [{ word, at }];
    } else {
      run.push({ word, at });
    }
    runEnd = at + word.length;
    if (run.length > 4) flush();
  }
  flush();
  return suggested;
}

// Warnings are local only and do not redact numbers. Never send a preview, a map or suggestions as metadata.
