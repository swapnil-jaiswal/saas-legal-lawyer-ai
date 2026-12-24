// A citation marker inside a quotation is removed as a blank, not deleted, so the words on either side stay apart;
// the spaced marker a draft may carry is removed the same way.
import { describe, expect, it } from 'vitest';
import {
  evaluateQuotations, indexDraftQuotations, looseQuotations, quotationCandidates, sameSentenceMarkers,
} from './checks';
import { compareQuotation, type CiteOccurrence } from './citations';

const MARKER = /\{\{\s*cite\s*:\s*([A-Za-z0-9_-]+)\s*#\s*([A-Za-z0-9_-]+)\s*\}\}/g;

const markersOf = (text: string): CiteOccurrence[] => [...text.matchAll(MARKER)].map((hit, n) => ({
  key: `p:${String(n)}`, paragraphId: 'p', authorityId: hit[1] as string, passageId: hit[2] as string,
  start: hit.index, end: hit.index + hit[0].length,
}));

const verdictAt = (text: string, passage: string, which: number) => {
  const index = indexDraftQuotations(text);
  const markers = markersOf(text);
  const marker = markers[which] as CiteOccurrence;
  const sourceIds: string[] = [];
  const sources: (string | null)[] = [];
  const seen = new Set<string>();
  for (const other of sameSentenceMarkers(index, markers, marker)) {
    const id = `${other.authorityId}#${other.passageId}`;
    if (seen.has(id)) continue;
    seen.add(id);
    sourceIds.push(id);
    sources.push(passage);
  }
  return evaluateQuotations(quotationCandidates(index, marker.start), sources, false, compareQuotation,
    looseQuotations(index, markers, marker), sourceIds);
};

describe('a citation marker inside a quotation', () => {
  it('is removed as a blank so the words around it stay separate', () => {
    const text = 'The Court held "Notice{{cite:a1#p1}}was given before dismissal" {{cite:a1#p1}}.';
    const verdict = verdictAt(text, 'Notice was given before dismissal.', 1);
    expect(verdict.quotation).toBe('exact');
    expect(verdict.doubt).toBe(false);
  });

  it('is removed in its spaced form as the quotation reader accepts it', () => {
    const text = 'The Court held "Notice {{ cite : a1 # p1 }} was given before dismissal"';
    const verdict = verdictAt(text, 'Notice was given before dismissal.', 0);
    expect(verdict.quotation).toBe('exact');
    expect(verdict.doubt).toBe(false);
  });
});
