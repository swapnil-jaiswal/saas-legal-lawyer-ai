// R22 j1 fixes: register role stripping and public-body anchors.
import { describe, expect, it } from 'vitest';
import type { Party } from './matter';
import { buildMaskMapFromParties, mask, unmask } from './masking';

const register = (name: string): Party[] => [{ id: 'p1', role: 'respondent', order: 1, name, aliases: [], description: '' }];

describe('R22: parties with the same order keep the register order', () => {
  it('numbers them by order, then by id', () => {
    const parties: Party[] = [
      { id: 'p2', role: 'respondent', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
      { id: 'p1', role: 'petitioner', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
    ];
    const map = buildMaskMapFromParties(parties);
    expect(map.entries.find((entry) => entry.original === 'Mirel Tandakar')?.token).toBe('[[PARTY_1]]');
    expect(map.entries.find((entry) => entry.original === 'Zorvan Quillfeather')?.token).toBe('[[PARTY_2]]');
  });
});

describe('R22: register strips the role before the private name', () => {
  it.each(['Anita Bank', 'Bharat Puri Trust', 'Vijaya Puri Trust', 'Kanpur Bank'])('records %s bare and masks a lower repeat', (name) => {
    const map = buildMaskMapFromParties(register(`M/s Zorvan Traders through its proprietor ${name}`));
    expect(map.entries.map((entry) => entry.original)).toContain(name);
    expect(map.entries.map((entry) => entry.original)).not.toContain(`its proprietor ${name}`);
    const text = `${name.toLowerCase()} replied.`;
    const masked = mask(text, map);
    expect(masked).toMatch(/\[\[PARTY_\d+\]\]/);
    expect(unmask(masked, map)).toBe(`${name} replied.`);
  });
  it('keeps Power Company whole', () => {
    const map = buildMaskMapFromParties(register('M/s Zorvan Traders through its proprietor Power Company'));
    expect(map.entries.map((entry) => entry.original)).toContain('Power Company');
    expect(mask('power company replied.', map)).toMatch(/\[\[PARTY_\d+\]\]/);
  });
  it.each(['Vikas Nigam', 'Vidyut Nigam'])('hides the person %s behind a proprietor', (name) => {
    const map = buildMaskMapFromParties(register(`M/s Zorvan Traders through its proprietor ${name}`));
    expect(map.entries.map((entry) => entry.original)).toContain(name);
    expect(mask(`${name.toLowerCase()} replied.`, map)).toMatch(/\[\[PARTY_\d+\]\]/);
  });
  it.each(['Nagar Nigam', 'Bharat Sanchar Nigam Limited', 'Haryana Vidyut Prasaran Nigam Limited',
    'Uttar Pradesh Rajya Vidyut Utpadan Nigam', 'Employees Provident Fund Organisation', 'Kendriya Vidyalaya Sangathan',
    'Lok Adalat', 'District Lok Adalat', 'Permanent Lok Adalat'])('keeps public body %s clear', (body) => {
    const map = buildMaskMapFromParties(register(`M/s Zorvan Traders through ${body}`));
    expect(mask(`${body} replied.`, map)).toBe(`${body} replied.`);
  });
  it.each(['Kota Organisation', 'National Organisation', 'Mathura Sangathan', 'Kota Sangathan', 'Puri Sangathan',
    'Kota SBI', 'Puri Adalat', 'Kota Adalat'])('hides the private name %s behind an office', (name) => {
    const map = buildMaskMapFromParties(register(`M/s Zorvan Traders through ${name}`));
    const text = `${name} replied.`;
    expect(mask(text, map)).toMatch(/\[\[PARTY_\d+\]\]/);
  });
  it.each(['Civil Procedure Code', 'Negotiable Instruments Act', 'Real Estate (Regulation and Development) Act',
    'Information Technology Act', 'Zila Parishad', 'Judicial Magistrate First Class', 'Fast Track Court',
    'Kanpur Dehat District Court', 'Food Safety and Standards Authority of India', 'NABARD', 'Export-Import Bank of India',
  ])('keeps statute/forum %s clear behind an office', (phrase) => {
    const map = buildMaskMapFromParties(register(`M/s Zorvan Traders through ${phrase}`));
    expect(mask(`${phrase} applied.`, map)).toBe(`${phrase} applied.`);
  });
});
