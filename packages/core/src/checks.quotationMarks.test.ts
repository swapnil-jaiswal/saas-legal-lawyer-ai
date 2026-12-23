// The two sides of the quotation rule: a wrong quotation never passes in silence (a doubt is enough where the
// marks are unclear), and a right quotation is never blocked by an apostrophe, a short form, a comma or full stop
// inside its closing mark, a danda, or a term of art in single marks. English and Hindi, straight and curly marks.
import { describe, expect, it } from 'vitest';
import {
  evaluateQuotations, indexDraftQuotations, looseQuotations, otherSourceBeside, quotationCandidates,
} from './checks';
import { compareQuotation, type CiteOccurrence } from './citations';

const RIGHT = 'A dismissal without notice is void';
const RIGHT2 = 'The order was passed without a hearing';
const WRONG = 'Notice is always required';
const WRONG2 = 'Costs never follow the event';
const HI_RIGHT = 'यह आदेश बिना सुनवाई के पारित किया गया है';
const HI_WRONG = 'यह आदेश सुनवाई के बाद पारित किया गया है';
const M = '{{cite:a1#p1}}';
const PASSAGE = `Notice is never required. ${RIGHT}. ${RIGHT2}. Costs follow the event.`;
const PASSAGE_NO_STOP = `Notice is never required. ${RIGHT} Costs follow the event.`;
const PASSAGE_HI = `पूर्व आदेश। ${HI_RIGHT}।`;
const PASSAGE_HI_NO_DANDA = `पूर्व आदेश। ${HI_RIGHT}`;

interface Occurrence extends CiteOccurrence { paragraphId: string }

const markersOf = (text: string): Occurrence[] => [...text.matchAll(/\{\{cite:(a\d)#(p\d)\}\}/g)].map((hit, n) => ({
  key: `p:${String(n)}`, paragraphId: 'p', authorityId: hit[1] as string, passageId: hit[2] as string,
  start: hit.index, end: hit.index + hit[0].length,
}));

// R5: the source of each followed marker is passed with its id, as runChecks.ts passes them.
const verdicts = (text: string, passage: string) => {
  const index = indexDraftQuotations(text);
  const markers = markersOf(text);
  const sourceIds = [...new Set(markers.map((other) => `${other.authorityId}#${other.passageId}`))];
  const sources = sourceIds.map(() => passage);
  return markers.map((marker) => evaluateQuotations(quotationCandidates(index, marker.start), sources,
    otherSourceBeside(index, markers, marker), compareQuotation, looseQuotations(index, markers, marker), sourceIds));
};

const one = (text: string, passage: string) => {
  const found = verdicts(text, passage);
  expect(found).toHaveLength(1);
  return found[0] as ReturnType<typeof evaluateQuotations>;
};

describe('a right quotation is not blocked by an apostrophe, short form, closing stop or single-marked term', () => {
  const right: readonly (readonly [string, string, string])[] = [
    ['straight apostrophe after Pvt. Ltd.', `Zed Pvt. Ltd.'s appeal failed, since "${RIGHT}" ${M}.`, PASSAGE],
    ['straight apostrophe after Co.', `Zed & Co.'s notice was bad. The Court held "${RIGHT}" ${M}.`, PASSAGE],
    ['straight apostrophe after a bracket, respondent', `The Board (respondent no. 2)'s order is bad because "${RIGHT}" ${M}.`, PASSAGE],
    ['straight apostrophe after a bracket, para', `In para (4)'s words, "${RIGHT}" ${M}.`, PASSAGE],
    ['straight apostrophe before a decade', `Since the '90s the rule is that "${RIGHT}" ${M}.`, PASSAGE],
    ['straight apostrophe after Co. with curly marks', `Zed & Co.'s notice was bad. The Court held “${RIGHT}” ${M}.`, PASSAGE],
    ['curly apostrophe after Pvt. Ltd. with curly marks', `Zed Pvt. Ltd.’s appeal failed, since “${RIGHT}” ${M}.`, PASSAGE],
    ['curly apostrophe after a bracket with curly marks', `The Board (respondent no. 2)’s order is bad because “${RIGHT}” ${M}.`, PASSAGE],
    ['plural possessive apostrophe before a curly quotation', `The advocates’ fees were paid and the Court held “${RIGHT}” ${M}.`, PASSAGE],
    ['short form etc. after a right quotation of its own', `The landlord wrote "${RIGHT2}" in the notice, the reminder etc. The Court held "${RIGHT}" ${M}.`, PASSAGE],
    ['short form Sub. after a right quotation of its own', `The landlord wrote "${RIGHT2}" in the notice to the Sub. The Court held "${RIGHT}" ${M}.`, PASSAGE],
    ['a comma inside the closing straight mark', `"${RIGHT}," the Court said ${M}.`, PASSAGE],
    ['a comma inside the closing curly mark', `“${RIGHT},” the Court said ${M}.`, PASSAGE],
    ['a citation marker inside the closing curly mark', `The Court held “${RIGHT} ${M}.” The next sentence.`, PASSAGE_NO_STOP],
    ['a citation marker inside the closing straight mark', `The Court held "${RIGHT} ${M}." The next sentence.`, PASSAGE_NO_STOP],
    ['a citation marker inside a Hindi quotation with a double danda', `न्यायालय ने कहा “${HI_RIGHT} ${M}॥”`, PASSAGE_HI_NO_DANDA],
    ['a citation marker between the words of a quotation', `The Court held “The order was passed ${M} without a hearing”.`, PASSAGE],
    ['a full stop inside the closing straight mark', `"${RIGHT}." the Court said ${M}.`, PASSAGE_NO_STOP],
    ['a full stop inside the closing curly mark', `“${RIGHT}.” the Court said ${M}.`, PASSAGE_NO_STOP],
    ['a danda inside the closing curly mark, passage without danda', `न्यायालय ने कहा “${HI_RIGHT}।” ${M}।`, PASSAGE_HI_NO_DANDA],
    ['a danda inside the closing straight mark, passage without danda', `न्यायालय ने कहा "${HI_RIGHT}।" ${M}।`, PASSAGE_HI_NO_DANDA],
    ['a double danda inside the closing curly mark, passage without danda', `न्यायालय ने कहा “${HI_RIGHT}॥” ${M}॥`, PASSAGE_HI_NO_DANDA],
    ['a double danda inside the closing straight mark, passage without danda', `न्यायालय ने कहा "${HI_RIGHT}॥" ${M}॥`, PASSAGE_HI_NO_DANDA],
    ['a danda inside a cited Hindi quotation, passage with danda', `न्यायालय ने कहा “${HI_RIGHT}।” ${M}।`, PASSAGE_HI],
    ['a joining Hindi word after a danda inside the marks', `न्यायालय ने कहा “${HI_RIGHT}।” और “${HI_RIGHT}” ${M}।`, PASSAGE_HI],
    ['a two-word term in single marks inside a straight quotation', `The Court held "The 'appointed day' was fixed by the State" ${M}.`,
      'The appointed day was fixed by the State.'],
    ['a two-word term in curly single marks inside a curly quotation', `The Court held “The ‘appointed day’ was fixed by the State” ${M}.`,
      'The appointed day was fixed by the State.'],
    ['a two-word term in single marks alone in the cited sentence', `The Act fixes the 'appointed day' for the order ${M}.`,
      'The Act fixes the appointed day for the order.'],
  ];
  it.each(right)('%s', (_name, text, passage) => {
    expect(one(text, passage).quotation).toBe('exact');
  });
  it('a one-word quotation holding a citation marker stays a scare quote, not a checked quotation', () => {
    expect(one(`The Court called the notice “quashed ${M}” in the order.`, PASSAGE))
      .toMatchObject({ quotation: 'not_applicable', doubt: false });
  });
});

describe('a wrong quotation never passes in silence beside the same marks', () => {
  const wrong: readonly (readonly [string, string, string, 'differs' | 'doubt'])[] = [
    ['straight apostrophe after Pvt. Ltd.', `Zed Pvt. Ltd.'s appeal failed, since "${WRONG}" ${M}.`, PASSAGE, 'differs'],
    ['straight apostrophe after Co. with curly marks', `Zed & Co.'s notice was bad. The Court held “${WRONG}” ${M}.`, PASSAGE, 'differs'],
    ['straight apostrophe after a bracket, respondent', `The Board (respondent no. 2)'s order is bad because "${WRONG}" ${M}.`, PASSAGE, 'differs'],
    ['curly apostrophe after a bracket with curly marks', `In para (4)’s words, “${WRONG}” ${M}.`, PASSAGE, 'differs'],
    ['straight apostrophe before a decade', `Since the '90s the rule is that "${WRONG}" ${M}.`, PASSAGE, 'differs'],
    ['short form etc. after a wrong quotation of its own', `The landlord wrote "${WRONG2}" in the notice, the reminder etc. The Court held "${RIGHT}" ${M}.`,
      `Notice is never required. ${RIGHT}.`, 'doubt'],
    ['short form etc. before a wrong cited quotation', `The landlord wrote "${RIGHT2}" in the notice, the reminder etc. The Court held "${WRONG}" ${M}.`,
      PASSAGE, 'differs'],
    // R5: no special short-form doubt; the wrong quotation matches no readable passage and blocks.
    ['short form Sub. after a wrong quotation of its own', `The landlord wrote "${WRONG2}" in the notice to the Sub. The Court held "${RIGHT}" ${M}.`,
      `Notice is never required. ${RIGHT}.`, 'differs'],
    ['a closing curly mark alone, wrong words', `Notice is always required and costs never follow.” ${M}.`,
      `Notice is never required. Costs follow the event.`, 'doubt'],
    ['a closing straight mark alone, wrong words', `Notice is always required and costs never follow." ${M}.`,
      `Notice is never required. Costs follow the event.`, 'doubt'],
    ['a comma inside the closing mark, wrong words', `"${WRONG}," the Court said ${M}.`, PASSAGE, 'differs'],
    ['a comma inside the closing curly mark, wrong words', `“${WRONG},” the Court said ${M}.`, PASSAGE, 'differs'],
    ['a full stop inside the closing mark, wrong words', `"${WRONG}." the Court said ${M}.`, PASSAGE, 'differs'],
    ['a citation marker inside the closing mark, wrong words', `The Court held “${WRONG} ${M}.” The next sentence.`, PASSAGE, 'differs'],
    ['a danda inside the closing mark, wrong words', `न्यायालय ने कहा “${HI_WRONG}।” ${M}।`, PASSAGE_HI, 'differs'],
    ['a danda inside the closing straight mark, wrong words', `न्यायालय ने कहा "${HI_WRONG}।" ${M}।`, PASSAGE_HI, 'differs'],
    ['a Hindi uncited wrong quotation ending in a danda, curly marks', `न्यायालय ने कहा “${HI_WRONG}।” आदेश में “${HI_RIGHT}” ${M}।`,
      PASSAGE_HI, 'doubt'],
    ['a Hindi uncited wrong quotation ending in a danda, straight marks', `न्यायालय ने कहा "${HI_WRONG}।" आदेश में "${HI_RIGHT}" ${M}।`,
      PASSAGE_HI, 'doubt'],
    ['a two-word term in single marks, one word wrong', `The Court held "The 'appointed day' was fixed by the State" ${M}.`,
      'The appointed year was fixed by the State.', 'differs'],
    ['a curly two-word term in single marks, one word wrong', `The Court held “The ‘appointed day’ was fixed by the State” ${M}.`,
      'The appointed year was fixed by the State.', 'differs'],
    ['a right term in single marks with the rest of the quotation wrong', `The Court held "The 'appointed day' was fixed by the Board" ${M}.`,
      'The appointed day was fixed by the State.', 'differs'],
    ['plural possessive apostrophe before a wrong curly quotation', `The advocates’ fees were paid and the Court held “${WRONG}” ${M}.`,
      PASSAGE, 'differs'],
    ['curly decade apostrophe before a wrong quotation', `Since the ‘90s the rule is that “${WRONG}” ${M}.`, PASSAGE, 'differs'],
  ];
  it.each(wrong)('%s', (_name, text, passage, kind) => {
    const verdict = one(text, passage ?? PASSAGE);
    if (kind === 'doubt') expect(verdict).toMatchObject({ quotation: 'not_checked', doubt: true });
    else expect(verdict).toMatchObject({ quotation: 'differs', doubt: false });
  });
});

describe('a 60-page draft is checked in a time that grows with its length', () => {
  const pageParagraph = (page: number, line: number): string => {
    const opener = line % 2 === 0
      ? `Zed Pvt. Ltd.'s appeal was listed in para (${String(line + 2)}) of the order.`
      : `Since the '90s the same rule applies to the advocates’ fees, the reminder etc.`;
    return `${opener} The Court held “${RIGHT}” and "${RIGHT2}" ${M}. ` +
      `The landlord wrote "${RIGHT2}" in the notice and the Court held "${RIGHT}," as the Board (respondent no. ${String(line + 1)})'s order shows ${M}. ` +
      'The order was passed on the material placed before the authority and the reasons were recorded in the file of the case.';
  };
  const draft = Array.from({ length: 60 }, (_, page) =>
    Array.from({ length: 8 }, (_, line) => pageParagraph(page, line)).join('\n')).join('\n\n');

  it('reads every paragraph and every citation of the draft once, without a slow path', () => {
    const words = draft.split(/\s+/).filter((word) => word.length > 0).length;
    expect(words).toBeGreaterThanOrEqual(60 * 300);
    const started = performance.now();
    const markers: Occurrence[] = [];
    let checked = 0;
    for (const paragraph of draft.split('\n')) {
      if (paragraph.trim() === '') continue;
      const index = indexDraftQuotations(paragraph);
      const here = markersOf(paragraph);
      for (const marker of here) {
        const sourceIds = [...new Set(here.map((other) => `${other.authorityId}#${other.passageId}`))];
        const verdict = evaluateQuotations(quotationCandidates(index, marker.start), sourceIds.map(() => PASSAGE),
          otherSourceBeside(index, here, marker), compareQuotation, looseQuotations(index, here, marker), sourceIds);
        expect(verdict.quotation).toBe('exact');
        checked += 1;
      }
      markers.push(...here);
    }
    const elapsed = performance.now() - started;
    expect(checked).toBeGreaterThanOrEqual(60);
    expect(markers.length).toBeGreaterThanOrEqual(60);
    expect(elapsed).toBeLessThan(2500);
  });
});
