// A signingFor name is one of a party's names: a draft that says the old signingFor name is reported, English and Hindi.
// Invented names only.
import { describe, expect, it } from 'vitest';
import type { Paragraph, Party } from '@arzi/core/matter';
import { saysAny, wrongNames } from './partyNames';

const party = (over: Partial<Party> = {}): Party =>
  ({ id: 'a', role: 'petitioner', order: 1, name: 'Ram Prakash', aliases: [], description: '', ...over });
const para = (text: string): Paragraph => ({ id: 'p', text, factIds: [], basis: null });
const reported = (before: Party[], now: Party[], text: string): boolean =>
  saysAny([para(text)], wrongNames(before, now));

describe('a signingFor name in a party', () => {
  it.each([
    ['English', 'Zorvan Minor', 'Zorvan Minor signed the deed.'],
    ['Hindi', 'ज़ोरवान अल्पवयस्क', 'ज़ोरवान अल्पवयस्क ने दस्तावेज़ पर हस्ताक्षर किए।'],
  ])('reports the old signingFor name in %s', (_lang, name, text) => {
    expect(reported([party({ signingFor: name })], [party()], text)).toBe(true);
  });

  it.each([
    ['English', 'Zorvan Minor', 'Zorvan Minor signed the deed.'],
    ['Hindi', 'ज़ोरवान अल्पवयस्क', 'ज़ोरवान अल्पवयस्क ने दस्तावेज़ पर हस्ताक्षर किए।'],
  ])('carries the current signingFor name in %s', (_lang, name, text) => {
    expect(reported([party()], [party({ signingFor: name })], text)).toBe(false);
  });
});
