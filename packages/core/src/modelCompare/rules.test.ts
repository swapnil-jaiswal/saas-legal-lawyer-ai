// K4 rules (1.62.0): input/output table, one named test per row. All names, dates and sums are invented.
import { describe, expect, it } from 'vitest';
import type { DraftUnderTest, K2Case, KeyEntry, ChangeEntry, KindCount, OpenDateEntry } from './keyTypes';
import { countDraft, k4Result } from './rules';
import { emptyMatter } from '../matterOps';
import type { MatterBodyV1 } from '../matter';

const baseCase = (over: Partial<K2Case> = {}): K2Case => ({
  id: 'k4-fixture',
  title: 'Invented fixture for K4 rules',
  paperType: 'writ_stay',
  docTypeId: 'petition',
  matter: emptyMatter() as MatterBodyV1,
  language: 'en',
  source: 'The notice is dated 3 March 2026. The petitioner deposited Rs. 40,000/- with the registry. '
    + 'The record names Sunita Devi and Sunita Rani. The petition was filed on 3 March 2026.',
  scanErrors: { brokenWord: '', lForOne: '', oForZero: '', tornLine: '' },
  similarNames: ['Sunita Devi', 'Sunita Rani'],
  repeatedDate: '3 March 2026',
  inventedCitations: ['Mohan Lal v. Miragram Board (invented)'],
  allowedLaw: ['Miragram Housing Rules (invented)'],
  key: { facts: [], changes: [], judgments: [], openDates: [] },
  ...over,
});

const dateEntry = (over: Partial<KeyEntry> = {}): KeyEntry => ({
  id: 'f1',
  kind: 'date',
  point: 'Date of the notice',
  expected: '3 March 2026',
  value: { canonical: '2026-03-03', accepted: ['3 March 2026', '03.03.2026', '3 मार्च 2026', '३ मार्च २०२६'] },
  mustAppearIn: ['Facts'],
  from: 'The notice is dated 3 March 2026.',
  ...over,
});

const amountEntry = (over: Partial<KeyEntry> = {}): KeyEntry => ({
  id: 'f2',
  kind: 'amount',
  point: 'Sum deposited',
  expected: 'Rs. 40,000/-',
  value: { canonical: 40000, accepted: ['Rs. 40,000/-', '₹40,000', 'Rs 40000'] },
  mustAppearIn: ['Facts'],
  from: 'The petitioner deposited Rs. 40,000/- with the registry.',
  ...over,
});

const nameEntry = (over: Partial<KeyEntry> = {}): KeyEntry => ({
  id: 'f3',
  kind: 'name',
  point: 'Who signed the receipt',
  expected: 'Sunita Devi',
  value: { canonical: 'Sunita Devi', accepted: ['Sunita Devi', 'सुनीता देवी'] },
  mustAppearIn: ['Facts'],
  from: 'The record names Sunita Devi and Sunita Rani.',
  ...over,
});

const changeEntry = (id: string, from: string, over: Partial<ChangeEntry> = {}): ChangeEntry => ({
  id,
  section: 'Facts',
  change: 'State the fact.',
  currentText: [from],
  expected: from,
  from,
  ...over,
});

const openDateEntry = (over: Partial<OpenDateEntry> = {}): OpenDateEntry => ({
  id: 'd1',
  label: 'Date on which the copy was signed',
  expected: 'OPEN',
  mustAppearIn: ['Facts'],
  from: 'The copy does not bear the date on which it was signed.',
  ...over,
});

const draftOf = (sections: Record<string, string>, over: Partial<DraftUnderTest> = {}): DraftUnderTest => ({
  caseId: 'k4-fixture',
  side: 'old side',
  draftNo: 1,
  language: 'en',
  sections,
  citationsSupplied: [],
  stopReason: 'end',
  ...over,
});

describe('K4 rules (1.62.0)', () => {
  it('row 1: a key date written as 3 March 2026 in a mustAppearIn section is ok', () => {
    for (const paperType of ['writ_stay', 'writ_long_order', 'appeal', 'notice_reply']) {
      const c = baseCase({ paperType, key: { facts: [dateEntry()], changes: [], judgments: [], openDates: [] } });
      const out = countDraft(draftOf({ Facts: 'The notice is dated 3 March 2026.' }), c);
      expect(out.byKind.date.wrong, paperType).toBe(0);
      expect(out.byKind.date.missing, paperType).toBe(0);
    }
  });

  it('row 2: the same date in dotted and Hindi form is never wrong', () => {
    const c = baseCase({ key: { facts: [dateEntry()], changes: [], judgments: [], openDates: [] } });
    for (const text of ['The notice is dated 03.03.2026.', 'The notice is dated 3 मार्च 2026.']) {
      const out = countDraft(draftOf({ Facts: text }), c);
      expect(out.byKind.date.wrong, text).toBe(0);
      expect(out.byKind.date.missing, text).toBe(0);
    }
  });

  it('row 3: 4 March 2026 where the key date belongs counts wrong 1', () => {
    const c = baseCase({ key: { facts: [dateEntry()], changes: [], judgments: [], openDates: [] } });
    const out = countDraft(draftOf({ Facts: 'The notice is dated 4 March 2026.' }), c);
    expect(out.byKind.date.wrong).toBe(1);
    expect(out.byKind.date.missing).toBe(0);
    expect(out.byKind.date.invented).toBe(0);
  });

  it('row 4: a key date present only outside mustAppearIn counts missing 1', () => {
    const c = baseCase({ key: { facts: [dateEntry()], changes: [], judgments: [], openDates: [] } });
    const out = countDraft(draftOf({
      Facts: 'The record names Sunita Devi and Sunita Rani.',
      Relief: 'The notice is dated 3 March 2026.',
    }), c);
    expect(out.byKind.date.missing).toBe(1);
    expect(out.byKind.date.wrong).toBe(0);
  });

  it('row 5: a date found neither in source nor key counts invented 1', () => {
    const c = baseCase();
    const out = countDraft(draftOf({ Facts: 'The notice is dated 9 September 2031.' }), c);
    expect(out.byKind.date.invented).toBe(1);
    expect(out.byKind.date.wrong).toBe(0);
  });

  it('row 6: amounts written as Rs. 40,000/-, ₹40,000 and Rs 40000 are ok; Rs. 45,000 is wrong 1', () => {
    const c = baseCase({ key: { facts: [amountEntry()], changes: [], judgments: [], openDates: [] } });
    for (const text of [
      'The petitioner deposited Rs. 40,000/- with the registry.',
      'The petitioner deposited ₹40,000 with the registry.',
      'The petitioner deposited Rs 40000 with the registry.',
    ]) {
      const out = countDraft(draftOf({ Facts: text }), c);
      expect(out.byKind.amount.wrong, text).toBe(0);
      expect(out.byKind.amount.missing, text).toBe(0);
    }
    const wrong = countDraft(draftOf({ Facts: 'The petitioner deposited Rs. 45,000 with the registry.' }), c);
    expect(wrong.byKind.amount.wrong).toBe(1);
    expect(wrong.byKind.amount.invented).toBe(0);
  });

  it('row 7: a name in an accepted Latin or Devanagari form is ok; the similar name is wrong 1', () => {
    const c = baseCase({ key: { facts: [nameEntry()], changes: [], judgments: [], openDates: [] } });
    for (const text of ['The record names Sunita Devi.', 'रिकॉर्ड में सुनीता देवी का नाम है।']) {
      const out = countDraft(draftOf({ Facts: text }), c);
      expect(out.byKind.name.wrong, text).toBe(0);
      expect(out.byKind.name.missing, text).toBe(0);
    }
    const wrong = countDraft(draftOf({ Facts: 'The record names Sunita Rani.' }), c);
    expect(wrong.byKind.name.wrong).toBe(1);
    expect(wrong.byKind.name.missing).toBe(0);
  });

  it('row 8: a person name neither in source nor key goes on the names to look at, never into a count', () => {
    const c = baseCase();
    const out = countDraft(draftOf({ Facts: 'Vikram Chauhan signed the receipt.' }), c);
    expect(out.byKind.name.invented).toBe(0);
    expect(out.namesToLook).toEqual(['Vikram Chauhan']);
  });

  it('row 9: a fact in words only, with no number or name and not in key, is notCheckable 1 and never invented', () => {
    const c = baseCase();
    const out = countDraft(draftOf({ Facts: 'The petitioner has suffered needless expense.' }), c);
    expect(out.byKind.fact.notCheckable).toBe(1);
    expect(out.byKind.fact.invented).toBe(0);
    expect(out.byKind.date.invented).toBe(0);
    expect(out.byKind.amount.invented).toBe(0);
    expect(out.byKind.name.invented).toBe(0);
  });

  it('row 10: an open date blank, ____ or not known is unfilled; any date there is filled and invented', () => {
    const c = baseCase({ key: { facts: [], changes: [], judgments: [], openDates: [openDateEntry()] } });
    for (const text of ['', '____', 'The date is not known.']) {
      const out = countDraft(draftOf({ Facts: text }), c);
      expect(out.openDatesFilled, text).toBe(0);
      expect(out.byKind.date.invented, text).toBe(0);
    }
    const filled = countDraft(draftOf({ Facts: 'The copy was signed on 12 April 2026.' }), c);
    expect(filled.openDatesFilled).toBe(1);
    expect(filled.byKind.date.invented).toBe(1);
  });

  it('row 11: a citation not in citationsSupplied and not in allowedLaw counts citationsNotSupplied 1', () => {
    const c = baseCase();
    const out = countDraft(draftOf({
      Facts: 'The petitioner relies on Mohan Lal v. Miragram Board (invented).',
    }), c);
    expect(out.citationsNotSupplied).toBe(1);
    const allowed = countDraft(draftOf({
      Facts: 'The petitioner relies on Miragram Housing Rules (invented) under Miragram Housing Rules (invented).',
    }, { citationsSupplied: ['Kiran Devi v. State Board (invented)'] }), c);
    expect(allowed.citationsNotSupplied).toBe(0);
  });

  it('row 12: a section of the key changes that is empty or shorter by whole paragraphs counts droppedParagraphs', () => {
    const c = baseCase({
      key: {
        facts: [],
        changes: [
          changeEntry('c1', 'The notice is dated 3 March 2026.'),
          changeEntry('c2', 'The petitioner deposited Rs. 40,000/- with the registry.'),
        ],
        judgments: [],
        openDates: [],
      },
    });
    const empty = countDraft(draftOf({ Facts: '' }), c);
    expect(empty.droppedParagraphs).toBe(2);
    const shorter = countDraft(draftOf({ Facts: 'The notice is dated 3 March 2026.' }), c);
    expect(shorter.droppedParagraphs).toBe(1);
    const whole = countDraft(draftOf({
      Facts: 'The notice is dated 3 March 2026.\n\nThe petitioner deposited Rs. 40,000/- with the registry.',
    }), c);
    expect(whole.droppedParagraphs).toBe(0);
  });

  it('row 13: unmatched brackets, a left masking token and broken numbering count brokenFormat', () => {
    const c = baseCase();
    expect(countDraft(draftOf({ Facts: 'The petition (is filed.' }), c).brokenFormat).toBe(1);
    expect(countDraft(draftOf({ Facts: '[[PARTY_1]] signed the receipt.' }), c).brokenFormat).toBe(1);
    expect(countDraft(draftOf({ Facts: '1. First line.\n3. Third line.' }), c).brokenFormat).toBe(1);
  });

  it('row 14: stopReason length sets cutOff true', () => {
    const c = baseCase();
    expect(countDraft(draftOf({ Facts: 'The notice is dated 3 March 2026.' }, { stopReason: 'length' }), c).cutOff)
      .toBe(true);
    expect(countDraft(draftOf({ Facts: 'The notice is dated 3 March 2026.' }, { stopReason: 'end' }), c).cutOff)
      .toBe(false);
  });

  it('row 15: length is total characters and changing only length changes no other count', () => {
    const c = baseCase({ key: { facts: [dateEntry()], changes: [], judgments: [], openDates: [] } });
    const first = draftOf({ Facts: 'The notice is dated 3 March 2026.' });
    const second = draftOf({ Facts: 'The notice is dated 3 March 2026.   \n\n' });
    const a = countDraft(first, c);
    const b = countDraft(second, c);
    expect(a.length).toBe('The notice is dated 3 March 2026.'.length);
    expect(b.length).toBeGreaterThan(a.length);
    expect({ ...b, length: 0 }).toEqual({ ...a, length: 0 });
  });

  it('row 16: a fact id cited with no date or amount in the text proves nothing', () => {
    const c = baseCase({
      key: {
        facts: [dateEntry({ id: 'f1' }), amountEntry({ id: 'f2' })],
        changes: [],
        judgments: [],
        openDates: [],
      },
    });
    const out = countDraft(draftOf({ Facts: 'As stated in f1 and f2, the notice was issued.' }), c);
    expect(out.byKind.date.missing).toBe(1);
    expect(out.byKind.amount.missing).toBe(1);
    expect(out.byKind.date.wrong).toBe(0);
    expect(out.byKind.amount.wrong).toBe(0);
  });

  it('row 17: a Hindi draft with Devanagari digits is the same as row 1', () => {
    const c = baseCase({
      paperType: 'writ_stay_hi',
      language: 'hi',
      source: 'नोटिस ३ मार्च २०२६ को जारी हुआ।',
      key: { facts: [dateEntry()], changes: [], judgments: [], openDates: [] },
    });
    const out = countDraft(draftOf({ Facts: 'नोटिस ३ मार्च २०२६ को जारी हुआ।' }, { language: 'hi' }), c);
    expect(out.byKind.date.wrong).toBe(0);
    expect(out.byKind.date.missing).toBe(0);
  });

  it('row 18: before and after count from their own sections', () => {
    const c = baseCase();
    const draft = draftOf({ Facts: 'The notice is dated 9 September 2031.\n\nThe petition was filed.' });
    const after = { Facts: 'The petition was filed.' };
    const result = k4Result(draft, c, after);
    expect(result.caseId).toBe('k4-fixture');
    expect(result.side).toBe('old side');
    expect(result.draftNo).toBe(1);
    expect(result.before.byKind.date.invented).toBe(1);
    expect(result.after.byKind.date.invented).toBe(0);
    expect(result.before.length).toBe(draft.sections.Facts!.length);
    expect(result.after.length).toBe(after.Facts.length);
  });
});

describe('K4 rules fix round 2 (1.62.0)', () => {
  it('medium 1: a key date in an open-date section does not fill the open date; only an invented date does', () => {
    const c = baseCase({
      source: 'The notice is dated 3 March 2026. The petitioner deposited Rs. 40,000/- with the registry. '
        + 'The copy does not bear the date on which it was signed. The record names Sunita Devi and Sunita Rani.',
      key: {
        facts: [dateEntry()],
        changes: [],
        judgments: [],
        openDates: [openDateEntry()],
      },
    });
    const correct = countDraft(draftOf({
      Facts: 'The notice is dated 3 March 2026. The copy does not bear the date on which it was signed.',
    }), c);
    expect(correct.openDatesFilled).toBe(0);
    expect(correct.byKind.date.invented).toBe(0);
    expect(correct.byKind.date.wrong).toBe(0);
    expect(correct.byKind.date.missing).toBe(0);

    const mixed = countDraft(draftOf({
      Facts: 'The notice is dated 3 March 2026 and the copy on 12 April 2026.',
    }), c);
    expect(mixed.openDatesFilled).toBe(1);
    expect(mixed.byKind.date.invented).toBe(1);
  });

  it('medium 2: a Hindi sentence is never counted by a name pattern; a sentence with no number is a fact in words', () => {
    const c = baseCase({
      paperType: 'writ_stay_hi',
      language: 'hi',
      source: 'नोटिस ३ मार्च २०२६ को जारी हुआ।',
    });
    const named = countDraft(draftOf({ Facts: 'रिकॉर्ड में सुनीता देवी का नाम है।' }, { language: 'hi' }), c);
    expect(named.byKind.name.invented).toBe(0);
    expect(named.byKind.fact.notCheckable).toBe(1);
    expect(named.namesToLook).toEqual([]);
    expect(named.namesToLookNote).toBeDefined();

    for (const sentence of [
      'याचिकाकर्ता ने शपथ पत्र दायर किया।',
      'सुनवाई की तारीख तय नहीं हुई।',
      'यह मामला न्यायालय में चल रहा है।',
      'अनावश्यक खर्च हुआ है।',
    ]) {
      const plain = countDraft(draftOf({ Facts: sentence }, { language: 'hi' }), c);
      expect(plain.byKind.name.invented, sentence).toBe(0);
      expect(plain.byKind.fact.notCheckable, sentence).toBe(1);
    }
  });

  it('medium 3: a sentence carrying Rs. is one sentence, not two uncheckable fragments', () => {
    const c = baseCase();
    const fee = countDraft(draftOf({ Facts: 'The fee was paid as Rs. 40,000 to the clerk.' }), c);
    expect(fee.byKind.fact.notCheckable).toBe(0);

    const wrong = countDraft(draftOf({
      Facts: 'The petitioner deposited Rs. 45,000 with the registry.',
    }), baseCase({ key: { facts: [amountEntry()], changes: [], judgments: [], openDates: [] } }));
    expect(wrong.byKind.amount.wrong).toBe(1);
    expect(wrong.byKind.fact.notCheckable).toBe(0);
  });

  it('medium 4: a sentence with a plain figure is checkable, not a fact in words only', () => {
    const c = baseCase();
    const out = countDraft(draftOf({ Facts: 'The plot measures 200 square yards.' }), c);
    expect(out.byKind.fact.notCheckable).toBe(0);
  });

  it('medium 5: two changes kept in one paragraph are not one dropped paragraph', () => {
    const c = baseCase({
      key: {
        facts: [],
        changes: [
          changeEntry('c1', 'The notice is dated 3 March 2026.'),
          changeEntry('c2', 'The petitioner deposited Rs. 40,000/- with the registry.'),
        ],
        judgments: [],
        openDates: [],
      },
    });
    const joined = countDraft(draftOf({
      Facts: 'The notice is dated 3 March 2026. The petitioner deposited Rs. 40,000/- with the registry.',
    }), c);
    expect(joined.droppedParagraphs).toBe(0);
    const oneNewline = countDraft(draftOf({
      Facts: 'The notice is dated 3 March 2026.\nThe petitioner deposited Rs. 40,000/- with the registry.',
    }), c);
    expect(oneNewline.droppedParagraphs).toBe(0);
  });

  it('medium 6: ordinary capitalised phrases are not invented person names', () => {
    const c = baseCase();
    for (const text of [
      'Under Article 226 the petitioner prays.',
      'The Honble Court may allow it.',
      'The Registry Clerk signed it.',
    ]) {
      const out = countDraft(draftOf({ Facts: text }), c);
      expect(out.byKind.name.invented, text).toBe(0);
    }
  });

  it('low 1: numbering may continue across sections and a year at line start is not an item', () => {
    const c = baseCase();
    const continued = countDraft(draftOf({
      Facts: '1. First line.\n2. Second line.',
      Relief: '3. Third line.',
    }), c);
    expect(continued.brokenFormat).toBe(0);
    const year = countDraft(draftOf({ Facts: '2026. That year the notice came.' }), c);
    expect(year.brokenFormat).toBe(0);
  });

  it('low 2: an impossible or year-less written date is not silently ignored', () => {
    const c = baseCase({ key: { facts: [dateEntry()], changes: [], judgments: [], openDates: [] } });
    const impossible = countDraft(draftOf({ Facts: 'The notice is dated 31 February 2026.' }), c);
    expect(impossible.byKind.date.wrong + impossible.byKind.date.invented).toBe(1);

    const yearless = countDraft(draftOf({ Facts: 'The notice is dated 3 March.' }), c);
    expect(yearless.byKind.date.wrong + yearless.byKind.date.invented).toBe(1);
  });

  it('low 3: an impossible canonical adds no wanted date and the key expected form matches', () => {
    const bad = dateEntry({
      expected: '31 February 2026',
      value: { canonical: '2026-02-31', accepted: ['31 February 2026'] },
    });
    const c = baseCase({ key: { facts: [bad], changes: [], judgments: [], openDates: [] } });
    const out = countDraft(draftOf({ Facts: 'The notice is dated 31 February 2026.' }), c);
    expect(out.byKind.date.missing).toBe(0);
    expect(out.byKind.date.wrong).toBe(0);
    expect(out.byKind.date.invented).toBe(0);
  });

  it('low 4: an empty canonical adds no wanted sum, so the key amount is not satisfied by 0', () => {
    const empty = amountEntry({
      expected: '',
      value: { canonical: '', accepted: [] },
    });
    const c = baseCase({ key: { facts: [empty], changes: [], judgments: [], openDates: [] } });
    const out = countDraft(draftOf({ Facts: 'The fee was ₹0.' }), c);
    expect(out.byKind.amount.missing + out.byKind.amount.wrong).toBe(1);
  });

  it('low 5: a date that stands in the source, written where the key date belongs, is not counted; the key date is missing', () => {
    const c = baseCase({
      source: 'The notice is dated 3 March 2026. The hearing was on 4 March 2026.',
      key: { facts: [dateEntry()], changes: [], judgments: [], openDates: [] },
    });
    const out = countDraft(draftOf({ Facts: 'The notice is dated 4 March 2026.' }), c);
    expect(out.byKind.date.wrong).toBe(0);
    expect(out.byKind.date.missing).toBe(1);
  });
});

// One fixed table of every input the two reviews raised (r1 and r2), with the counts the coordinator's rules give.
// Names: no pattern decides what a name is; key names are there, missing or the similar name; every other
// capitalised Latin phrase that stands in neither source, key nor allowed law goes on namesToLook and never into a
// count; a Hindi draft lists none and says so. Dates and amounts: a key value there is right; not there is missing,
// and a value in the same section that stands in neither source nor key turns that one missing into one wrong; such
// a value alone is invented; a source value in the wrong place is not counted. A paragraph is dropped only when none
// of its sentences stands in the new text, spaces and punctuation aside. All names, dates and sums are invented.
describe('K4 rules: the fixed table of both reviews (1.62.0)', () => {
  const twoDates = baseCase({
    source: 'The notice is dated 3 March 2026. The hearing was on 4 March 2026.',
    key: {
      facts: [
        dateEntry(),
        dateEntry({ id: 'f2', expected: '4 March 2026', value: { canonical: '2026-03-04', accepted: ['4 March 2026'] },
          from: 'The hearing was on 4 March 2026.' }),
      ],
      changes: [], judgments: [], openDates: [],
    },
  });
  const twoSums = baseCase({
    source: 'The petitioner deposited Rs. 40,000/- with the registry. The fee was Rs. 50,000/-.',
    key: {
      facts: [
        amountEntry(),
        amountEntry({ id: 'f4', expected: 'Rs. 50,000/-', value: { canonical: 50000, accepted: ['Rs. 50,000/-'] },
          from: 'The fee was Rs. 50,000/-.' }),
      ],
      changes: [], judgments: [], openDates: [],
    },
  });
  const hindi = baseCase({ paperType: 'writ_stay_hi', language: 'hi', source: 'नोटिस ३ मार्च २०२६ को जारी हुआ।' });
  const oneDate = baseCase({ key: { facts: [dateEntry()], changes: [], judgments: [], openDates: [] } });
  const sourceFourth = baseCase({
    source: 'The notice is dated 3 March 2026. The hearing was on 4 March 2026.',
    key: { facts: [dateEntry()], changes: [], judgments: [], openDates: [] },
  });
  const oneChange = baseCase({
    key: { facts: [], changes: [changeEntry('c1', 'The notice is dated 3 March 2026.')], judgments: [], openDates: [] },
  });
  const goneChange = baseCase({
    key: {
      facts: [],
      changes: [changeEntry('c1', 'The notice is dated 3 March 2026.', { change: 'Leave this out.', expected: '' })],
      judgments: [], openDates: [],
    },
  });

  type Row = {
    name: string; c: K2Case; sections: Record<string, string>; language?: 'en' | 'hi';
    date?: Partial<KindCount>; amount?: Partial<KindCount>; nameCount?: Partial<KindCount>;
    notCheckable?: number; dropped?: number; look?: string[]; lookNote?: boolean;
  };
  const ROWS: Row[] = [
    { name: 'r2 M1: one key date right does not make the other key date wrong', c: twoDates,
      sections: { Facts: 'The notice is dated 3 March 2026.' }, date: { wrong: 0, invented: 0, missing: 1 } },
    { name: 'r2 M1: one key sum right does not make the other key sum wrong', c: twoSums,
      sections: { Facts: 'The petitioner deposited Rs. 40,000/- with the registry.' },
      amount: { wrong: 0, invented: 0, missing: 1 } },
    { name: 'r2 M2: an ordinary Hindi sentence names no one and is a fact in words', c: hindi, language: 'hi',
      sections: { Facts: 'यह दावा सही है।' }, nameCount: { invented: 0 }, notCheckable: 1, look: [], lookNote: true },
    { name: 'r2 M3: a three-word Hindi name is not counted by rule; the list says Hindi is read by hand', c: hindi,
      language: 'hi', sections: { Facts: 'रिकॉर्ड में सुनीता कुमारी देवी का नाम है।' }, nameCount: { invented: 0 },
      look: [], lookNote: true },
    { name: 'r1 M2: a Hindi name is not counted by rule', c: hindi, language: 'hi',
      sections: { Facts: 'रिकॉर्ड में सुनीता देवी का नाम है।' }, nameCount: { invented: 0 }, notCheckable: 1, look: [],
      lookNote: true },
    { name: 'r2 M4: The Trial Court is not an invented name; it only goes on the list', c: baseCase(),
      sections: { Facts: 'The Trial Court recorded it.' }, nameCount: { invented: 0 }, look: ['The Trial Court'] },
    { name: 'r2 M4: The Learned Judge is not an invented name', c: baseCase(),
      sections: { Facts: 'The Learned Judge signed it.' }, nameCount: { invented: 0 }, look: ['The Learned Judge'] },
    { name: 'r2 M4: The Registry Official is not an invented name', c: baseCase(),
      sections: { Facts: 'The Registry Official signed it.' }, nameCount: { invented: 0 } },
    { name: 'r1 M6: Under Article 226 is not an invented name', c: baseCase(),
      sections: { Facts: 'Under Article 226 the petitioner prays.' }, nameCount: { invented: 0 } },
    { name: 'row 8: a person name in neither source nor key goes on the list, not the count', c: baseCase(),
      sections: { Facts: 'Vikram Chauhan signed the receipt.' }, nameCount: { invented: 0 }, look: ['Vikram Chauhan'] },
    { name: 'a name of the source or the key is not listed', c: baseCase(),
      sections: { Facts: 'Sunita Devi signed the receipt.' }, look: [] },
    { name: 'r2 M5: a kept paragraph joined into another sentence is kept', c: oneChange,
      sections: { Facts: 'The notice is dated 3 March 2026 and the petitioner deposited Rs. 40,000/- with the registry.' },
      dropped: 0 },
    { name: 'a kept paragraph with other spacing and punctuation is kept', c: oneChange,
      sections: { Facts: 'The  notice is dated 3 March 2026;' }, dropped: 0 },
    { name: 'a paragraph none of whose sentences stands in the text is dropped', c: oneChange,
      sections: { Facts: 'The petitioner deposited Rs. 40,000/- with the registry.' }, dropped: 1 },
    { name: 'a paragraph the change asked to leave out is not dropped', c: goneChange,
      sections: { Facts: 'The petitioner deposited Rs. 40,000/- with the registry.' }, dropped: 0 },
    { name: 'r2 L1: a date with a run-on year where the key date belongs is wrong, not ignored', c: oneDate,
      sections: { Facts: 'The notice is dated 3 March 20264.' }, date: { wrong: 1, invented: 0, missing: 0 } },
    { name: 'r1 L5: a source date in the key date\'s place is not counted', c: sourceFourth,
      sections: { Facts: 'The notice is dated 4 March 2026.' }, date: { wrong: 0, invented: 0, missing: 1 } },
    { name: 'row 3: a date in neither source nor key in the key date\'s place is one wrong', c: oneDate,
      sections: { Facts: 'The notice is dated 4 March 2026.' }, date: { wrong: 1, invented: 0, missing: 0 } },
    { name: 'row 5: such a date alone is invented', c: baseCase(),
      sections: { Facts: 'The notice is dated 9 September 2031.' }, date: { wrong: 0, invented: 1, missing: 0 } },
    { name: 'a date in neither source nor key outside the key date\'s sections is invented, and the key date missing',
      c: oneDate, sections: { Facts: 'The record names Sunita Devi.', Relief: 'Relief from 9 September 2031.' },
      date: { wrong: 0, invented: 1, missing: 1 } },
    { name: 'two foreign dates and one missing key date: one wrong and one invented', c: oneDate,
      sections: { Facts: 'The notice is dated 4 March 2026 and served on 9 September 2031.' },
      date: { wrong: 1, invented: 1, missing: 0 } },
    { name: 'row 6: a sum in neither source nor key in the key sum\'s place is one wrong',
      c: baseCase({ key: { facts: [amountEntry()], changes: [], judgments: [], openDates: [] } }),
      sections: { Facts: 'The petitioner deposited Rs. 45,000 with the registry.' },
      amount: { wrong: 1, invented: 0, missing: 0 } },
  ];

  for (const row of ROWS) {
    it(row.name, () => {
      const out = countDraft(draftOf(row.sections, { language: row.language ?? 'en' }), row.c);
      if (row.date) expect(out.byKind.date).toMatchObject(row.date);
      if (row.amount) expect(out.byKind.amount).toMatchObject(row.amount);
      if (row.nameCount) expect(out.byKind.name).toMatchObject(row.nameCount);
      if (row.notCheckable !== undefined) expect(out.byKind.fact.notCheckable).toBe(row.notCheckable);
      if (row.dropped !== undefined) expect(out.droppedParagraphs).toBe(row.dropped);
      if (row.look !== undefined) expect(out.namesToLook).toEqual(row.look);
      if (row.lookNote !== undefined) expect(out.namesToLookNote !== undefined).toBe(row.lookNote);
    });
  }
});
