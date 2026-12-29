import { describe, expect, it } from 'vitest';
import { detailGaps } from './factDetails';
import type { DetailFact } from './factDetails';

const fact = (id: string, text: string, status: DetailFact['status'] = 'confirmed'): DetailFact => ({ id, text, status });

describe('detailGaps: a word capitalised only by grammar or an ordinal is no place', () => {
  it('reports no place for an ordinal word mid-sentence', () => {
    expect(detailGaps({
      facts: [fact('f1', 'The accounts are kept at Second tab words.')],
      draft: 'The accounts are kept there.',
    })).toEqual([]);
  });

  it('reports no place for a word that only opens a sentence', () => {
    expect(detailGaps({
      facts: [fact('f1', 'The case is listed before "Second words tab" for hearing.')],
      draft: 'The case is listed for hearing.',
    })).toEqual([]);
  });

  it('still reports a known place at the start of a sentence', () => {
    expect(detailGaps({
      facts: [fact('f1', 'Lucknow is where the land lies.')],
      draft: 'The land lies there.',
    }).map((gap) => [gap.kind, gap.detail])).toEqual([['place', 'Lucknow']]);
  });

  it('still reports a known place after in, at or of', () => {
    expect(detailGaps({
      facts: [fact('f1', 'The land is in Lucknow and at Kanpur.')],
      draft: 'The land is there.',
    }).map((gap) => [gap.kind, gap.detail]).sort()).toEqual([['place', 'Kanpur'], ['place', 'Lucknow']]);
  });
});
