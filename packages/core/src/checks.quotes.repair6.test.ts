// Findings of the last quotation round: an earlier open mark swallowing a later quotation, a year with a possessive,
// words found only in another passage, 16,000 repeats in a paragraph, and the open end of a quotation that the next
// paragraph closes rightly.
import { describe, expect, it } from 'vitest';
import { evaluateQuotations, indexDraftQuotations, looseQuotations, quotationCandidates, sameSentenceMarkers } from './checks';
import { compareQuotation, type CiteOccurrence } from './citations';

const PA = 'Notice is required before dismissal. A dismissal without notice is void.';
const S1 = 'A dismissal without notice is void';
const M1 = '{{cite:a1#p1}}';
const M2 = '{{cite:a2#p1}}';

const markersOf = (text: string, paragraphId = 'g1'): CiteOccurrence[] => [...text.matchAll(/\{\{cite:(a\d)#(p\d)\}\}/g)].map((hit, n) => ({
  key: `${paragraphId}:${hit[1]}#${hit[2]}:${String(n)}`, paragraphId, authorityId: hit[1] as string,
  passageId: hit[2] as string, start: hit.index, end: hit.index + hit[0].length }));

const outcomesOf = (text: string, passages: Record<string, string | null> = { 'a1#p1': PA, 'a2#p1': PA },
  previous?: string): string[] => {
  const index = indexDraftQuotations(text, previous);
  const markers = markersOf(text);
  return markers.map((marker) => {
    const candidates = quotationCandidates(index, marker.start);
    const loose = looseQuotations(index, markers, marker);
    if (candidates.length + loose.length === 0) return 'not_applicable';
    const sources: (string | null)[] = [];
    const sourceIds: string[] = [];
    const seen = new Set<string>();
    for (const other of sameSentenceMarkers(index, markers, marker)) {
      const inside = `${other.authorityId}#${other.passageId}`;
      if (seen.has(inside)) continue;
      seen.add(inside);
      sourceIds.push(inside);
      sources.push(passages[inside] ?? null);
    }
    const verdict = evaluateQuotations(candidates, sources, false, compareQuotation, loose, sourceIds);
    return verdict.quotation === 'differs' ? 'blocked' : verdict.doubt ? 'doubt' : 'silent';
  });
};
const outcomeOf = (text: string, passages?: Record<string, string | null>, previous?: string): string => {
  const rows = outcomesOf(text, passages, previous);
  if (rows.includes('blocked')) return 'blocked';
  return rows.includes('doubt') ? 'doubt' : 'silent';
};

describe('an open mark in the paragraph before never swallows a quotation here', () => {
  it('reads the complete quotation of this paragraph', () => {
    expect(outcomeOf(`The court held “${S1}” ${M1}.`, undefined,
      'He said “Notice is required')).toBe('silent');
    expect(outcomeOf(`And then the court held “${S1}” ${M1}.`, undefined,
      'He said “Notice is required and then the court said')).toBe('silent');
  });
});

describe('a year before two digits is not an opening mark next to a possessive', () => {
  it('holds no quotation in the possessive and keeps a right quotation', () => {
    expect(outcomeOf(`In '24 the landlords' association met ${M1}.`)).toBe('silent');
    expect(outcomeOf(`In '24 the landlords' rights were upheld “${S1}” ${M1}.`)).toBe('silent');
    expect(outcomeOf(`In ‘24 the landlords’ rights were upheld “${S1}” ${M1}.`)).toBe('silent');
  });
});

describe('a quotation found only in another passage while its own is unreadable is a doubt', () => {
  it('does not report exact', () => {
    const rows = outcomesOf(`The Court held “${S1}” ${M2} and noted it ${M1}.`, { 'a1#p1': PA, 'a2#p1': null });
    expect(rows).not.toContain('silent');
    expect(rows).toContain('doubt');
    expect(rows).not.toContain('blocked');
  });
});

describe('16,000 repeated quotations are indexed well under one second', () => {
  it('indexes near linear time', () => {
    const one = `The Court held “Notice is required.” ${M1} The Court agreed. `;
    const text = one.repeat(16000);
    const started = performance.now();
    const index = indexDraftQuotations(text);
    const elapsed = performance.now() - started;
    expect(index.spans.length).toBe(16000);
    expect(elapsed).toBeLessThan(1000);
  });
});

describe('an open end that the next paragraph closes rightly', () => {
  it('is a doubt in the earlier paragraph and the next is exact', () => {
    const p1 = `The Judge said ${M1} that “A dismissal without notice`;
    const p2 = `is void and the order was passed without a hearing” ${M1}.`;
    const passage = 'A dismissal without notice is void and the order was passed without a hearing.';
    const rows1 = outcomesOf(p1, { 'a1#p1': passage });
    const rows2 = outcomesOf(p2, { 'a1#p1': passage }, p1);
    expect(rows1).not.toContain('blocked');
    expect(rows1).toContain('doubt');
    expect(rows2).not.toContain('blocked');
  });
});
