// F152A: a sum is read the way an advocate writes one. Every shape below is a sum and is compared by value, whether the
// money word stands before or after the figure, whether the sum is written in words, and whether it is one figure or
// two added by the advocate's own way of writing ('1 lakh 25 thousand'). A plain number that is no money at all — a
// section, a survey number, a case number, a year, a phone number, an area, a distance, a page — is never a sum, so a
// right paragraph is never lost to one. Invented names and sums only.
//
// F152D changed two expectations in this file, and nothing else. A figure written '1,20,000/-' and a figure written
// '1 lakh 25 thousand', both with no money word at all, are now class B (doubtful) rather than class A (words around a
// figure): they no longer drop a paragraph and are asked about beside it instead. Every class A row here is unchanged.
import { describe, expect, it } from 'vitest';
import { enforceGrounding } from './grounding';
import type { GroundingResult, ModelSectionId } from './matter';

const AT = '2026-12-13T10:00:00.000Z';
let n = 0;
const ctx = (facts: ReadonlyMap<string, string>) => ({
  sectionId: 'facts' as ModelSectionId,
  requiresFacts: true,
  facts,
  knownTokens: new Set<string>(),
  existingIds: new Set<string>(),
  now: AT,
  newId: () => `id-${++n}`,
});

const run = (text: string, fact: string): GroundingResult =>
  enforceGrounding({ paragraphs: [{ id: 'p1', text, factIds: ['f1'] }], questions: [] },
    ctx(new Map([['f1', fact]])));

const reasons = (result: GroundingResult): string[] => result.dropped.map((entry) => entry.reason);
// The one question a kept paragraph carries when its doubtful figure is in no text it stands on. Its origin is
// 'grounding', as the question beside a left-out paragraph is, so its words are what tell the two apart.
const checks = (result: GroundingResult): string[] =>
  result.questions.filter((entry) => entry.text.startsWith('This paragraph says')).map((entry) => entry.text);

describe('an amount is read with the money word before it, after it, or not at all', () => {
  const KEEPS: readonly (readonly [string, string])[] = [
    // The trailing '/' that says a sum is a sum: a doubtful figure now, but held by the fact, so no question either.
    ['The fee was 1,20,000/- as agreed.', 'The fee was Rs 1,20,000 as agreed.'],
    ['The fee was 1,20,000/- as agreed.', 'The advocate received ₹1,20,000.'],
    // The money word after the figure, in English and in Hindi.
    ['The fee was 50,000 rupees as agreed.', 'The fee was ₹50,000 as agreed.'],
    ['The advocate received rupees 50,000 in all.', 'The advocate received ₹५०,००० in all.'],
    ['शुल्क ५०,००० रुपये था।', 'शुल्क ₹50,000 था।'],
    ['रुपये ५०,००० दिए गए।', 'रुपये 50,000 दिए गए।'],
    // Two figures the advocate added himself are one sum.
    ['The fee was 1 lakh 25 thousand in all.', 'The fee was Rs 1,25,000 in all.'],
    ['The fee was 1 lakh 25 thousand in all.', 'The fee was ₹1,25,000 in all.'],
    ['शुल्क १ लाख २५ हजार रुपये था।', 'शुल्क ₹1,25,000 था।'],
    ['The costs were 2 crore 50 lakh.', 'The costs were Rs 2,50,00,000.'],
  ];

  for (const [text, fact] of KEEPS) {
    it(`keeps "${text}" over "${fact}"`, () => {
      const result = run(text, fact);
      expect(result.dropped, text).toEqual([]);
      // The value is in the fact, so the paragraph stands and nothing is asked about it.
      expect(checks(result), text).toEqual([]);
    });
  }

  const DROPS: readonly (readonly [string, string])[] = [
    ['The fee was 50,000 rupees as agreed.', 'The fee was ₹40,000 as agreed.'],
    ['The advocate received rupees 50,000 in all.', 'The advocate received ₹40,000 in all.'],
    ['शुल्क ५०,००० रुपये था।', 'शुल्क ₹40,000 था।'],
    ['रुपये ५०,००० दिए गए।', 'रुपये 40,000 दिए गए।'],
    ['शुल्क १ लाख २५ हजार रुपये था।', 'शुल्क ₹1,26,000 था।'],
  ];

  for (const [text, fact] of DROPS) {
    it(`asks about "${text}" over "${fact}"`, () => {
      expect(reasons(run(text, fact))).toEqual(['unsupported_amount']);
    });
  }

  // F152D: the two rows below were 'drops' rows until this piece. A '/-' and a lakh with no money word are doubtful
  // sums, and a doubtful sum never drops a paragraph: the paragraph stands and the doubt is one question beside it.
  const DOUBTFUL: readonly (readonly [string, string])[] = [
    ['The fee was 1,20,000/- as agreed.', 'The fee was Rs 1,10,000 as agreed.'],
    ['The fee was 1 lakh 25 thousand in all.', 'The fee was Rs 1,20,000 in all.'],
  ];

  for (const [text, fact] of DOUBTFUL) {
    it(`keeps "${text}" and asks about the figure in it, over "${fact}"`, () => {
      const result = run(text, fact);
      expect(result.dropped, text).toEqual([]);
      expect(result.paragraphs.map((p) => p.text), text).toEqual([text]);
      expect(checks(result), text).toHaveLength(1);
    });
  }

  it('reads no sum from a plain number that carries no money word', () => {
    const fact = 'The petitioner paid a fee of Rs 1,20,000.';
    for (const text of [
      'The land in survey number 123/4 measures 500 square metres.',
      'Case number 4567 of 2031 is listed on page 12.',
      'The distance between the two offices is 34 km.',
      'The petitioner telephoned the respondent on 3456789012.',
      'The order was passed in 2031 under section 12 of the Act.',
      'The petitioner is aged 47 years and holds 3 shares.',
    ]) {
      expect(run(text, fact).dropped, text).toEqual([]);
      expect(checks(run(text, fact)), text).toEqual([]);
    }
  });
});

describe('a sum written in words is read by value', () => {
  it('keeps a paragraph whose words and figures state one sum', () => {
    expect(run('The fee was rupees one lakh twenty thousand.', 'The fee was Rs 1,20,000.').dropped).toEqual([]);
    expect(run('The fee was ₹1,20,000.', 'The fee was rupees one lakh twenty thousand.').dropped).toEqual([]);
    expect(run('शुल्क एक लाख बीस हजार रुपये था।', 'शुल्क ₹1,20,000 था।').dropped).toEqual([]);
    expect(run('शुल्क ₹1,20,000 था।', 'शुल्क एक लाख बीस हजार रुपये था।').dropped).toEqual([]);
  });

  it('asks about a paragraph whose words state another sum', () => {
    // F152E: a sum written in words never drops a paragraph, so the two rows below are kept and the differing sum is
    // put to the advocate as one question beside them. They were 'drops' rows before this piece.
    const asked = run('The fee was rupees one lakh thirty thousand.', 'The fee was rupees one lakh twenty thousand.');
    expect(asked.dropped).toEqual([]);
    expect(checks(asked)).toEqual([
      'This paragraph says rupees one lakh thirty thousand. Your facts do not show this figure. Please check it.',
    ]);
    const hindi = run('शुल्क एक लाख तीस हजार रुपये था।', 'शुल्क रुपये एक लाख बीस हजार था।');
    expect(hindi.dropped).toEqual([]);
    expect(checks(hindi)).toEqual([
      'This paragraph says एक लाख तीस हजार रुपये. Your facts do not show this figure. Please check it.',
    ]);
  });

  it('does not excuse a paragraph on a phrase that names money and no sum', () => {
    // 'an amount in rupees' holds no figure to weigh, so it is no unreadable sum: the paragraph is judged.
    expect(reasons(run('The fee was Rs 9,00,000.', 'The fee was an amount in rupees.')))
      .toEqual(['unsupported_amount']);
    expect(reasons(run('The fee was Rs 9,00,000.', 'The fee was paid in rupees.')))
      .toEqual(['unsupported_amount']);
  });

  it('still excuses a paragraph on a money phrase that holds a sum no reader can weigh', () => {
    // 'सवा लाख' is a lakh and a quarter, a sum this reader does not hold: guessing at it would delete a right paragraph.
    const fact = new Map([['f1', 'The fee was रुपये सवा लाख.']]);
    const result = enforceGrounding({ paragraphs: [{ id: 'p1', text: 'The fee was Rs 9,00,000.', factIds: ['f1'] }],
      questions: [] }, ctx(fact));
    expect(result.dropped).toEqual([]);
  });
});

describe('a paragraph that is nothing but a figure', () => {
  it('is judged like any other when a text it may stand on holds a sum', () => {
    expect(reasons(run('Rs. 4,00,000', 'The fee was Rs 1,20,000.'))).toEqual(['unsupported_amount']);
    expect(reasons(run('Rs. 4,00,000/-', 'The fee was Rs 1,20,000.'))).toEqual(['unsupported_amount']);
  });

  it('is kept when the facts hold no sum at all for it to answer to', () => {
    // An existing app test holds that a paragraph of numbers is not an empty paragraph; with no sum in the facts there
    // is nothing to judge the fragment against and no words to ask the advocate about.
    expect(run('Rs. 4,00,000', 'The order was passed on 12 March 2031.').dropped).toEqual([]);
  });

  it('keeps a court fee line that says what the figure is for, as any other paragraph', () => {
    expect(run('Court fee of Rs 3,500 was affixed.', 'Court fee of Rs 3,500 was affixed.').dropped).toEqual([]);
    expect(reasons(run('Court fee of Rs 9,500 was affixed.', 'Court fee of Rs 3,500 was affixed.')))
      .toEqual(['unsupported_amount']);
  });
});

describe('the short forms a page may carry', () => {
  it('reads a sum with K or cr', () => {
    expect(run('The fee was ₹200K.', 'The fee was Rs 2,00,000.').dropped).toEqual([]);
    expect(reasons(run('The fee was ₹300K.', 'The fee was Rs 2,00,000.'))).toEqual(['unsupported_amount']);
    expect(run('The costs were Rs. 2.5 cr.', 'The costs were ₹2,50,00,000.').dropped).toEqual([]);
    expect(reasons(run('The costs were Rs. 2.5 cr.', 'The costs were ₹2,50,000.'))).toEqual(['unsupported_amount']);
  });

  it('reads a sum written with a minus as the sum of that size, since a minus says direction and not size', () => {
    expect(run('The office refunded ₹-5,000 to the petitioner.', 'The office refunded ₹5,000 to the petitioner.')
      .dropped).toEqual([]);
    expect(reasons(run('The office refunded ₹-5,000 to the petitioner.', 'The office refunded ₹5,500 to the petitioner.')))
      .toEqual(['unsupported_amount']);
  });

  it('leaves a bare K in prose alone', () => {
    expect(run('The report is marked K2 and the annexure K3.', 'The fee was Rs 1,20,000.').dropped).toEqual([]);
  });
});

describe('the reading stays fast on a long text', () => {
  it('reads sixty thousand characters of prose with sums in well under a second', () => {
    const sentence = 'The petitioner paid Rs 1,20,000 to the respondent on 4 April 2031 in survey number 123/4, '
      + 'and the office wrote 50,000 rupees and 1 lakh 25 thousand beside it. ';
    const text = sentence.repeat(Math.ceil(60000 / sentence.length)).slice(0, 60000);
    const fact = 'The petitioner paid a fee of Rs 1,20,000.';
    const at = performance.now();
    const result = enforceGrounding({ paragraphs: [{ id: 'p1', text, factIds: ['f1'] }], questions: [] },
      ctx(new Map([['f1', fact]])));
    const took = performance.now() - at;
    // Every sum in the long paragraph but the held one is asked about, and the check still answers at once.
    expect(result.dropped).toHaveLength(1);
    expect(took).toBeLessThan(1000);
    console.log(`[F152A] 60,000 characters read in ${took.toFixed(1)} ms`);
  });
});
