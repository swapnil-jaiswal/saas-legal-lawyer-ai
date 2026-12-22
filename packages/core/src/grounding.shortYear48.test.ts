// A two-digit number after a date is a year only where no word follows it, as the Hindi date reader already reads it.
// "15 March, 12 workers" is a date and a count, not 15 March 2012; "15 March, 2012" and "15 March 2012" stay dates.
import { describe, expect, it } from 'vitest';
import { enforceGrounding } from './grounding';
import type { SectionOutput } from './matter';

const NOW = '2030-02-01T10:00:00Z';
const ctx = (facts: Map<string, string>) => ({
  sectionId: 'facts' as const, requiresFacts: true, facts,
  knownTokens: new Set(['[[PARTY_1]]', '[[PARTY_2]]']), existingIds: new Set<string>(),
  now: NOW, newId: (() => { let n = 0; return () => `id-${++n}`; })(),
});
const out = (text: string): SectionOutput => ({ paragraphs: [{ id: 'p1', text, factIds: ['f1'] }], questions: [] });
const UNSUPPORTED = [{ paragraphId: 'p1', reason: 'unsupported_date' }];

const draft = (fact: string, text: string) =>
  enforceGrounding(out(text), ctx(new Map([['f1', fact]])));

describe('enforceGrounding: a two-digit count after a date is not a year', () => {
  it.each([
    'By 15 March, 12 workers had joined the site.',
    'On 15 March 12 workers had joined the site.',
    'At the site on March 15, 12 workers were present.',
    'In March, 12 workers were engaged for the repair.',
  ])('reads no year in "%s"', (text) => {
    expect(draft('The order is dated 15 March 2030.', text).dropped).toEqual([]);
  });

  it('reads 15 March, 2012 and 15 March 2012 as dates with their year', () => {
    const fact = 'The order is dated 15 March 2012.';
    for (const text of ['It was passed on 15 March, 2012.', 'It was passed on 15 March 2012.']) {
      expect({ text, kept: draft(fact, text).dropped }).toEqual({ text, kept: [] });
      expect({ text, refused: draft('The order is dated 15 March 2030.', text).dropped })
        .toEqual({ text, refused: UNSUPPORTED });
    }
  });

  it('still reads a short year where a sentence ends', () => {
    expect(draft('The order is dated 15 March 2012.', 'It was passed on 15 March, 12.').dropped).toEqual([]);
    expect(draft('The order is dated 15 March 2030.', 'It was passed on 15 March, 12.').dropped).toEqual(UNSUPPORTED);
  });
});
