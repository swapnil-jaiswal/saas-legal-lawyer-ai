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

  it('still reports a known place that opens a later sentence or follows leading whitespace', () => {
    expect(detailGaps({
      facts: [fact('f1', 'The land lies by the river. Lucknow is where the deed was signed.')],
      draft: 'The land lies there.',
    }).map((gap) => [gap.kind, gap.detail])).toEqual([['place', 'Lucknow']]);
    expect(detailGaps({
      facts: [fact('f1', ' Lucknow is where the land lies.')],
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

describe('detailGaps: an ordinary word that is also a place name', () => {
  it.each(['Old records were produced.', 'New facts came to light.', 'Greater care was taken.'])(
    'reports no place for a bare common word: %s',
    (text) => {
      expect(detailGaps({
        facts: [fact('f1', text)],
        draft: 'The words came from the record.',
      })).toEqual([]);
    },
  );

  it('reads a common word together with its place as one place, not two', () => {
    expect(detailGaps({
      facts: [fact('f1', 'New Delhi is where the land lies.')],
      draft: 'The land lies there.',
    }).map((gap) => [gap.kind, gap.detail])).toEqual([['place', 'New Delhi']]);
  });

  it('reads a one-word city that is also an ordinary word as a place on its own', () => {
    expect(detailGaps({
      facts: [fact('f1', 'The land is in Thane.')],
      draft: 'The land is there.',
    }).map((gap) => [gap.kind, gap.detail])).toEqual([['place', 'Thane']]);
    expect(detailGaps({
      facts: [fact('f1', 'The land is at Erode.')],
      draft: 'The land is there.',
    }).map((gap) => [gap.kind, gap.detail])).toEqual([['place', 'Erode']]);
  });

  it('does not join a common word to a place across punctuation or a sentence break', () => {
    // 'Delhi' opens the later sentence and is a known place of its own; 'Old' stays out of it.
    expect(detailGaps({
      facts: [fact('f1', 'The building is Old. Delhi is where the land lies.')],
      draft: 'The land lies there.',
    }).map((gap) => [gap.kind, gap.detail])).toEqual([['place', 'Delhi']]);
  });

  it('reads a two-word known state as one place, in the middle or opening a sentence', () => {
    expect(detailGaps({
      facts: [fact('f1', 'The land is in Uttar Pradesh.')],
      draft: 'The land lies there.',
    }).map((gap) => [gap.kind, gap.detail])).toEqual([['place', 'Uttar Pradesh']]);
    expect(detailGaps({
      facts: [fact('f1', 'Uttar Pradesh is where the land lies.')],
      draft: 'The land lies there.',
    }).map((gap) => [gap.kind, gap.detail])).toEqual([['place', 'Uttar Pradesh']]);
    expect(detailGaps({
      facts: [fact('f1', 'The deed was signed. Madhya Pradesh is where the land lies.')],
      draft: 'The land lies there.',
    }).map((gap) => [gap.kind, gap.detail])).toEqual([['place', 'Madhya Pradesh']]);
  });

  it('reads a place after a preposition, alone or with its common word', () => {
    expect(detailGaps({
      facts: [fact('f1', 'The land is in Delhi and at Greater Noida.')],
      draft: 'The land is there.',
    }).map((gap) => [gap.kind, gap.detail]).sort()).toEqual([['place', 'Delhi'], ['place', 'Greater Noida']]);
  });
});
