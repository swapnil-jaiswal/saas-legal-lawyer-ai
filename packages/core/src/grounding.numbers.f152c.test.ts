// F152C: ordinary sentences of Indian pleadings, read whole. The first table holds no sum at all — land records,
// shares, areas, distances, ages, case numbers, sections, phone numbers, vehicle numbers and dates — and every one
// of them must survive a fact that carries one sum (Rs 1,20,000). The second table holds one sum, and every one of
// them must be asked about. The same fact is used throughout, and it also carries the one date the first table
// writes (4 April 2031), so a sentence can only be dropped for a figure wrongly read as money.
//
// F152D split the second table in two, because a figure no longer drops a paragraph unless a money word stands at it.
// The first part carries a money word (₹, Rs, INR, रु, रुपये, rupees) and still drops the paragraph, exactly as this
// file expected before. The second part is a '/-' or a lakh with no money word: it is class B, so the paragraph is
// KEPT and one question beside it names the figure, where this file used to expect a drop. No row was dropped from the
// file and no class A expectation changed. The last table's pairs hold either way, and ask nothing.
// Invented parties, invented plots and invented sums only.
import { describe, expect, it } from 'vitest';
import { enforceGrounding } from './grounding';
import type { GroundingResult, ModelSectionId } from './matter';

const AT = '2026-12-13T10:00:00.000Z';
let n = 0;
const ctx = (fact: string) => ({
  sectionId: 'facts' as ModelSectionId,
  requiresFacts: true,
  facts: new Map([['f1', fact]]),
  knownTokens: new Set<string>(),
  existingIds: new Set<string>(),
  now: AT,
  newId: () => `id-${++n}`,
});

const run = (text: string, fact: string): GroundingResult =>
  enforceGrounding({ paragraphs: [{ id: 'p1', text, factIds: ['f1'] }], questions: [] }, ctx(fact));

// The one question a kept paragraph carries when its doubtful figure is in no text it stands on. Its origin is
// 'grounding', as the question beside a left-out paragraph is, so its words are what tell the two apart.
const checks = (result: GroundingResult): string[] =>
  result.questions.filter((entry) => entry.text.startsWith('This paragraph says')).map((entry) => entry.text);
// Every question of the amount check, whichever side of the paragraph it stands on.
const amountQuestions = (result: GroundingResult): number =>
  result.questions.filter((entry) => entry.origin === 'grounding').length;

const MONEY_FACT = 'The fee of Rs 1,20,000 was paid on 4 April 2031.';
// No sum here at all: a figure taken for money has nothing to stand on, and a date read wrongly has nothing either.
const PLAIN_FACT = 'The order was passed on 4 April 2031.';

// Land records: a '/-' that closes a number is not a rupee mark.
const LAND: readonly string[] = [
  'The land in Khasra No. 123/- is recorded in the name of the petitioner.',
  'Khasra number is 123/- of Mauza Ranipur, as the jamabandi shows.',
  'The land in Survey No. 45/- of Mauza Sonapur was mutated in 2019.',
  'The plot is Plot No. 12/- in the layout of the Ranipur Housing Society.',
  'The house is House No. 45/-A in Ward 7 of the municipal area.',
  'The plot bearing number 12/- admeasures 120 square yards.',
  'The khasra girdawari for 2031 records the plot as Plot No. 12/- of Khasra 123/4.',
  'The sale deed describes the land as Khasra No. 123/-, area 2 bighas.',
  'The demarcation report of 4 April 2031 names Plot No. 12/- and Plot No. 13/-.',
  'खसरा नं. १२३/- ग्राम रानीपुर में स्थित है।',
  'भूखंड संख्या ४५/- नगर निगम की सीमा में आता है।',
  'मकान नं. ७/- वार्ड ३ में स्थित है।',
  'प्लॉट संख्या १२/- रानीपुर आवासीय योजना में है।',
];

// Case numbers, sections and the shape of the record.
const CASE_NUMBERS: readonly string[] = [
  'O.S. No. 100/- of 2031 is listed before the Civil Judge, Sonapur.',
  'The suit is numbered Civil Suit No. 214 of 2030 in the court below.',
  'The appeal is First Appeal No. 87 of 2029.',
  'The respondent was convicted under Section 138 of the Negotiable Instruments Act.',
  'The application is moved under Order 39 Rules 1 and 2 read with Section 151 of the Code.',
  'The petitioner filed the written statement on 4 April 2031.',
  'The order under challenge is dated 04.04.2031.',
  'The trial court framed issues 1 to 5 in the suit.',
  'The memorandum of appeal runs into 14 pages and 3 annexures.',
  'The plaint was presented with 9 documents and 2 photographs.',
  'The tribunal numbered the claim as Claim Petition No. 45 of 2028.',
  'The objection is filed under Rule 13 of Order 9 of the Code.',
];

const SHARES: readonly string[] = [
  'The petitioner holds 3 shares of the respondent company.',
  'The shareholding of the petitioner is 12 shares out of 1,000 shares.',
  'The equity shares stand in the name of the petitioner in the register of members.',
  'The board allotted 250 equity shares to the petitioner on 4 April 2031.',
  'The petitioner is a holder of 7 preference shares in the company.',
  'The company has 4 directors and 2 auditors on its board.',
];

// Areas and volumes: a lakh of square feet or of litres counts a thing, not money.
const AREAS: readonly string[] = [
  'The constructed area is 2 lakh square feet.',
  'The plot admeasures 500 square metres.',
  'The tank holds 1.5 lakh litres of water for the fields.',
  'The joint family owns 3 lakh hectares of agricultural land.',
  'The carpet area of the flat is 850 square feet on the third floor.',
  'The godown stores 3 lakh bags of grain at a time.',
  'The building has 4 floors and a basement of 1,200 square feet.',
  'भूमि का क्षेत्रफल ५०० वर्ग मीटर है।',
  'भूमि पर दो लाख वर्ग फीट का निर्माण है।',
];

const DISTANCES: readonly string[] = [
  'The distance between the two offices is 34 km.',
  'The disputed land lies about 2 kilometres from the bus stand of Ranipur.',
  'The canal runs 12 kilometres along the boundary of the plot.',
  'दोनों कार्यालयों के बीच की दूरी ३४ किलोमीटर है।',
];

const AGES: readonly string[] = [
  'The petitioner is aged 47 years and is a retired teacher.',
  'The respondent is a minor aged 9 years, represented by his mother.',
  'The petitioner is 63 years of age and suffers from a heart ailment.',
  'The witness is a shopkeeper aged 38 years of Ranipur.',
  'याची की आयु ४७ वर्ष है।',
  'गवाह की उम्र ३८ वर्ष है।',
];

const NUMBERS_OF_PEOPLE: readonly string[] = [
  'The meeting was attended by over 1 lakh people.',
  'The society has one lakh members on its rolls.',
  'The procession was joined by two thousand five hundred people.',
  'एक लाख लोगों ने सभा में भाग लिया।',
  'गाँव में एक लाख लोग रहते हैं।',
];

const CONTACTS: readonly string[] = [
  'The petitioner can be reached on telephone 3456789012.',
  'The mobile number of the petitioner is 3451236789.',
  'The vehicle UP 32 AB 1234 was seized by the police on 4 April 2031.',
  'The truck bearing registration No. UP 32 CD 5678 carried the goods.',
  'The motorcycle DL 8S AB 4321 was taken from the plot.',
  'याची का दूरभाष ३४५६७८९०१२ है।',
];

const DATES_AND_SHARES: readonly string[] = [
  'The agreement was executed on 4 April 2031 at Ranipur.',
  'The notice was served on the respondent on 04.04.2031.',
  'The possession was delivered in April 2031.',
  'The sale deed dated 4th April 2031 was registered at the office of the Sub-Registrar.',
  'The hearing was adjourned to 4 April.',
  'आवेदन ४ अप्रैल २०३१ को दिया गया।',
  'The share of the petitioner in the joint family property is 25 percent.',
  'The rate of interest agreed between the parties was 12 percent per annum.',
  'Of the 40 members of the society, 12 have signed the resolution.',
  'The society consists of 48 members holding equal shares.',
  'मुकदमे में ९ गवाह हैं।',
];

const NO_SUM: readonly string[] = [
  ...LAND, ...CASE_NUMBERS, ...SHARES, ...AREAS, ...DISTANCES, ...AGES, ...NUMBERS_OF_PEOPLE, ...CONTACTS,
  ...DATES_AND_SHARES,
];

describe('a paragraph that states no sum is never dropped', () => {
  it('holds at least sixty ordinary sentences', () => {
    expect(NO_SUM.length).toBeGreaterThanOrEqual(60);
  });

  for (const text of NO_SUM) {
    it(`keeps "${text}"`, () => {
      const result = run(text, MONEY_FACT);
      expect(result.dropped, text).toEqual([]);
      // Neither a dropped paragraph's question nor a kept one's doubt is raised by a figure that is no sum.
      expect(amountQuestions(result), text).toBe(0);
    });
  }
});

// One sum each, written the many ways a pleading writes one, and none of them in the fact.
const WITH_MONEY_MARK: readonly string[] = [
  'Rs. 45/- was refunded to the petitioner.',
  'रुपये १,२०,०००/- का भुगतान किया गया।',
  'The fee was ₹1,20,000.',
  'The office refunded ₹-5,000 to the petitioner.',
  'The fee was ₹200K.',
  'The costs were Rs. 2.5 cr.',
  'शुल्क १ लाख २५ हजार रुपये था।',
  'The sum of INR 75000 was paid.',
  'The petitioner was paid 80,000 rupees as compensation.',
  'The fee of रु ५०० was paid today.',
  'याची ने ५ लाख रुपये दिए।',
];

// F152D: these rows were rows of the single 'wrong sum' table until this piece. They carry no money word, so they are
// doubtful sums: the paragraph is KEPT and one question names the figure. The figure named is the one the advocate
// wrote, so a '/-' keeps its slash and a Devanagari figure is named as it was typed.
const DOUBTFUL: readonly (readonly [string, string])[] = [
  // F152E: a sum written in words never drops a paragraph, so the two word rows below stand here now: the paragraph
  // is kept and one question names the sum in the words the advocate wrote.
  ['The fee was rupees one lakh twenty thousand.', 'rupees one lakh twenty thousand'],
  ['The fee was fifty thousand rupees.', 'fifty thousand rupees'],
  ['The fee was 1,20,000/- as agreed.', '1,20,000/-'],
  ['The petitioner paid 500/- in cash at the counter.', '500/-'],
  ['The advocate received 50,000/- towards his fee.', '50,000/-'],
  ['The balance of 25,000/- remains unpaid.', '25,000/-'],
  ['A fee of 1,20,000/- was settled between the parties.', '1,20,000/-'],
  ['शुल्क ५००/- था।', '500/-'],
  ['शुल्क ५०,०००/- दिया गया।', '50,000/-'],
  ['The compensation of 5 lakh was awarded by the tribunal.', '5 lakh'],
  ['The petitioner took a loan of 2 crore from the bank.', '2 crore'],
  ['५ लाख का मुआवज़ा याची को दिया गया।', '5 लाख'],
  ['The costs were 2 crore 50 lakh.', '2 crore 50 lakh'],
  ['The amount of 1.2 lakh was transferred on 4 April 2031.', '1.2 lakh'],
  ['The plaintiff deposited 12 lakh in court.', '12 lakh'],
  ['The defendant paid 3 crore as damages.', '3 crore'],
  ['The petitioner paid 1 lakh 25 thousand in all.', '1 lakh 25 thousand'],
  ['The petitioner remitted 75,000/- to the respondent.', '75,000/-'],
  ['The rent of 15,000/- per month was agreed.', '15,000/-'],
  ['The earnest money of 2,00,000/- was forfeited.', '2,00,000/-'],
  ['A sum of 2 lakh was paid as advance.', '2 lakh'],
  ['The hospital charges came to 4.5 lakh.', '4.5 lakh'],
  ['The cheque was for 1,50,000/-.', '1,50,000/-'],
  ['The society demanded 18,000/- as maintenance.', '18,000/-'],
  ['The award of 1 crore was challenged in appeal.', '1 crore'],
  ['The tribunal granted 2 crore as compensation.', '2 crore'],
  ['The petitioner spent 3,50,000/- on repairs.', '3,50,000/-'],
  ['The school charged 1.5 lakh as fees.', '1.5 lakh'],
  ['The plot was sold for 40 lakh.', '40 lakh'],
  ['The respondent owes 6 lakh to the petitioner.', '6 lakh'],
  ['The sum of 3,000/- was paid at the counter.', '3,000/-'],
  ['The premium of 1,20,000/- was paid on 4 April 2031.', '1,20,000/-'],
  ['मुआवज़ा २ करोड़ का दिया गया।', '2 करोड'],
];

const WITH_SUM: readonly string[] = [...WITH_MONEY_MARK, ...DOUBTFUL.map(([text]) => text)];

describe('a paragraph that states a wrong sum is asked about', () => {
  it('holds at least forty ordinary sentences', () => {
    expect(WITH_SUM.length).toBeGreaterThanOrEqual(40);
  });

  for (const text of WITH_MONEY_MARK) {
    it(`drops and asks about "${text}"`, () => {
      const result = run(text, PLAIN_FACT);
      expect(result.dropped.map((entry) => entry.reason), text).toEqual(['unsupported_amount']);
      // The screen says which paragraph it was and what is wrong with it, in words the advocate reads.
      expect(result.questions, text).toHaveLength(1);
      expect(result.questions[0]?.origin, text).toBe('grounding');
      expect(result.questions[0]?.text, text).toContain('amount');
      expect(result.questions[0]?.text, text).toContain(text.trim());
    });
  }

  for (const [text, figure] of DOUBTFUL) {
    it(`keeps "${text}" and asks about the figure in it`, () => {
      const result = run(text, PLAIN_FACT);
      // Kept whole: a doubtful figure never drops a paragraph.
      expect(result.dropped, text).toEqual([]);
      expect(result.paragraphs.map((p) => p.text), text).toEqual([text]);
      // One question for the paragraph, naming the figure the advocate wrote, in the words of the catalogue.
      expect(checks(result), text).toEqual([
        `This paragraph says ${figure}. Your facts do not show this figure. Please check it.`,
      ]);
    });
  }

  it('keeps every one of them when the fact carries the same sum', () => {
    // The same figure, written the other way, is the same sum: the reading is by value and not by spelling.
    const pairs: readonly (readonly [string, string])[] = [
      ['The fee was 1,20,000/- as agreed.', 'The fee was Rs 1,20,000 as agreed.'],
      ['The petitioner paid 500/- in cash at the counter.', 'The petitioner paid Rs 500 in cash at the counter.'],
      ['The compensation of 5 lakh was awarded by the tribunal.', 'The tribunal awarded ₹5,00,000.'],
      ['The petitioner took a loan of 2 crore from the bank.', 'The petitioner took a loan of ₹2,00,00,000.'],
      ['५ लाख का मुआवज़ा याची को दिया गया।', 'याची को ₹5,00,000 का मुआवज़ा दिया गया।'],
      ['The fee was rupees one lakh twenty thousand.', 'The fee was ₹1,20,000.'],
      ['The premium of 1,20,000/- was paid on 4 April 2031.', 'The premium of ₹1,20,000 was paid on 4 April 2031.'],
    ];
    for (const [text, fact] of pairs) {
      const result = run(text, fact);
      expect(result.dropped, `${text} over ${fact}`).toEqual([]);
      // The value is held, so neither a drop nor a doubt is raised.
      expect(checks(result), `${text} over ${fact}`).toEqual([]);
    }
  });
});
