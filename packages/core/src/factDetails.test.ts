import { describe, expect, it } from 'vitest';
import { detailGaps, holdsLeftOut, leftOutEntry } from './factDetails';
import type { DetailFact } from './factDetails';

const fact = (id: string, text: string, status: DetailFact['status'] = 'confirmed'): DetailFact => ({ id, text, status });

describe('detailGaps: a detail the facts hold and the draft does not', () => {
  // The live test the brief was written from: the notes named two villages, and the draft said only one of them.
  it('names the village the draft left out, and only that one', () => {
    const gaps = detailGaps({
      facts: [fact('f1', 'The land in village Exampur and village Rampur was sold by a registered deed.')],
      draft: 'The land in village Rampur was sold by a registered deed.',
    });
    expect(gaps.map((gap) => [gap.kind, gap.detail])).toEqual([['place', 'Exampur']]);
    expect(gaps[0]?.factId).toBe('f1');
    expect(gaps[0]?.from).toContain('Exampur');
  });

  it('says nothing when the draft says the same thing', () => {
    expect(detailGaps({
      facts: [fact('f1', 'The land in village Exampur was sold.')],
      draft: 'The land in village Exampur was sold by a registered deed.',
    })).toEqual([]);
  });

  it('reads a date by the parts it states, never by its spelling', () => {
    expect(detailGaps({
      facts: [fact('f1', 'A notice dated 15 March 2031 was served on the society.')],
      draft: 'The society was served with a notice dated March 15, 2031.',
    })).toEqual([]);
  });

  it('reports a date no paragraph and no row of the list of dates holds', () => {
    const gaps = detailGaps({
      facts: [fact('f1', 'A notice dated 15 March 2031 was served on the society.')],
      draft: 'A notice was served on the society.',
    });
    expect(gaps.map((gap) => [gap.kind, gap.detail])).toEqual([['date', '15 March 2031']]);
  });

  it('holds a date of the facts by the list of dates the document prints', () => {
    expect(detailGaps({
      facts: [fact('f1', 'A notice dated 15 March 2031 was served on the society.')],
      draft: 'A notice was served on the society.',
      listOfDates: ['15.03.2031 — notice served on the society'],
    })).toEqual([]);
  });

  it('reads a sum by its value in either form', () => {
    expect(detailGaps({
      facts: [fact('f1', 'A sum of Rs. 1,20,000 was paid to the society.')],
      draft: 'The sum of ₹ 120000 was paid to the society.',
    })).toEqual([]);
  });

  it('reports a sum written in words that the draft drops', () => {
    const gaps = detailGaps({
      facts: [fact('f1', 'Rupees one lakh twenty thousand was paid to the society.')],
      draft: 'The money was paid to the society.',
    });
    expect(gaps.map((gap) => gap.kind)).toEqual(['amount']);
    expect(gaps[0]?.detail.toLowerCase()).toContain('lakh');
  });

  it('reads a khasra number by its digits in both scripts', () => {
    expect(detailGaps({
      facts: [fact('f1', 'The plot is recorded as Khasra No. 123/2 in the revenue record.')],
      draft: 'The plot is recorded as खसरा संख्या १२३/२ in the revenue record.',
    })).toEqual([]);
  });

  it('reports a khasra number the draft leaves out, and no serial number', () => {
    const gaps = detailGaps({
      facts: [fact('f1', 'The plot is recorded as Khasra No. 123/2 in the revenue record.')],
      draft: 'The plot is recorded in the revenue record.',
    });
    expect(gaps.map((gap) => [gap.kind, gap.detail])).toEqual([['number', 'Khasra 123/2']]);
  });

  it('reports an identifier whose letters differ even when its digits agree', () => {
    const gaps = detailGaps({
      facts: [fact('f1', 'The goods were carried in vehicle UP32AB1234 on 18 May 2031.')],
      draft: 'The goods were carried in vehicle UP32CD1234 on 18 May 2031.',
    });
    expect(gaps.map((gap) => [gap.kind, gap.detail])).toEqual([['number', 'vehicle UP32AB1234']]);
  });

  it('holds an identifier with letters as a whole, past spaces, hyphens, dots and case', () => {
    expect(detailGaps({
      facts: [fact('f1', 'The goods were carried in vehicle UP32AB1234 on 18 May 2031.')],
      draft: 'The goods were carried in vehicle up-32 ab.1234 on 18 May 2031.',
    })).toEqual([]);
  });

  it('does not hold an identifier inside a longer one', () => {
    const gaps = detailGaps({
      facts: [fact('f1', 'The goods were carried in vehicle UP32AB1234 on 18 May 2031.')],
      draft: 'The goods were carried in vehicle UP32AB12345 on 18 May 2031.',
    });
    expect(gaps.map((gap) => gap.detail)).toEqual(['vehicle UP32AB1234']);
  });

  it('holds an identifier written with Hindi digits', () => {
    expect(detailGaps({
      facts: [fact('f1', 'The goods were carried in vehicle UP32AB1234 on 18 May 2031.')],
      draft: 'माल वाहन UP३२AB१२३४ से 18 May 2031 को ले जाया गया।',
    })).toEqual([]);
  });

  it('holds an FIR number written with dots and "of" in the draft', () => {
    expect(detailGaps({
      facts: [fact('f1', 'An FIR was registered as FIR No. 12/2026 at the police station.')],
      draft: 'An F.I.R. 12 of 2026 was registered at the police station.',
    })).toEqual([]);
  });

  it('holds an FIR number written with Hindi digits', () => {
    expect(detailGaps({
      facts: [fact('f1', 'An FIR was registered as FIR No. 12/2026 at the police station.')],
      draft: 'थाने पर एफआईआर १२/२०२६ दर्ज हुई।',
    })).toEqual([]);
  });

  it('reports a cheque number and a phone number the draft leaves out', () => {
    const gaps = detailGaps({
      facts: [fact('f1', 'The cheque number 445566 was returned, and the phone number 0522233445 of the society was given.')],
      draft: 'The cheque was returned, and a number of the society was given.',
    });
    expect(gaps.map((gap) => gap.detail).sort()).toEqual(['cheque 445566', 'phone 0522233445']);
  });

  it('never reports a number no word gives a meaning to', () => {
    expect(detailGaps({
      facts: [fact('f1', 'In paragraph 4 of the order, the second respondent refused.')],
      draft: 'The second respondent refused.',
    })).toEqual([]);
  });

  it.each([
    ['Nos', 'The payment was made by two cheques bearing Nos. 123456 and 654321 dated 4 May 2031.'],
    ['No', 'The payment was made by a cheque bearing No 123456 dated 4 May 2031.'],
    ['Para', 'The notice is set out in Para 4 of the order.'],
    ['Paras', 'The rules in Paras 3 and 4 are relied on.'],
    ['Sec', 'The notice is set out in Sec 9 of the order.'],
    ['Secs', 'The rules in Secs 4 and 5 are relied on.'],
    ['Pg', 'The copy at Pg 7 was filed with the petition.'],
    ['Pp', 'The extract at Pp 6 and 7 was filed with the petition.'],
    ['Sr', 'The letter bears Sr 6 in the list.'],
    ['Ref', 'The letter bears Ref 45 in the list.'],
    ['Vol', 'The copy in Vol 2 was filed with the petition.'],
  ])('never reports the abbreviation %s as a place', (_word, text) => {
    const gaps = detailGaps({ facts: [fact('f1', text)], draft: 'The payment was made.' });
    expect(gaps.filter((gap) => gap.kind === 'place' || gap.kind === 'person')).toEqual([]);
  });

  it('still reports a real place named beside an abbreviation', () => {
    const gaps = detailGaps({
      facts: [fact('f1', 'The cheques bearing Nos. 123456 and 654321 were handed over at village Exampur.')],
      draft: 'The cheques were handed over.',
    });
    expect(gaps.filter((gap) => gap.kind === 'place').map((gap) => gap.detail)).toEqual(['Exampur']);
  });

  it('never reports a word the sentence capitalised for grammar', () => {
    expect(detailGaps({
      facts: [fact('f1', 'There was a long delay. The society did nothing.')],
      draft: 'The society did nothing.',
    })).toEqual([]);
  });

  it('never reports a court, a law, a month or a title', () => {
    expect(detailGaps({
      facts: [fact('f1', 'An application under Article 226 was filed before the Allahabad High Court in March 2031, '
        + 'and Shri Vakil appeared for the petitioner.')],
      draft: 'An application was filed before the High Court in March 2031, and counsel appeared for the petitioner.',
    })).toEqual([]);
  });

  it('never reports a name the party register holds', () => {
    expect(detailGaps({
      facts: [fact('f1', 'Ramesh Kumar sold the land to the society.')],
      draft: 'The petitioner sold the land to the society.',
      heldNames: ['Ramesh Kumar'],
    })).toEqual([]);
  });

  it('reads the notes as well as the approved facts', () => {
    const gaps = detailGaps({
      facts: [],
      notes: 'The land is in village Exampur, and the sale was of 2030.',
      draft: 'The land was sold in 2030.',
    });
    expect(gaps.map((gap) => [gap.kind, gap.detail])).toEqual([['place', 'Exampur']]);
    expect(gaps[0]?.factId).toBeNull();
  });

  it('ignores a fact the advocate has not confirmed, because it is never sent', () => {
    expect(detailGaps({
      facts: [fact('f1', 'The land is in village Exampur.', 'proposed')],
      draft: 'The land was sold.',
    })).toEqual([]);
  });

  it('says nothing at all before there is a draft', () => {
    expect(detailGaps({ facts: [fact('f1', 'The land is in village Exampur.')], draft: '' })).toEqual([]);
    expect(detailGaps({ facts: [fact('f1', 'The land is in village Exampur.')], draft: null })).toEqual([]);
  });

  it('shows one line for one detail said twice, and quotes the fact it comes from', () => {
    const gaps = detailGaps({
      facts: [
        fact('f1', 'The land in village Exampur was sold.'),
        fact('f2', 'A second sale of the land in village Exampur followed.'),
      ],
      draft: 'The land was sold.',
    });
    expect(gaps).toHaveLength(1);
    expect(gaps[0]?.factId).toBe('f1');
  });

  it('keeps a detail out of the list while the fact stands as the advocate left it', () => {
    const first = detailGaps({
      facts: [fact('f1', 'The land in village Exampur was sold.')],
      draft: 'The land was sold.',
    });
    const entry = leftOutEntry(first[0]!);
    expect(holdsLeftOut([entry], first[0]!)).toBe(true);
    const again = detailGaps({
      facts: [fact('f1', 'The land in village Exampur was sold.')],
      draft: 'The land was sold.',
      leftOut: [entry],
    });
    expect(again).toEqual([]);
  });

  it('asks again when the fact changes by one letter', () => {
    const first = detailGaps({
      facts: [fact('f1', 'The land in village Exampur was sold.')],
      draft: 'The land was sold.',
    });
    const entry = leftOutEntry(first[0]!);
    const changed = detailGaps({
      facts: [fact('f1', 'The land in village Exampur was sold in 2031.')],
      draft: 'The land was sold.',
      leftOut: [entry],
    });
    expect(changed.map((gap) => gap.detail)).toEqual(['Exampur']);
  });
});
