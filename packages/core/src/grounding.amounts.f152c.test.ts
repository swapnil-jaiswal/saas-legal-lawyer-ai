// F152C: the two numbers that are no money, read on ordinary pleadings.
//
// 1. A trailing '/-' marks a sum only beside a figure that is a sum. After a word that names a number — No., number,
//    नं., संख्या — it closes the number instead: 'Khasra No. 123/-', 'O.S. No. 100/- of 2031', 'House No. 45/-A',
//    'वाद संख्या १००/-' are no sums, while 'a fee of 1,20,000/-', 'paid 500/-', 'Rs. 45/-' and 'शुल्क ५००/-' still are.
//    Where the text leaves it uncertain, no sum is read and the paragraph is kept.
// 2. A lakh or crore figure with no money word of its own is a sum only where nothing after it names another thing:
//    'over 1 lakh people', '2 lakh square feet', '1.5 lakh litres' and 'एक लाख लोग' count things, while
//    'compensation of 5 lakh', 'a loan of 2 crore' and '५ लाख का मुआवज़ा' are money.
//
// F152D changed the expectations of this file where the class of a figure changed, and left every class A one alone: a
// '/-' or a lakh with no money word is now class B, so the paragraph is KEPT and one question beside it names the
// figure, where this file used to expect a drop. A figure with a money word ('Rs. 45/-', 'रुपये १,२०,०००/-',
// 'शुल्क १ लाख २५ हजार रुपये') is class A and still drops the paragraph when its value is not held. The two short
// lists of point 2 of the piece keep the question away from a labelled number and from a lakh counting people.
//
// The paragraphs here are invented pleadings and land records of invented parties. The money fact carries one sum
// (Rs 1,20,000) and one date (4 April 2031), so a number wrongly read as a sum — or as a date — shows up as a drop.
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

// One sum and one date. A paragraph that states no sum must keep every word beside them.
const MONEY_FACT = 'The fee of Rs 1,20,000 was paid on 4 April 2031.';
// A fact that holds no sum at all: a figure read out of the paragraph below is asked about at once.
const PLAIN_FACT = 'The order was passed on 4 April 2031.';

describe('a "/-" that closes a number is no mark of money', () => {
  const CLOSED: readonly string[] = [
    'The land in Khasra No. 123/- is recorded in the name of the petitioner.',
    'The land in Survey No. 45/- of Mauza Ranipur is the subject of this suit.',
    'The suit is O.S. No. 100/- of 2031 before the Civil Judge, Sonapur.',
    'The plot is Plot No. 12/- in the layout of the Ranipur Housing Society.',
    'The house is House No. 45/-A in Ward 7 of the municipal area.',
    'The plot bearing number 12/- admeasures 120 square yards.',
    'The receipt bears serial number 45/- of the office register.',
    'The jamabandi for the year 2031 records the plot as Plot No. 12/- of Khasra 123/4.',
    'खसरा नं. १२३/- ग्राम रानीपुर में स्थित है।',
    'भूखंड संख्या ४५/- नगर निगम की सीमा में आता है।',
    'मकान नं. ७/- वार्ड ३ में स्थित है।',
    'वाद संख्या १००/- सिविल जज, सोनापुर के समक्ष विचाराधीन है।',
    'प्लॉट संख्या १२/- रानीपुर आवासीय योजना में है।',
  ];

  for (const text of CLOSED) {
    it(`keeps "${text}" and asks nothing`, () => {
      const result = run(text, MONEY_FACT);
      expect(result.dropped, text).toEqual([]);
      // The label before the list of numbers saves the advocate the question: the figure is a land record.
      expect(checks(result), text).toEqual([]);
    });
  }

  it('asks beside the kept paragraph when no money word stands beside the figure', () => {
    // F152D: these four were 'drops' rows until this piece. A '/-' with no money word is a doubtful sum, so the
    // paragraph is kept and the doubt is asked about; only a money word makes a figure surely money.
    for (const text of [
      'The fee was 1,20,000/- as agreed.',
      'The petitioner paid 500/- in cash.',
      'The advocate received 50,000/- towards his fee.',
      'शुल्क ५००/- था।',
    ]) {
      const result = run(text, PLAIN_FACT);
      expect(result.dropped, text).toEqual([]);
      expect(result.paragraphs.map((p) => p.text), text).toEqual([text]);
      expect(checks(result), text).toHaveLength(1);
    }
    // The same figures over a fact that holds them: nothing to ask about either.
    expect(checks(run('The fee was 1,20,000/- as agreed.', MONEY_FACT))).toEqual([]);
    expect(run('शुल्क ५००/- था।', 'The fee was Rs 500.').dropped).toEqual([]);
    expect(checks(run('शुल्क ५००/- था।', 'The fee was Rs 500.'))).toEqual([]);
  });

  it('still drops the figure that carries a money word of its own', () => {
    // Class A, unchanged by this piece.
    expect(reasons(run('Rs. 45/- was refunded to the petitioner.', PLAIN_FACT))).toEqual(['unsupported_amount']);
    expect(reasons(run('The fee was रुपये १,२०,०००/- का भुगतान था।', PLAIN_FACT))).toEqual(['unsupported_amount']);
  });

  it('reads the number of a case, a plot and a house beside a real sum without mixing the two', () => {
    const text = 'In O.S. No. 100/- of 2031 the plot under Khasra No. 123/- was sold for 1,20,000/-.';
    expect(run(text, MONEY_FACT).dropped).toEqual([]);
    expect(checks(run(text, MONEY_FACT))).toEqual([]);
    // The two numbers are no question, the price is: one question for the paragraph, naming the price only.
    const asked = run(text, PLAIN_FACT);
    expect(asked.dropped).toEqual([]);
    expect(asked.paragraphs).toHaveLength(1);
    expect(checks(asked)).toEqual([
      'This paragraph says 1,20,000/-. Your facts do not show this figure. Please check it.',
    ]);
  });
});

describe('a lakh that counts a thing is no sum', () => {
  const COUNTED: readonly string[] = [
    'The meeting was attended by over 1 lakh people.',
    'The plot carries a construction of 2 lakh square feet.',
    'The tank holds 1.5 lakh litres of water.',
    'The society has one lakh members on its rolls.',
    'The procession was joined by two thousand five hundred people.', // no scale word at all
    'The warehouse stores 3 lakh bags of grain.',
    'The canal irrigates 12 lakh hectares in the district.',
    'एक लाख लोगों ने सभा में भाग लिया।',
    'भूमि पर दो लाख वर्ग फीट का निर्माण है।',
    'टंकी में डेढ़ लाख लीटर पानी है।',
    'गाँव में एक लाख लोग रहते हैं।',
  ];

  for (const text of COUNTED) {
    it(`keeps "${text}" and asks nothing`, () => {
      const result = run(text, MONEY_FACT);
      expect(result.dropped, text).toEqual([]);
      // The word straight after the figure names what it counts, so the question is not needed.
      expect(checks(result), text).toEqual([]);
    });
  }

  it('asks beside the kept paragraph about a lakh of money that names no thing', () => {
    // F152D: every row here was a 'drops' row until this piece. A lakh with no money word is a doubtful sum: the
    // paragraph is kept and one question names the figure, which is the review's point — a wrong sum no longer
    // passes silently and a right paragraph is no longer lost.
    const ASKED: readonly (readonly [string, string])[] = [
      ['The compensation of 5 lakh was awarded by the tribunal.', '5 lakh'],
      ['The petitioner took a loan of 2 crore from the bank.', '2 crore'],
      ['The costs were 2 crore 50 lakh.', '2 crore 50 lakh'],
      ['The fee was 1 lakh 25 thousand in all.', '1 lakh 25 thousand'],
      ['The award of 1 crore was challenged in appeal.', '1 crore'],
      ['५ लाख का मुआवज़ा याची को दिया गया।', '5 लाख'],
      ['मुआवज़ा २ करोड़ का दिया गया।', '2 करोड'],
      ['The amount of 1.2 lakh was transferred.', '1.2 lakh'],
    ];
    for (const [text, figure] of ASKED) {
      const result = run(text, PLAIN_FACT);
      expect(result.dropped, text).toEqual([]);
      expect(result.paragraphs.map((p) => p.text), text).toEqual([text]);
      expect(checks(result), text).toEqual([
        `This paragraph says ${figure}. Your facts do not show this figure. Please check it.`,
      ]);
    }
  });

  it('asks nothing when a text the paragraph stands on holds the figure, however it is written', () => {
    const PAIRS: readonly (readonly [string, string])[] = [
      ['The compensation of 5 lakh was awarded by the tribunal.', 'The tribunal awarded compensation of 5 lakh.'],
      ['The petitioner took a loan of 2 crore from the bank.', 'The petitioner took a loan of Rs 2,00,00,000.'],
      ['५ लाख का मुआवज़ा याची को दिया गया।', 'याची को ₹5,00,000 का मुआवज़ा दिया गया।'],
    ];
    for (const [text, fact] of PAIRS) {
      const result = run(text, fact);
      expect(result.dropped, text).toEqual([]);
      expect(checks(result), text).toEqual([]);
    }
  });
});
