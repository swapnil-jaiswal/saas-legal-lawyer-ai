import { describe, expect, it } from 'vitest';
import { findUnmasked, mask } from './masking';

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

// Every code point whose case is folded equal by the regex flags "iu" to another code point whose toLowerCase() is
// different (in one direction or the other).
const foldDifferingCodePoints = (): number[] => {
  const lower = new Map<string, string[]>();
  const upper = new Map<string, string[]>();
  const add = (map: Map<string, string[]>, key: string, char: string): void => {
    const held = map.get(key);
    if (held === undefined) map.set(key, [char]);
    else held.push(char);
  };
  const cased: string[] = [];
  for (let cp = 0; cp <= 0x10ffff; cp += 1) {
    if (cp >= 0xd800 && cp <= 0xdfff) continue;
    const char = String.fromCodePoint(cp);
    const low = char.toLowerCase();
    const high = char.toUpperCase();
    if (low === char && high === char) continue;
    cased.push(char);
    add(lower, low, char);
    add(upper, high, char);
  }
  const around = (char: string): string[] => [
    ...(lower.get(char.toLowerCase()) ?? []), ...(upper.get(char.toUpperCase()) ?? []),
  ];
  const candidates = new Set<string>();
  for (const char of cased) for (const near of [char, char.toLowerCase(), char.toUpperCase()]) for (const other of [near, ...around(near)]) candidates.add(other);
  const matches = (a: string, b: string): boolean =>
    new RegExp(`^${escapeRegExp(a)}$`, 'iu').test(b) || new RegExp(`^${escapeRegExp(b)}$`, 'iu').test(a);
  const found: number[] = [];
  for (const char of candidates) {
    const variants = new Set<string>([char]);
    for (const near of [char, char.toLowerCase(), char.toUpperCase()]) for (const other of [near, ...around(near)]) variants.add(other);
    for (const other of variants) {
      if (other.toLowerCase() === char.toLowerCase()) continue;
      if (matches(char, other)) {
        found.push(char.codePointAt(0) as number);
        break;
      }
    }
  }
  return found.sort((a, b) => a - b);
};

// A partner of a code point: another code point the regex flags fold equal to it whose toLowerCase() differs.
const partnerOf = (cp: number, all: readonly string[]): string | undefined => {
  const char = String.fromCodePoint(cp);
  const matches = (a: string, b: string): boolean =>
    new RegExp(`^${escapeRegExp(a)}$`, 'iu').test(b) || new RegExp(`^${escapeRegExp(b)}$`, 'iu').test(a);
  return all.find((other) => {
    if (other === char || other.toLowerCase() === char.toLowerCase()) return false;
    return matches(char, other);
  });
};

describe('masking: whole-text search where the one-pass search does not cover the entry or the text', () => {
  const differing = foldDifferingCodePoints();

  it('lists the code points whose two foldings differ', () => {
    expect(differing.length).toBeGreaterThan(30);
    for (const cp of [0x017f, 0x00b5, 0x03c2]) expect(differing).toContain(cp);
  });

  it('a hidden name with a differing code point in the entry or in the text is masked', () => {
    const all = differing.map((cp) => String.fromCodePoint(cp));
    for (const cp of differing) {
      const char = String.fromCodePoint(cp);
      const partner = partnerOf(cp, all);
      expect(partner, `no partner for U+${cp.toString(16).padStart(4, '0')}`).toBeDefined();
      const other = partner as string;
      const inEntry = { entries: [{ original: `Q${char}illin Tarn`, token: '[[PARTY_1]]', hidden: true as const }] };
      const inText = { entries: [{ original: `Q${other}illin Tarn`, token: '[[PARTY_1]]', hidden: true as const }] };
      // Each code point stands in the entry against its partner in the text, and the other way round.
      expect(mask(`Q${other}illin Tarn`, inEntry), `entry U+${cp.toString(16)}`).toBe('[[PARTY_1]]');
      expect(mask(`Q${char}illin Tarn`, inText), `text U+${cp.toString(16)}`).toBe('[[PARTY_1]]');
      // The guard reports the entry as written, in both directions.
      const guardEntry = { entries: [{ original: `Q${char}illin Tarn`, token: '[[PARTY_1]]' }] };
      const guardText = { entries: [{ original: `Q${other}illin Tarn`, token: '[[PARTY_1]]' }] };
      expect(findUnmasked(`Q${other}illin Tarn`, guardEntry), `guard entry U+${cp.toString(16)}`).toEqual([`Q${char}illin Tarn`]);
      expect(findUnmasked(`Q${char}illin Tarn`, guardText), `guard text U+${cp.toString(16)}`).toEqual([`Q${other}illin Tarn`]);
    }
  });

  it('a hidden number holding a superscript two or a circled digit is masked and reported', () => {
    for (const number of ['1234\u00b256789', '1234\u246056789']) {
      const map = { entries: [{ original: number, token: '[[PARTY_1]]', hidden: true as const }] };
      expect(mask(number, map)).toBe('[[PARTY_1]]');
      expect(findUnmasked(number, map)).toEqual([number]);
      const party = { entries: [{ original: number, token: '[[PARTY_1]]' }] };
      expect(findUnmasked(number, party)).toEqual([number]);
    }
  });

  it('a name split by a gap longer than the one-pass window is masked and reported', () => {
    const text = `12${' '.repeat(700)}Quill`;
    const hidden = { entries: [{ original: '12 Quill', token: '[[PARTY_1]]', hidden: true as const }] };
    expect(mask(text, hidden)).toBe('[[PARTY_1]]');
    expect(findUnmasked(text, hidden)).toEqual(['12 Quill']);
    const party = { entries: [{ original: '12 Quill', token: '[[PARTY_1]]' }] };
    expect(findUnmasked(text, party)).toEqual(['12 Quill']);
  });

  it('plain s against the long s is masked and reported, on either side', () => {
    for (const [inEntry, inText] of [['s', '\u017f'], ['\u017f', 's'], ['S', '\u017f'], ['\u017f', 'S']] as const) {
      const hidden = { entries: [{ original: `Qui${inEntry}tor Tarn`, token: '[[PARTY_1]]', hidden: true as const }] };
      expect(mask(`Qui${inText}tor Tarn`, hidden), `${inEntry} / ${inText}`).toBe('[[PARTY_1]]');
      const party = { entries: [{ original: `Qui${inEntry}tor Tarn`, token: '[[PARTY_1]]' }] };
      expect(findUnmasked(`Qui${inText}tor Tarn`, party), `${inEntry} / ${inText}`).toEqual([`Qui${inEntry}tor Tarn`]);
    }
  });

  it('a name split by a long run of hyphens is masked and reported', () => {
    const text = `x 12${'-'.repeat(700)}Quill y`;
    const hidden = { entries: [{ original: '12 Quill', token: '[[PARTY_1]]', hidden: true as const }] };
    expect(mask(text, hidden)).toBe('x [[PARTY_1]] y');
    expect(findUnmasked(text, hidden)).toEqual(['12 Quill']);
    const party = { entries: [{ original: '12 Quill', token: '[[PARTY_1]]' }] };
    expect(findUnmasked(text, party)).toEqual(['12 Quill']);
  });

  it('findUnmasked reports the entry spelling as written', () => {
    const spaced = { entries: [{ original: 'Mirel   Tandakar', token: '[[PARTY_1]]' }] };
    expect(findUnmasked('Mirel Tandakar', spaced)).toEqual(['Mirel   Tandakar']);
    const tabbed = { entries: [{ original: 'Mirel\tTandakar', token: '[[PARTY_1]]' }] };
    expect(findUnmasked('mirel tandakar', tabbed)).toEqual(['Mirel\tTandakar']);
    const twoCase = { entries: [{ original: 'Mirel Tandakar', token: '[[PARTY_1]]' }, { original: 'MIREL  TANDAKAR', token: '[[PARTY_2]]' }] };
    expect(findUnmasked('mirel tandakar', twoCase)).toEqual(['Mirel Tandakar']);
    expect(findUnmasked('MIREL TANDAKAR', twoCase)).toEqual(['Mirel Tandakar']);
  });
});
