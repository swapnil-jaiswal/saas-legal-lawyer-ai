// Findings for the quotation piece: a year mark before two digits, a bounded unclosed single mark, boxing a
// quotation with the mark directly after it, bracketed words and a quotation across two paragraphs.
import { describe, expect, it } from 'vitest';
import { evaluateQuotations, indexDraftQuotations, looseQuotations, quotationCandidates, sameSentenceMarkers } from './checks';
import { compareQuotation, type CiteOccurrence } from './citations';

const PA = 'Notice is required before dismissal. A dismissal without notice is void.';
const PB = 'Service of notice must be proved. The order was passed without a hearing.';
const S1 = 'A dismissal without notice is void';
const S2 = 'The order was passed without a hearing';
const W = 'Notice is never required';
const M1 = '{{cite:a1#p1}}';
const M2 = '{{cite:a2#p1}}';

const markersOf = (text: string, paragraphId = 'g1'): CiteOccurrence[] => [...text.matchAll(/\{\{cite:(a\d)#(p\d)\}\}/g)].map((hit, n) => ({
  key: `${paragraphId}:${hit[1]}#${hit[2]}:${String(n)}`, paragraphId, authorityId: hit[1] as string,
  passageId: hit[2] as string, start: hit.index, end: hit.index + hit[0].length }));

const outcomeOf = (text: string, passages: Record<string, string | null> = { 'a1#p1': PA, 'a2#p1': PB },
  previous?: string): string => {
  const index = indexDraftQuotations(text, previous);
  const markers = markersOf(text);
  const rows = markers.map((marker) => {
    const candidates = quotationCandidates(index, marker.start);
    const loose = looseQuotations(index, markers, marker);
    if (candidates.length + loose.length === 0) return { quotation: 'not_applicable', doubt: false };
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
    return evaluateQuotations(candidates, sources, false, compareQuotation, loose, sourceIds);
  });
  if (rows.some((row) => row.quotation === 'differs')) return 'blocked';
  return rows.some((row) => row.doubt) ? 'doubt' : 'silent';
};

describe('a year mark and a single mark that never closes', () => {
  it('reads years as years and keeps a right double quotation exact', () => {
    expect(outcomeOf(`In March '24 the Court held “${S1}” ${M1}.`)).toBe('silent');
    expect(outcomeOf(`In March ‘24 the Court held “${S1}” ${M1}.`)).toBe('silent');
    expect(outcomeOf(`For FY '23-'24 the Court held “${S1}” ${M1}.`)).toBe('silent');
    expect(outcomeOf(`For FY ‘23-‘24 the Court held “${S1}” ${M1}.`)).toBe('silent');
  });

  it('bounds an unclosed single mark as a doubt and still reads a later right quotation', () => {
    expect(outcomeOf(`'Notice is always required ${M1}`)).toBe('doubt');
    expect(outcomeOf(`'Notice is always required ${M1} and the court held “${S1}” ${M2}.`)).toBe('doubt');
  });
});

describe('a quotation with a mark directly after it', () => {
  it('is owned by that mark: found only in another passage it is a doubt, in none it is blocked', () => {
    expect(outcomeOf(`The Court held “${S2}” ${M1} and “${S1}” ${M2}, see also {{cite:a3#p1}}.`,
      { 'a1#p1': PA, 'a2#p1': PB, 'a3#p1': 'Costs follow the event.' })).toBe('doubt');
    expect(outcomeOf(`The Court held “${S2}” ${M1}, as also noted in ${M2}.`)).toBe('doubt');
    expect(outcomeOf(`The Court held “${W}” ${M1} and “${S1}” ${M2}.`)).toBe('blocked');
  });
});

describe('a quotation across two paragraphs', () => {
  it('compares the joined words once with the sentence that closes it', () => {
    expect(outcomeOf(`without a hearing” ${M1} ${M2}.`, { 'a1#p1': PB, 'a2#p1': PA },
      'The court said “The order was passed')).toBe('silent');
    expect(outcomeOf(`without a hearing” ${M1} ${M2}.`, { 'a1#p1': PA, 'a2#p1': PB },
      'The court said “Notice is never')).toBe('blocked');
    expect(outcomeOf(`without a hearing" ${M1} ${M2}.`, { 'a1#p1': PB, 'a2#p1': PA },
      `The court said "The order was passed`)).toBe('silent');
    expect(outcomeOf(`without a hearing’ ${M1} ${M2}.`, { 'a1#p1': PB, 'a2#p1': PA },
      'The court said ‘The order was passed')).toBe('silent');
    expect(outcomeOf(`without a hearing' ${M1} ${M2}.`, { 'a1#p1': PB, 'a2#p1': PA },
      `The court said 'The order was passed`)).toBe('silent');
  });

  it('keeps a closing mark with no opening one a doubt', () => {
    expect(outcomeOf(`Notice is required” ${M1} ${M2}.`, { 'a1#p1': PA, 'a2#p1': PB }, 'Previous paragraph.')).toBe('doubt');
    expect(outcomeOf(`Notice is required" ${M1} ${M2}.`, { 'a1#p1': PA, 'a2#p1': PB }, 'Previous paragraph.')).toBe('doubt');
  });
});
