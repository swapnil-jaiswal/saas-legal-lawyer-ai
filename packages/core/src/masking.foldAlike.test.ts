// The regex flags "iu" fold the final sigma with the plain sigma and the long s with the plain s. When the regex
// finds a spelling, the mask resolves it to its entry and replaces it; the guard reads the same spelling, so the
// masked text leaves nothing for the final check to read.
import { describe, expect, it } from 'vitest';
import { findUnmasked, mask, unmask } from './masking';
import type { MaskMap } from './masking';

const mapOf = (original: string): MaskMap => ({ entries: [{ original, token: '[[PARTY_1]]' }] });

describe('masking: a spelling the final check reads is hidden by the mask', () => {
  const cases: [id: string, entry: string, text: string, masked: string, restored: string][] = [
    ['21', 'νικος', 'ΝΙΚΟΣ νικοσ νικος', '[[PARTY_1]] [[PARTY_1]] [[PARTY_1]]', 'νικος νικος νικος'],
    ['22', 'Smith', 'met ſmith today', 'met [[PARTY_1]] today', 'met Smith today'],
    ['24', 'Σας', 'σασ and Σας', '[[PARTY_1]] and [[PARTY_1]]', 'Σας and Σας'],
  ];

  it.each(cases)('hides every spelling of case %s', (_id, entry, text, masked, restored) => {
    const map = mapOf(entry);
    expect(findUnmasked(text, map)).toEqual([entry]);
    expect(mask(text, map)).toBe(masked);
    expect(findUnmasked(masked, map)).toEqual([]);
    expect(unmask(masked, map)).toBe(restored);
  });

  const pairs: [entry: string, typed: string][] = [
    ['νικος', 'νικοσ'], ['νικοσ', 'νικος'],
    ['ΝΙΚΟΣ', 'νικοσ'], ['νικοσ', 'ΝΙΚΟΣ'],
    ['Νικος', 'ΝΙΚΟΣ'], ['νΙΚΟΣ', 'Νικος'],
    ['Σας', 'σασ'], ['σασ', 'Σας'],
    ['ΣΑΣ', 'σασ'], ['σασ', 'ΣΑΣ'],
    ['Smith', 'ſmith'], ['ſmith', 'Smith'],
    ['SMITH', 'ſmith'], ['ſmith', 'SMITH'],
    ['sMiTh', 'ſMiTh'], ['ſMiTh', 'sMiTh'],
    ['ſmith', 'ſMITH'], ['ſMITH', 'ſmith'],
  ];

  it.each(pairs)('hides %s when the text spells it %s, on either side', (entry, typed) => {
    const map = mapOf(entry);
    const text = `The paper names ${typed} here.`;
    expect(findUnmasked(text, map)).toEqual([entry]);
    expect(mask(text, map)).toBe('The paper names [[PARTY_1]] here.');
    expect(findUnmasked(mask(text, map), map)).toEqual([]);
    expect(unmask(mask(text, map), map)).toBe(`The paper names ${entry} here.`);
  });

  it('keeps a registered spelling on its own token beside its folded neighbour', () => {
    const map: MaskMap = { entries: [
      { original: 'νικος', token: '[[PARTY_1]]' },
      { original: 'νικοσ', token: '[[PARTY_2]]' },
    ] };
    const masked = mask('νικος and νικοσ and νικοσ', map);
    expect(masked).toBe('[[PARTY_1]] and [[PARTY_2]] and [[PARTY_2]]');
    expect(unmask(masked, map)).toBe('νικος and νικοσ and νικοσ');
    expect(findUnmasked(masked, map)).toEqual([]);
  });
});
