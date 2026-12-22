// A year right after a month is a four-digit year, or a two-digit year that ends a clause: "15 March,99",
// "15 March, 12" and "13 October 31." are years. A bare two-digit number that goes straight on into a unit, a noun
// or a list is a count: "15 March, 12% of the work", "15 March 12-worker shifts", "15 March, 12.5 lakh",
// "15 March, 12/15 of the site" and "15 March, 12, 15 workers" leave the date with no year.
import { describe, expect, it } from 'vitest';
import { enforceGrounding, statedDates } from './grounding';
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

describe('enforceGrounding: a bare two-digit number after a date is not a year', () => {
  it.each([
    'By 15 March, 12 workers had joined the site.',
    'On 15 March 12 workers had joined the site.',
    'At the site on March 15, 12 workers were present.',
    'In March, 12 workers were engaged for the repair.',
    'By 15 March, 12% of the work was done.',
    'On 15 March 12-worker shifts began.',
    'On 15 March, 12/15 of the site was cleared.',
    'On 15 March, 12, 15 workers were present.',
    'By 15 March, 12.5 lakh workers were engaged.',
    'In March, 12% of the site was cleared.',
  ])('reads no year in "%s"', (text) => {
    expect(draft('The order is dated 15 March 2030.', text).dropped).toEqual([]);
  });

  it('reads the four guard cases as a date with no year', () => {
    for (const text of ['By 15 March, 12% of the work was done.', 'On 15 March 12-worker shifts began.',
      'On 15 March, 12/15 of the site was cleared.', 'On 15 March, 12, 15 workers were present.']) {
      expect({ text, stated: statedDates(text) })
        .toEqual({ text, stated: [{ date: { day: 15, month: 3, year: null }, written: '15 March' }] });
    }
  });

  it('reads 15 March, 2012 and 15 March 2012 as dates with their year', () => {
    const fact = 'The order is dated 15 March 2012.';
    for (const text of ['It was passed on 15 March, 2012.', 'It was passed on 15 March 2012.']) {
      expect({ text, kept: draft(fact, text).dropped }).toEqual({ text, kept: [] });
      expect({ text, refused: draft('The order is dated 15 March 2030.', text).dropped })
        .toEqual({ text, refused: UNSUPPORTED });
    }
  });

  it('reads a two-digit year after the month with or without an apostrophe', () => {
    const fact2012 = 'The order is dated 15 March 2012.';
    expect(statedDates('It was passed on 15 March, 12.'))
      .toEqual([{ date: { day: 15, month: 3, year: 2012 }, written: '15 March, 12' }]);
    for (const year of ['12', "'12", '’12']) {
      for (const text of [`It was passed on 15 March ${year}.`, `It was passed on 15 March,${year}.`]) {
        expect({ text, kept: draft(fact2012, text).dropped }).toEqual({ text, kept: [] });
        expect({ text, refused: draft('The order is dated 15 March 2030.', text).dropped })
          .toEqual({ text, refused: UNSUPPORTED });
      }
    }
    for (const year of ["'12", '’12']) {
      const monthYear = `In March ${year} the work began.`;
      expect({ text: monthYear, kept: draft('The order is dated March 2012.', monthYear).dropped })
        .toEqual({ text: monthYear, kept: [] });
      expect({ text: monthYear, refused: draft('The order is dated March 2030.', monthYear).dropped })
        .toEqual({ text: monthYear, refused: UNSUPPORTED });
    }
  });

  it('refuses a bare two-digit year that differs from the fact', () => {
    const CASES: { fact: string; text: string }[] = [
      { fact: 'The order is dated 15 March 1998.', text: 'It was passed on 15 March,99.' },
      { fact: 'The order is dated 15 March 2030.', text: 'It was passed on 15 March, 12.' },
      { fact: 'The order is dated 13 October 2030.', text: 'It was passed on 13 October 31.' },
      { fact: 'The order is dated 15 March 2030.', text: 'आदेश १५ मार्च ९९ को पारित हुआ।' },
    ];
    for (const { fact, text } of CASES) {
      expect({ fact, text, dropped: draft(fact, text).dropped })
        .toEqual({ fact, text, dropped: UNSUPPORTED });
    }
  });
});
