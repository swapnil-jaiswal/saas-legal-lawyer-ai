// Legal text in a document answer (section lists, Acts, dates, amounts) keeps its numbers in clear; real phone
// numbers and email addresses are still found and hidden.
import { describe, expect, it } from 'vitest';
import { maskDeep, personalContactRuns, personalNumberRuns, unmaskDeep } from './masking';
import type { MaskMap } from './masking';

describe('personal number runs leave legal text alone', () => {
  const legal = [
    'Sections 65/66/67/72/79 of the Act apply',
    'The claim is INR 8000000000 in all',
    'The claim is INR 60000000.00 in all',
    'Order dated 7.12.2025 123 was passed',
    'Order dated 21/12/2026 was passed',
    'Section 151 CPC applies',
    'Negotiable Instruments Act is invoked',
  ];
  for (const text of legal) {
    it(`finds no phone number in "${text}"`, () => {
      expect(personalNumberRuns(text)).toEqual([]);
      expect(personalContactRuns(text)).toEqual([]);
    });
  }

  const phones: [string, string][] = [
    ['9876543210', '9876543210'],
    ['Call +91 98765 43210 now', '919876543210'],
    ['Call +91-98765-43210 now', '919876543210'],
    ['Call 98765-43210 now', '9876543210'],
    ['Call 011 2345 6789 now', '01123456789'],
    ['Call 022-23456789 now', '02223456789'],
    ['Call 01123456789 now', '01123456789'],
  ];
  for (const [text, digits] of phones) {
    it(`still finds the phone number in "${text}"`, () => {
      expect(personalNumberRuns(text)).toContain(digits);
    });
  }

  it('finds an email address as typed', () => {
    expect(personalContactRuns('Write to ravi.pillai@example.com today')).toEqual(['ravi.pillai@example.com']);
  });

  it('hides the full spelling of a +91 number and restores it whole', () => {
    const original = '+91 98765 43210';
    const map: MaskMap = { entries: [{ original, token: '[[PARTY_1]]', hidden: true }] };
    const masked = maskDeep({ text: `Call ${original} now` }, map) as { text: string };
    expect(masked.text).toBe('Call [[PARTY_1]] now');
    expect((unmaskDeep(masked, map) as { text: string }).text).toBe(`Call ${original} now`);
  });

  it('leaves a hidden section list, amount and date untouched when such entries are in the map', () => {
    const map: MaskMap = { entries: [
      { original: '65/66/67/72/79', token: '[[PARTY_1]]', hidden: true },
      { original: '8000000000', token: '[[PARTY_2]]', hidden: true },
      { original: '60000000.00', token: '[[PARTY_3]]', hidden: true },
      { original: '7.12.2025 123', token: '[[PARTY_4]]', hidden: true },
    ] };
    const text = 'Sections 65/66/67/72/79: INR 8000000000 and INR 60000000.00, order dated 7.12.2025 123.';
    // The entries are not produced by personalNumberRuns; the map itself masks only what it holds (no over-masking
    // of other legal text beside them).
    const masked = maskDeep({ text }, map) as { text: string };
    expect(masked.text).toBe('Sections [[PARTY_1]]: INR [[PARTY_2]] and INR [[PARTY_3]], order dated [[PARTY_4]].');
  });
});
