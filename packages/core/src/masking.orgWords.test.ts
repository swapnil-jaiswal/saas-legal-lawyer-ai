// An office word behind "through" keeps a public body in clear and never hides a person's name in front of it.
import { describe, expect, it } from 'vitest';
import type { Party } from './matter';
import { buildMaskMapFromParties, mask, unmask } from './masking';

const register = (name: string): Party[] => [{ id: 'p1', role: 'respondent', order: 1, name, aliases: [], description: '' }];

describe('an organisation phrase behind through', () => {
  it.each([
    ['Ramesh Kelvar Board', 'Ramesh Kelvar Board'],
    ['Sunita Dorawat Corporation', 'Sunita Dorawat Corporation'],
    ['Ramesh Kelvar Trust', 'Ramesh Kelvar Trust'],
    ['Sunita Dorawat Company', 'Sunita Dorawat Company'],
    ['Ramesh Kelvar Bank', 'Ramesh Kelvar Bank'],
  ])('still hides the person name in "M/s Zorvan Traders through %s"', (org, text) => {
    const map = buildMaskMapFromParties(register(`M/s Zorvan Traders through ${org}`));
    const masked = mask(`${text} filed.`, map);
    expect(masked).not.toMatch(/Ramesh|Kelvar|Sunita|Dorawat/);
    expect(masked).toMatch(/\[\[PARTY_\d+\]\]/);
    expect(unmask(masked, map)).toBe(`${text} filed.`);
  });

  it.each(['Northern Railway Board', 'State Bank of India', 'Board of Revenue',
    'Central Board of Secondary Education'])('keeps the public body "%s" in clear', (office) => {
    const map = buildMaskMapFromParties(register(`M/s Zorvan Traders through ${office}`));
    const text = `${office} replied.`;
    expect(mask(text, map)).toBe(text);
  });
});
