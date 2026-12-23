import { describe, expect, it } from 'vitest';
import { buildMaskMap, mask, unmask } from './masking';
import { withPrivateNumbersHidden } from './privateNumbers';

// Invented data only.
const mapOf = () => buildMaskMap(['Zorvan Quillfeather']);

describe('reads numbers beside a colon', () => {
  it('hides an account number after a colon and restores it exactly', () => {
    const text = 'Account:123456789012 was noted.';
    const map = withPrivateNumbersHidden(mapOf(), [text]);
    const out = mask(text, map);
    expect(out).not.toContain('123456789012');
    expect(unmask(out, map)).toBe(text);
  });

  it('hides card and Aadhaar shapes after a colon and restores them exactly', () => {
    const texts = [
      'Card:4111 4111 1111 1111 was used.',
      'Aadhaar:2345 6789 1123 was noted.',
      'A/c:123456789 was noted.',
      'Account :123456789 was noted.',
    ];
    const map = withPrivateNumbersHidden(mapOf(), texts);
    for (const text of texts) {
      const out = mask(text, map);
      expect(out, text).not.toMatch(/4111|2345|123456789/);
      expect(unmask(out, map), text).toBe(text);
    }
  });

  it('hides card and Aadhaar shaped numbers after a currency word beside a colon and restores them exactly', () => {
    const texts = [
      'Rs.:1234 5678 9012 was paid.',
      'Rs.:1234-5678-9012 was paid.',
      'Rs.:4111 4111 1111 1111 was paid.',
      '₹:1234 5678 9012 was paid.',
      'INR:1234 5678 9012 was paid.',
      'Rs :1234 5678 9012 was paid.',
    ];
    const map = withPrivateNumbersHidden(mapOf(), texts);
    for (const text of texts) {
      const out = mask(text, map);
      expect(out, text).not.toMatch(/1234|4111/);
      expect(unmask(out, map), text).toBe(text);
    }
  });

  it('leaves ordinary numbers near a colon as typed', () => {
    const texts = ['Para:12 was read.', 'Section:420 was said.', 'At 12:30 the clerk left.'];
    const map = withPrivateNumbersHidden(mapOf(), texts);
    for (const text of texts) expect(mask(text, map), text).toBe(text);
  });
});
