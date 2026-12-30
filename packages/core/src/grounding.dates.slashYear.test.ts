// A valid day/month/four-digit year is a date whatever word stands before it; short-number section lists stay lists.
import { describe, expect, it } from 'vitest';
import { enforceGrounding } from './grounding';
import type { GroundingResult, ModelSectionId } from './matter';

const AT = '2026-12-13T10:00:00.000Z';
let n = 0;
const run = (text: string, fact: string): GroundingResult =>
  enforceGrounding({ paragraphs: [{ id: 'p1', text, factIds: ['f1'] }], questions: [] }, {
    sectionId: 'facts' as ModelSectionId, requiresFacts: true, facts: new Map([['f1', fact]]),
    knownTokens: new Set<string>(), existingIds: new Set<string>(), now: AT, newId: () => `id-${++n}`,
  });

describe('a valid day/month/four-digit year is always a date', () => {
  const fact = 'The order is dated 15 March 2030.';
  for (const text of ['The impugned order, vide Order 15/03/2031, is arbitrary.',
    'Rule 15/03/2031 was applied.', 'Orders 15/03/2031 are on the record.',
    'Sections 15/03/2031 are cited.', 'धारा 15/03/2031 लागू है।']) {
    it(`reads the date in "${text}"`, () => {
      expect(run(text, fact).dropped).toEqual([{ paragraphId: 'p1', reason: 'unsupported_date' }]);
      expect(run(text.replace('2031', '2030'), fact).dropped).toEqual([]);
    });
  }

  it('reads a date before a trailing slash as a date, not a list', () => {
    const text = 'The order is dated 15/03/2031/ and stamped.';
    expect(run(text, fact).dropped).toEqual([{ paragraphId: 'p1', reason: 'unsupported_date' }]);
    expect(run(text.replace('2031', '2030'), fact).dropped).toEqual([]);
  });

  it('still keeps a section list with no valid day and month', () => {
    for (const text of ['Sections 65/66/67 apply.', 'Section 65/66/67 applies.',
      'Articles 65/66/67 are cited.', 'धारा 65/66/67 लागू है।']) {
      expect({ text, dropped: run(text, fact).dropped }).toEqual({ text, dropped: [] });
    }
  });

  it('keeps a short-number list after Section', () => {
    expect(run('Sections 12/03/26 apply.', fact).dropped).toEqual([]);
  });
});
