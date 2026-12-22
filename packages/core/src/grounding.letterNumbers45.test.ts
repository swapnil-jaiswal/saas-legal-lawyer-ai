// A reference number such as "Letter No. 28/36/2020" or "Khasra Nos. 12/34/56" looks like a numeric triple but is
// no date. When a cited fact holds the same characters the paragraph is grounded and stays; a real impossible date
// that no fact holds is still left out.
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

describe('enforceGrounding: a reference number held by a cited fact is not a date', () => {
  it('keeps a letter number the fact holds', () => {
    const text = 'Letter No. 28/36/2020 was issued to the petitioner.';
    const r = enforceGrounding(out(text), ctx(new Map([['f1', text]])));
    expect(r.dropped).toEqual([]);
    expect(r.paragraphs.map((p) => p.text)).toEqual([text]);
  });

  it('keeps Khasra numbers the fact holds', () => {
    const text = 'Khasra Nos. 12/34/56, 14/35/57 were recorded.';
    const r = enforceGrounding(out(text), ctx(new Map([['f1', text]])));
    expect(r.dropped).toEqual([]);
    expect(r.paragraphs.map((p) => p.text)).toEqual([text]);
  });

  it('still leaves out a different reference number the fact does not hold', () => {
    const r = enforceGrounding(out('Letter No. 29/36/2020 was issued to the petitioner.'),
      ctx(new Map([['f1', 'Letter No. 28/36/2020 was issued to the petitioner.']])));
    expect(r.dropped).toEqual([{ paragraphId: 'p1', reason: 'unsupported_date' }]);
  });

  it('still leaves out a real impossible date no fact holds', () => {
    const r = enforceGrounding(out('The order is dated 31.02.2023.'),
      ctx(new Map([['f1', 'The order is dated 28.02.2023.']])));
    expect(r.dropped).toEqual([{ paragraphId: 'p1', reason: 'unsupported_date' }]);
  });
});
