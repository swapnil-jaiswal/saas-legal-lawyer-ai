// A full stop, question mark, danda or colon inside a quotation does not end the sentence around it when the
// sentence goes on: every quotation of the sentence is compared, so a wrong quotation can never hide behind a
// full stop inside another quotation. Real modules only: the quotation index, the candidates, the comparison.
import { describe, expect, it } from 'vitest';
import { indexDraftQuotations, quotationCandidates, evaluateQuotations } from './checks';
import { compareQuotation } from './citations';

const RIGHT1 = 'A dismissal without notice is void';
const RIGHT2 = 'The order was passed without a hearing';
const WRONG1 = 'Notice is always required';
const WRONG2 = 'Costs never follow the event';
const HI_RIGHT = 'यह आदेश बिना सुनवाई के पारित किया गया है';
const HI_WRONG = 'यह आदेश सुनवाई के बाद पारित किया गया है';
const NESTED = "The rule is 'A dismissal without notice is void' here.";
const PASSAGE = `Notice is never required. ${RIGHT1}. ${RIGHT2}. Costs follow the event. ${NESTED}`;
const MARKER = '{{cite:a1#p1}}';

const verdictOf = (text: string) => {
  const index = indexDraftQuotations(text);
  const at = text.indexOf(MARKER);
  const candidates = quotationCandidates(index, at);
  // R5: the source id is passed with its passage, as runChecks.ts passes them.
  const verdict = evaluateQuotations(candidates, PASSAGE, false, compareQuotation, [], ['a1#p1']);
  return { verdict, candidates };
};

interface Case { name: string; text: string; quotation: string; count?: number }

const CASES: readonly Case[] = [
  { name: 'brief: wrong first of two, marker at the end', quotation: 'differs', count: 2,
    text: `The judgment says “${WRONG1}” and “${RIGHT1}” ${MARKER}.` },
  { name: 'wrong first of two, straight double marks', quotation: 'differs', count: 2,
    text: `The judgment says "${WRONG1}" and "${RIGHT1}" ${MARKER}.` },
  { name: 'wrong first of two, straight single marks', quotation: 'differs', count: 2,
    text: `The judgment says '${WRONG1}' and '${RIGHT1}' ${MARKER}.` },
  { name: 'wrong first of two, curly single marks', quotation: 'differs', count: 2,
    text: `The judgment says ‘${WRONG1}’ and ‘${RIGHT1}’ ${MARKER}.` },
  { name: 'wrong second of two', quotation: 'differs', count: 2,
    text: `The judgment says “${RIGHT1}” and “${WRONG1}” ${MARKER}.` },
  { name: 'two right quotations are exact', quotation: 'exact', count: 2,
    text: `The judgment says “${RIGHT1}” and “${RIGHT2}” ${MARKER}.` },
  { name: 'three quotations, wrong in the middle', quotation: 'differs', count: 3,
    text: `The court said “${RIGHT1}”, “${WRONG1}” and “${RIGHT2}” ${MARKER}.` },
  { name: 'three quotations, wrong last', quotation: 'differs', count: 3,
    text: `The court said “${RIGHT1}” and “${RIGHT2}” and “${WRONG2}” ${MARKER}.` },
  { name: 'three quotations, all right', quotation: 'exact', count: 3,
    text: `The court said “${RIGHT1}” and “${RIGHT2}” and “${RIGHT1}” ${MARKER}.` },
  { name: 'citation before the sentence', quotation: 'differs', count: 2,
    text: `${MARKER} The judgment says “${WRONG1}” and “${RIGHT1}”.` },
  { name: 'citation between the two quotations', quotation: 'differs', count: 2,
    text: `The judgment says “${WRONG1}” ${MARKER} and “${RIGHT1}”.` },
  { name: 'citation after the full stop', quotation: 'differs', count: 2,
    text: `The judgment says “${WRONG1}” and “${RIGHT1}”. ${MARKER}` },
  { name: 'two citations of the same source in one sentence', quotation: 'differs', count: 2,
    text: `The judgment says “${WRONG1}” ${MARKER} and “${RIGHT1}” ${MARKER}.` },
  { name: 'Hindi marks with aur and danda', quotation: 'differs', count: 2,
    text: `न्यायालय ने कहा “${HI_WRONG}” और “${HI_RIGHT}” ${MARKER}।` },
  { name: 'danda inside the first quotation, tatha follows', quotation: 'differs', count: 2,
    text: `न्यायालय ने कहा “${HI_WRONG}।” तथा “${HI_RIGHT}” ${MARKER}।` },
  { name: 'question mark inside the first quotation, and follows', quotation: 'differs', count: 2,
    text: `The court asked “Was notice required? It was not.” and “${RIGHT1}” ${MARKER}.` },
  { name: 'abbreviation Art. 14 inside the wrong quotation', quotation: 'differs', count: 2,
    text: `The court said “Article Art. 14 always requires a notice.” and “${RIGHT1}” ${MARKER}.` },
  { name: 'abbreviation v. inside the wrong quotation', quotation: 'differs', count: 2,
    text: `The court said “Rovan v. Selk required a notice.” and “${RIGHT2}” ${MARKER}.` },
  { name: 'ellipsis inside the wrong quotation', quotation: 'differs', count: 2,
    text: `The court said “Notice ... always required.” and “${RIGHT1}” ${MARKER}.` },
  { name: 'ellipsis quotation exact beside another exact one', quotation: 'exact', count: 2,
    text: `The court said “A dismissal ... without notice is void” and “${RIGHT2}” ${MARKER}.` },
  { name: 'quotation over two sentences, wrong second quotation after it', quotation: 'differs', count: 2,
    text: `The court said “Notice is never required. A dismissal without notice is void.” and “${WRONG1}” ${MARKER}.` },
  { name: 'comma after the closing mark', quotation: 'differs', count: 2,
    text: `The judgment says “${WRONG1}.”, and “${RIGHT1}” ${MARKER}.` },
  { name: 'or after a quotation stop', quotation: 'differs', count: 2,
    text: `The judgment says “${WRONG1}.” or “${RIGHT1}” ${MARKER}.` },
  { name: 'citation marker then and between the quotations', quotation: 'differs', count: 2,
    text: `The judgment says “${WRONG1}.” ${MARKER} and “${RIGHT1}”.` },
  { name: 'quotation inside a quotation', quotation: 'exact', count: 1,
    text: `The court said “${NESTED}” ${MARKER}.` },
  { name: 'line break inside the quotation', quotation: 'exact', count: 1,
    text: `The court said “Notice is never\nrequired.” ${MARKER}.` },
  { name: 'colon inside the wrong quotation', quotation: 'differs', count: 2,
    text: `The court said “The rule: notice is always required.” and “${RIGHT1}” ${MARKER}.` },
  { name: 'unclosed quotation mark never exact', quotation: 'differs', count: 1,
    text: `The court said “${RIGHT1} ${MARKER}` },
  { name: 'exact quotation beside an unclosed quotation mark never exact', quotation: 'differs', count: 2,
    text: `The court said “${RIGHT1}” and “Notice is never required. ${MARKER}` },
  { name: 'marker after a closed quotation stop, new sentence with capital letter after marker', quotation: 'exact', count: 1,
    text: `The court said “${RIGHT1}.” ${MARKER} A separate sentence says “${WRONG1}”.` },
  { name: 'a small letter continues the sentence after a quotation stop', quotation: 'differs', count: 2,
    text: `The judgment says “${WRONG1}.” which was also said in “${RIGHT1}” ${MARKER}.` },
];

describe('legal short forms do not end the sentence', () => {
  it.each([
    ['Ld. Counsel', 'It is not the case of Ld. Counsel that notice is required'],
    ["Hon'ble Court", "It is not the order of the Hon'ble Court that notice is required"],
    ['Ld. Sr. Adv.', 'It is not the view of the Ld. Sr. Adv. that notice is required'],
    ['Pvt. Ltd.', 'It is not the case that M/s Quill Pvt. Ltd. gave notice'],
    ['Shri Quill', 'It is not the case of Shri Quill that notice is required'],
  ])('keeps the sentence whole across %s', (_label, sentence) => {
    const text = `${sentence} ${MARKER}.`;
    const index = indexDraftQuotations(text);
    const span = index.sentenceFor(text.indexOf(MARKER));
    expect(text.slice(span.from, span.to)).toContain('not');
    expect(text.slice(span.from, span.to)).toContain(sentence);
  });
  it('still ends a sentence at an ordinary word, even a short one', () => {
    const text = `There was no reply at all. The claim stands ${MARKER}.`;
    const index = indexDraftQuotations(text);
    const span = index.sentenceFor(text.indexOf(MARKER));
    expect(text.slice(span.from, span.to).replace(/\s+/g, ' ').trim()).toBe(`The claim stands ${MARKER}.`);
  });
});

describe('a stop inside a quotation never ends a sentence that goes on', () => {
  for (const test of CASES) {
    it(test.name, () => {
      const { verdict, candidates } = verdictOf(test.text);
      expect(candidates.length, test.text).toBe(test.count);
      if (test.quotation === 'exact') expect(verdict.quotation, test.text).toBe('exact');
      else expect(verdict.quotation, test.text).not.toBe('exact');
    });
  }
});

// What stands between a quotation that ends with a stop and the next one: text pasted from Word or a PDF carries
// no-break spaces, and lawyers join quotations with semicolons, dashes and several Hindi words.
describe('a wrong first quotation is compared whatever joins the quotations', () => {
  const joins: readonly [string, string][] = [['a no-break space', '\u00a0and '], ['a narrow no-break space', '\u202fand '],
    ['a line break', '\nand '], ['a zero-width space', '\u200b and '], ['a semicolon', '; '], ['a dash', ' \u2013 '],
    ['a bracket', ' (and '], ['एवं', ' एवं '], ['अथवा', ' अथवा '], ['किन्तु', ' किन्तु ']];
  it.each(joins)('%s', (_name, join) => {
    const text = `The court said “${WRONG1}” and “${RIGHT1}.”${join}“${RIGHT1}.” ${MARKER}.`;
    const { verdict, candidates } = verdictOf(text);
    expect(candidates).toHaveLength(3);
    expect(verdict.quotation).not.toBe('exact');
  });
  it('a new sentence with a capital letter still ends the one before', () => {
    const text = `The court said “${WRONG1}.”\u00a0The order says “${RIGHT1}.” ${MARKER}`;
    expect(verdictOf(text).candidates).toHaveLength(1);
    expect(verdictOf(text).verdict.quotation).toBe('exact');
  });
});

describe('two judgments quoted one after the other', () => {
  const PASSAGE_B = `Held. ${WRONG2}. Nothing more.`;
  const SECOND = '{{cite:a2#p1}}';
  const verdictAt = (text: string, marker: string, passage: string) => {
    const index = indexDraftQuotations(text);
    return evaluateQuotations(quotationCandidates(index, text.indexOf(marker)), passage, false, compareQuotation,
      [], [`${marker.includes('a2') ? 'a2' : 'a1'}#p1`]).quotation;
  };
  it.each([
    `The court said “${RIGHT1}.” ${MARKER} The order says “${WRONG2}.” ${SECOND}`,
    `The court said “${RIGHT1}.” ${MARKER} The order says “${WRONG2}” ${SECOND}.`,
    `The court said “${RIGHT1}” ${MARKER}. The order says “${WRONG2}” ${SECOND}.`,
  ])('each is compared with its own passage: %s', (text) => {
    expect(verdictAt(text, MARKER, PASSAGE)).toBe('exact');
    expect(verdictAt(text, SECOND, PASSAGE_B)).toBe('exact');
  });
  it('a wrong one is still found, the first and the second', () => {
    const text = `The court said “${WRONG1}.” ${MARKER} The order says “${RIGHT2}.” ${SECOND}`;
    expect(verdictAt(text, MARKER, PASSAGE)).not.toBe('exact');
    expect(verdictAt(text, SECOND, PASSAGE_B)).not.toBe('exact');
  });
});

describe('a wrong quotation before a short form is compared', () => {
  it.each(['in Crl.A. No. 123', 'in Cri.A. No. 123', 'in Crl.M.C. No. 12', 'to the Addl. District Judge', 'w.e.f. 1 April', 'to the Secy. of the Board',
    'in C.A. No. 5', 'to the Sr. Superintendent', 'in W.P.(C) No. 7', 'in O.S. No. 8', 'etc. in the order'])('%s', (middle) => {
    const text = `The court said “${WRONG1}” ${middle} and “${RIGHT1}” ${MARKER}.`;
    expect(verdictOf(text).candidates).toHaveLength(2);
    expect(verdictOf(text).verdict.quotation).not.toBe('exact');
  });
});

describe('the sentence compared is the sentence shown', () => {
  it.each(['\u00a0', '\u202f'])('a marker behind a stop and the space %j belongs to the sentence after it', (space) => {
    const text = `The earlier order says “${RIGHT1}”.${space}${MARKER} The judgment says “${WRONG1}” and “${RIGHT1}”.`;
    expect(verdictOf(text).verdict.quotation).not.toBe('exact');
  });
});

describe('a sentence that opens with a quotation', () => {
  const SECOND = '{{cite:a2#p1}}';
  const at = (text: string, marker: string, passage: string) => {
    const index = indexDraftQuotations(text);
    return evaluateQuotations(quotationCandidates(index, text.indexOf(marker)), passage, false, compareQuotation,
      [], [`${marker.includes('a2') ? 'a2' : 'a1'}#p1`]).quotation;
  };
  it('is its own sentence when the quotation before has its own citation', () => {
    const text = `The trial court held “${RIGHT1}.” ${MARKER} “${WRONG2}”, the High Court said ${SECOND}.`;
    expect(at(text, MARKER, PASSAGE)).toBe('exact');
    expect(at(text, SECOND, `Held. ${WRONG2}.`)).toBe('exact');
    expect(at(text.replace(RIGHT1, WRONG1), MARKER, PASSAGE)).not.toBe('exact');
  });
  it('a wrong quotation with no citation of its own is still compared with the one that follows', () => {
    expect(verdictOf(`The court held “${WRONG1}.” “${RIGHT1}” ${MARKER}.`).verdict.quotation).not.toBe('exact');
  });
});
