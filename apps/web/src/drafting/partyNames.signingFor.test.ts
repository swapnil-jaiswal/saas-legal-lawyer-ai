// The person signed for is not one of a party's own names: changing who a deponent signs for reports no party name
// change, in English and Hindi. Invented names only.
import { describe, expect, it } from 'vitest';
import type { Paragraph, Party } from '@arzi/core/matter';
import { saysAny, wrongNames } from './partyNames';

const party = (over: Partial<Party> = {}): Party =>
  ({ id: 'a', role: 'deponent', order: 1, name: 'Ram Prakash', aliases: [], description: '', ...over });
const para = (text: string): Paragraph => ({ id: 'p', text, factIds: [], basis: null });
const reported = (before: Party[], now: Party[], text: string): boolean =>
  saysAny([para(text)], wrongNames(before, now));

describe('a signingFor name in a party', () => {
  it.each([
    ['English', 'Zorvan Minor', 'Zorvan Minor signed the deed.'],
    ['Hindi', 'ज़ोरवान अल्पवयस्क', 'ज़ोरवान अल्पवयस्क ने दस्तावेज़ पर हस्ताक्षर किए।'],
  ])('does not report the old signingFor name in %s as a party name change', (_lang, name, text) => {
    expect(reported([party({ signingFor: name })], [party()], text)).toBe(false);
  });

  it.each([
    ['English', 'Zorvan Minor', 'Zorvan Minor signed the deed.'],
    ['Hindi', 'ज़ोरवान अल्पवयस्क', 'ज़ोरवान अल्पवयस्क ने दस्तावेज़ पर हस्ताक्षर किए।'],
  ])('does not report a new signingFor name in %s as a party name change', (_lang, name, text) => {
    expect(reported([party()], [party({ signingFor: name })], text)).toBe(false);
  });
});
