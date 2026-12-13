// Fix pass: an amount or a one-digit ISO date in a drafted paragraph. Both directions of the amount check: a sum the
// cited facts do not carry is dropped and asked about, and a sum they do carry in another spelling is kept. Places the
// reader must leave alone are named one by one, so a paragraph is never lost to a figure that is not an amount.
import { describe, expect, it } from 'vitest';
import { enforceGrounding } from './grounding';
import { translate } from './i18n';
import type { GroundingResult, ModelSectionId, SectionOutput } from './matter';

const AT = '2026-12-13T10:00:00.000Z';
let n = 0;
const ctx = (facts: ReadonlyMap<string, string>, knownTokens: readonly string[] = []) => ({
  sectionId: 'facts' as ModelSectionId,
  requiresFacts: true,
  facts,
  knownTokens: new Set<string>(knownTokens),
  existingIds: new Set<string>(),
  now: AT,
  newId: () => `id-${++n}`,
});

// One paragraph over the facts it cites, by id.
const run = (text: string, facts: ReadonlyMap<string, string>, knownTokens: readonly string[] = []): GroundingResult =>
  enforceGrounding({ paragraphs: [{ id: 'p1', text, factIds: [...facts.keys()] }], questions: [] },
    ctx(facts, knownTokens));

const one = (fact: string): ReadonlyMap<string, string> => new Map([['f1', fact]]);

const reasons = (result: GroundingResult): string[] => result.dropped.map((entry) => entry.reason);

describe('grounding: an amount the cited facts do not carry is dropped', () => {
  const DROPS: readonly (readonly [string, string])[] = [
    // The break-pass case: a zero moved.
    ['The petitioner paid Rs 12,00,000 as the fee.', 'The petitioner paid Rs 1,20,000 as the fee.'],
    // The same sum in another spelling is the same sum, so this pair disagrees in value, not in writing.
    ['The petitioner paid Rs. 12,00,000/- as the fee.', 'The petitioner paid INR 1,20,000 as the fee.'],
    ['The fee was ₹12,00,000.', 'The fee was Rs 1,20,000.'],
    ['The fee was ₹ 12,00,000.00.', 'The fee was 1.2 lakh.'],
    ['A sum of INR 1200000 was paid.', 'A sum of INR 120000 was paid.'],
    ['Their fee was rs 12,00,000.', 'Their fee was Rs 1,20,000.'],
    ['Their fee was Rs\t12,00,000.', 'Their fee was Rs 1,20,000.'],
    // Devanagari digits are the same figure.
    ['शुल्क ₹१२,००,००० था।', 'शुल्क ₹१,२०,००० था।'],
    ['उसने २ करोड़ रुपये दिए।', 'उसने १ करोड़ रुपये दिए।'],
    // The right date, the wrong sum: the date check passes and the amount check is the one that speaks.
    ['The respondent deposited Rs 75,000 on 4 April 2031.', 'The respondent deposited Rs 45,000 on 4 April 2031.'],
    // One of two sums is invented.
    ['The petitioner paid Rs 1,20,000 and the respondent paid Rs 80,000.',
      'The petitioner paid Rs 1,20,000 and the respondent paid Rs 60,000.'],
    // Paise are compared too.
    ['The office refunded ₹4,00,000.50.', 'The office refunded ₹4,00,000.00.'],
  ];

  for (const [text, fact] of DROPS) {
    it(`drops "${text}" over "${fact}"`, () => {
      const result = run(text, one(fact));
      expect(result.dropped).toEqual([{ paragraphId: 'p1', reason: 'unsupported_amount' }]);
      expect(result.paragraphs).toEqual([]);
      // The advocate is asked, in the app's own words for this reason, and the paragraph is quoted back.
      expect(result.questions.filter((q) => q.origin === 'grounding')).toHaveLength(1);
      const asked = result.questions[0]?.text ?? '';
      expect(asked).toContain('an amount that its facts do not carry');
      expect(asked).not.toContain('a date that its facts do not carry');
    });
  }

  it('asks about a sum the model worked out by adding two facts', () => {
    const facts = new Map([['f1', 'The fee was Rs 1,00,000.'], ['f2', 'The costs were Rs 20,000.']]);
    const result = run('The petitioner paid Rs 1,20,000 in all.', facts);
    expect(reasons(result)).toEqual(['unsupported_amount']);
  });

  it('keeps the paragraph it can vouch for and drops only the invented one', () => {
    const facts = new Map([['f1', 'The fee was Rs 1,20,000.']]);
    const out: SectionOutput = {
      paragraphs: [
        { id: 'p1', text: 'The fee was Rs 1,20,000.', factIds: ['f1'] },
        { id: 'p2', text: 'The petitioner also paid Rs 9,00,000 as costs.', factIds: ['f1'] },
      ],
      questions: [],
    };
    const result = enforceGrounding(out, ctx(facts));
    expect(result.paragraphs.map((p) => p.text)).toEqual(['The fee was Rs 1,20,000.']);
    expect(result.dropped).toEqual([{ paragraphId: 'p2', reason: 'unsupported_amount' }]);
  });
});

// F152D: the rows of this block were 'drops' rows until this piece, and every one of them is unchanged in value: a
// lakh or a crore with no money word is a doubtful sum now, so the paragraph is kept and one question beside it names
// the figure. No money word was added or removed in the rows themselves.
describe('grounding: a doubtful figure is kept and asked about', () => {
  const DOUBTFUL: readonly (readonly [string, string, string])[] = [
    // The same figure written as a lakh on both sides is still a differing value.
    ['A sum of 12 lakh was paid.', 'A sum of 1.2 lakh was paid.', '12 lakh'],
    ['A sum of 2 crore was paid.', 'A sum of 1 crore was paid.', '2 crore'],
    ['The cost was 2.5 crore.', 'The cost was Rs 1,50,00,000.', '2.5 crore'],
    // A tenth of a lakh is a lakh, and a tenth of a lakh differs from a fifth.
    ['The payment was 1.25 lakh.', 'The payment was 1.2 lakh.', '1.25 lakh'],
  ];

  for (const [text, fact, figure] of DOUBTFUL) {
    it(`keeps "${text}" and asks about "${figure}", over "${fact}"`, () => {
      const result = run(text, one(fact));
      expect(result.dropped).toEqual([]);
      expect(result.paragraphs.map((p) => p.text)).toEqual([text]);
      // The question of a KEPT paragraph and the question of a left-out one share the origin 'grounding' (F152E), so
      // the words of the question say which it is.
      const asked = result.questions.filter((q) => q.text.startsWith('This paragraph says'));
      expect(asked).toHaveLength(1);
      expect(asked[0]?.text).toBe(
        `This paragraph says ${figure}. Your facts do not show this figure. Please check it.`,
      );
      // The paragraph's own words are not taken away: no question of the drop kind stands for it.
      expect(result.questions.filter((q) => q.text.startsWith('A drafted paragraph was left out'))).toEqual([]);
    });
  }
});

describe('grounding: an amount the cited facts do carry is kept, however it is written', () => {
  const KEEPS: readonly (readonly [string, string])[] = [
    ['The petitioner paid Rs 1,20,000 as the fee.', 'The petitioner paid ₹1,20,000.00 as the fee.'],
    ['The petitioner paid Rs. 1,20,000/- as the fee.', 'The petitioner paid INR 120000 as the fee.'],
    ['The petitioner paid 1.2 lakh as the fee.', 'The petitioner paid Rs 1,20,000 as the fee.'],
    ['The petitioner paid Rs 1,20,000 as the fee.', 'The petitioner paid 1.2 lakh as the fee.'],
    ['The petitioner paid Rs 12,00,000 as the fee.', 'The petitioner paid 12 lakh as the fee.'],
    ['शुल्क ₹1,20,000 था।', 'शुल्क ₹१,२०,००० था।'],
    ['The fee was Rs 1,20,000.', 'The fee was Rs. 1,20,000.'],
    ['The balance of Rs 1,42,500 remains unpaid.', 'The balance of 1.425 lakh remains unpaid.'],
    ['The fee was Rs 5 thousand.', 'The fee was Rs 5,000.'],
    ['The amount was 1.20 crore.', 'The amount was Rs 1,20,00,000.'],
  ];

  for (const [text, fact] of KEEPS) {
    it(`keeps "${text}" over "${fact}"`, () => {
      expect(run(text, one(fact)).dropped).toEqual([]);
    });
  }

  it('keeps a sum stated in words, which this reader cannot weigh', () => {
    expect(run('The fee was rupees one lakh twenty thousand.', one('The fee was Rs 1,20,000.')).dropped).toEqual([]);
  });

  it('keeps a paragraph when a fact it cites states its sum in words', () => {
    // The facts may hold the sum in figures the reader cannot match; guessing would delete a right paragraph.
    expect(run('The fee was Rs 12,00,000.', one('The fee was rupees twelve lakh.')).dropped).toEqual([]);
  });

  it('keeps a plain number, a paragraph number, a rule number, a year, a date, a percentage, a phone-like number, an annexure number and a placeholder', () => {
    const plain = one('The order was passed on 12 March 2031 in paragraph 7 of the affidavit.');
    for (const text of [
      'Paragraphs 1 to 5 are true.',
      'This is stated in paragraph 7 of the affidavit.',
      'Rule 3.2.11 may apply.',
      'The order was passed in 2031.',
      'The order was passed on 12 March 2031.',
      'Interest at 12% per annum is claimed.',
      'The order bears number 3456789012.',
      'Annexure 5 supports this ground.',
    ]) {
      expect(run(text, plain).dropped, text).toEqual([]);
    }
  });

  it('keeps a paragraph whose only figure is a fragment of a figure', () => {
    // An existing app test holds that a paragraph of numbers says something; it carries no words to ask about.
    expect(run('Rs. 4,00,000', one('The order was passed on 12 March 2031.')).dropped).toEqual([]);
  });

  it('reads the digits of a citation marker as no sum of the advocate\'s', () => {
    expect(run('A sum of Rs 1,20,000 was paid {{cite:a1#p2}}.', one('Rs 1,20,000 was paid.'))).toEqual(
      expect.objectContaining({ dropped: [] }),
    );
  });

  it('reads the digits of a placeholder as no sum of the advocate\'s', () => {
    // [[PARTY_1]] carries a 1, and no rupee mark: the sum is the one the fact holds.
    const tokens = ['[[PARTY_1]]'];
    expect(run('[[PARTY_1]] paid Rs 1,20,000.', one('[[PARTY_1]] paid ₹1,20,000.'), tokens).dropped).toEqual([]);
    expect(run('[[PARTY_1]] paid Rs 9,00,000.', one('[[PARTY_1]] paid ₹1,20,000.'), tokens).dropped)
      .toEqual([{ paragraphId: 'p1', reason: 'unsupported_amount' }]);
  });

  it('adds no new contradiction kind to carry the finding', () => {
    // The panel is told nothing about an invented figure: the finding is a drop and a question, as for a date.
    expect(run('The fee was Rs 9,00,000.', one('The fee was Rs 1,20,000.')).dropped)
      .toEqual([{ paragraphId: 'p1', reason: 'unsupported_amount' }]);
  });

  it('asks in the sentence the catalogue holds in both languages', () => {
    // The words of the reason are one sentence, kept in the catalogue so the Hindi sits beside the English and the two
    // cannot drift from the sentence grounding.ts asks with.
    const asked = run('The fee was Rs 9,00,000.', one('The fee was Rs 1,20,000.')).questions[0]?.text ?? '';
    const english = translate('en', 'sections.grounding_reason.unsupported_amount');
    const hindi = translate('hi', 'sections.grounding_reason.unsupported_amount');
    expect(asked).toContain(english);
    expect(asked).not.toContain(translate('en', 'sections.grounding_reason.unsupported_date'));
    expect(hindi).not.toBe(english);
    expect(hindi).toMatch(/[\u0900-\u097F]/);
  });
});

describe('grounding: a one-digit ISO date', () => {
  it('drops 2031-3-5 where the fact says 12 March 2031, because the day and month differ', () => {
    const result = run('The order was passed on 2031-3-5.', one('The order was passed on 12 March 2031.'));
    expect(result.dropped).toEqual([{ paragraphId: 'p1', reason: 'unsupported_date' }]);
  });

  it('keeps 2031-3-5 where the fact says 5 March 2031', () => {
    expect(run('The order was passed on 2031-3-5.', one('The order was passed on 5 March 2031.')).dropped).toEqual([]);
  });

  it('keeps the padded form, 2031-03-05, over 5 March 2031', () => {
    expect(run('The order was passed on 2031-03-05.', one('The order was passed on 5 March 2031.')).dropped).toEqual([]);
  });

  it('reads a month no calendar holds as an unsupported date, not as prose', () => {
    expect(run('The order was passed on 2031-13-05.', one('The order was passed on 5 March 2031.')).dropped)
      .toEqual([{ paragraphId: 'p1', reason: 'unsupported_date' }]);
  });
});
