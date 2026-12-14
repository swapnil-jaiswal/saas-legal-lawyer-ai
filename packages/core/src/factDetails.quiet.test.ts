// Twenty ordinary pleadings whose facts are whole in their draft. The check must draw no line at all: a warning the
// advocate does not need is worse than a detail it did not find.
import { describe, expect, it } from 'vitest';
import { detailGaps } from './factDetails';
import type { DetailFact } from './factDetails';

interface Pleading { name: string; facts: string[]; notes?: string; draft: string; held?: string[] }

const ORDINARY: readonly Pleading[] = [
  {
    name: 'a sale of land in two villages, both said in the draft',
    facts: ['The land in village Exampur and village Rampur was sold by a registered sale deed.'],
    draft: 'The petitioner sold the land in village Exampur and village Rampur by a registered sale deed.',
  },
  {
    name: 'a notice under a section of a code, before a named court',
    facts: ['A notice under Section 80 of the Code of Civil Procedure was served on 4 January 2031 before the '
      + 'Allahabad High Court, Lucknow Bench.'],
    draft: 'A notice under Section 80 of the Code of Civil Procedure was served on 4 January 2031. The petition is '
      + 'filed before the Allahabad High Court, Lucknow Bench.',
  },
  {
    name: 'a sum written in digits in the facts and in words in the draft',
    facts: ['The society demanded Rs. 2,50,000 by a letter of 9 February 2031.'],
    draft: 'By its letter of 9 February 2031 the society demanded rupees two lakh fifty thousand.',
  },
  {
    name: 'an FIR number, its police station and its date',
    facts: ['An FIR was registered as FIR No. 112/2030 at Police Station Kothwan on 12 June 2030.'],
    draft: 'The FIR, being FIR No. 112/2030 of Police Station Kothwan, was registered on 12 June 2030.',
  },
  {
    name: 'a cheque number returned unpaid',
    facts: ['The cheque number 445566 of the State Bank of India was returned unpaid on 3 March 2031.'],
    draft: 'Cheque number 445566, drawn on the State Bank of India, was returned unpaid on 3 March 2031.',
  },
  {
    name: 'an account number and a branch',
    facts: ['The amount was credited to account number 900012345 in the branch at Nirala Nagar.'],
    draft: 'The amount was credited to account number 900012345 in the bank branch at Nirala Nagar.',
  },
  {
    name: 'a phone number the society gave in its notice',
    facts: ['The notice of 7 April 2031 gave phone number 0522233445 for the office.'],
    draft: 'The notice of 7 April 2031 gave the phone number 0522233445.',
  },
  {
    name: 'a vehicle registration of the truck that carried the goods',
    facts: ['The goods were carried in vehicle UP32AB1234 on 18 May 2031.'],
    draft: 'The goods were carried in the truck bearing registration UP32AB1234 on 18 May 2031.',
  },
  {
    name: 'a khasra number in Devanagari in the draft and in Latin in the facts',
    facts: ['The plot is Khasra No. 245/1, measuring 0.25 hectare, in the revenue record of village Sonbarsa.'],
    draft: 'The plot, खसरा संख्या २४५/१, measuring 0.25 hectare, stands recorded in village Sonbarsa.',
  },
  {
    name: 'a date written the long way in one place and the short way in the other',
    facts: ['Possession was delivered on 15 September 2030 and the first default followed on 2 October 2030.'],
    draft: 'Possession was delivered on September 15, 2030, and the first default followed on 02.10.2030.',
  },
  {
    name: 'a person named with a title in the facts and by surname in the draft',
    facts: ['Shri Vakil Nath attested the sale deed as a witness.'],
    draft: 'Shri Vakil Nath attested the sale deed as a witness before the sub registrar.',
  },
  {
    name: 'a party the draft rightly calls the petitioner',
    facts: ['Ramesh Kumar, the petitioner, bought the land from Suresh Prasad on 11 November 2029.'],
    draft: 'The petitioner bought the land from Suresh Prasad on 11 November 2029.',
    held: ['Ramesh Kumar'],
  },
  {
    name: 'an article of the Constitution and a month',
    facts: ['The order of 21 August 2031 is challenged under Article 226 of the Constitution of India.'],
    draft: 'The order dated 21 August 2031 is challenged under Article 226 of the Constitution.',
  },
  {
    name: 'a sale deed numbered by a year',
    facts: ['The sale deed, document number 1234 of 2030, was registered at the office at Lucknow.'],
    draft: 'The sale deed, being document number 1234 of 2030, was registered at the office at Lucknow.',
  },
  {
    name: 'a delay of some days in a revision of a revenue order',
    facts: ['The revision was filed on 6 December 2031 against the order of 20 March 2031.'],
    draft: 'The revision of 6 December 2031 assails the order of 20 March 2031.',
  },
  {
    name: 'a society, a person and a sum in lakh',
    facts: ['Smt Kiran Bala paid Rs. 1.20 lakh to the society of which the respondent is the secretary.'],
    draft: 'Smt Kiran Bala paid Rs. 1.20 lakh to the society whose secretary is the respondent.',
  },
  {
    name: 'a municipal plot and its area',
    facts: ['Plot number 18 in the municipal market was allotted on 5 July 2028 for Rs. 75,000.'],
    draft: 'Plot number 18 in the municipal market was allotted on 5 July 2028 for Rs. 75,000/-.',
  },
  {
    name: 'a loan account closed by a receipt',
    facts: ['The loan account number 334455 was closed by receipt number 998877 on 30 January 2032.'],
    draft: 'The loan account number 334455 was closed, as receipt number 998877 shows, on 30 January 2032.',
  },
  {
    name: 'a complaint at a police station and its outcome',
    facts: ['A complaint was made at Police Station Chauk on 23 February 2031 and no report was entered.'],
    draft: 'The complaint made at Police Station Chauk on 23 February 2031 brought no report.',
  },
  {
    name: 'notes pasted by the advocate whose every detail the draft repeats',
    facts: [],
    notes: 'Order passed 8 April 2031 by the Tehsildar, Basti. Land: Khasra 77/3, village Kandharpur. '
      + 'Cheque no. 556677 of Rs. 40,000 given on 9 May 2031.',
    draft: 'The Tehsildar, Basti, passed the order on 8 April 2031 over Khasra 77/3 of village Kandharpur. A cheque '
      + 'bearing number 556677 for Rs. 40,000 was given on 9 May 2031.',
  },
];

const factsOf = (pleading: Pleading): DetailFact[] =>
  pleading.facts.map((text, index) => ({ id: `f${String(index + 1)}`, text, status: 'confirmed' as const }));

describe('detailGaps: twenty ordinary pleadings with nothing missing', () => {
  for (const pleading of ORDINARY) {
    it(`draws no line for ${pleading.name}`, () => {
      expect(detailGaps({
        facts: factsOf(pleading),
        notes: pleading.notes ?? null,
        draft: pleading.draft,
        heldNames: pleading.held ?? [],
      })).toEqual([]);
    });
  }

  it('holds the whole set quiet in one pass', () => {
    const lines = ORDINARY.flatMap((pleading) => detailGaps({
      facts: factsOf(pleading),
      notes: pleading.notes ?? null,
      draft: pleading.draft,
      heldNames: pleading.held ?? [],
    }));
    expect(lines).toEqual([]);
  });
});

// Sixty thousand characters is one long matter: the check runs on the device before the advocate reads the section, so
// it must not be felt. The bound is generous because a slow machine is not a defect; a check that reads the draft once
// per detail would take far longer than this.
describe('detailGaps: a long matter', () => {
  const paragraph = 'The land in village Exampur was sold by a registered sale deed of 15 March 2031 for Rs. 2,50,000, '
    + 'and cheque number 445566 was returned unpaid. Khasra No. 245/1 stands recorded in the revenue record. ';

  it('reads sixty thousand characters quickly and still finds the missing village', () => {
    const long = paragraph.repeat(Math.ceil(60_000 / paragraph.length)).slice(0, 60_000);
    const draft = long.replaceAll('Exampur', 'Rampur');
    const started = Date.now();
    const gaps = detailGaps({ facts: [{ id: 'f1', text: long, status: 'confirmed' }], draft });
    const elapsed = Date.now() - started;
    expect(gaps.map((gap) => [gap.kind, gap.detail])).toEqual([['place', 'Exampur']]);
    expect(elapsed).toBeLessThan(3000);
  });
});
