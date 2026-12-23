// The one-pass number reading in masking.ts must give the same answers as the earlier code. Its mask(), findUnmasked()
// and unmask() are compared with a copy of the earlier module kept beside it on 20,000 generated (text, map) pairs
// with a fixed seed, and the time with 2,000 number entries is printed. Invented names, numbers and facts only.
import { describe, expect, it } from 'vitest';
import { findUnmasked, mask, unmask } from './masking';
import type { MaskMap } from './masking';
import { findUnmasked as oldFindUnmasked, mask as oldMask, unmask as oldUnmask } from '../test-support/masking.oldGuard';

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
// What can stand at a number's edge: another digit, a joiner or separator, a Devanagari digit or a letter.
const NUMBER_EDGES = ['7', '1234', ' ', '-', '.', '/', '\u00a0', '\u200b', '\u200c', '\u200d', '\ufeff', '\u00ad',
  '\u096b', '\u0967\u0968', 'a', '\u0928', '\u00e9'];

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
      if (original.includes(' ')) tags.add('number-spaced');
      if (original.includes('-')) tags.add('number-dashed');
      if (original.includes('\u00b2')) tags.add('number-superscript');
      if ([...original].some((c) => CIRCLED.includes(c))) tags.add('number-circled');
      if ([...original].some((c) => DEV_DIGITS.includes(c))) tags.add('number-devanagari');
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
      let number = typedNumber(entry.original);
      if (r() < 0.6) {
        const kind = Math.floor(r() * 4);
        const digits = r() < 0.5 ? '7' : '1234';
        if (kind === 0) { number = `${digits}${number}${digits}`; tags.add('number-in-longer'); }
        else if (kind === 1) { number = `${digits}${number}`; tags.add('number-in-longer'); }
        else if (kind === 2) { number = `${number}${digits}`; tags.add('number-in-longer'); }
        else {
          const edge = (): string => r() < 0.5 ? NUMBER_EDGES[Math.floor(r() * NUMBER_EDGES.length)] as string : '';
          number = `${edge()}${number}${edge()}`;
        }
        tags.add('number-edge');
      }
      pieces.push(number);
      tags.add('entry-in-text');
    } else if (choice < 0.55) {
      pieces.push(gapOf(r));
      tags.add('gap');
    } else if (choice < 0.62) {
      // A very long run of joiners, inside or beside a number: the earlier code read such a text as a whole.
      const joiner = JOINERS[Math.floor(r() * JOINERS.length)] as string;
      const run = joiner.repeat(500 + Math.floor(r() * 30));
      if (entries.length > 0 && r() < 0.5) {
        const entry = entries[Math.floor(r() * entries.length)] as { original: string };
        const digits = entry.original.replace(/\D/gu, '');
        if (digits.length >= 2 && r() < 0.5) {
          const at = 1 + Math.floor(r() * (digits.length - 1));
          pieces.push(`${digits.slice(0, at)}${run}${digits.slice(at)}`);
        } else {
          pieces.push(`${run}${entry.original}${run}`);
        }
      } else pieces.push(run);
      tags.add('long-joiners');
    } else if (choice < 0.7) {
      pieces.push(`[[PARTY_${String(1 + Math.floor(r() * 4))}]]`);
      tags.add('token');
    } else if (choice < 0.78) {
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

describe('the one-pass number reading keeps the same answers', () => {
  it('leaves a hidden number inside a longer number as the earlier code does', () => {
    const map: MaskMap = { entries: [{ original: '123456789012', token: '[[PARTY_1]]', hidden: true }] };
    const text = 'Card 1234567890123456 was used.';
    expect(oldMask(text, map)).toBe(text);
    expect(mask(text, map)).toBe(text);
    expect(findUnmasked(text, map)).toEqual(oldFindUnmasked(text, map));
    expect(findUnmasked(text, map)).toEqual(['123456789012']);
  });

  it('gives the same mask, guard and unmask answers as the earlier code on 20,000 generated pairs', () => {
    const r = rng(0x5eed1234);
    const tags = new Set<string>();
    let compared = 0;
    for (let pair = 0; pair < 20000; pair += 1) {
      const { text, map, tags: seen } = generate(r);
      for (const tag of seen) tags.add(tag);
      const before = {
        masked: oldMask(text, map),
        found: oldFindUnmasked(text, map),
        unmasked: oldUnmask(oldMask(text, map), map),
      };
      const after = {
        masked: mask(text, map),
        found: findUnmasked(text, map),
        unmasked: unmask(mask(text, map), map),
      };
      const maskedFoundBefore = oldFindUnmasked(before.masked, map);
      const maskedFoundAfter = findUnmasked(after.masked, map);
      if (JSON.stringify(before) !== JSON.stringify(after)) {
        // A folded spelling (long s, final sigma) is masked now where the earlier code left it readable. That is the
        // only difference allowed here: found is unchanged, the new mask hides at least as many letters and unmask
        // restores each entry's registered spelling exactly.
        const visibleLetters = (maskedText: string): number =>
          Array.from(maskedText.replace(/\[\[PARTY_\d+\]\]/gu, ' ')).filter((char) => /\p{L}/u.test(char)).length;
        const exactRestore = after.unmasked === after.masked.replace(/\[\[PARTY_\d+\]\]/gu, (token) =>
          map.entries.find((entry) => entry.token === token)?.original ?? token);
        const foldOnly = JSON.stringify(before.found) === JSON.stringify(after.found)
          && before.masked !== after.masked && exactRestore
          && visibleLetters(after.masked) < visibleLetters(before.masked)
          && maskedFoundBefore.length > 0
          && maskedFoundAfter.every((hit) => maskedFoundBefore.includes(hit));
        if (!foldOnly) {
          throw new Error(`pair ${String(pair)} differs: ${JSON.stringify({ text, map, before, after })}`);
        }
      } else if (JSON.stringify(maskedFoundBefore) !== JSON.stringify(maskedFoundAfter)) {
        throw new Error(`pair ${String(pair)} masked guard differs: ${JSON.stringify({ text, map, maskedFoundBefore, maskedFoundAfter })}`);
      }
      compared += 1;
    }
    expect(compared).toBe(20000);
    for (const needed of ['name', 'number', 'alias', 'hidden', 'not-hidden', 'number-spaced', 'number-dashed',
      'number-superscript', 'number-circled', 'number-devanagari', 'title', 'gap', 'token', 'entry-in-text',
      'number-edge', 'number-in-longer', 'long-joiners']) {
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
