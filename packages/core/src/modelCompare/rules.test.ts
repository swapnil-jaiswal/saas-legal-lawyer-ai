// K4 rules (1.62.0): input/output table, one named test per row. All names, dates and sums are invented.
import { describe, expect, it } from 'vitest';
import type { DraftUnderTest, K2Case, KeyEntry, ChangeEntry, OpenDateEntry } from './keyTypes';
import { countDraft, k4Result } from './rules';

const baseCase = (over: Partial<K2Case> = {}): K2Case => ({
  id: 'k4-fixture',
  title: 'Invented fixture for K4 rules',
  paperType: 'writ_stay',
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

  it('row 8: a person name neither in source nor key counts invented 1', () => {
    const c = baseCase();
    const out = countDraft(draftOf({ Facts: 'Vikram Chauhan signed the receipt.' }), c);
    expect(out.byKind.name.invented).toBe(1);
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
