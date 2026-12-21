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

  it.each([
    'Uttar Pradesh Power Corporation', 'Lucknow Development Authority', 'Delhi Jal Board',
    'Delhi Development Authority', 'Rajasthan State Road Transport Corporation', 'Bank of Baroda',
    'Canara Bank', 'New India Assurance', 'Oriental Insurance', 'Bar Council of India',
    'State Bank of India', 'Allahabad Bank', 'Board of Revenue', 'Life Insurance Corporation of India',
    'Punjab National Bank', 'Central Board of Secondary Education',
    'New India Assurance Company Limited', 'Oriental Insurance Company Limited',
    'Greater Noida Industrial Development Authority', 'Nainital Bank', 'HDFC Bank', 'ICICI Bank Limited',
    'Central Bureau of Investigation', 'Food Corporation of India', 'Indian Oil Corporation',
    'Directorate of Enforcement', 'Power Grid Corporation', 'Bharat Petroleum Corporation',
    'Oriental Bank of Commerce', 'Nagar Nigam',
  ])('keeps the real public body "%s" in clear', (office) => {
    const map = buildMaskMapFromParties(register(`M/s Zorvan Traders through ${office}`));
    const text = `${office} replied.`;
    expect(mask(text, map)).toBe(text);
  });

  it.each(['Ramesh Kelvar Trust', 'Sunita Dorawat Company', 'Kelvar Trust', 'Ramesh Kelvar Trust Court',
    'Power Nigam'])('still hides the person in "%s" behind through', (org) => {
    const map = buildMaskMapFromParties(register(`M/s Zorvan Traders through ${org}`));
    const text = `${org} replied.`;
    const masked = mask(text, map);
    expect(masked).not.toMatch(/Ramesh|Kelvar|Sunita|Dorawat|Power Nigam/);
    expect(masked).not.toBe(text);
    expect(unmask(masked, map)).toBe(text);
  });

  it.each(['सरिता Trust', 'सरिता देवी Trust', 'सरिता Bank'])('registers and masks the Hindi name in "%s"', (org) => {
    const map = buildMaskMapFromParties(register(`M/s Zorvan Traders through ${org}`));
    const text = `${org} replied.`;
    const masked = mask(text, map);
    expect(masked).not.toContain('सरिता');
    expect(masked).toMatch(/\[\[PARTY_\d+\]\]/);
    expect(unmask(masked, map)).toBe(text);
  });
});
