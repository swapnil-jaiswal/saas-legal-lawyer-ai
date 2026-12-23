// A dash between two full dates is a date-to-date period, never a short year range, and a dash followed by a count and
// a noun is no range either. A two-digit year after "to" is read as the end of a range the way a bare "-31" is, so the
// same range in another spelling is kept and a different end is refused.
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

describe('enforceGrounding: a dash between two dates or before a count is not a year range', () => {
  it.each([
    { form: 'hyphen between two full dates',
      fact: 'The period from 1 April 2021 to 30 June 2021 is noted.',
      text: 'The period 1 April 2021-30 June 2021 is noted.' },
    { form: 'hyphen between two named-month dates',
      fact: 'The period from 15 March 2021 to 31 March 2021 is noted.',
      text: 'The period 15 March 2021-31 March 2021 is noted.' },
    { form: 'en dash between two full dates',
      fact: 'The period from 1 April 2021 to 30 June 2021 is noted.',
      text: 'The period 1 April 2021\u201330 June 2021 is noted.' },
    { form: 'spaced hyphen between two full dates',
      fact: 'The period from 1 April 2021 to 30 June 2021 is noted.',
      text: 'The period 1 April 2021 - 30 June 2021 is noted.' },
    { form: 'a count and a noun after the dash',
      fact: 'The order is dated 15 March 2020.',
      text: 'The order dated 15 March 2020-21 workers were engaged.' },
  ])('keeps a supported paragraph: $form', ({ fact, text }) => {
    expect(draft(fact, text).dropped).toEqual([]);
  });
});

describe('enforceGrounding: a two-digit year after "to" is a range end', () => {
  it('keeps the same range written "-31" against a fact written "to 31"', () => {
    const fact = 'The period 12.03.2030 to 31 is noted.';
    expect(draft(fact, 'The period 12.03.2030-31 is noted.').dropped).toEqual([]);
  });

  it('keeps the same range written "to 31" against a fact written "-31"', () => {
    const fact = 'The period 12.03.2030-31 is noted.';
    expect(draft(fact, 'The period 12.03.2030 to 31 is noted.').dropped).toEqual([]);
  });

  it('refuses a different end written "to 32" against a fact that carries 2030-2031', () => {
    const fact = 'The period 12.03.2030-2031 is noted.';
    expect(draft(fact, 'The period 12.03.2030 to 32 is noted.').dropped).toEqual(UNSUPPORTED);
  });

  it('reads a short year with an apostrophe after "to"', () => {
    const fact = "The period 12.03.2030 to '31 is noted.";
    expect(draft(fact, 'The period 12.03.2030-31 is noted.').dropped).toEqual([]);
  });
});
