// The guard reads a hidden number written in ASCII digits off the digit fold, without a regular expression for each
// entry. Its answer must not move: the earlier findUnmasked is kept here as a copy and compared with the present one
// on 20,000 generated (text, map) pairs with a fixed seed, and the time of the earlier problem is printed.
// Invented names, numbers and facts only.
import { describe, expect, it } from 'vitest';
import { findUnmasked, guardTestInternals as I } from './masking';
import type { MaskMap } from './masking';

// ---- earlier findUnmasked (kept for comparison only) ----

interface OldNeedle { mode: 'letter' | 'digit'; text: string }
interface OldItem { original: string; raw: string; spellings: string[]; hiddenDigits: string | null; needles: OldNeedle[];
  margin: number; patterns: RegExp[] | null; wholeText: boolean }

const oldNamesIn = (text: string, map: MaskMap): string[] => {
  if (text === '') return [];
  const readings = I.readingsOf(text);
  const items: OldItem[] = [];
  const seen = new Set<string>();
  for (const entry of map.entries) {
    const original = I.collapse(entry.original);
    if (original === '') continue;
    const key = I.keyOf(original);
    if (key === '' || seen.has(key)) continue;
    seen.add(key);
    const spellings = [...new Set([original, original.replace(I.DRAWS_NOTHING, ''), original.normalize('NFKC')])]
      .filter((name) => name.trim() !== '');
    const hiddenDigits = entry.hidden === true ? I.numericDigitsOf(original) : null;
    const needles: OldNeedle[] = [];
    const seenNeedle = new Set<string>();
    const addNeedle = (needle: OldNeedle): void => {
      const id = `${needle.mode}:${needle.text}`;
      if (needle.text === '' || seenNeedle.has(id)) return;
      seenNeedle.add(id);
      needles.push(needle);
    };
    for (const name of spellings) for (const needle of I.needlesOf(name)) addNeedle(needle);
    if (hiddenDigits !== null) {
      const digits = I.digitsOfKey(hiddenDigits).slice(-6);
      if (digits !== '') addNeedle({ mode: 'digit', text: digits });
    }
    items.push({ original, raw: entry.original, spellings, hiddenDigits, needles,
      margin: Math.max(600, original.length * 8 + 100), patterns: null, wholeText: I.needsWholeText(original) });
  }
  const patternsOf = (item: OldItem): RegExp[] => {
    if (item.patterns !== null) return item.patterns;
    const sources = [...(item.hiddenDigits === null ? [] : [I.numericPattern(item.hiddenDigits, item.original)]),
      ...item.spellings.flatMap((name) => (/^\p{N}/u.test(name)
        ? [I.namePattern(name, true)] : [I.namePattern(name, true), I.gappedPattern(name), I.gluedPattern(name)]))];
    item.patterns = [...new Set(sources)].filter((source) => source !== null).map((source) => new RegExp(source, 'iu'));
    return item.patterns;
  };
  const wanted: Record<'letter' | 'digit', Set<string>> = { letter: new Set(), digit: new Set() };
  for (const item of items) for (const needle of item.needles) I.prefers(wanted[needle.mode], [needle]);
  const found = new Set<OldItem>();
  for (const reading of readings) {
    const squeezedBy: Record<'letter' | 'digit', { text: string; starts: number[]; ends: number[] } | null> =
      { letter: null, digit: null };
    const gramsBy: Record<'letter' | 'digit', Map<string, number[]> | null> = { letter: null, digit: null };
    const squeezedFor = (mode: 'letter' | 'digit'): { text: string; starts: number[]; ends: number[] } => {
      if (squeezedBy[mode] === null) squeezedBy[mode] = I.squeezeOf(reading, mode);
      return squeezedBy[mode] as { text: string; starts: number[]; ends: number[] };
    };
    const readingWhole = I.needsWholeText(reading);
    for (const item of items) {
      if (found.has(item)) continue;
      const patterns = (): RegExp[] => patternsOf(item);
      if (item.needles.length === 0 || item.wholeText || readingWhole) {
        if (patterns().some((pattern) => pattern.test(reading))) found.add(item);
        continue;
      }
      let hit = false;
      for (const needle of item.needles) {
        if (needle.text.length < I.GRAM) {
          if (patterns().some((pattern) => pattern.test(reading))) hit = true;
          if (hit) break;
          continue;
        }
        const squeezed = squeezedFor(needle.mode);
        if (gramsBy[needle.mode] === null) gramsBy[needle.mode] = I.gramIndexFor(squeezed.text, wanted[needle.mode]);
        for (const at of I.occurrencesOf(squeezed.text, needle.text, gramsBy[needle.mode])) {
          const start = squeezed.starts[at] as number;
          const end = squeezed.ends[at + needle.text.length - 1] as number;
          if (patterns().some((pattern) => I.matchesAround(reading, pattern, start, end, item.margin).length > 0)) {
            hit = true;
            break;
          }
        }
        if (hit) break;
      }
      if (hit) found.add(item);
    }
  }
  return items.filter((item) => found.has(item)).map((item) => item.raw);
};

const oldWithPartyTokens = (text: string, map: MaskMap): string => {
  const first = new Map<string, string>();
  const second = new Map<string, string>();
  for (const entry of map.entries) {
    if (entry.hidden === true) continue;
    const key = I.keyOf(entry.original);
    const held = first.get(key);
    if (held === undefined) first.set(key, entry.token);
    else if (held !== entry.token) second.set(entry.token, held);
  }
  return second.size === 0 ? text : text.replace(I.TOKEN_REFERENCE, (token) => second.get(token) ?? token);
};

const oldFindIn = (text: string, map: MaskMap): string[] => {
  const hits = oldNamesIn(text, map);
  for (const original of [...I.besideHidden(text, map), ...I.brokenHidden(text, map)]) {
    if (!hits.includes(original)) hits.push(original);
  }
  return hits;
};

const oldFindUnmasked = (text: string, map: MaskMap): string[] => {
  const keep = I.keepIdsOf(map);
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
    readable = text.replace(/\{\{[^{}]*\}\}/gu, blankIn);
    for (const id of [...keep].sort((a, b) => b.length - a.length)) {
      const escaped = id.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
      readable = readable.replace(new RegExp(`"${escaped}"`, 'giu'), ' ');
    }
  }
  return oldFindIn(oldWithPartyTokens(readable, map), map);
};

// ---- generated input, fixed seed ----

const rng = (seed: number): (() => number) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
};

const NAMES: readonly string[][] = [
  ['Suresh', 'Sundar'], ['suresh', 'Sundaram'], ['Sona', 'Sita'], ['Suresh', '\u017fundar'], ['Sara', 'Sushma'],
  ['\u03a3\u03bf\u03c6\u03af\u03b1', '\u0393\u03b9\u03ce\u03c1\u03b3\u03bf\u03c2'],
  ['\u0418\u0432\u0430\u043d', '\u041f\u0435\u0442\u0440\u043e\u0432'], ['\u041c\u0430\u0440\u0438\u044f', '\u0421\u0438\u0434\u043e\u0440\u043e\u0432\u0430'],
  ['\u0938\u0941\u0928\u0940\u0924\u093e', '\u0926\u0947\u0935\u0940'],
  ['\u0915\u0958\u092e\u0932', '\u091a\u0902\u0926\u094d\u0930'], ['\u0930\u093e\u092e', '\u0915\u0941\u092e\u093e\u0930'],
  ['\u0905\u0902\u0936\u0941', '\u0938\u093f\u0902\u0939'],
];
const TITLES = ['\u0936\u094d\u0930\u0940', '\u0936\u094d\u0930\u0940\u092e\u0924\u0940', '\u0915\u0941\u092e\u093e\u0930\u0940', '\u0921\u0949',
  'Shri', 'Smt.'];
const FILLER = ['the court', 'reads', 'and', 'then', 'filed', 'by', 'the', 'counsel', 'in', 'matter', '1', '2033'];
const JOINERS = ['\u200b', '\u200c', '\u200d', '\u00ad'];
const GAPS = [' ', '-'];
const GAP_SIZES = [1, 499, 500, 501, 700];
const DEV_DIGITS = '\u0966\u0967\u0968\u0969\u096a\u096b\u096c\u096d\u096e\u096f';
const CIRCLED = '\u2460\u2461\u2462\u2463\u2464\u2465\u2466\u2467\u2468\u2469';

const toDevanagari = (digits: string): string => digits.replace(/[0-9]/gu, (d) => DEV_DIGITS.charAt(Number(d)));

const numberSpelling = (r: () => number, digits: string): string => {
  const pick = Math.floor(r() * 7);
  if (pick === 0) return digits;
  if (pick === 1) return Array.from(digits).join(' ');
  if (pick === 2) return Array.from(digits).join('-');
  if (pick === 3) return toDevanagari(digits);
  if (pick === 4) return `${digits}\u00b2`;
  if (pick === 5) return Array.from(digits).map((d, i) => (i === 2 ? CIRCLED.charAt(Number(d)) : d)).join('');
  return `${digits.slice(0, 4)} ${digits.slice(4)}`;
};

const joinWord = (r: () => number, word: string): string => {
  if (word.length < 2 || r() < 0.6) return word;
  const at = 1 + Math.floor(r() * (word.length - 1));
  return word.slice(0, at) + JOINERS[Math.floor(r() * JOINERS.length)] + word.slice(at);
};

const gapOf = (r: () => number): string => {
  const size = GAP_SIZES[Math.floor(r() * GAP_SIZES.length)] as number;
  return (GAPS[Math.floor(r() * GAPS.length)] as string).repeat(size);
};

const randomDigits = (r: () => number): string => {
  const length = 6 + Math.floor(r() * 7);
  let out = String(1 + Math.floor(r() * 9));
  for (let i = 1; i < length; i += 1) out += String(Math.floor(r() * 10));
  return out;
};

interface Generated { text: string; map: MaskMap; tags: Set<string> }

const generate = (r: () => number): Generated => {
  const tags = new Set<string>();
  const entries: { original: string; token: string; hidden?: true }[] = [];
  const count = 1 + Math.floor(r() * 4);
  let next = 1;
  const add = (original: string, hidden: boolean): void => {
    const entry: { original: string; token: string; hidden?: true } = { original, token: `[[PARTY_${String(next)}]]` };
    if (hidden) entry.hidden = true;
    entries.push(entry);
    next += 1;
  };
  let firstPartyName = '';
  for (let i = 0; i < count; i += 1) {
    const kind = r();
    if (kind < 0.5) {
      const pair = NAMES[Math.floor(r() * NAMES.length)] as string[];
      let name = `${joinWord(r, pair[0] as string)} ${joinWord(r, pair[1] as string)}`;
      if (r() < 0.35) { name = `${TITLES[Math.floor(r() * TITLES.length)] as string} ${name}`; tags.add('title'); }
      if (firstPartyName === '') firstPartyName = name;
      if (r() < 0.25) add(name, true);
      else add(name, false);
      tags.add('name');
      if (r() < 0.3) { add(name, false); tags.add('alias'); }
    } else {
      const digits = randomDigits(r);
      let original = numberSpelling(r, digits);
      if (r() < 0.55) original = digits;
      if (r() > 0.55 && r() < 0.85) { original = digits; tags.add('number-hidden-plain'); }
      add(original, r() < 0.5);
      tags.add('number');
      const kinds = ['spaced', 'dashed', 'superscript', 'circled', 'devanagari'];
      if (original.includes(' ')) tags.add('number-spaced');
      if (original.includes('-')) tags.add('number-dashed');
      if (original.includes('\u00b2')) tags.add('number-superscript');
      if ([...original].some((c) => CIRCLED.includes(c))) tags.add('number-circled');
      if ([...original].some((c) => DEV_DIGITS.includes(c))) tags.add('number-devanagari');
      if (kinds.length === 0) tags.add('nothing');
      if (r() < 0.3 && entries.length > 0) { add(original, true); tags.add('alias'); }
    }
    if (entries.length > 0 && (entries[entries.length - 1]!.hidden === true)) tags.add('hidden');
    else tags.add('not-hidden');
  }
  const pieces: string[] = [];
  const typedNumber = (original: string): string => {
    const by = Math.floor(r() * 5);
    if (by === 0) return joinWord(r, original);
    if (by === 1) return original.toLowerCase();
    if (by === 2) return original.split(' ').join(gapOf(r).slice(0, 1 + Math.floor(r() * 3)));
    if (by === 3) return numberSpelling(r, original.replace(/\D/gu, ''));
    return original;
  };
  const parts = 2 + Math.floor(r() * 6);
  for (let i = 0; i < parts; i += 1) {
    const choice = r();
    if (choice < 0.45 && entries.length > 0) {
      const entry = entries[Math.floor(r() * entries.length)] as { original: string };
      pieces.push(typedNumber(entry.original));
      tags.add('entry-in-text');
    } else if (choice < 0.55) {
      pieces.push(gapOf(r));
      tags.add('gap');
    } else if (choice < 0.65) {
      pieces.push(`[[PARTY_${String(1 + Math.floor(r() * 4))}]]`);
      tags.add('token');
    } else if (choice < 0.72) {
      const digits = randomDigits(r);
      pieces.push(numberSpelling(r, digits).split(' ').slice(0, 2).join(' '));
    } else {
      pieces.push(FILLER[Math.floor(r() * FILLER.length)] as string);
    }
    if (r() < 0.5) pieces.push(GAPS[Math.floor(r() * GAPS.length)] as string);
  }
  if (r() < 0.2 && firstPartyName !== '') pieces.push(joinWord(r, firstPartyName));
  return { text: pieces.join(r() < 0.5 ? '' : ' '), map: { entries }, tags };
};

describe('the guard reads many number entries without a pattern for each', () => {
  it('gives the same answer as the earlier findUnmasked on 20,000 generated pairs', () => {
    const r = rng(0x5eed1234);
    const tags = new Set<string>();
    let compared = 0;
    for (let pair = 0; pair < 20000; pair += 1) {
      const { text, map, tags: seen } = generate(r);
      for (const tag of seen) tags.add(tag);
      const before = oldFindUnmasked(text, map);
      const after = findUnmasked(text, map);
      if (JSON.stringify(before) !== JSON.stringify(after)) {
        throw new Error(`pair ${String(pair)} differs: ${JSON.stringify({ text, map, before, after })}`);
      }
      compared += 1;
    }
    expect(compared).toBe(20000);
    for (const needed of ['name', 'number', 'alias', 'hidden', 'not-hidden', 'number-spaced', 'number-dashed',
      'number-superscript', 'number-circled', 'number-devanagari', 'title', 'gap', 'token', 'entry-in-text']) {
      expect(tags.has(needed), needed).toBe(true);
    }
  }, 600000);

  it('prints the time of the final check with 2,000 nine-digit number entries', () => {
    const entries = [];
    const parts: string[] = [];
    for (let i = 0; i < 2000; i += 1) {
      const digits = String(100000000 + i * 2);
      entries.push({ original: digits, token: `[[PARTY_${String(i + 1)}]]`, hidden: true as const });
      parts.push(`Account ${digits}, court of the judge. `);
    }
    const map: MaskMap = { entries };
    const text = parts.join('');
    const started = performance.now();
    const hits = findUnmasked(text, map);
    const took = performance.now() - started;
    process.stdout.write(`findUnmasked with 2000 number entries: ${took.toFixed(0)} ms, ${String(hits.length)} hits\n`);
    expect(hits).toHaveLength(2000);
  }, 300000);
});
