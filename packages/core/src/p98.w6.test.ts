// p98-w6: narrow ordinary-prose exemptions for lower-case common name words, account numbers with a year hidden
// unless a case cue stands before them, and every four-digit group of a long number hidden whole. Every name and
// number is invented. The checks use the core masker map, maskDeep and unmaskDeep.
import { describe, expect, it } from 'vitest';
import type { Party } from './matter';
import { buildMaskMapFromParties, maskDeep, personalContactRuns, unmaskDeep } from './masking';

const party = (name: string, order: number): Party =>
  ({ id: `p${String(order)}`, role: 'petitioner', order, name, aliases: [], description: '' });

const nameMap = (...names: string[]) => buildMaskMapFromParties(names.map((name, index) => party(name, index + 1)));

const hiddenContacts = (text: string) =>
  buildMaskMapFromParties(personalContactRuns(text).map((name, index) =>
    ({ ...party(name, index + 1), id: `h${String(index + 1)}`, role: 'respondent' as const, hidden: true as const })));

const roundTrip = (text: string, map: ReturnType<typeof buildMaskMapFromParties>) => {
  const masked = (maskDeep({ text }, map) as { text: string }).text;
  const restored = (unmaskDeep({ text: masked }, map) as { text: string }).text;
  return { masked, restored };
};

describe('p98-w6 common words stay hidden except narrow ordinary prose', () => {
  it.each(['will', 'rose', 'hope', 'young', 'long', 'white', 'gold', 'love', 'west'])(
    'hides the lower-case registered word "%s" and restores it', (word) => {
      const text = `The ${word} signed the deed.`;
      const { masked, restored } = roundTrip(text, nameMap(word));
      expect(masked).not.toMatch(new RegExp(`\\b${word}\\b`, 'iu'));
      expect(masked).toMatch(/\[\[PARTY_\d+\]\]/u);
      expect(restored).toBe(text);
    });

  it.each(['The will of the testator was proved.', 'A will of the deceased is on record.'])(
    'hides the registered word in "%s" as on main', (text) => {
      // round 4 ruling: back to main
      const { masked, restored } = roundTrip(text, nameMap('will'));
      expect(masked).toBe(text.replace(/will/iu, '[[PARTY_1]]'));
      expect(restored).toBe(text);
    });

  it('hides "court rose", "Court rose", "Bench rose" and "court sat" as on main', () => {
    // round 4 ruling: back to main
    for (const text of ['The court rose after the arguments.', 'The Court rose after the arguments.',
      'The Bench rose after the arguments.', 'The court sat. The Bench sat.']) {
      const { masked, restored } = roundTrip(text, nameMap('rose'));
      const expected = text.startsWith('The court sat') ? text : text.replace(/rose/u, '[[PARTY_1]]');
      expect(masked).toBe(expected);
      expect(restored.toLowerCase()).toBe(text.toLowerCase());
    }
  });

  it('still hides every other lower-case use of the same word', () => {
    const text = 'The court rose; rose signed the deed.';
    const { masked, restored } = roundTrip(text, nameMap('rose'));
    expect(masked).toBe('The court [[PARTY_1]]; [[PARTY_1]] signed the deed.');
    expect(restored).toBe(text);

    const will = 'The testator will of the estate was proved.';
    const willOut = roundTrip(will, nameMap('will'));
    expect(willOut.masked).toMatch(/\[\[PARTY_1\]\] of the estate/u);
    expect(willOut.restored).toBe(will);
  });

  it('hides the word after a title or relation even when an article and "of" stand around it', () => {
    const text = 'The son of will of the testator was proved.';
    const { masked, restored } = roundTrip(text, nameMap('will'));
    expect(masked).toMatch(/\[\[PARTY_1\]\]/u);
    expect(masked).not.toMatch(/\bwill\b/iu);
    expect(restored).toBe(text);
  });

  it('hides a title-case common word even in the article-and-of phrase', () => {
    const text = 'The Will of the testator was proved.';
    const { masked, restored } = roundTrip(text, nameMap('Will'));
    expect(masked).toBe('The [[PARTY_1]] of the testator was proved.');
    expect(restored).toBe(text);
  });
});

describe('p98-w6 a number with a year is a case reference only after a case cue', () => {
  it.each([
    'Account 123456789/2026 was debited.',
    'a/c 123456789/2026 was debited.',
    'A/c 123456789/2026 was debited.',
    'Card 123456789/2026 was used.',
    'Aadhaar 123456789/2026 was linked.',
    'PAN 123456789/2026 was quoted.',
    'mobile 123456789/2026 was saved.',
    'phone 123456789/2026 was saved.',
    'IFSC 123456789/2026 was noted.',
    'policy 123456789/2026 was renewed.',
    'folio 123456789/2026 was updated.',
    'Account No. 123456789/2026 was debited.',
    'Mobile No. 123456789/2026 was saved.',
    'The record notes 123456789/2026 in the application.',
  ])('hides the whole number in "%s" and restores it', (text) => {
    const map = hiddenContacts(text);
    const { masked, restored } = roundTrip(text, map);
    expect(masked).not.toContain('123456789');
    expect(masked).not.toContain('/2026');
    expect(masked).toMatch(/\[\[PARTY_\d+\]\]/u);
    expect(restored).toBe(text);
  });

  it.each([
    'Writ Petition No. 1234/2026 was listed.',
    'Writ Petition No. 123456789/2026 was listed.',
    'Case No. 123456789/2026 was listed.',
    'Petition No. 123456789/2026 was listed.',
    'Appeal No. 123456789/2026 was listed.',
    'Suit No. 123456789/2026 was listed.',
  ])('keeps the case number in "%s"', (text) => {
    const { masked, restored } = roundTrip(text, hiddenContacts(text));
    expect(masked).toBe(text);
    expect(restored).toBe(text);
  });
  // round 5 ruling: back to main. A reference word main does not know (No., C.M.A., F.A.F.O., W.P.) keeps nothing
  // readable: the number is hidden and restored exactly.
  it.each([
    'No. 123456789/2026 was listed.',
    'C.M.A. No. 123456789/2026 was listed.',
    'F.A.F.O. No. 123456789/2026 was listed.',
    'W.P. No. 123456789/2026 was listed.',
    'W.P.(C) 123456789/2026 was listed.',
  ])('hides the number after a reference word main does not know in "%s"', (text) => {
    const { masked, restored } = roundTrip(text, hiddenContacts(text));
    expect(masked).not.toContain('123456789');
    expect(masked).toMatch(/\[\[PARTY_\d+\]\]/u);
    expect(restored).toBe(text);
  });
});

describe('p98-w6 a long digit group is hidden whole', () => {
  it.each([
    '1234,5678,9012,3456',
    '1234 5678 9012 3456',
    '1234-5678-9012-3456',
  ])('hides every four-digit group of "%s" and restores it', (typed) => {
    const text = `The record notes ${typed} in the application.`;
    const map = hiddenContacts(text);
    const { masked, restored } = roundTrip(text, map);
    expect(masked).not.toContain(typed);
    expect(masked).not.toContain('3456');
    expect(masked).not.toMatch(/\p{Nd}{4}/u);
    expect(masked).toMatch(/\[\[PARTY_\d+\]\]/u);
    expect(restored).toBe(text);
  });
});
