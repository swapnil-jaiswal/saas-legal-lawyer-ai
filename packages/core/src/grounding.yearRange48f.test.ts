// A dash and two digits after a dated year may be a range's end or a count ("2030-31 mentioned", "2020-21 workers").
// Where the words after it do not settle which, the cited fact does: a fact that states a range for that date must state
// the same one, and a fact that states none makes the digits a count. Invented facts only.
import { describe, expect, it } from 'vitest';
import { enforceGrounding } from './grounding';
import type { SectionOutput } from './matter';

const ctx = (fact: string) => ({
  sectionId: 'facts' as const, requiresFacts: true, facts: new Map([['f1', fact]]),
  knownTokens: new Set<string>(), existingIds: new Set<string>(),
  now: '2030-02-01T10:00:00Z', newId: (() => { let n = 0; return () => `id-${++n}`; })(),
});
const dropped = (fact: string, text: string) => {
  const out: SectionOutput = { paragraphs: [{ id: 'p1', text, factIds: ['f1'] }], questions: [] };
  return enforceGrounding(out, ctx(fact)).dropped;
};
const UNSUPPORTED = [{ paragraphId: 'p1', reason: 'unsupported_date' }];

describe('enforceGrounding: a short range end before a word that does not settle it', () => {
  it.each([
    ['The period 12.03.2030-2031 mentioned in the order.', 'The period 12.03.2030-31 mentioned in the order.'],
    ['The period 12.03.2030-31 mentioned in the order.', 'The period 12.03.2030-2031 mentioned in the order.'],
    ['The period 12.03.2030-2031 is noted.', 'The period 12.03.2030-31 noted above.'],
    ['The period 12.03.2030-31 stated below.', 'The period 12.03.2030 to 31 is noted.'],
    ['The order is dated 15 March 2020.', 'The order dated 15 March 2020-21 workers were engaged.'],
    ['The order is dated 15 March 2020.', 'The order dated 15 March 2020-21 and 22 workers were engaged.'],
    ['The order is dated 15.03.2020.', 'The order dated 15.03.2020-21 or 22 workers were engaged.'],
    ['The lease ran 1 April 2021-2022. It was stayed from 1 April 2021 to 30 June 2021.', 'It was stayed 1 April 2021-30 June 2021.'],
    ['The lease ran 1 April 2021-2022. It was stayed from 1 April 2021 to 30 June 2021.', 'It was stayed 1 April 2021-30th June 2021.'],
    ['The period 12.03.2030-31 may be extended.', 'The period 12.03.2030-2031 may be extended.'],
  ])('keeps, by "%s", "%s"', (fact, text) => {
    expect(dropped(fact, text)).toEqual([]);
  });

  it.each([
    ['The period 12.03.2030-2031 is noted.', 'The period 12.03.2030-32 mentioned above.'],
    ['The period 12.03.2030-31 mentioned above.', 'The period 12.03.2030-32 mentioned above.'],
    ['The period 12.03.2030 to 2031 is noted.', 'The period 12.03.2030 to 33 stated above.'],
    ['The period 12.03.2030-2031 is noted.', 'The period 12.03.2030-32 may be extended.'],
    // A count in the fact is no range for the paper to state.
    ['On 15 March 2020-21 workers were engaged.', 'The period 15 March 2020-2021 is noted.'],
    ['The orders are dated 12.03.2030 and 15.04.2033.', 'The period 12.03.2030-32 and 15 April 2033 is noted.'],
    // A range no fact states, where the clause ends or a verb follows, is still refused.
    ['The order is dated 12.03.2030.', 'The period 12.03.2030-31 is noted.'],
    ['The order is dated 12.03.2030.', 'The period 12.03.2030-31.'],
    ['The period 12.03.2030-31 is noted.', 'The period 12.03.2030-32 and 2035-36 is noted.'],
  ])('refuses, by "%s", "%s"', (fact, text) => {
    expect(dropped(fact, text)).toEqual(UNSUPPORTED);
  });
});
