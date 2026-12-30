// The rejoinder affidavit answers every counter paragraph a confirmed fact answers. Invented words only.
import { describe, expect, it } from 'vitest';
import {
  counterParagraphsInFact, hasPreliminaryToAnswer, leftOutParagraphs, preliminaryParagraphsInFact,
  unansweredCounterParas,
} from './rejoinderCoverage';
import type { Fact, MatterBodyV1, Paragraph, SectionDraft } from './matter';

const AT = '2099-01-01T00:00:00.000Z';
const DOC = 'writ_rejoinder_affidavit';

const fact = (id: string, text: string, status: Fact['status'] = 'confirmed'): Fact =>
  ({ id, text, source: 'advocate', status, quote: null, createdAt: AT });

const para = (id: string, text: string, factIds: string[]): Paragraph =>
  ({ id, text, factIds, basis: null });

const sec = (sectionId: string, paragraphs: Paragraph[]): SectionDraft => ({
  sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null, paragraphs }],
});

const matter = (facts: Fact[], paragraphs: { preliminary?: Paragraph[]; paraWise?: Paragraph[] }): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [], facts, chronology: [], annexures: [], interview: [],
  questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  caseDetails: { deponent: '', court: '', bench: '', caseNumber: '', advocateName: '', advocateEnrolment: '',
    counselFor: 'petitioner', place: '', date: '' },
  sections: {
    ...(paragraphs.preliminary === undefined ? {} : { rejoinder_preliminary: sec('rejoinder_preliminary', paragraphs.preliminary) }),
    ...(paragraphs.paraWise === undefined ? {} : { rejoinder_para_wise: sec('rejoinder_para_wise', paragraphs.paraWise) }),
  },
  docTypeId: DOC,
});

describe('counter paragraphs named by a fact', () => {
  it('reads "paragraph 8 of the counter affidavit" and "counter affidavit para 8"', () => {
    expect(counterParagraphsInFact('In paragraph 8 of the counter affidavit the respondent pleads ration cards.')).toEqual([8]);
    expect(counterParagraphsInFact('The counter affidavit, para 8 denies the inquiry report.')).toEqual([8]);
    expect(counterParagraphsInFact("The counter affidavit's paragraph 8 relies on ration cards.")).toEqual([8]);
  });

  it('reads a list and a range, and Hindi with Devanagari digits', () => {
    expect(counterParagraphsInFact('Paragraphs 4, 6 and 8 of the counter affidavit are denied.')).toEqual([4, 6, 8]);
    expect(counterParagraphsInFact('Paras 4 to 6 of the counter affidavit are admitted.')).toEqual([4, 5, 6]);
    expect(counterParagraphsInFact('प्रति शपथपत्र के पैरा ८ में राशन कार्ड का उल्लेख है।')).toEqual([8]);
  });

  it('is empty for words that name no counter paragraph', () => {
    expect(counterParagraphsInFact('The ration cards were never issued and no inquiry report exists.')).toEqual([]);
  });

  it('reads the preliminary submissions apart from the counter affidavit', () => {
    expect(preliminaryParagraphsInFact('Paragraph 2 of the preliminary submissions of the counter affidavit is wrong.')).toEqual([2]);
    expect(counterParagraphsInFact('Paragraph 2 of the preliminary submissions of the counter affidavit is wrong.')).toEqual([]);
  });

  it('reads Hindi and English lists and ranges, number words, ordinals and long ranges', () => {
    expect(counterParagraphsInFact('प्रति शपथपत्र के पैरा 4 व 6 में राशन कार्ड का उल्लेख है।')).toEqual([4, 6]);
    expect(counterParagraphsInFact('प्रति शपथपत्र के पैरा 4 से 6 में राशन कार्ड का उल्लेख है।')).toEqual([4, 5, 6]);
    expect(preliminaryParagraphsInFact('प्रति शपथपत्र की प्रारंभिक प्रस्तुतियों का पैरा 2 व 4 गलत है।')).toEqual([2, 4]);
    expect(counterParagraphsInFact('Paragraphs 4 AND 6 of the counter affidavit are denied.')).toEqual([4, 6]);
    expect(counterParagraphsInFact('Paras 4 TO 6 of the counter affidavit are denied.')).toEqual([4, 5, 6]);
    expect(counterParagraphsInFact('Paragraphs 4 THROUGH 6 of the counter affidavit are denied.')).toEqual([4, 5, 6]);
    expect(counterParagraphsInFact('Paragraph number 4 of the counter affidavit is denied.')).toEqual([4]);
    expect(counterParagraphsInFact('प्रति शपथपत्र का पैरा संख्या 4 गलत है।')).toEqual([4]);
    expect(counterParagraphsInFact('The 4th paragraph of the counter affidavit is denied.')).toEqual([4]);
    expect(counterParagraphsInFact('Paragraphs 1 to 70 of the counter affidavit are denied.')).toEqual(
      Array.from({ length: 70 }, (_, at) => at + 1));
    // A range past the cap (300) is not read.
    expect(counterParagraphsInFact('Paragraphs 1 to 400 of the counter affidavit are denied.')).toEqual([]);
  });
});

describe('unansweredCounterParas', () => {
  const facts = [
    fact('f4', 'Counter paragraph 4 denies the possession of the plot.'),
    fact('f6', 'Counter paragraph 6 says the notice was served.'),
    fact('f8', 'Counter paragraph 8 relies on ration cards; no inquiry report exists.'),
    fact('f9', 'A proposed fact answering counter paragraph 9.', 'proposed'),
  ];

  it('names counter paragraph 8 when the draft answers only 4 and 6', () => {
    const m = matter(facts, { paraWise: [
      para('p1', 'That paragraph 4 of the counter affidavit is denied.', ['f4']),
      para('p2', 'That the notice was served as stated.', ['f6']),
    ] });
    expect(unansweredCounterParas(m)).toEqual([8]);
  });

  it('is quiet when the draft rests on the fact about paragraph 8 too', () => {
    const m = matter(facts, { paraWise: [
      para('p1', 'That paragraph 4 of the counter affidavit is denied.', ['f4']),
      para('p2', 'That the notice was served as stated.', ['f6']),
      para('p3', 'That the ration cards are denied and no inquiry report exists.', ['f8']),
    ] });
    expect(unansweredCounterParas(m)).toEqual([]);
  });

  it('never counts an unconfirmed fact, and says nothing while the rejoinder has no draft', () => {
    const confirmedOnly = matter([{ ...facts[2]!, status: 'proposed' }], { paraWise: [para('p1', 'Denied.', ['f4'])] });
    expect(unansweredCounterParas(confirmedOnly)).toEqual([]);
    expect(unansweredCounterParas(matter(facts, {}))).toEqual([]);
  });

  it('says nothing for another document type', () => {
    const m = { ...matter(facts, { paraWise: [para('p1', 'Denied.', ['f4'])] }), docTypeId: 'counter_affidavit' as const };
    expect(unansweredCounterParas(m)).toEqual([]);
  });

  it('counts a paragraph answered by resting on a fact only when that fact names that one number and the paragraph stands in its own section', () => {
    const shared = [fact('f8', 'Paragraphs 4, 6 and 8 of the counter affidavit rest on the same ration card.')];
    // Only paragraph 4 is named and rests on the fact: 6 and 8 are still unanswered.
    const oneName = [{ ...shared[0]!, text: 'Counter paragraph 8 relies on ration cards.' }];
    expect(unansweredCounterParas(matter(shared, { paraWise: [para('p1', 'That paragraph 4 of the counter affidavit is denied.', ['f8'])] })))
      .toEqual([6, 8]);
    expect(unansweredCounterParas(matter(oneName, { paraWise: [para('p1', 'That the ration cards are denied.', ['f9'])] })))
      .toEqual([8]);
    expect(unansweredCounterParas(matter(oneName, { paraWise: [para('p1', 'That the ration cards are denied.', ['f8'])] })))
      .toEqual([]);
    // A preliminary paragraph resting on the fact does not answer the counter paragraph.
    expect(unansweredCounterParas(matter(oneName, { preliminary: [para('p1', 'That the preliminary submissions are denied.', ['f8'])] })))
      .toEqual([8]);
    // A printed paragraph that names the very number answers it, whatever fact it rests on.
    expect(unansweredCounterParas(matter(oneName, { paraWise: [para('p1', 'That paragraph number 8 of the counter affidavit is denied.', ['f9'])] })))
      .toEqual([]);
  });
});

describe('hasPreliminaryToAnswer', () => {
  it('is false when no confirmed fact names a preliminary submission', () => {
    expect(hasPreliminaryToAnswer(matter([fact('f4', 'Counter paragraph 4 denies the plot.')], {}))).toBe(false);
    expect(hasPreliminaryToAnswer(matter([fact('f2', 'Preliminary submissions paragraph 2 is wrong.')], {}))).toBe(true);
  });
});

describe('leftOutParagraphs', () => {
  it('reads back the words and the reason a dropped paragraph left on the section', async () => {
    const { enforceGrounding } = await import('./grounding');
    const { parseSectionOutput } = await import('./grounding');
    const facts = new Map([['f8', 'Counter paragraph 8 relies on ration cards; no inquiry report exists.']]);
    const parsed = parseSectionOutput(JSON.stringify({ paragraphs: [
      { id: 'new-1', text: 'The ration cards were issued on 1 January 2099.', factIds: ['f8'] },
    ], questions: [] }));
    expect(parsed).not.toBeNull();
    const grounded = enforceGrounding(parsed!, { sectionId: 'rejoinder_para_wise', requiresFacts: true, facts,
      knownTokens: new Set(), existingIds: new Set(), now: AT, newId: () => 'q1' });
    expect(grounded.paragraphs).toEqual([]);
    const m = { ...matter([fact('f8', 'Counter paragraph 8 relies on ration cards; no inquiry report exists.')], {}),
      questions: grounded.questions };
    expect(leftOutParagraphs(m, 'rejoinder_para_wise')).toEqual([
      { text: 'The ration cards were issued on 1 January 2099.', reason: 'unsupported_date' },
    ]);
  });

  it('reads the dropped paragraph whole through quotes in it, and the citation by its words', () => {
    const base = { sectionId: 'rejoinder_para_wise' as const, status: 'open' as const, factKey: null, answer: null,
      answeredAt: null, createdAt: AT };
    const questions = [
      { ...base, id: 'q1', origin: 'grounding' as const,
        text: 'A drafted paragraph was left out: "He said "Go.". That is all.". It gave no fact to stand on. Please amend the facts or write this paragraph yourself.',
        leftOutReason: 'no_fact' as const },
      { ...base, id: 'q2', origin: 'citation' as const,
        text: 'A citation was removed because it is not on the authorities list: Invented v Invented, 2099 SCC 7. Add it to the list, or take the reference out.',
        leftOutReason: 'citation_not_listed' as const },
      { ...base, id: 'q3', origin: 'citation' as const,
        text: 'A citation marker was removed because it could not be checked: [[AUTH_1#P_2]]. Add the authority and its passage again, or take the reference out.',
        leftOutReason: 'citation_marker' as const },
    ];
    const m = { ...matter([fact('f8', 'A fact.')], {}), questions };
    expect(leftOutParagraphs(m, 'rejoinder_para_wise')).toEqual([
      { text: 'He said "Go.". That is all.', reason: 'no_fact' },
      { text: 'Invented v Invented, 2099 SCC 7', reason: 'citation_not_listed' },
      { text: '[[AUTH_1#P_2]]', reason: 'citation_marker' },
    ]);
  });
});
