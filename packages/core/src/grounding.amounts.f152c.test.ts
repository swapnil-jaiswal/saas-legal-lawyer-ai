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
    it(`keeps "${text}"`, () => {
      expect(run(text, MONEY_FACT).dropped, text).toEqual([]);
    });
  }

  it('asks about the very same figure when a money word stands beside it', () => {
    // The '/-' of a sum is untouched: only the label before the figure takes the mark away.
    expect(reasons(run('The fee was 1,20,000/- as agreed.', PLAIN_FACT))).toEqual(['unsupported_amount']);
    expect(run('The fee was 1,20,000/- as agreed.', MONEY_FACT).dropped).toEqual([]);
    expect(reasons(run('The petitioner paid 500/- in cash.', PLAIN_FACT))).toEqual(['unsupported_amount']);
    expect(reasons(run('Rs. 45/- was refunded to the petitioner.', PLAIN_FACT))).toEqual(['unsupported_amount']);
    expect(reasons(run('शुल्क ५००/- था।', PLAIN_FACT))).toEqual(['unsupported_amount']);
    expect(run('शुल्क ५००/- था।', 'The fee was Rs 500.').dropped).toEqual([]);
  });

  it('reads the number of a case, a plot and a house beside a real sum without mixing the two', () => {
    const text = 'In O.S. No. 100/- of 2031 the plot under Khasra No. 123/- was sold for 1,20,000/-.';
    expect(run(text, MONEY_FACT).dropped).toEqual([]);
    expect(reasons(run(text, PLAIN_FACT))).toEqual(['unsupported_amount']);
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
    it(`keeps "${text}"`, () => {
      expect(run(text, MONEY_FACT).dropped, text).toEqual([]);
    });
  }

  it('still reads a lakh or a crore of money that closes without naming a thing', () => {
    for (const text of [
      'The compensation of 5 lakh was awarded by the tribunal.',
      'The petitioner took a loan of 2 crore from the bank.',
      'The costs were 2 crore 50 lakh.',
      'The fee was 1 lakh 25 thousand in all.',
      'The award of 1 crore was challenged in appeal.',
      '५ लाख का मुआवज़ा याची को दिया गया।',
      'मुआवज़ा २ करोड़ का दिया गया।',
      'The amount of 1.2 lakh was transferred.',
    ]) {
      expect(reasons(run(text, PLAIN_FACT)), text).toEqual(['unsupported_amount']);
    }
  });
});
