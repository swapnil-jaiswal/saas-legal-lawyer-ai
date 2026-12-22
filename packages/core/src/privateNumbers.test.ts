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

  it('leaves a number without a cue or shape readable across all texts', () => {
    // Positive evidence only: an amount without an account, card or identity word gets no entry.
    const text = 'The deposit of Rs. 250000000 was made. Later 250000000 was returned.';
    const map = mapOf();
    const next = withPrivateNumbersHidden(map, [text]);
    expect(next.entries).toEqual(map.entries);
    expect(maskDeep(text, next)).toBe(text);
    expect(findUnmasked(text, next)).toEqual([]);
  });

  it('leaves numbers after amount, invoice, receipt, registry, registration, crime, challan, CNR and policy words as typed', () => {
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

  it('leaves numbers after वाद संख्या, खसरा संख्या, plots, numbers, Nos., year lists, PIN lists and 1-3 digit chains as typed', () => {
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
    const text = 'Paid 😀 account 987654321 and 😀😀 1234 5678 9012 to him.';
    const { out, map } = maskedWith(text);
    expect(out).not.toContain('987654321');
    expect(out).not.toContain('5678');
    expect(unmaskDeep(out, map)).toBe(text);
  });

  it('hides an Aadhaar number as one entry and a phone number after it whole', () => {
    const text = 'Aadhaar 2345 6789 1123 51234 56789 was noted.';
    const { out, map } = maskedWith(text);
    expect(map.entries.filter((entry) => entry.hidden === true).map((entry) => entry.original))
      .toEqual(['2345 6789 1123']);
    expect(out).not.toContain('2345');
    expect(out).toContain('51234 56789');
    expect(unmaskDeep(out, map)).toBe(text);
  });

  it('hides two Aadhaar numbers written one after the other whole', () => {
    const text = 'Aadhaar 2345 6789 1123 3456 7890 2234 was noted.';
    const { out, map } = maskedWith(text);
    expect(map.entries.filter((entry) => entry.hidden === true).map((entry) => entry.original).sort())
      .toEqual(['2345 6789 1123', '3456 7890 2234'].sort());
    expect(out.replace(/\[\[PARTY_\d+\]\]/g, '')).not.toMatch(/[0-9०-९]{4,}/);
    expect(unmaskDeep(out, map)).toBe(text);
  });

  it('hides an Aadhaar number and a card number right after it as two entries', () => {
    const text = 'Aadhaar 2345 6789 1123 4111 1111 1111 1111 was noted.';
    const { out, map } = maskedWith(text);
    expect(map.entries.filter((entry) => entry.hidden === true).map((entry) => entry.original).sort())
      .toEqual(['2345 6789 1123', '4111 1111 1111 1111'].sort());
    expect(out.replace(/\[\[PARTY_\d+\]\]/g, '')).not.toMatch(/[0-9०-९]{4,}/);
    expect(unmaskDeep(out, map)).toBe(text);
  });

  it('restores a dotted spelling of a hidden number exactly', () => {
    const text = 'The account 123456789 was noted. Later 123.456.789 was written.';
    const { out, map } = maskedWith(text);
    expect(map.entries.filter((entry) => entry.hidden === true).map((entry) => entry.original).sort())
      .toEqual(['123.456.789', '123456789'].sort());
    expect(out).not.toContain('123456789');
    expect(out).not.toContain('123.456.789');
    expect(unmaskDeep(out, map)).toBe(text);
  });

  it('leaves numbers beside account of, into account, on account, आधार पर, currency and case words as typed', () => {
    const kept = [
      'He paid on account of 250000000 paid.',
      'On account of Rs 123456789 paid.',
      'He paid on account of delay of 123456789 days.',
      'Taking into account Writ Petition No. 123456789 of 2020.',
      'Credit card dues of Rs 250000000 were claimed.',
      'A customer paid 250000000 rupees.',
      'आधार पर 150000000 रुपये दिए गए।',
      'He gave the account details for 123456789 to the clerk.',
    ];
    for (const text of kept) {
      const map = mapOf();
      const next = withPrivateNumbersHidden(map, [text]);
      expect(next.entries, text).toEqual(map.entries);
      expect(maskDeep(text, next)).toBe(text);
    }
  });

  it('hides a number after every account, card and identity cue in English and Hindi', () => {
    const number = '1234567890';
    const cues = [
      'account', 'Account', 'a/c', 'A/C', 'acct', 'acc no', 'bank account', 'savings account',
      'card', 'credit card', 'debit card', 'Aadhaar', 'Aadhar', 'UID', 'passport', 'loan account',
      'customer ID', 'CIF', 'UTR', 'IFSC-paired account',
      'खाता', 'खाते', 'खाता संख्या', 'खाता नं', 'आधार', 'कार्ड',
    ];
    for (const cue of cues) {
      for (const suffix of [' ', ' No. ', ' number ', ': ', ' - ']) {
        const text = `${cue}${suffix}${number} was noted.`;
        const { out, map } = maskedWith(text);
        expect(out, text).not.toContain(number);
        expect(unmaskDeep(out, map)).toBe(text);
      }
    }
    for (const cue of ['account No.', 'account no', 'account number', 'A/c No.', 'Aadhaar number',
      'customer ID:', 'खाता नंबर', 'खाता संख्या', 'account:', 'account -', 'card:']) {
      const text = `${cue} ${number} was noted.`;
      const { out, map } = maskedWith(text);
      expect(out, text).not.toContain(number);
      expect(unmaskDeep(out, map)).toBe(text);
    }
  });

  it('hides card and Aadhaar shapes and checks the Luhn digit on 16 contiguous digits', () => {
    const hidden = [
      'Card 4111 1111 1111 1111 was used.',
      'The number 4111-1111-1111-1111 was used.',
      'The number 4111111111111111 was used.',
      'The number 1234 5678 9012 was noted.',
      'The number 1234-5678-9012 was noted.',
      'The number 1234 5678 9012 3456 was noted.',
    ];
    for (const text of hidden) {
      const { out, map } = maskedWith(text);
      expect(unmaskDeep(out, map)).toBe(text);
      expect(out.replace(/\[\[PARTY_\d+\]\]/g, '')).not.toMatch(/[0-9०-९]{4,}/);
    }
    const kept = [
      'The number 4111111111111112 was noted.',
      'The number 1234567890123456 was noted.',
      'Years 2019 2020 2021 2022 were listed.',
    ];
    for (const text of kept) {
      const map = mapOf();
      const next = withPrivateNumbersHidden(map, [text]);
      expect(next.entries).toEqual(map.entries);
      expect(maskDeep(text, next)).toBe(text);
    }
  });

  it('leaves amounts, case numbers, dates and date lists exactly as typed', () => {
    const kept = [
      'He paid Rs 123456789 in cash.',
      'He paid ₹ 123456789 in cash.',
      'He paid रुपये 123456789 in cash.',
      'The amount 123456789 is due.',
      'The sum of 123456789 was paid.',
      'He paid 123456789/- in cash.',
      'W.P. 123456789 was filed.',
      'O.S. No. 123456789 was filed.',
      'S.L.P. 123456789 was filed.',
      'W.P.(C) 123456789 was filed.',
      'Diary 123456789 was noted.',
      'Challan 123456789 was issued.',
      'Cheque 123456789 was given.',
      'Khasra 123456789 is recorded.',
      'Receipt 123456789 was given.',
      'Dated 12-05-2020 14-05-2020 the deed was signed.',
      'Dated 2024-05-06 2024-05-07 the deed was signed.',
      'Dated 12.05.2020, 14.05.2020 the deed was signed.',
    ];
    for (const text of kept) {
      const map = mapOf();
      const next = withPrivateNumbersHidden(map, [text]);
      expect(next.entries, text).toEqual(map.entries);
      expect(maskDeep(text, next)).toBe(text);
    }
  });

  it('adds no entry for a cue number that sits inside a longer readable run', () => {
    const map = mapOf();
    const texts = ['The account 123456789 was noted.', 'The code 123456789012345678 stays.'];
    const next = withPrivateNumbersHidden(map, texts);
    expect(next.entries).toEqual(map.entries);
    expect(maskDeep(texts[0] as string, next)).toBe(texts[0]);
  });

  it('hides the whole longer run when the longer run has the cue', () => {
    const text = 'The account 123456789 and the account 123456789012345678 were noted.';
    const { out, map } = maskedWith(text);
    expect(out).not.toContain('123456789012345678');
    expect(unmaskDeep(out, map)).toBe(text);
    expect(map.entries.filter((entry) => entry.hidden === true).map((entry) => entry.original))
      .toEqual(['123456789012345678']);
  });

  it('gives each spelling of one number its own entry and token', () => {
    const first = 'Note account 123456789 and १२३४५६७८९.';
    const one = maskedWith(first);
    expect(one.map.entries.filter((entry) => entry.hidden === true).map((entry) => entry.original).sort())
      .toEqual(['123456789', '१२३४५६७८९'].sort());
    expect(unmaskDeep(one.out, one.map)).toBe(first);
    const second = 'Note account 12345-67890123 and 1234567890123.';
    const two = maskedWith(second);
    expect(two.map.entries.filter((entry) => entry.hidden === true).map((entry) => entry.original).sort())
      .toEqual(['12345-67890123', '1234567890123'].sort());
    expect(unmaskDeep(two.out, two.map)).toBe(second);
    const tokens = two.out.match(/\[\[PARTY_\d+\]\]/g) ?? [];
    expect(tokens).toHaveLength(2);
    expect(new Set(tokens).size).toBe(tokens.length);
  });

  it('restores a hidden number that touches a letter in its own spelling', () => {
    // A number written with a Hindi postposition or "th" attached keeps its own spelling on restore.
    // Main's mask hides the plain 123456789 and leaves the attached spelling readable; none of those
    // spellings may stay readable here.
    const cases = [
      { text: 'The account number 123456789 and १२३४५६७८९को were noted.', spellings: ['123456789', '१२३४५६७८९'] },
      { text: 'The account number 123456789 and 12345-6789में was noted.', spellings: ['123456789', '12345-6789'] },
      { text: 'The account number 123456789 and 1234-56789th was noted.', spellings: ['123456789', '1234-56789'] },
    ];
    for (const { text, spellings } of cases) {
      const { out, map } = maskedWith(text);
      for (const spelling of spellings) expect(out, text).not.toContain(spelling);
      expect(map.entries.filter((entry) => entry.hidden === true).map((entry) => entry.original).sort(), text)
        .toEqual([...spellings].sort());
      expect((out.match(/\[\[PARTY_\d+\]\]/g) ?? []).length, text).toBe(spellings.length);
      expect(unmaskDeep(out, map), text).toBe(text);
    }
  });

  it('grows linearly for many account numbers in long running text', () => {
    const timeOf = (sentences: number): number => {
      const text = Array.from({ length: sentences }, (_, index) => `The account ${String(100000001 + index)} was noted.`).join(' ');
      const map = mapOf();
      const started = performance.now();
      withPrivateNumbersHidden(map, [text]);
      return performance.now() - started;
    };
    timeOf(500);
    const best = (sentences: number): number => Math.min(timeOf(sentences), timeOf(sentences), timeOf(sentences));
    const t1 = best(1500);
    const t2 = best(3000);
    expect(t2).toBeLessThanOrEqual(3 * t1 + 50);
    expect(t2).toBeLessThan(5000);
  }, 30_000);
});
