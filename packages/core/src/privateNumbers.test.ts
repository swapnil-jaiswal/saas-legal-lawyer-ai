import { describe, it, expect } from 'vitest';
import { buildMaskMapFromParties, findUnmasked, maskDeep, unmaskDeep } from './masking';
import type { MaskMap } from './masking';
import { longNumberSpans, withPrivateNumbersHidden } from './privateNumbers';

// Invented names only.
const partyOf = (name: string, index: number) => ({ id: `p${String(index + 1)}`, role: 'petitioner' as const,
  order: index + 1, name, aliases: [] as string[], description: '' });
const mapOf = (names: string[] = ['Zorvan Quillfeather']): MaskMap =>
  buildMaskMapFromParties(names.map(partyOf));
const maskedWith = (text: string, map = mapOf()): { out: string; map: MaskMap } => {
  const next = withPrivateNumbersHidden(map, [text]);
  return { out: maskDeep(text, next), map: next };
};

describe('long private numbers on the request map', () => {
  it('returns a new map and never changes the map it was given', () => {
    const map = mapOf();
    const before = structuredClone(map);
    const result = withPrivateNumbersHidden(map, ['Account 123456789012 was noted.']);
    expect(result).not.toBe(map);
    expect(map).toEqual(before);
    expect(result.entries.slice(0, map.entries.length)).toEqual(map.entries);
    expect(result.entries.length).toBe(map.entries.length + 1);
    expect(result.entries.at(-1)).toMatchObject({ original: '123456789012', hidden: true });
    const keepIds = ['11111111-2222-4333-8444-555555555555'];
    const withKeep = { ...map, keepIds };
    const keepBefore = structuredClone(withKeep);
    withPrivateNumbersHidden(withKeep, ['Account 123456789012 was noted.']);
    expect(withKeep).toEqual(keepBefore);
  });

  it('hides whole grouped numbers, Devanagari digits and 16-digit card numbers as one token each', () => {
    const cases = [
      'Card 4111 1111 1111 1111 was used.',
      'Card 4111-1111-1111-1111 was used.',
      'Card 4111111111111111 was used.',
      'Account 1234 5678 9012 was noted.',
      'Account 1234-5678-9012 was noted.',
      'Account १२३४५६७८९० was noted.',
      'Account १२३४ ५६७८ ९०१२ was noted.',
      'Repeated 9999 9999 9999 9999 was noted.',
    ];
    for (const text of cases) {
      const { out, map } = maskedWith(text);
      expect((out.match(/\[\[PARTY_\d+\]\]/g) ?? []).length).toBe(1);
      expect(unmaskDeep(out, map)).toBe(text);
      expect(out.replace(/\[\[PARTY_\d+\]\]/g, '').match(/[0-9०-९]{4,}/g) ?? []).toEqual([]);
    }
  });

  it('hides a 16-digit card whole when the map already has an entry for part of it', () => {
    for (const text of ['Card 4111 1111 1111 1111 was used.', 'The card is 4111-1111-1111-1111 only.']) {
      const map: MaskMap = { entries: [
        { original: 'Zorvan Quillfeather', token: '[[PARTY_1]]' },
        { original: text.includes('-') ? '4111-1111-1111' : '4111 1111 1111', token: '[[PARTY_2]]', hidden: true },
      ] };
      const next = withPrivateNumbersHidden(map, [text]);
      const out = maskDeep(text, next);
      expect((out.match(/\[\[PARTY_\d+\]\]/g) ?? []).length).toBe(1);
      expect(out).not.toMatch(/1111/);
      expect(unmaskDeep(out, next)).toBe(text);
    }
  });

  it('decides per number over all texts: a cue anywhere keeps that number readable everywhere', () => {
    const text = 'The deposit of Rs. 250000000 was made. Later 250000000 was returned.';
    const map = mapOf();
    const next = withPrivateNumbersHidden(map, [text]);
    expect(next.entries).toEqual(map.entries);
    expect(maskDeep(text, next)).toBe(text);
    expect(findUnmasked(text, next)).toEqual([]);
  });

  it('keeps amounts, invoice, receipt, registry, registration, crime, challan, CNR and policy numbers readable', () => {
    const kept = [
      'He paid Rs 123456789 in cash.',
      'He paid Rs. 123456789 in cash.',
      'He paid ₹ 123456789 in cash.',
      'He paid ₹123456789 in cash.',
      'He paid INR 123456789 in cash.',
      'He paid rupees 123456789 in cash.',
      'He paid 123456789 rupees in cash.',
      'He paid रुपये 123456789 in cash.',
      'He paid 123456789 रुपये in cash.',
      'He paid रु. 123456789 in cash.',
      'He paid 123456789 रु. in cash.',
      'He paid राशि 123456789 in cash.',
      'He paid 123456789 राशि in cash.',
      'The sanctioned amount 123456789 is due.',
      'The loan amount 123456789 was disbursed.',
      'The bank sanctioned 123456789 to him.',
      'Invoice 123456789 was raised.',
      'Receipt 123456789 was given.',
      'Registry 123456789 was noted.',
      'Registration 123456789 was done.',
      'Crime 123456789 was registered.',
      'Challan 123456789 was issued.',
      'CNR 123456789 was noted.',
      'Policy 123456789 was issued.',
    ];
    for (const text of kept) {
      const map = mapOf();
      const next = withPrivateNumbersHidden(map, [text]);
      expect(next.entries).toEqual(map.entries);
      expect(maskDeep(text, next)).toBe(text);
    }
  });

  it('keeps वाद संख्या, खसरा संख्या, plots, numbers, Nos., year lists, PIN lists and 1-3 digit chains readable', () => {
    const kept = [
      'वाद संख्या 123456789 दर्ज है।',
      'खसरा संख्या 123456789 है।',
      'plots 123456789 were sold.',
      'numbers 123456789 were listed.',
      'Nos. 123456789 were noted.',
      'Years 2019 2020 2021 were listed.',
      'PIN 110001 110002 were listed.',
      'Codes 12 34 56 78 90 were listed.',
      'Section 123456789 applies here.',
      'Article 123456789 applies here.',
      'Khasra 123456789 is recorded.',
      'Khasra No. 123456789 is recorded.',
      'SCC 123456789 was cited.',
      'AIR 123456789 was cited.',
      'Cri LJ 123456789 was cited.',
      'W.P. 123456789/2024 was filed.',
      'Case No. 123456789/2024 was listed.',
      'In 2025 and 2026 he paid.',
    ];
    for (const text of kept) {
      const map = mapOf();
      const next = withPrivateNumbersHidden(map, [text]);
      expect(next.entries).toEqual(map.entries);
      expect(maskDeep(text, next)).toBe(text);
    }
  });

  it('never shares a token between an amount with commas and an account number', () => {
    const text = 'Rs. 1,23,45,789 was paid to account 123456789012 on 01-04-2025.';
    const map = mapOf();
    const mainOut = maskDeep(text, map);
    const next = withPrivateNumbersHidden(map, [text]);
    const out = maskDeep(text, next);
    expect(out).toContain('Rs. 1,23,45,789');
    expect(out).toContain('01-04-2025');
    expect(out).not.toContain('123456789012');
    const tokens = out.match(/\[\[PARTY_\d+\]\]/g) ?? [];
    expect(tokens).toHaveLength(1);
    expect(unmaskDeep(out, next)).toBe(text);
    expect(out.replace(tokens[0] as string, 'X')).toBe(mainOut.replace('123456789012', 'X'));
  });

  it('leaves a kept id or marker untouched even when it holds a long digit run', () => {
    const id = '11111111-2222-4333-8444-555555555555';
    const text = `{{cite:${id}}} account 123456789012`;
    const map: MaskMap = { ...mapOf(), keepIds: [id] };
    const next = withPrivateNumbersHidden(map, [text]);
    expect(next.entries.filter((entry) => entry.original.includes('11111111'))).toEqual([]);
    const out = maskDeep(text, next);
    expect(out).toContain(id);
    expect(out).not.toContain('123456789012');
  });

  it('exposes the long runs of a text including Devanagari digits', () => {
    const text = 'Call 123456789 and 1234 5678 9012 and १२३४५६७८९० and 12345';
    expect(longNumberSpans(text).map((span) => text.slice(span.start, span.end)))
      .toEqual(['123456789', '1234 5678 9012', '१२३४५६७८९०']);
  });

  it('handles an emoji beside a number without stalling', () => {
    const text = 'Paid 😀 123456789 and 😀😀 1234 5678 9012 to him.';
    const { out, map } = maskedWith(text);
    expect(out).not.toContain('123456789');
    expect(out).not.toContain('5678');
    expect(unmaskDeep(out, map)).toBe(text);
  });
});
