// Round 2 (SOL 4, 5, 12 and OPUS 1, 2): single marks without a close, an orphan closing mark, case-name
// short forms, apostrophes, swapped quotations and the time long paragraphs take.
import { describe, expect, it } from 'vitest';
import {
  evaluateQuotations, indexDraftQuotations, looseQuotations, otherSourceBeside, quotationCandidates,
} from './checks';
import { compareQuotation, type CiteOccurrence } from './citations';

const RIGHT = 'A dismissal without notice is void';
const RIGHT2 = 'The order was passed without a hearing';
const WRONG = 'Notice is always required';
const M = '{{cite:a1#p1}}';
const M2 = '{{cite:a2#p1}}';
const PASSAGE = `Notice is never required. ${RIGHT}. ${RIGHT2}. Costs follow the event.`;

const markersOf = (text: string): CiteOccurrence[] => [...text.matchAll(/\{\{cite:(a\d)#(p\d)\}\}/g)].map((hit, n) => ({
  key: `p:${String(n)}`, paragraphId: 'p', authorityId: hit[1] as string, passageId: hit[2] as string,
  start: hit.index, end: hit.index + hit[0].length,
}));

// R5: the source of each followed marker is passed with its id, as runChecks.ts passes them.
const verdicts = (text: string, passage: string | readonly (string | null)[] = PASSAGE) => {
  const index = indexDraftQuotations(text);
  const markers = markersOf(text);
  const sourceIds = [...new Set(markers.map((other) => `${other.authorityId}#${other.passageId}`))];
  const given = typeof passage === 'string' ? [passage] : passage;
  const sources = sourceIds.map((_, at) => given[at] ?? given[given.length - 1] ?? null);
  return markers.map((marker) => evaluateQuotations(quotationCandidates(index, marker.start), sources,
    otherSourceBeside(index, markers, marker), compareQuotation, looseQuotations(index, markers, marker), sourceIds));
};

const one = (text: string, passage: string = PASSAGE) => verdicts(text, passage)[0] as ReturnType<typeof evaluateQuotations>;

describe('SOL 4 and OPUS 1: an unmatched single mark is never skipped in silence', () => {
  it.each([
    ['straight single, wrong words, no closing mark', `The Court held '${WRONG} ${M}.`],
    ['curly single, wrong words, no closing mark', `The Court held ‘${WRONG} ${M}.`],
  ])('%s blocks when the words stand in no readable passage (R2)', (_name, text) => {
    const verdict = one(text);
    expect(verdict).toMatchObject({ quotation: 'differs', doubt: false });
  });

  it.each([
    ['straight single, closed numeric quotation, wrong words', `The Court held '24 hours is enough notice' ${M}.`],
    ['curly single, closed numeric quotation, wrong words', `The Court held ‘24 hours is enough notice’ ${M}.`],
  ])('%s', (_name, text) => {
    const verdict = one(text, 'The marked passage requires at least seven days notice.');
    expect(verdict.quotation).toBe('differs');
  });

  it.each([
    ["the '90s is not a quotation", `In the '90s the rule was that “${RIGHT}” ${M}.`],
    ['the ‘90s is not a quotation', `In the ‘90s the rule was that “${RIGHT}” ${M}.`],
  ])('%s', (_name, text) => {
    expect(one(text).quotation).toBe('exact');
  });
});

describe('SOL 5: a closing mark without an opening one is one bounded doubt', () => {
  it('does not swallow a later right quotation', () => {
    const text = `Costs never follow.” The Court held “${RIGHT}” ${M}.`;
    const verdict = one(text);
    expect(verdict.quotation).not.toBe('differs');
    expect(verdict.doubt).toBe(true);
  });
});

describe('SOL 12 and OPUS 2: clear case-name short forms never end a sentence', () => {
  it.each([
    ['v. in a case name', `The Court held "${WRONG}" in Zed v. Union of India ${M}.`],
    ['Pvt. Ltd. v. in a case name', `"${WRONG}", held the Court in Zed Pvt. Ltd. v. State of Goa ${M}.`],
    ['Hon. before a name', `"${WRONG}", said Hon. Justice Rao ${M}.`],
  ])('%s gives a definite difference, not a doubt', (_name, text) => {
    const verdict = one(text);
    expect(verdict.quotation).toBe('differs');
    expect(verdict.doubt).toBe(false);
  });
});

describe('apostrophes in a clean sentence give no finding, with one or two citation marks', () => {
  it.each([
    ["Pvt. Ltd.'s and advocates' fees", (marks: string) => `Zorvan Pvt. Ltd.'s advocates' fees were held “${RIGHT2}” ${marks}.`],
    ['a bracket possessive', (marks: string) => `The Board (respondent no. 2)'s order is bad because “${RIGHT2}” ${marks}.`],
    ["the '90s", (marks: string) => `In the '90s the advocates' fees were considered “${RIGHT2}” ${marks}.`],
  ])('%s', (_name, build) => {
    for (const marks of [M, `${M} ${M2}`]) {
      const verdictsHere = verdicts(build(marks), [PASSAGE, PASSAGE]);
      expect(verdictsHere.every((verdict) => verdict.quotation === 'exact' && !verdict.doubt)).toBe(true);
    }
  });
});

describe('4,000 repeated citations in one paragraph stay fast', () => {
  it('indexes near the 1.6.1 time', () => {
    const oneSentence = `The court said “${RIGHT}” in Zed v. State {{cite:a1#p1}}; `;
    const text = oneSentence.repeat(4000);
    const started = performance.now();
    const index = indexDraftQuotations(text);
    const elapsed = performance.now() - started;
    expect(index.spans.length).toBe(4000);
    expect(elapsed).toBeLessThan(500);
  });
});
