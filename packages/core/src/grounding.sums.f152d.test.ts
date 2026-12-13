// F152D: every figure in one of three classes, and the class alone decides.
//
// No list of words can tell for certain whether '5 lakh compensation', '1 lakh people' or 'Khasra 123/-' is money, so
// this reader stops trying. A figure with a money mark at it (₹, Rs, INR, रु, रुपये, rupees) is surely money and drops
// the paragraph when no text holds its value. A figure with no money mark — one closed with '/-', or a lakh, a crore,
// a 'cr' or a 'K' — is doubtful: it never drops a paragraph, and when no text holds it the paragraph is KEPT and one
// question beside it names the figure. Every other number is no sum at all.
//
// The sentences of this file are the sentences of the two reviews of the piece, one test each, read under that rule.
// The reviews are data: where a review said 'dropped' and the class is B, the expectation here is the kept paragraph
// with its question, which is what the rule asks for. Invented parties, plots and sums only.
import { describe, expect, it } from 'vitest';
import { translate } from './i18n';
import { enforceGrounding } from './grounding';
import { emptyMatter, answerQuestion } from './matterOps';
import type { GroundingResult, MatterBodyV1, ModelSectionId, Question } from './matter';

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

// One paragraph over the facts it cites, by id.
const run = (text: string, facts: readonly string[], advocateTexts?: readonly string[]): GroundingResult =>
  enforceGrounding({ paragraphs: [{ id: 'p1', text, factIds: facts.map((_, index) => `f${index + 1}`) }],
    questions: [] }, ctx(facts, advocateTexts));

const reasons = (result: GroundingResult): string[] => result.dropped.map((entry) => entry.reason);
// The one question a kept paragraph carries when a doubtful figure of it is in no text it stands on. Its origin is
// 'grounding', as the question beside a left-out paragraph is, so its words are what tell the two apart.
const checks = (result: GroundingResult): Question[] =>
  result.questions.filter((q) => q.text.startsWith('This paragraph says'));
const askedFigures = (result: GroundingResult): string[] => checks(result).map((q) => q.text);
// The question a paragraph that was left out carries.
const drops = (result: GroundingResult): Question[] =>
  result.questions.filter((q) => q.text.startsWith('A drafted paragraph was left out'));

// One sum and one date: what a paragraph that states no sum must survive.
const FEE = 'The fee of Rs 1,20,000 was paid on 4 April 2031.';
// No sum and no date in this one at all, so nothing in the paragraph below can be held by accident.
const PLAIN = 'The order was passed on 11 May 2031.';

describe('the review of point 2 of fix152c: a number that closes a land record, a survey or a house', () => {
  // H152-opus M1. Each of these was dropped as unsupported_amount; not one of them is a sum, and not one of them
  // needs a question: the label stands before the list of numbers.
  const LAND: readonly string[] = [
    'Khasra Nos. 122/-, 123/- and 124/- stand in the name of the petitioner.',
    'Survey Nos. 12/- and 13/- of Mauza Sonapur were mutated.',
    'The land is Survey No. 12/3/- of Mauza Sonapur.',
    'The land is Khasra No. 123/1/- of Mauza Ranipur.',
    'खसरा नं० १२३/- ग्राम रानीपुर में स्थित है।',
    'खसरा संख्या १२३/- व १२४/- ग्राम रानीपुर में हैं।',
    'मकान नम्बर ४५/- तथा ४६/- वार्ड ३ में हैं।',
    'The land bearing Khasra 123/- lies in Mauza Ranipur.',
  ];

  for (const text of LAND) {
    it(`keeps "${text}" and asks nothing`, () => {
      const result = run(text, [FEE]);
      expect(result.dropped, text).toEqual([]);
      expect(result.paragraphs.map((p) => p.text), text).toEqual([text]);
      expect(askedFigures(result), text).toEqual([]);
    });
  }

  it('asks about a "/-" figure in a list whose label stands nowhere before it', () => {
    // The label is the whole of the saving, so the same figure without a label is put to the advocate.
    const result = run('The fee was 1,20,000/- as agreed.', [PLAIN]);
    expect(result.dropped).toEqual([]);
    expect(askedFigures(result)).toEqual([
      'This paragraph says 1,20,000/-. Your facts do not show this figure. Please check it.',
    ]);
  });
});

describe('the review of point 2 of fix152c: a lakh that counts', () => {
  // H152-opus M2. Each of these was dropped; under this rule a lakh with no money word is doubtful, so the paragraph
  // is kept, and the question stands where the words after the figure name no thing it counts.
  const PEOPLE: readonly (readonly [string, string])[] = [
    ['The town has a population of about 2 lakh.', '2 lakh'],
    ['गांव की आबादी २ लाख है।', '2 लाख'],
    ['More than 1 lakh of the residents use the road.', '1 lakh'],
    ['The rally drew 1 lakh, and the road was closed.', '1 lakh'],
  ];

  for (const [text, figure] of PEOPLE) {
    it(`keeps "${text}" and puts its figure to the advocate`, () => {
      const result = run(text, [FEE]);
      expect(result.dropped, text).toEqual([]);
      expect(result.paragraphs.map((p) => p.text), text).toEqual([text]);
      expect(askedFigures(result), text).toEqual([
        `This paragraph says ${figure}. Your facts do not show this figure. Please check it.`,
      ]);
    });
  }

  it('asks nothing where the lakh counts people, members or a measure', () => {
    // The short list of the brief: a needless question is spared, and nothing about a drop changes.
    for (const text of [
      'The meeting was attended by 2 lakh people.',
      'The society has 1 lakh members on its rolls.',
      'The flat has 2 lakh square feet of construction.',
      'The canal irrigates 3 lakh hectares.',
      'एक लाख लोगों ने सभा में भाग लिया।',
    ]) {
      expect(askedFigures(run(text, [FEE])), text).toEqual([]);
    }
  });
});

describe('the review of point 2 of fix152c: a sum the reader can weigh', () => {
  // H152-opus M3a. The fact writes the sum as a lakh and the paragraph as rupees: the value is held, so the
  // paragraph stands and nothing is asked. These were dropped until this piece.
  const PAIRS: readonly (readonly [string, string])[] = [
    ['The petitioner claims Rs. 5,00,000 as compensation.', 'The petitioner claims 5 lakh compensation.'],
    ['याचिकाकर्ता ₹5,00,000 का मुआवज़ा मांगता है।', 'याचिकाकर्ता ५ लाख मुआवज़ा मांगता है।'],
    ['A loan of Rs. 2,00,00,000 was taken.', 'A 2 crore loan was taken from the bank.'],
  ];

  for (const [text, fact] of PAIRS) {
    it(`keeps "${text}" over "${fact}", and asks nothing`, () => {
      const result = run(text, [fact]);
      expect(result.dropped, `${text} over ${fact}`).toEqual([]);
      expect(askedFigures(result), `${text} over ${fact}`).toEqual([]);
    });
  }

  // H152-opus M3b. Each of these was let through in silence while the fact held Rs 1,20,000. Now the paragraph stands
  // and its figure is put to the advocate: no invented sum passes without a word to them.
  const WRONG: readonly (readonly [string, string])[] = [
    ['The petitioner claims 5 lakh compensation.', '5 lakh'],
    ['A 2 crore loan was taken from the bank.', '2 crore'],
    ['The court imposed a 1 lakh fine on the respondent.', '1 lakh'],
    ['The petitioner seeks 10 lakh damages.', '10 lakh'],
    ['The respondent took 5 lakh cash from the petitioner.', '5 lakh'],
    ['याचिकाकर्ता ५ लाख मुआवज़ा मांगता है।', '5 लाख'],
    ['एक लाख जुर्माना लगाया गया।', 'एक लाख'],
  ];

  for (const [text, figure] of WRONG) {
    it(`keeps "${text}" and asks about "${figure}"`, () => {
      const result = run(text, [FEE]);
      expect(result.dropped, text).toEqual([]);
      expect(askedFigures(result), text).toEqual([
        `This paragraph says ${figure}. Your facts do not show this figure. Please check it.`,
      ]);
    });
  }
});

describe('the review of point 2 of fix152c: a "/-" or a label in a fact excuses nothing', () => {
  // H152-opus M4. Each of these was KEPT while the fact held Rs 1,20,000, because a '/-' in a text was taken for money
  // that could not be read. Only a money word can say that now, so the wrong sum is dropped as it should be.
  const CASES: readonly (readonly [string, string])[] = [
    ['The land in Khasra No. 123/- was sold for Rs 9,00,000.',
      'The land in Khasra No. 123/- was sold for Rs 1,20,000.'],
    ['खसरा नं. १२३/- की जमीन Rs 9,00,000 में बेची गई।', 'खसरा नं. १२३/- की जमीन Rs 1,20,000 में बेची गई।'],
  ];

  for (const [text, fact] of CASES) {
    it(`drops "${text}" over a fact that holds "/-" but not the sum`, () => {
      const result = run(text, [fact]);
      expect(reasons(result)).toEqual(['unsupported_amount']);
      expect(drops(result)).toHaveLength(1);
    });
  }

  it('drops the sum when a chronology entry holds "/-" and the fact holds the other sum', () => {
    // One land entry in the advocate's own texts turned the check off for every paragraph that stood on it.
    const result = run('The fee of Rs 9,00,000 was paid.', [FEE], ['Khasra No. 123/- mutated on 4 April 2031.']);
    expect(reasons(result)).toEqual(['unsupported_amount']);
  });

  it('still leaves every figure unjudged on a money phrase whose value cannot be read', () => {
    // 'रुपये सवा लाख' is a lakh and a quarter, a sum this reader does not hold. Guessing would delete a right
    // paragraph, so the paragraph stands and nothing is asked. A '/-' never does this.
    expect(run('The fee was Rs 9,00,000.', ['The fee was रुपये सवा लाख.']).dropped).toEqual([]);
    expect(askedFigures(run('The fee was Rs 9,00,000.', ['The fee was रुपये सवा लाख.']))).toEqual([]);
    expect(reasons(run('The fee was Rs 9,00,000.', ['The land is Khasra No. 123/-.']))).toEqual(['unsupported_amount']);
  });
});

describe('the review of point 2 of fix152c: "no less than"', () => {
  // H152-opus m1. The '/-' figure is no longer read as nothing, so a differing sum reaches the advocate, and the same
  // sum with a money word still drops the paragraph.
  it('puts the doubtful figure to the advocate', () => {
    const result = run('The respondent paid no less than 50,000/- to the petitioner.', [FEE]);
    expect(result.dropped).toEqual([]);
    expect(askedFigures(result)).toEqual([
      'This paragraph says 50,000/-. Your facts do not show this figure. Please check it.',
    ]);
  });

  it('drops the very same sentence written with "Rs."', () => {
    expect(reasons(run('The respondent paid no less than Rs. 50,000 to the petitioner.', [FEE])))
      .toEqual(['unsupported_amount']);
  });
});

describe('the second review: a lakh with no money word is doubtful, not invisible', () => {
  // H152-ds MAJOR. Each of these was kept in silence; each is now kept WITH the question, which is what the rule asks
  // of a figure that may be money and is in no text the paragraph stands on.
  const SILENT: readonly (readonly [string, string])[] = [
    ['The petitioner earns 3 lakh annually as a teacher.', '3 lakh'],
    ['The petitioner earns 3 lakh yearly from the shop.', '3 lakh'],
    ['The respondent pays maintenance of 2 lakh monthly.', '2 lakh'],
    ['The petitioner purchased a 2 crore flat in Sonapur.', '2 crore'],
    ['The petitioner owns a 1.5 crore property at Ranipur.', '1.5 crore'],
    ['याची को २ लाख सालाना मिलता है।', '2 लाख'],
  ];

  for (const [text, figure] of SILENT) {
    it(`keeps "${text}" and asks about "${figure}"`, () => {
      const result = run(text, [PLAIN]);
      expect(result.dropped, text).toEqual([]);
      expect(askedFigures(result), text).toEqual([
        `This paragraph says ${figure}. Your facts do not show this figure. Please check it.`,
      ]);
    });
  }

  it('reads the same sums as surely money when a money mark stands at them', () => {
    // Every one of these is class A and still drops the paragraph, so the mark is the only difference that matters.
    for (const text of [
      'The salary of the petitioner is रु. 6 lakh annually.',
      'शुल्क रुपये ३ लाख था।',
      'The petitioner paid INR 3 lakh as the fee.',
      'याची को २ लाख रुपये मिलते हैं।',
    ]) {
      expect(reasons(run(text, [PLAIN])), text).toEqual(['unsupported_amount']);
    }
  });

  it('keeps a lakh of no money without a question where nothing names a thing it counts', () => {
    // The review's own reading of '6 lakh' with no mark is doubtful rather than surely money: the paragraph stands
    // and the figure is put to the advocate, so neither silence nor a drop is left.
    const result = run('The salary of the petitioner is 6 lakh.', [PLAIN]);
    expect(result.dropped).toEqual([]);
    expect(askedFigures(result)).toEqual([
      'This paragraph says 6 lakh. Your facts do not show this figure. Please check it.',
    ]);
  });

  it('keeps every no-sum sentence of the review and asks nothing', () => {
    // H152-ds: Gata No. 123/-, 1/3 and 1/4th shares, Survey No. 45/1, a phone number, Item No. 12/-, वाद संख्या,
    // भूखंड संख्या and मकान नं. ७/-. None of them was a false drop; none of them is a question either.
    for (const text of [
      'The land is Gata No. 123/- of Mauza Ranipur.',
      'The petitioner holds 1/3 and 1/4th shares in the plot.',
      'The land is Survey No. 45/1 of Mauza Sonapur.',
      'The petitioner can be reached on telephone 3456789012.',
      'The goods are Item No. 12/- of the schedule.',
      'वाद संख्या १००/- सिविल जज के समक्ष विचाराधीन है।',
      'भूखंड संख्या ४५/- नगर निगम की सीमा में आता है।',
      'मकान नं. ७/- वार्ड ३ में स्थित है।',
    ]) {
      const result = run(text, [FEE]);
      expect(result.dropped, text).toEqual([]);
      expect(askedFigures(result), text).toEqual([]);
    }
  });

  it('reads the rent over two years as the date it is, which that fact does not carry', () => {
    // The one sentence of the review that was dropped, and rightly: the date, not a figure, is what fails.
    const result = run('The rent for the period 1/4/2031 to 31/3/2032 is claimed.', [PLAIN]);
    expect(reasons(result)).toEqual(['unsupported_date']);
  });
});

describe('a paragraph with both a surely money figure and a doubtful one', () => {
  it('keeps it and asks only about the doubtful figure when the money one is held', () => {
    const result = run('The fee was Rs 1,20,000 and the costs were 5 lakh.', [FEE]);
    expect(result.dropped).toEqual([]);
    expect(result.paragraphs).toHaveLength(1);
    // One question for the paragraph, naming the doubtful figure and never the held one.
    expect(askedFigures(result)).toEqual([
      'This paragraph says 5 lakh. Your facts do not show this figure. Please check it.',
    ]);
  });

  it('drops it when the surely money figure is held by no text, whatever the doubtful one says', () => {
    const result = run('The fee was Rs 9,00,000 and the costs were 5 lakh.', [FEE]);
    expect(reasons(result)).toEqual(['unsupported_amount']);
    // The class A figure decides, and the question is the one for a paragraph left out.
    expect(checks(result)).toEqual([]);
    expect(drops(result)).toHaveLength(1);
  });

  it('drops a paragraph whose doubtful figure is held while its money figure is not', () => {
    const result = run('The costs were 5 lakh and the fee was Rs 9,00,000.', [FEE, 'The costs were 5 lakh.']);
    expect(reasons(result)).toEqual(['unsupported_amount']);
  });

  it('names every doubtful figure of a paragraph in one question', () => {
    const result = run('The costs were 5 lakh and the fee was 2 crore.', [FEE]);
    expect(result.dropped).toEqual([]);
    expect(askedFigures(result)).toEqual([
      'This paragraph says 5 lakh and 2 crore. Your facts do not show these figures. Please check it.',
    ]);
  });
});

describe('where the fact stands and where the paragraph stands', () => {
  it('holds a sum written as rupees by a fact written as a lakh', () => {
    // Fact in class B, paragraph in class A.
    const result = run('The fee was ₹1,20,000.', ['The fee was 1.2 lakh.']);
    expect(result.dropped).toEqual([]);
    expect(askedFigures(result)).toEqual([]);
  });

  it('holds a lakh written in a paragraph by a fact that holds the sum as rupees', () => {
    // Fact in class A, paragraph in class B.
    const result = run('The fee was 1.2 lakh.', ['The fee was Rs 1,20,000.']);
    expect(result.dropped).toEqual([]);
    expect(askedFigures(result)).toEqual([]);
  });

  it('holds the value in a plain number of class C, as the rule says', () => {
    // 500 is no sum at all in the fact — it measures the land — but the rule is generous and holds the sum.
    const result = run('The fee was Rs 500.', ['The plot admeasures 500 square yards.']);
    expect(result.dropped).toEqual([]);
    expect(askedFigures(result)).toEqual([]);
  });

  it('holds a value that stands in the advocate\'s own other texts', () => {
    const result = run('The fee was 5 lakh.', [PLAIN], ['The fee agreed was Rs 5,00,000.']);
    expect(result.dropped).toEqual([]);
    expect(askedFigures(result)).toEqual([]);
  });

  it('asks about a doubtful figure that only a text it does not cite holds', () => {
    // The paragraph cites one fact; the other fact is not among those it stands on, so the value is not held.
    const result = enforceGrounding({ paragraphs: [{ id: 'p1', text: 'The fee was 5 lakh.', factIds: ['f1'] }],
      questions: [] }, ctx([PLAIN, 'The fee was Rs 5,00,000.']));
    expect(result.dropped).toEqual([]);
    expect(askedFigures(result)).toEqual([
      'This paragraph says 5 lakh. Your facts do not show this figure. Please check it.',
    ]);
  });
});

describe('the question beside a kept paragraph', () => {
  const ONE = run('The fee was 5 lakh.', [PLAIN]);

  it('is one open question of its own kind, of this section', () => {
    expect(ONE.questions).toHaveLength(1);
    const [question] = ONE.questions;
    expect(question?.origin).toBe('grounding');
    expect(question?.sectionId).toBe('facts');
    expect(question?.status).toBe('open');
    expect(question?.answer).toBeNull();
    expect(question?.factKey).toBeNull();
  });

  it('asks in the words the catalogue holds, in English and in Hindi', () => {
    // The English of the catalogue is the very sentence the question is built from, so the two cannot drift apart.
    expect(ONE.questions[0]?.text).toBe(translate('en', 'sections.doubtful_amount_one', { figure: '5 lakh' }));
    const hindi = translate('hi', 'sections.doubtful_amount_one', { figure: '5 lakh' });
    expect(hindi).not.toBe(translate('en', 'sections.doubtful_amount_one'));
    expect(hindi).toMatch(/[\u0900-\u097F]/);
    expect(hindi).toContain('5 lakh');
    // And the many-figure line, for a paragraph that doubts more than one.
    const many = run('The costs were 5 lakh and the fee was 2 crore.', [PLAIN]);
    expect(many.questions[0]?.text)
      .toBe(translate('en', 'sections.doubtful_amount_many', { figures: '5 lakh and 2 crore' }));
    expect(translate('hi', 'sections.doubtful_amount_many')).toMatch(/[\u0900-\u097F]/);
  });

  it('does not come back once the advocate has answered it', () => {
    // The answer is a confirmed fact of the advocate's own; the figure it names is then held, and the paragraph stands
    // with nothing asked. The answered question itself stays in the matter, answered, and is never reopened.
    let next = 1000;
    const newId = (): string => `new-${(next += 1)}`;
    const base: MatterBodyV1 = {
      ...emptyMatter(),
      facts: [{ id: 'f1', text: PLAIN, source: 'bare_facts', status: 'confirmed', quote: null, createdAt: AT }],
      questions: ONE.questions,
    };
    const answered = answerQuestion(base, ONE.questions[0]?.id ?? '', 'The compensation was 5 lakh.', AT, newId);
    expect(answered.questions[0]?.status).toBe('answered');
    const facts = new Map(answered.facts.map((fact) => [fact.id, fact.text] as [string, string]));
    // The section is drafted again and the paragraph now cites the fact the answer made, as the app does.
    const again = enforceGrounding({ paragraphs: [{ id: 'p1', text: 'The fee was 5 lakh.', factIds: [...facts.keys()] }],
      questions: [] }, {
      sectionId: 'facts' as ModelSectionId,
      requiresFacts: true,
      facts,
      knownTokens: new Set<string>(),
      existingIds: new Set<string>(),
      now: AT,
      newId,
    });
    expect(again.dropped).toEqual([]);
    expect(checks(again)).toEqual([]);
  });
});

describe('the forms the first review probed', () => {
  // H152-opus, point 2: the forms whose reading that review checked, each given a class and nothing else. The fact
  // holds one other sum, so a surely money figure in these has something to disagree with and the fragment rule
  // (a paragraph of nothing but a figure, with no money anywhere to answer to) never applies.
  const OTHER = 'The costs were Rs 9,00,000.';
  const ASKED: readonly (readonly [string, string])[] = [
    ['1,20,000/-', '1,20,000/-'],
    ['1.2 lakh', '1.2 lakh'],
    ['1 lakh 20 thousand', '1 lakh 20 thousand'],
    ['1.5 cr', '1.5 cr'],
    ['one lakh twenty thousand rupees', 'one lakh twenty thousand rupees'],
  ];
  // F152E moved the last row of this list, a sum written in words, to ASKED above: a sum in words never drops a
  // paragraph now, it is kept and put to the advocate. Every row in digits is unchanged.
  const DROPPED: readonly string[] = [
    '120000 rupees',
    'शुल्क रुपये १,२०,०००',
    '120K rupees',
  ];

  for (const [text, figure] of ASKED) {
    it(`reads "${text}" as doubtful: kept, and asked about`, () => {
      const result = run(text, [OTHER]);
      expect(result.dropped, text).toEqual([]);
      expect(askedFigures(result), text).toEqual([
        `This paragraph says ${figure}. Your facts do not show this figure. Please check it.`,
      ]);
    });
  }

  for (const text of DROPPED) {
    it(`reads "${text}" as surely money: dropped when no text holds the value`, () => {
      expect(reasons(run(text, [OTHER])), text).toEqual(['unsupported_amount']);
    });
  }

  it('holds every one of those forms when a text holds the same value', () => {
    const HOLDS: readonly string[] = ['1,20,000/-', '1.2 lakh', '1 lakh 20 thousand', '120000 rupees',
      'शुल्क रुपये १,२०,०००', '120K rupees', 'one lakh twenty thousand rupees'];
    for (const text of HOLDS) {
      const result = run(text, [FEE]);
      expect(result.dropped, text).toEqual([]);
      expect(askedFigures(result), text).toEqual([]);
    }
  });

  it('leaves a paragraph of nothing but a figure alone where no text holds any money', () => {
    // The fragment rule is unchanged: the advocate is still writing it, and there is no sum for it to answer to.
    const result = run('Rs. 4,00,000', [PLAIN]);
    expect(result.dropped).toEqual([]);
    expect(askedFigures(result)).toEqual([]);
  });

  it('does not excuse a paragraph on a fact that names rupees and no sum', () => {
    // A money word with no figure beside it is not money the reader cannot weigh: the paragraph is judged.
    expect(reasons(run('The fee was Rs 9,00,000.', ['The fee was paid in rupees.']))).toEqual(['unsupported_amount']);
  });
});

describe('the reading stays fast on a long text', () => {
  it('reads sixty thousand characters of prose with sums in well under a second', () => {
    const sentence = 'The petitioner paid Rs 1,20,000 to the respondent on 4 April 2031 in Khasra No. 123/-, '
      + 'and the office wrote 50,000 rupees, 1 lakh 25 thousand and 2 lakh people beside it. ';
    const text = sentence.repeat(Math.ceil(60000 / sentence.length)).slice(0, 60000);
    const at = performance.now();
    const result = run(text, [FEE]);
    const took = performance.now() - at;
    // The money word that no text holds decides it, and the check still answers at once.
    expect(reasons(result)).toEqual(['unsupported_amount']);
    expect(took).toBeLessThan(1000);
    console.log(`[F152D] 60,000 characters read in ${took.toFixed(1)} ms`);
  });

  it('stays fast on a long text of doubtful figures too, one question and no drop', () => {
    const sentence = 'The compensation of 5 lakh and the fee of 2 crore were written in Khasra No. 123/-. ';
    const text = sentence.repeat(Math.ceil(60000 / sentence.length)).slice(0, 60000);
    const at = performance.now();
    const result = run(text, [PLAIN]);
    const took = performance.now() - at;
    expect(result.dropped).toEqual([]);
    expect(checks(result)).toHaveLength(1);
    expect(took).toBeLessThan(1000);
    console.log(`[F152D] 60,000 characters of doubtful figures read in ${took.toFixed(1)} ms`);
  });
});
