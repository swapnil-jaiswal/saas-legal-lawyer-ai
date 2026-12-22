// A year range after a date is read in every common spelling (hyphen, en dash, spaced hyphen, "to", "to YYYY",
// "to YYYY-YY", YYYY-YY, YYYY-YYYY, with a comma or brackets between the date and the range) and its two ends are
// compared with the range carried by the same cited fact that carries the date. The same range in another spelling
// is kept; a different range, or a range no fact carries, is unsupported.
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
const draft = (fact: string, text: string) => enforceGrounding(out(text), ctx(new Map([['f1', fact]])));

describe('enforceGrounding: a year range after a date is read in every spelling', () => {
  it.each([
    { form: 'en dash in the fact',
      fact: 'The period 12.03.2030\u20132031 is noted.', text: 'The period 12.03.2030-2031 is noted.' },
    { form: 'Hindi en dash in the fact',
      fact: '\u0905\u0935\u0927\u093f \u0967\u0968.\u0966\u0969.\u0968\u0966\u0969\u0966\u2013\u0968\u0966\u0969\u0967 \u0939\u0948\u0964',
      text: '\u0905\u0935\u0927\u093f \u0967\u0968.\u0966\u0969.\u0968\u0966\u0969\u0966-\u0968\u0966\u0969\u0967 \u0939\u0948\u0964' },
    { form: '"to YYYY" in the fact',
      fact: 'The period 01.01.2023 to 2024 is noted.', text: 'The period 01.01.2023-2024 is noted.' },
    { form: 'short hyphen range in the fact',
      fact: 'The period 12.03.2030-31 is noted.', text: 'The period 12.03.2030 2030-31 is noted.' },
    { form: 'full end year in the fact',
      fact: 'The period 1.4.2030 to 2030-2031 is noted.', text: 'The period 1.4.2030 to 2030-31 is noted.' },
    { form: 'comma before the range in the fact',
      fact: 'The period 12.03.2030, 2030-31 is noted.', text: 'The period 12.03.2030 2030-31 is noted.' },
    { form: 'brackets before the range in the fact',
      fact: 'The period 12.03.2030 (2030-31) is noted.', text: 'The period 12.03.2030 2030-31 is noted.' },
  ])('keeps a supported paragraph: $form', ({ fact, text }) => {
    expect(draft(fact, text).dropped).toEqual([]);
  });

  it.each([
    { form: 'en dash', fact: 'The period 12.03.2030-2031 is noted.', text: 'The period 12.03.2030\u20132032 is noted.' },
    { form: 'spaces around the hyphen',
      fact: 'The period 12.03.2030 - 2031 is noted.', text: 'The period 12.03.2030 - 2032 is noted.' },
    { form: 'full end year after "to"',
      fact: 'The period 1.4.2030 to 2030-2031 is noted.', text: 'The period 1.4.2030 to 2031-2032 is noted.' },
    { form: '"to YYYY"', fact: 'The period 01.01.2023 to 2024 is noted.', text: 'The period 01.01.2023 to 2025 is noted.' },
    { form: 'short immediate hyphen',
      fact: 'The period 12.03.2030-31 is noted.', text: 'The period 12.03.2030-32 is noted.' },
  ])('refuses a different range: $form', ({ fact, text }) => {
    expect(draft(fact, text).dropped).toEqual(UNSUPPORTED);
  });

  it('checks the range against the fact that carries that date, not any year in any cited fact', () => {
    const fact = 'The period 01.01.2023-2024 is noted. The order is dated 15.06.2026.';
    expect(draft(fact, 'The period 01.01.2023-2026 is noted.').dropped).toEqual(UNSUPPORTED);
    expect(draft(fact, 'The period 01.01.2023-2024 is noted.').dropped).toEqual([]);
  });
});
