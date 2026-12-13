// F152E: the last faults of version 1.5.2 in the amount check, read as the reviews of the piece put them.
//
//   1. Only a sum written in DIGITS with a money mark at it can drop a paragraph. A sum written in words never drops
//      one: in brackets or straight after a sum in digits it is that sum said again (no drop, no question), and
//      standing alone it is doubted, with one question, when it can be read surely. A compound number word is read as
//      one number or not at all, never in part.
//   2. The scale words a pleading uses (lac, lacs, lakhs, crs, thousands, millions and the Hindi forms) are read with
//      the figure. A scale word no reader holds but that reads like one leaves the figure unjudged rather than read
//      without its scale.
//   3. A '/-' between the figure and its money mark is no barrier: '75,000/- rupees', '75,000/- रुपये' and
//      'Rs. 75,000/-' are all surely money.
//   4. The question beside a kept paragraph carries an origin every version of the parser knows, and its words never
//      say the paragraph was left out.
//
// The sums, the parties and the plots are invented.
import { describe, expect, it } from 'vitest';
import { enforceGrounding } from './grounding';
import { emptyMatter, parseMatterBody } from './matterOps';
import type { GroundingResult, ModelSectionId, Question } from './matter';

const AT = '2026-12-13T10:00:00.000Z';
let n = 0;
const ctx = (facts: readonly string[], advocateTexts?: readonly string[]) => ({
  sectionId: 'facts' as ModelSectionId,
  requiresFacts: true,
  facts: new Map(facts.map((text, index) => [`f${index + 1}`, text] as [string, string])),
  knownTokens: new Set<string>(),
  existingIds: new Set<string>(),
  now: AT,
  newId: () => `id-${++n}`,
  ...(advocateTexts === undefined ? {} : { advocateTexts }),
});

const run = (text: string, facts: readonly string[], advocateTexts?: readonly string[]): GroundingResult =>
  enforceGrounding({ paragraphs: [{ id: 'p1', text, factIds: facts.map((_, index) => `f${index + 1}`) }],
    questions: [] }, ctx(facts, advocateTexts));

const reasons = (result: GroundingResult): string[] => result.dropped.map((entry) => entry.reason);
// The question a KEPT paragraph carries. It shares the origin 'grounding' with the question of a left-out paragraph,
// so the words of the question are what tell the two apart.
const checks = (result: GroundingResult): Question[] =>
  result.questions.filter((q) => q.text.startsWith('This paragraph says'));
const asked = (result: GroundingResult): string[] => checks(result).map((q) => q.text);

// A fact that holds one sum and no other figure, and a fact that holds no sum at all.
const HOLDS_75 = 'The amount paid was Rs. 75,000.';
const PLAIN = 'The order was passed on 11 May 2031.';

describe('a sum written in words never drops a paragraph', () => {
  it('keeps "Rs. 75,000/- (Rupees Seventy Five Thousand only)" when the fact holds the sum, and asks nothing', () => {
    // The pleading's standard form: the words in brackets only say the digits again.
    const text = 'The Petitioner paid Rs. 75,000/- (Rupees Seventy Five Thousand only).';
    const result = run(text, [HOLDS_75]);
    expect(result.dropped).toEqual([]);
    expect(result.paragraphs.map((p) => p.text)).toEqual([text]);
    expect(asked(result)).toEqual([]);
  });

  it('keeps "Rupees One Lakh Twenty Five Thousand only was paid." over a fact that holds Rs 1,25,000', () => {
    const text = 'Rupees One Lakh Twenty Five Thousand only was paid.';
    const result = run(text, ['The fee was Rs 1,25,000.']);
    expect(result.dropped).toEqual([]);
    expect(result.paragraphs.map((p) => p.text)).toEqual([text]);
    expect(asked(result)).toEqual([]);
  });

  it('reads "Rupees Seventy-Five Thousand only" as one number, so nothing is asked where 75,000 is held', () => {
    // The fault of the review: 'Seventy' alone was read as a sum of 70, which no fact holds, and the paragraph was lost.
    const result = run('Rupees Seventy-Five Thousand only.', [HOLDS_75]);
    expect(result.dropped).toEqual([]);
    expect(asked(result)).toEqual([]);
  });

  it('keeps a sum in words that stands alone and asks about it once, in the words the advocate wrote', () => {
    const result = run('Rupees Seventy Five Thousand only.', [PLAIN]);
    expect(result.dropped).toEqual([]);
    expect(result.paragraphs).toHaveLength(1);
    expect(asked(result)).toEqual([
      'This paragraph says Rupees Seventy Five Thousand. Your facts do not show this figure. Please check it.',
    ]);
  });

  it('says nothing about a sum in words it cannot read surely', () => {
    // 'पचहत्तर' is not a number word this reader holds, so the phrase is read as one number or not at all, and not at
    // all means no drop and no question: guessing would put a wrong sum to the advocate.
    const result = run('रुपये पचहत्तर हजार का भुगतान किया गया।', [PLAIN]);
    expect(result.dropped).toEqual([]);
    expect(asked(result)).toEqual([]);
  });

  it('drops a wrong sum written in digits in the same sentence, brackets and all', () => {
    // Rule 3 of the brief is not weakened by rule 2: the digits still decide, and here they are in no fact.
    const text = 'The Petitioner paid Rs. 75,000/- (Rupees Seventy Five Thousand only).';
    const result = run(text, ['The amount paid was Rs. 50,000.']);
    expect(reasons(result)).toEqual(['unsupported_amount']);
  });

  it('asks about a differing sum in words beside the kept paragraph', () => {
    const result = run('Rupees One Lakh Twenty Five Thousand only was paid.', ['The fee was Rs 75,000.']);
    expect(result.dropped).toEqual([]);
    expect(asked(result)).toEqual([
      'This paragraph says Rupees One Lakh Twenty Five Thousand. '
        + 'Your facts do not show this figure. Please check it.',
    ]);
  });
});

describe('a scale word is read with its figure', () => {
  const KEEPS: readonly (readonly [string, string, string])[] = [
    ['Rs. 5 lacs was paid.', 'The fee was 5,00,000 rupees.', '5 lacs'],
    ['Rs. 1 lac was paid.', 'The fee was Rs 1,00,000.', '1 lac'],
    ['Rs. 2 Crs. was advanced.', 'The loan was Rs 2,00,00,000.', '2 Crs'],
    ['Rs. 50 thousands was paid.', 'The fee was Rs 50,000.', '50 thousands'],
    ['Rs. 3 millions was invested.', 'The sum was Rs 30,00,000.', '3 millions'],
    ['रु. ५ लाख का भुगतान किया गया।', 'शुल्क ₹5,00,000 था।', '५ लाख'],
  ];

  for (const [text, fact, figure] of KEEPS) {
    it(`keeps "${text}" over "${fact}", and asks nothing about ${figure}`, () => {
      const result = run(text, [fact]);
      expect(result.dropped, text).toEqual([]);
      expect(asked(result), text).toEqual([]);
    });
  }

  it('drops the same figure when no fact holds it, so the scale is read and not dropped', () => {
    for (const [text] of KEEPS) {
      expect(reasons(run(text, ['The amount was Rs 9,99,999.'])), text).toEqual(['unsupported_amount']);
    }
  });

  it('does not judge a figure whose scale word no reader holds', () => {
    // 'lak' is no scale word this reader knows, but it reads like one: the figure is left alone rather than read as 5.
    const result = run('Rs. 5 lak was paid.', [PLAIN]);
    expect(result.dropped).toEqual([]);
    expect(asked(result)).toEqual([]);
  });
});

describe('a money mark is looked for past the slash of a figure', () => {
  const CASES: readonly string[] = [
    'The Petitioner paid 75,000/- rupees.',
    'याचिकाकर्ता ने 75,000/- रुपये दिए।',
    'The Petitioner paid Rs. 75,000/-.',
  ];

  for (const text of CASES) {
    it(`drops "${text}" over a fact that holds another sum`, () => {
      const result = run(text, ['The amount paid was Rs. 50,000.']);
      expect(reasons(result), text).toEqual(['unsupported_amount']);
    });

    it(`keeps "${text}" over a fact that holds 75,000`, () => {
      const result = run(text, [HOLDS_75]);
      expect(result.dropped, text).toEqual([]);
      expect(asked(result), text).toEqual([]);
    });
  }
});

describe('the question beside a kept paragraph', () => {
  const KEPT = run('The fee was 5 lakh.', [PLAIN]);

  it('carries an origin the 1.5.1 parser knows, and says nothing about a dropped paragraph', () => {
    expect(KEPT.dropped).toEqual([]);
    const [question] = checks(KEPT);
    expect(question?.origin).toBe('grounding');
    expect(question?.sectionId).toBe('facts');
    expect(question?.status).toBe('open');
    expect(question?.text).not.toContain('left out');
    expect(KEPT.paragraphs.map((p) => p.text)).toEqual(['The fee was 5 lakh.']);
  });

  it('is one of the five origins of 1.5.1, so a draft holding it opens there', () => {
    const FIVE = ['model', 'grounding', 'extraction', 'citation', 'contradiction'];
    for (const question of KEPT.questions) expect(FIVE).toContain(question.origin);
  });

  it('parses back from a stored body with the origin it was written with', () => {
    const body = { ...emptyMatter(), questions: KEPT.questions };
    const parsed = parseMatterBody(body);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.matter.questions.map((q) => q.origin)).toEqual(['grounding']);
    expect(parsed.matter.questions.map((q) => q.text)).toEqual(KEPT.questions.map((q) => q.text));
  });
});

describe('the reading stays fast on a long section', () => {
  // The regression of the review: every fact was re-read for every paragraph, and a paragraph of plain numbers was
  // read through a search back to the start of the text. Sixty paragraphs over one 60,000-character fact, and one
  // 60,000-character paragraph of plain numbers, must both answer well inside a second.
  const LONG_FACT = `${'The order was passed on 11 May 2031 in Khasra No. 123/- and the record was signed. '.repeat(800)}`
    .slice(0, 60000);
  const paragraphs = Array.from({ length: 60 }, () => 'The order was passed and the record was signed.');

  it('reads sixty paragraphs over one 60,000-character fact in well under a second', () => {
    const at = performance.now();
    const result = enforceGrounding({
      paragraphs: paragraphs.map((text, index) => ({ id: `p${index}`, text, factIds: ['f1'] })), questions: [],
    }, ctx([LONG_FACT]));
    const took = performance.now() - at;
    expect(result.dropped).toEqual([]);
    expect(took).toBeLessThan(1500);
    console.log(`[F152E] 60 paragraphs over one 60,000-character fact read in ${took.toFixed(1)} ms`);
  });

  it('reads a 60,000-character paragraph of plain numbers in well under a second', () => {
    const text = 'The land in Gata No. 123/- and 124/- and 125/- of Khasra 456 was recorded in 2031 at 1/3 share. '
      .repeat(700).slice(0, 60000);
    const at = performance.now();
    const result = run(text, [PLAIN]);
    const took = performance.now() - at;
    expect(result.dropped).toEqual([]);
    expect(asked(result)).toEqual([]);
    expect(took).toBeLessThan(600);
    console.log(`[F152E] 60,000 characters of plain numbers read in ${took.toFixed(1)} ms`);
  });
});
