// rv-fa: a folded spelling must never take a hidden phrase's place, a shared folded key is left to the final check,
// and the two ligatures that uppercase to two letters are folded like the regex reads them.
import { describe, expect, it } from 'vitest';
import { findUnmasked, mask, unmask } from './masking';
import type { MaskMap } from './masking';
import { findUnmasked as oldFindUnmasked, mask as oldMask, unmask as oldUnmask } from '../test-support/masking.main';

const hiddenWordMap = (visible: string, hidden: string): MaskMap => ({ entries: [
  { original: visible, token: '[[PARTY_1]]' },
  { original: hidden, token: '[[PARTY_2]]', hidden: true },
] });

describe('masking: a folded spelling beside a hidden phrase', () => {
  const cases: [id: string, visible: string, hidden: string, text: string, masked: string, readable: string[]][] = [
    ['rv-fa HIGH 1', 'Moss B', 'Al Moss', 'The file says Al Moſs B is liable.',
      'The file says [[PARTY_2]] B is liable.', ['Moss B']],
    ['rv-fa HIGH 2', 'Moss B', 'House Moss', 'The file says House Moſs B is liable.',
      'The file says [[PARTY_2]] B is liable.', ['Moss B']],
    ['rv-fa HIGH 3', 'Moss Kumar', 'Secret Moss', 'The file says Secret Moſs Kumar is liable.',
      'The file says [[PARTY_2]] Kumar is liable.', ['Moss Kumar']],
  ];

  it.each(cases)('%s: the hidden phrase stays whole and the folded name gives way', (_id, visible, hidden, text, masked) => {
    const map = hiddenWordMap(visible, hidden);
    expect(mask(text, map)).toBe(masked);
    expect(findUnmasked(mask(text, map), map)).not.toEqual([]);
    expect(unmask(mask(text, map), map)).toBe(text.replace('Moſs', 'Moss').replace('Al Moſs', 'Al Moss')
      .replace('House Moſs', 'House Moss').replace('Secret Moſs', 'Secret Moss'));
  });

  it('does not offer any part of the hidden phrase in clear where the final check would pass it', () => {
    const map = hiddenWordMap('Moss B', 'Al Moss');
    const masked = mask('The file says Al Moſs B is liable.', map);
    expect(masked).not.toContain('Al');
    expect(findUnmasked(masked, map)).toEqual(['Moss B']);
  });
});

describe('masking: the ligatures that uppercase to two letters', () => {
  it('hides a registered ligature spelled with the other ligature', () => {
    const map: MaskMap = { entries: [{ original: 'Moss ﬆ', token: '[[PARTY_1]]' }] };
    const text = 'The paper names Moſs ﬅ here.';
    expect(mask(text, map)).toBe('The paper names [[PARTY_1]] here.');
    expect(findUnmasked(mask(text, map), map)).toEqual([]);
    expect(unmask(mask(text, map), map)).toBe('The paper names Moss ﬆ here.');
  });

  it('gives the longer name its own token where a shorter name is its prefix', () => {
    const map: MaskMap = { entries: [
      { original: 'Moss ﬆ', token: '[[PARTY_1]]' },
      { original: 'Moss', token: '[[PARTY_2]]' },
    ] };
    const text = 'The paper names Moſs ﬅ here.';
    expect(mask(text, map)).toBe('The paper names [[PARTY_1]] here.');
    expect(findUnmasked(mask(text, map), map)).toEqual([]);
    expect(unmask(mask(text, map), map)).toBe('The paper names Moss ﬆ here.');
  });

  it('leaves an unregistered spelling whose folded key two entries share to the final check', () => {
    const map: MaskMap = { entries: [
      { original: 'Moss', token: '[[PARTY_1]]' },
      { original: 'Moſs', token: '[[PARTY_2]]' },
    ] };
    for (const text of ['moſſ', 'mosſ']) {
      expect(mask(text, map)).toBe(text);
      expect(findUnmasked(mask(text, map), map)).not.toEqual([]);
    }
    // The two registered spellings keep their own tokens.
    expect(mask('Moss', map)).toBe('[[PARTY_1]]');
    expect(mask('Moſs', map)).toBe('[[PARTY_2]]');
  });
});

describe('masking: a shared folded spelling never falls to a shorter entry', () => {
  const cases: [id: string, entries: [string, string][], texts: string[]][] = [
    ['a shorter entry beside two entries sharing a folded key', [
      ['Moss', '[[PARTY_1]]'], ['Moſs', '[[PARTY_2]]'], ['Mos', '[[PARTY_3]]']],
      ['The file says moſſ is liable.', "The file says moſſ's is liable."]],
    ['three entries sharing a folded key and a shorter entry', [
      ['Moss', '[[PARTY_1]]'], ['Moſs', '[[PARTY_2]]'], ['Moſſ', '[[PARTY_3]]'], ['Mo', '[[PARTY_4]]']],
      ['The file says mosſ is liable.']],
    ['Greek entries sharing a folded key and a shorter entry', [
      ['Σίσυφος', '[[PARTY_1]]'], ['σίσυφοσ', '[[PARTY_2]]'], ['Σίσυφ', '[[PARTY_3]]']],
      ['The file says Σίςυφος is liable.']],
  ];

  it.each(cases)('%s: is left to the final check and takes no token', (_id, entries, texts) => {
    const map: MaskMap = { entries: entries.map(([original, token]) => ({ original, token })) };
    for (const text of texts) {
      const masked = mask(text, map);
      expect(masked).toBe(text);
      expect(masked).not.toContain('[[PARTY_');
      expect(findUnmasked(masked, map)).not.toEqual([]);
    }
  });

  it('keeps the result the old matcher gave where it left the spelling unchanged', () => {
    const twoShared = 'Moss Moſs Mos';
    const threeShared = 'Moss Moſs Moſſ Mo';
    const greekShared = 'Σίσυφος σίσυφοσ Σίσυφ';
    const mapOf = (originals: string): MaskMap => ({ entries: originals.split(' ').map((original, index) => ({
      original, token: `[[PARTY_${String(index + 1)}]]` })) });
    for (const [originals, text] of [
      [twoShared, 'The file says moſſ is liable.'],
      [twoShared, "The file says moſſ's is liable."],
      [greekShared, 'The file says Σίςυφος is liable.'],
    ] as [string, string][]) {
      const map = mapOf(originals);
      expect(oldMask(text, map)).toBe(text);
      expect(mask(text, map)).toBe(text);
      expect(findUnmasked(mask(text, map), map)).toEqual(oldFindUnmasked(oldMask(text, map), map));
    }
    // The old matcher took the exact prefix "mo" for the shorter entry Mo and left "sſ" readable; the shared
    // whole key now leaves the spelling to the final check instead.
    const three = mapOf(threeShared);
    expect(oldMask('The file says mosſ is liable.', three)).toBe('The file says [[PARTY_4]]sſ is liable.');
    expect(mask('The file says mosſ is liable.', three)).toBe('The file says mosſ is liable.');
    expect(findUnmasked('The file says mosſ is liable.', three)).not.toEqual([]);
  });
});

describe('masking: a shared folded key leaves its prefixes to the final check', () => {
  it('takes no token for a spelling that stands beside the shared ligature spelling', () => {
    const map: MaskMap = { entries: [
      { original: 'Moss ﬅ', token: '[[PARTY_1]]' },
      { original: 'Moss ﬆ', token: '[[PARTY_2]]' },
      { original: 'Moss', token: '[[PARTY_3]]' },
    ] };
    const text = 'The file says Moſs ﬅs is liable.';
    expect(findUnmasked(oldMask(text, map), map)).not.toEqual([]);
    expect(mask(text, map)).toBe(text);
    expect(findUnmasked(mask(text, map), map)).not.toEqual([]);
  });
});

// Seeded comparison of MAIN's matcher (copied into test-support) against the current one.
const mulberry32 = (seed: number): () => number => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const foldForCheck = (text: string): string => text.toLowerCase().normalize('NFC')
  .replace(/ſ/gu, 's').replace(/ς/gu, 'σ').replace(/[ﬅﬆ]/gu, '\ue000');
const wordsOf = (text: string): string[] => text.split(/[^\p{L}\p{M}]+/u).filter((word) => word !== '');
const TOKEN_ANY = /\[\[PARTY_\d+\]\]/g;
const LETTER = /\p{L}/u;
const visibleLetters = (masked: string): number =>
  Array.from(masked.replace(TOKEN_ANY, ' ')).filter((char) => LETTER.test(char)).length;

describe('masking: the folded matcher hides at least what c71dff6e hid', () => {
  it('compares 5000 seeded inputs against the old matcher', () => {
    const rng = mulberry32(0xfa2f01d);
    const mapRng = mulberry32(0xfa2f02e);
    const pickFrom = <T,>(source: () => number, items: readonly T[]): T =>
      items[Math.floor(source() * items.length)] as T;
    const namePool = [
      'Moss', 'Moss B', 'Moss Kumar', 'Moss House', 'Smith', 'ſmith', 'Smith B', 'νικος', 'νικοσ',
      'Σας', 'σασ', 'Mirel Tandakar', 'मिरेल टंडाकर', 'Moss ﬆ', 'Moss ﬅ', 'House Moss', 'Al Moss', 'Secret Moss',
    ];
    const hiddenPool = ['Al Moss', 'House Moss', 'Secret Moss', 'House Kumar', 'Al Kumar', 'मिरेल', 'Al ﬆ'];
    const fillers = ['The file says', 'the court noted', 'and', 'the order', 'dated today', 'liable', 'here', 'met today', 'paid'];
    const withTokens = (entries: [original: string, hidden?: boolean][]): MaskMap => ({
      entries: entries.map(([original, hidden], index) => (hidden === true
        ? { original, token: `[[PARTY_${index + 1}]]`, hidden: true }
        : { original, token: `[[PARTY_${index + 1}]]` })),
    });
    // A small pool of maps keeps the regexes compiled; the 5000 pairs come from mixed texts over every map.
    const maps: MaskMap[] = [
      withTokens([['Moss B'], ['Al Moss', true]]),
      withTokens([['Moss B'], ['House Moss', true]]),
      withTokens([['Moss Kumar'], ['Secret Moss', true]]),
      withTokens([['Moss ﬆ'], ['Moss']]),
      withTokens([['Moss'], ['Moſs']]),
      withTokens([['νικος'], ['νικοσ']]),
      withTokens([['Smith B'], ['Al Moss', true]]),
      withTokens([['Mirel Tandakar'], ['मिरेल', true]]),
      withTokens([['Moss ﬅ'], ['House Moss', true], ['Moss']]),
      withTokens([['Σας'], ['σασ', true]]),
      withTokens([['Smith'], ['ſmith B'], ['Al Moss', true]]),
      withTokens([['मिरेल टंडाकर'], ['Al ﬆ', true]]),
    ];
    for (let n = 0; n < 10; n += 1) {
      const chosen: [original: string, hidden?: boolean][] = [];
      const count = 1 + Math.floor(mapRng() * 4);
      for (let e = 0; e < count; e += 1) {
        const original = pickFrom(mapRng, namePool);
        if (!chosen.some(([held]) => foldForCheck(held) === foldForCheck(original))) chosen.push([original]);
      }
      if (chosen.length > 0 && chosen.length < 5 && mapRng() < 0.7) {
        const hidden = pickFrom(mapRng, hiddenPool);
        if (!chosen.some(([held]) => foldForCheck(held) === foldForCheck(hidden))) chosen.push([hidden, true]);
      }
      if (chosen.length > 0) maps.push(withTokens(chosen));
    }
    const mutate = (word: string): string => {
      let out = '';
      for (const char of word) {
        if (char === 's' && rng() < 0.6) out += 'ſ';
        else if (char === 'ſ' && rng() < 0.4) out += 's';
        else if (char === 'σ' && rng() < 0.5) out += 'ς';
        else if (char === 'ς' && rng() < 0.5) out += 'σ';
        else if (char === 'ﬅ' && rng() < 0.5) out += 'ﬆ';
        else if (char === 'ﬆ' && rng() < 0.5) out += 'ﬅ';
        else if (/\p{L}/u.test(char) && rng() < 0.25) out += rng() < 0.5 ? char.toUpperCase() : char.toLowerCase();
        else out += char;
      }
      if (rng() < 0.15) out += "'s";
      return out;
    };

    const fewerHidden: number[] = [];
    const acceptedLeak: number[] = [];
    const badRestore: number[] = [];
    for (let index = 0; index < 5000; index += 1) {
      const map = pickFrom(rng, maps);
      const entries = map.entries;
      const visible = entries.filter((entry) => entry.hidden !== true);
      const hidden = entries.filter((entry) => entry.hidden === true);
      const parts: string[] = [];
      if (rng() < 0.6 && hidden.length > 0 && visible.length > 0) {
        const firstWord = wordsOf(pickFrom(rng, visible).original)[0] ?? 'Moss';
        parts.push(`${mutate(pickFrom(rng, hidden).original)} ${mutate(firstWord)}`);
      }
      const pieces = 1 + Math.floor(rng() * 3);
      for (let p = 0; p < pieces; p += 1) {
        if (rng() < 0.5) parts.push(pickFrom(rng, fillers));
        else parts.push(mutate(pickFrom(rng, entries).original));
      }
      const text = `${parts.join(' ')} is liable.`;

      const oldMasked = oldMask(text, map);
      const newMasked = mask(text, map);
      if (visibleLetters(newMasked) > visibleLetters(oldMasked)) fewerHidden.push(index);

      if (oldMasked !== newMasked) {
        const oldReadable = oldFindUnmasked(oldMasked, map);
        if (oldReadable.length > 0 && findUnmasked(newMasked, map).length === 0) {
          const readableWords = (masked: string): Set<string> =>
            new Set(wordsOf(masked.replace(/\[\[PARTY_\d+\]\]/g, ' ')).map(foldForCheck));
          const oldWords = readableWords(oldMasked);
          const newWords = readableWords(newMasked);
          const exposed = entries.some((entry) => wordsOf(entry.original)
            .some((word) => Array.from(word).length >= 2
              && newWords.has(foldForCheck(word)) && !oldWords.has(foldForCheck(word))));
          if (exposed) acceptedLeak.push(index);
        }
      }
      // Every token the new matcher writes restores its own registered spelling.
      const restored = newMasked.replace(/\[\[PARTY_\d+\]\]/g, (token) =>
        entries.find((entry) => entry.token === token)?.original ?? token);
      if (unmask(newMasked, map) !== restored) badRestore.push(index);
    }
    expect(fewerHidden).toEqual([]);
    expect(acceptedLeak).toEqual([]);
    expect(badRestore).toEqual([]);
    // The old matcher itself still agrees on the plain spelling, so the comparison is meaningful.
    expect(oldMask('The file says Moss B is liable.', hiddenWordMap('Moss B', 'Al Moss')))
      .toBe('The file says [[PARTY_1]] is liable.');
    expect(oldUnmask(oldMask('The file says Moss B is liable.', hiddenWordMap('Moss B', 'Al Moss')),
      hiddenWordMap('Moss B', 'Al Moss'))).toBe('The file says Moss B is liable.');
  });

  it('gives no token to a mixed spelling whose folded key two entries share, as the old matcher did', () => {
    const maps: MaskMap[] = [
      { entries: [{ original: 'Moss', token: '[[PARTY_1]]' }, { original: 'Moſs', token: '[[PARTY_2]]' }] },
      { entries: [{ original: 'Moſs', token: '[[PARTY_1]]' }, { original: 'Moss', token: '[[PARTY_2]]' }] },
      { entries: [{ original: 'νικος', token: '[[PARTY_1]]' }, { original: 'νικοσ', token: '[[PARTY_2]]' }] },
    ];
    const spellings = ['moſſ', 'mosſ', 'MOSS', 'moſs', 'MoſS', 'moss', 'Moſs', 'νικοσ', 'νικος', 'νικοσ', 'νικΟΣ'];
    for (const map of maps) {
      for (const spelling of spellings) {
        const text = `The paper names ${spelling} here.`;
        const masked = mask(text, map);
        expect(masked).toBe(oldMask(text, map));
        expect(findUnmasked(masked, map)).toEqual(oldFindUnmasked(oldMask(text, map), map));
      }
    }
  });

  it('compares shared folded keys and prefix entries against the old matcher', () => {
    const rng = mulberry32(0xfa2f0c5);
    const mapRng = mulberry32(0xfa2f0d6);
    const pickFrom = <T,>(source: () => number, items: readonly T[]): T =>
      items[Math.floor(source() * items.length)] as T;
    const namePool = [
      'Moss', 'Moſs', 'Moſſ', 'Mos', 'Mo', 'Moss B', 'Moss Kumar', 'Smith', 'ſmith', 'Smith B',
      'Σίσυφος', 'σίσυφοσ', 'Σίσυφ', 'νικος', 'νικοσ', 'νικ', 'Mirel Tandakar', 'मिरेल टंडाकर', 'Moss ﬆ', 'Moss ﬅ',
    ];
    const hiddenPool = ['Al Moss', 'House Moss', 'Secret Moss', 'Al ﬆ', 'House Moſs'];
    const fillers = ['The file says', 'the court noted', 'and', 'the order', 'dated today', 'liable', 'here', 'met today', 'paid'];
    const withTokens = (entries: [original: string, hidden?: boolean][]): MaskMap => ({
      entries: entries.map(([original, hidden], index) => (hidden === true
        ? { original, token: `[[PARTY_${String(index + 1)}]]`, hidden: true }
        : { original, token: `[[PARTY_${String(index + 1)}]]` })),
    });
    const maps: MaskMap[] = [
      withTokens([['Moss'], ['Moſs'], ['Mos']]),
      withTokens([['Moss'], ['Moſs'], ['Moſſ'], ['Mo']]),
      withTokens([['Σίσυφος'], ['σίσυφοσ'], ['Σίσυφ']]),
      withTokens([['νικος'], ['νικοσ'], ['νικ']]),
      withTokens([['Moss B'], ['Moss'], ['Moſs'], ['Mo']]),
      withTokens([['Moss'], ['Moſs'], ['Al Moss', true]]),
      withTokens([['Smith'], ['ſmith'], ['Smith B'], ['Al Moss', true]]),
      withTokens([['Moss ﬆ'], ['Moss ﬅ'], ['Moss']]),
      withTokens([['Moss'], ['Mos'], ['Moss B']]),
      withTokens([['Moss'], ['Moſs'], ['Moſſ']]),
    ];
    const normalKey = (name: string): string => name.normalize('NFC').toLowerCase();
    for (let n = 0; n < 12; n += 1) {
      const chosen: [original: string, hidden?: boolean][] = [];
      const count = 1 + Math.floor(mapRng() * 4);
      for (let e = 0; e < count; e += 1) {
        const original = pickFrom(mapRng, namePool);
        // Two entries may share a folded key (Moss and Moſs); only an identical key is skipped.
        if (!chosen.some(([held]) => normalKey(held) === normalKey(original))) chosen.push([original]);
      }
      if (chosen.length > 0 && chosen.length < 5 && mapRng() < 0.4) {
        const hidden = pickFrom(mapRng, hiddenPool);
        if (!chosen.some(([held]) => normalKey(held) === normalKey(hidden))) chosen.push([hidden, true]);
      }
      if (chosen.length > 0) maps.push(withTokens(chosen));
    }
    const mutate = (word: string): string => {
      let out = '';
      for (const char of word) {
        if (char === 's' && rng() < 0.6) out += 'ſ';
        else if (char === 'ſ' && rng() < 0.4) out += 's';
        else if (char === 'σ' && rng() < 0.5) out += 'ς';
        else if (char === 'ς' && rng() < 0.5) out += 'σ';
        else if (char === 'ﬅ' && rng() < 0.5) out += 'ﬆ';
        else if (char === 'ﬆ' && rng() < 0.5) out += 'ﬅ';
        else if (/\p{L}/u.test(char) && rng() < 0.25) out += rng() < 0.5 ? char.toUpperCase() : char.toLowerCase();
        else out += char;
      }
      if (rng() < 0.15) out += "'s";
      return out;
    };

    const wrongTokens: number[] = [];
    const acceptedLeak: number[] = [];
    const lessHidden: number[] = [];
    for (let index = 0; index < 5000; index += 1) {
      const map = pickFrom(rng, maps);
      const entries = map.entries;
      const visible = entries.filter((entry) => entry.hidden !== true);
      const hidden = entries.filter((entry) => entry.hidden === true);
      const parts: string[] = [];
      if (rng() < 0.5 && hidden.length > 0 && visible.length > 0) {
        const firstWord = wordsOf(pickFrom(rng, visible).original)[0] ?? 'Moss';
        parts.push(`${mutate(pickFrom(rng, hidden).original)} ${mutate(firstWord)}`);
      }
      const pieces = 1 + Math.floor(rng() * 3);
      for (let p = 0; p < pieces; p += 1) {
        if (rng() < 0.4) parts.push(pickFrom(rng, fillers));
        else {
          const spelled = mutate(pickFrom(rng, entries).original);
          // A ligature tail after the spelling, as "Moſs ﬅs": the ligatures and s stand beside a shared folded key.
          parts.push(rng() < 0.35 ? `${spelled} ${rng() < 0.5 ? 'ﬅ' : 'ﬆ'}s` : spelled);
        }
      }
      const text = `${parts.join(' ')} is liable.`;

      const oldMasked = oldMask(text, map);
      const newMasked = mask(text, map);
      const oldReadable = oldFindUnmasked(oldMasked, map);
      const newReadable = findUnmasked(newMasked, map);
      // A token that touches a letter on either side is a wrong entry taking part of a spelling and leaving the
      // rest readable.
      if (/(?<=[\p{L}\p{M}])\[\[PARTY_\d+\]\]|\[\[PARTY_\d+\]\](?=[\p{L}\p{M}])/u.test(newMasked)) wrongTokens.push(index);
      if (oldMasked !== newMasked && oldReadable.length > 0 && newReadable.length === 0) {
        const readableWords = (masked: string): Set<string> =>
          new Set(wordsOf(masked.replace(/\[\[PARTY_\d+\]\]/g, ' ')).map(foldForCheck));
        const oldWords = readableWords(oldMasked);
        const newWords = readableWords(newMasked);
        const exposed = entries.some((entry) => wordsOf(entry.original)
          .some((word) => Array.from(word).length >= 2
            && newWords.has(foldForCheck(word)) && !oldWords.has(foldForCheck(word))));
        if (exposed) acceptedLeak.push(index);
      }
      if (newReadable.length === 0 && oldReadable.length === 0
        && visibleLetters(newMasked) > visibleLetters(oldMasked)) lessHidden.push(index);
      // Every token the new matcher writes restores its own registered spelling.
      const restored = newMasked.replace(/\[\[PARTY_\d+\]\]/g, (token) =>
        entries.find((entry) => entry.token === token)?.original ?? token);
      if (unmask(newMasked, map) !== restored) wrongTokens.push(index);
    }
    expect(wrongTokens).toEqual([]);
    expect(acceptedLeak).toEqual([]);
    expect(lessHidden).toEqual([]);
  });
});