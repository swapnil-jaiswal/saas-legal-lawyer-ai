// A quotation the sentence rule leaves outside every cited sentence is never passed over in silence: the nearest
// citation answers for it, and when it is not in that passage the row is a doubt the advocate reads and confirms.
import { describe, expect, it } from 'vitest';
import { evaluateQuotations, indexDraftQuotations, looseQuotations, otherSourceBeside, quotationCandidates } from './checks';
import { compareQuotation, type CiteOccurrence } from './citations';

const RIGHT = 'A dismissal without notice is void';
const RIGHT2 = 'The order was passed without a hearing';
const WRONG = 'Notice is always required';
const WRONG2 = 'Costs never follow the event';
const PASSAGE = `Notice is never required. ${RIGHT}. ${RIGHT2}. Costs follow the event.`;
const M = '{{cite:a1#p1}}';
const M2 = '{{cite:a2#p1}}';
const NBSP = String.fromCharCode(0xa0);
const NNBSP = String.fromCharCode(0x202f);

const markersOf = (text: string): CiteOccurrence[] => [...text.matchAll(/\{\{cite:(a\d)#(p\d)\}\}/g)].map((hit, n) => ({
  key: `p:${String(n)}`, paragraphId: 'p', authorityId: hit[1] as string, passageId: hit[2] as string,
  start: hit.index, end: hit.index + hit[0].length }));

// R5: the source of each followed marker is passed with its id, as runChecks.ts passes them.
const verdicts = (text: string) => {
  const index = indexDraftQuotations(text);
  const markers = markersOf(text);
  const sourceIds = [...new Set(markers.map((other) => `${other.authorityId}#${other.passageId}`))];
  return markers.map((marker) => evaluateQuotations(quotationCandidates(index, marker.start),
    sourceIds.map(() => PASSAGE), otherSourceBeside(index, markers, marker), compareQuotation,
    looseQuotations(index, markers, marker), sourceIds));
};

describe('a quotation outside every cited sentence', () => {
  const silent: readonly (readonly [string, string])[] = [
    ['a pasted hard space before the marker', `The court held “${WRONG}”.${NBSP}${M}`],
    ['a pasted narrow space before the marker', `The court held “${WRONG}”.${NNBSP}${M}`],
    ['a short form nobody listed', `The court said “${WRONG}” wrote the Zzz. and “${RIGHT}” ${M}.`],
    ['the stop after the closing mark', `The court held “${WRONG}”. “${RIGHT}” ${M}.`],
    ['a sentence of its own before the cited one', `It held “${WRONG}”. It also held “${RIGHT}” ${M}.`],
    ['a sentence of its own after the cited one', `It held “${RIGHT}” ${M}. It also held “${WRONG}”.`],
    ['a quotation that never closes', `It held “${RIGHT}” ${M}. It also held “${RIGHT2}`],
  ];
  it.each(silent)('%s is never exact', (_name, text) => {
    const found = verdicts(text);
    expect(found.some((verdict) => verdict.doubt || verdict.quotation === 'differs')).toBe(true);
    expect(found.every((verdict) => verdict.quotation === 'exact' || verdict.quotation === 'not_applicable')).toBe(false);
  });

  it.each(silent.slice(0, 6))('%s is fine when the words are in the passage', (_name, text) => {
    const found = verdicts(text.replace(WRONG, RIGHT2));
    expect(found.some((verdict) => verdict.doubt || verdict.quotation === 'differs')).toBe(false);
  });

  it.each([
    ['the stop inside the mark', `The trial court held “${RIGHT}.” ${M} “${WRONG2}”, the High Court said.`],
    ['the stop after the mark', `The trial court held “${RIGHT}”. ${M} “${WRONG2}”, the High Court said.`],
  ])('a quotation of another document behind the citation is a doubt and never a block: %s', (_name, text) => {
    const [only] = verdicts(text);
    expect(only).toMatchObject({ quotation: 'not_checked', doubt: true });
  });

  it('leaves out a marker that has no row, so the next listed one answers', () => {
    const text = `It was recorded “${WRONG}”. ${M2} It was held “${RIGHT}” ${M}.`;
    const index = indexDraftQuotations(text);
    const listed = markersOf(text).filter((marker) => marker.authorityId === 'a1');
    expect(listed.map((marker) => looseQuotations(index, listed, marker).map((quote) => quote.inner))).toEqual([[WRONG]]);
  });

  it('keeps two cited sentences apart', () => {
    const found = verdicts(`The trial court held “${RIGHT}.” ${M} “${RIGHT2}”, the High Court said ${M2}.`);
    expect(found.map((verdict) => verdict.quotation)).toEqual(['exact', 'exact']);
  });

  it('stays a definite finding when the cited sentence itself is wrong', () => {
    const [only] = verdicts(`It held “${WRONG2}”. It also held “${WRONG}” ${M}.`);
    expect(only).toMatchObject({ quotation: 'differs', doubt: false });
  });

  it('gives each quotation to one marker: the next one, or else the last', () => {
    const text = `It held “${WRONG}”. Then “${RIGHT}” ${M}. Then “${RIGHT2}” ${M2}. And “${WRONG2}”.`;
    const index = indexDraftQuotations(text);
    const markers = markersOf(text);
    expect(markers.map((marker) => looseQuotations(index, markers, marker).map((quote) => quote.inner)))
      .toEqual([[WRONG], [WRONG2]]);
  });
});
