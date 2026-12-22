// A reference number such as "Letter No. 28/36/2020" or "Khasra Nos. 12/34/56" looks like a numeric triple but is
// no date. When a cited fact holds the same characters the paragraph is grounded and stays; a real impossible date
// that no fact holds is still left out. A four-part letter number ("1/28/36/2020") is one number too, and a year
// range right after a complete date ("01.01.2023-2024") stays with its date instead of being read in half.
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

  it('keeps a four-part letter number the fact holds whole', () => {
    const text = 'Letter 1/28/36/2020 was issued to the petitioner.';
    expect(statedDates(text)).toEqual([{ date: null, written: '1/28/36/2020' }]);
    const r = enforceGrounding(out(text), ctx(new Map([['f1', text]])));
    expect(r.dropped).toEqual([]);
    expect(r.paragraphs.map((p) => p.text)).toEqual([text]);
    const other = enforceGrounding(out(text),
      ctx(new Map([['f1', 'Letter 1/28/36/2021 was issued to the petitioner.']])));
    expect(other.dropped).toEqual([{ paragraphId: 'p1', reason: 'unsupported_date' }]);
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

describe('enforceGrounding: a year range after a complete date', () => {
  it('reads the date and keeps the year range with it', () => {
    const text = 'The lease runs from 01.01.2023-2024.';
    expect(statedDates(text)).toEqual([{ date: { day: 1, month: 1, year: 2023 }, written: '01.01.2023-2024' }]);
    expect(enforceGrounding(out(text), ctx(new Map([['f1', 'The lease runs from 01.01.2023.']]))).dropped).toEqual([]);
    expect(enforceGrounding(out(text), ctx(new Map([['f1', 'The lease runs from 01.01.2025.']]))).dropped)
      .toEqual([{ paragraphId: 'p1', reason: 'unsupported_date' }]);
  });

  it('reads a named month date followed by a year range', () => {
    expect(statedDates('The lease runs from 15 March 2031-2032.'))
      .toEqual([{ date: { day: 15, month: 3, year: 2031 }, written: '15 March 2031-2032' }]);
  });

  it('still reads a range of two full dates as two dates', () => {
    expect(statedDates('The lease runs from 15/03/2031-16/03/2032.')).toEqual([
      { date: { day: 15, month: 3, year: 2031 }, written: '15/03/2031' },
      { date: { day: 16, month: 3, year: 2032 }, written: '16/03/2032' },
    ]);
  });
});
