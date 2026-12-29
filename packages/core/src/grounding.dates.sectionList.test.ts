// A slash list of provisions, or of more than three numbers, is no date; a date written with slashes stays a date.
// Invented text only.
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
const dropped = (text: string, fact = 'The Act applies.'): string => String(run(text, fact).dropped.length);

describe('a slash list of provisions is no date', () => {
  it.each(['Section', 'Sections', 'Sec.', 'Secs.', 'u/s', 'Articles', 'Rules', 'Orders', 'धारा', 'धाराओं',
    'धाराएँ', 'अनुच्छेद', 'नियम'])('keeps "%s 65/66/67"', (word) => {
    expect(dropped(`${word} 65/66/67 apply.`)).toBe('0');
  });
  it('keeps a bare list of more than three numbers', () => {
    expect(dropped('The figures 65/66/67/72/79 of the report are wrong.')).toBe('0');
  });
  it('still reads dates written with slashes', () => {
    expect(dropped('The order is dated 12/3/2026.', 'The order is dated 12/3/2026.')).toBe('0');
    expect(dropped('The order was passed on 5/6/26.', 'The order was passed on 5/6/26.')).toBe('0');
    expect(dropped('The order is dated 12/03/2026.', 'The order is dated 12/03/2026.')).toBe('0');
    expect(dropped('The order is dated 13/3/2026.', 'The order is dated 12/3/2026.')).toBe('1');
    expect(dropped('The order was passed on 6/6/26.', 'The order was passed on 5/6/26.')).toBe('1');
    expect(dropped('The order is dated 12/03/2025.', 'The order is dated 12/03/2026.')).toBe('1');
  });
});
