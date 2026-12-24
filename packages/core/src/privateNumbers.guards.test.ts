import { describe, it, expect } from 'vitest';
import { buildMaskMap, mask, unmask } from './masking';
import type { MaskMap } from './masking';
import { withPrivateNumbersHidden } from './privateNumbers';

// Invented data only.
const mapOf = (): MaskMap => buildMaskMap(['Zorvan Quillfeather']);

describe('numbers that must stay typed or hidden beside guards', () => {
  it('hides an account number that ends a sentence with a full stop', () => {
    const text = 'The account 123456789. Later the clerk signed.';
    const map = withPrivateNumbersHidden(mapOf(), [text]);
    const out = mask(text, map);
    expect(out).not.toContain('123456789');
    expect(unmask(out, map)).toBe(text);
  });

  it('keeps a date list after a cue word as typed', () => {
    const text = 'Passport 2024-05-06 2024-05-07 was noted.';
    const map = withPrivateNumbersHidden(mapOf(), [text]);
    expect(map.entries).toEqual(mapOf().entries);
    expect(mask(text, map)).toBe(text);
  });

  it('keeps an amount in rupees after a cue word as typed', () => {
    const text = 'The card 123456789 rupees was paid.';
    const map = withPrivateNumbersHidden(mapOf(), [text]);
    expect(map.entries).toEqual(mapOf().entries);
    expect(mask(text, map)).toBe(text);
  });

  it('keeps a case number written in card shape as typed', () => {
    const text = 'In W.P. 4111 1111 1111 1111 the card was used.';
    const map = withPrivateNumbersHidden(mapOf(), [text]);
    expect(map.entries).toEqual(mapOf().entries);
    expect(mask(text, map)).toBe(text);
  });

  it('keeps a kept id that looks like a long number untouched', () => {
    const id = '123456789012';
    const map: MaskMap = { ...mapOf(), keepIds: [id] };
    const text = `Account ${id} was noted.`;
    const next = withPrivateNumbersHidden(map, [text]);
    expect(next.entries).toEqual(map.entries);
    expect(mask(text, next)).toBe(text);
  });

  it('keeps a number after into account as typed', () => {
    const text = 'He took into account 123456789 days.';
    const map = withPrivateNumbersHidden(mapOf(), [text]);
    expect(map.entries).toEqual(mapOf().entries);
    expect(mask(text, map)).toBe(text);
  });
});
