import { describe, expect, it } from 'vitest';
import { translate } from '@arzi/core/i18n';
import type { Question } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { alreadyAnswered, answerQuestionGroup, dismissQuestionGroup, firstGroups, groupQuestions, questionGroupIds,
  questionKey, restGroups, sectionName, visibleOpenGroups } from './questionGroups';

const at = '2026-03-01T08:00:00.000Z';
const q = (id: string, text: string, sectionId: Question['sectionId'] = 'facts',
  status: Question['status'] = 'open'): Question =>
  ({ id, origin: 'model', sectionId, text, factKey: null, status, answer: null, createdAt: at, answeredAt: null });

describe('questionGroups', () => {
  it('puts the same question together after lower case, spacing and the final question mark or full stop', () => {
    expect(questionKey('When did the notice come?')).toBe(questionKey('when did the notice come'));
    expect(questionKey('When did the notice come?')).toBe(questionKey('When did the notice come.'));
    expect(questionKey('When did  the notice come?')).toBe(questionKey('When did the notice come'));
    expect(questionKey('Was the sale deed registered?')).toBe(questionKey('WAS THE SALE DEED REGISTERED'));
    expect(questionKey('“When did the notice come?”')).toBe(questionKey('"When did the notice come?"'));
    expect(questionKey('When did the notice come — today?')).toBe(questionKey('When did the notice come – today?'));
    expect(questionKey('When did the notice come - today?')).toBe(questionKey('When did the notice come — today?'));
    expect(questionKey('क्या नोटिस दी गई थी।')).toBe(questionKey('क्या नोटिस दी गई थी?'));
  });

  it('never joins two texts that differ in any word, little word or inner punctuation', () => {
    for (const [left, right] of [
      ['When was the notice served?', 'Where was the notice served?'],
      ['नोटिस कब मिला?', 'नोटिस कहाँ मिला?'],
      ['Was the document marked annexure a?', 'Was the document marked annexure?'],
      ['Was the document marked annexure a?', 'Was the document marked annexure b?'],
      ['Was the amount paid?', 'Was amount paid?'],
      ['Was an order passed?', 'Was order passed?'],
      ['What is the date, of the order?', 'What is the date of the order?'],
      ['Is the tenant in possession?', 'Was the tenant in possession?'],
      ['क्या नोटिस 3 मार्च को मिला?', 'नोटिस 3 मार्च को मिला'],
    ] as const) expect(questionKey(left), left).not.toBe(questionKey(right));
  });

  it('keeps the words that change what is asked: prepositions, this or that, a different party, date or document', () => {
    for (const [left, right] of [
      ['Was the amount paid to the landlord?', 'Was the amount paid by the landlord?'],
      ['Was the amount sent from the bank?', 'Was the amount sent to the bank?'],
      ['Was the loan issued for the house?', 'Was the loan issued with the house?'],
      ['Did she sign this agreement?', 'Did she sign that agreement?'],
      ['Was the amount paid on 3 March?', 'Was the amount paid on 4 March?'],
      ['When did the notice come to the tenant?', 'When did the notice come to the landlord?'],
      ['When did the notice come?', 'When did the order come?'],
    ] as const) expect(questionKey(left)).not.toBe(questionKey(right));
  });

  it('keeps Hindi vowel signs so two names that differ only by a mark stay apart', () => {
    expect(questionKey('क्या वाणी ने हस्ताक्षर किए?')).not.toBe(questionKey('क्या वीणा ने हस्ताक्षर किए?'));
    expect(questionKey('क्या वाणी ने हस्ताक्षर किए?')).toBe(questionKey('क्या वाणी ने हस्ताक्षर किए'));
  });

  it('never puts different questions together', () => {
    expect(questionKey('When did the notice come?')).not.toBe(questionKey('When did the order come?'));
    expect(questionKey('What is the date of the sale deed?')).not.toBe(questionKey('What is the date of the sale agreement?'));
    expect(questionKey('the of')).not.toBe(questionKey('of the'));
  });

  // Thirty pairs that ask different things, in English and Hindi: the little words that turn the meaning (not, no,
  // before, after, first, second, नहीं, पहले, बाद, and, or, modals, a list's a and b, a number word) are kept.
  const DIFFERENT: readonly (readonly [string, string])[] = [
    ['When was the notice served on Ram?', 'When was the notice served on Shyam?'],
    ['Was the order served?', 'Was the order not served?'],
    ['Was the order stayed?', 'Was the order not stayed?'],
    ['Did the tenant pay no rent?', 'Did the tenant pay rent?'],
    ['Is there any notice?', 'Is there no notice?'],
    ['Was the first notice served?', 'Was the second notice served?'],
    ['Is this the first notice?', 'Is this the second notice?'],
    ['Was the sale before the notice?', 'Was the sale after the notice?'],
    ['Was the sale before the decree?', 'Was the sale after the decree?'],
    ['Was the notice served on 3 March?', 'Was the notice served on 4 March?'],
    ['Was the document marked annexure a?', 'Was the document marked annexure b?'],
    ['Was the exhibit marked a?', 'Was the exhibit marked b?'],
    ['Was the amount paid to the landlord?', 'Was the amount paid by the landlord?'],
    ['Was the notice sent from the bank?', 'Was the notice sent to the bank?'],
    ['Was the loan issued for the house?', 'Was the loan issued with the house?'],
    ['Did she sign this agreement?', 'Did she sign that agreement?'],
    ['Was the notice served on one post?', 'Was the notice served on two posts?'],
    ['Was the amount paid and received?', 'Was the amount paid or received?'],
    ['May the tenant sublet the shop?', 'Can the tenant sublet the shop?'],
    ['Will the notice be served?', 'Would the notice be served?'],
    ['Shall the amount be paid?', 'Should the amount be paid?'],
    ['Was the notice served without a witness?', 'Was the notice served with a witness?'],
    ['Is the amount due until March?', 'Is the amount due since March?'],
    ['क्या नोटिस राम को मिला?', 'क्या नोटिस श्याम को मिला?'],
    ['क्या आदेश दिया गया?', 'क्या आदेश नहीं दिया गया?'],
    ['क्या पहले नोटिस मिला?', 'क्या बाद में नोटिस मिला?'],
    ['क्या पहला नोटिस मिला?', 'क्या दूसरा नोटिस मिला?'],
    ['क्या बिक्री नोटिस से पहले हुई?', 'क्या बिक्री नोटिस से बाद हुई?'],
    ['क्या एक नोटिस मिला?', 'क्या दो नोटिस मिले?'],
    ['क्या नोटिस और आदेश भेजे गए?', 'क्या नोटिस या आदेश भेजे गए?'],
  ];

  it('keeps thirty English and Hindi pairs of questions that ask different things apart', () => {
    expect(DIFFERENT).toHaveLength(30);
    for (const [left, right] of DIFFERENT) expect(questionKey(left), left).not.toBe(questionKey(right));
  });

  it('joins two questions only when their factKey is the same or both have none', () => {
    expect(questionKey('Who is Ram Kumar?', 'clientName')).toBe(questionKey('Who is Ram Kumar?', 'clientName'));
    expect(questionKey('Who is Ram Kumar?', 'clientName')).not.toBe(questionKey('Who is Ram Kumar?', null));
    expect(questionKey('Who is Ram Kumar?', 'clientName')).not.toBe(questionKey('Who is Ram Kumar?', 'court'));
    const groups = groupQuestions([
      { ...q('q1', 'Who is Ram Kumar?'), factKey: 'clientName' },
      { ...q('q2', 'Who is Ram Kumar?', 'grounds'), factKey: null },
      { ...q('q3', 'who is ram kumar', 'prayer'), factKey: 'clientName' },
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0]?.questions.map((row) => row.id)).toEqual(['q1', 'q3']);
    expect(groups[1]?.questions.map((row) => row.id)).toEqual(['q2']);
  });

  it('answers only the question asked when the two differ by a preposition', () => {
    const base = { ...emptyMatter(), questions: [
      q('q1', 'Was the amount paid to the landlord?', 'facts'),
      q('q2', 'Was the amount paid by the landlord?', 'grounds'),
    ] };
    let n = 0;
    const next = answerQuestionGroup(base, 'q1', 'Yes, the tenant paid the landlord.', at, () => `new-${++n}`);
    expect(next.questions.map((row) => [row.id, row.status, row.answer])).toEqual([
      ['q1', 'answered', 'Yes, the tenant paid the landlord.'],
      ['q2', 'open', null],
    ]);
  });

  it('shows one group with every section that needs the question, in first-seen order', () => {
    const groups = groupQuestions([
      q('q1', 'When did the notice come?', 'facts'),
      q('q2', 'When did the order come?', 'grounds'),
      q('q3', 'When did the notice come?', 'grounds'),
      q('q4', 'when did the notice come', 'prayer'),
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0]?.questions.map((row) => row.id)).toEqual(['q1', 'q3', 'q4']);
    expect(groups[0]?.sectionIds).toEqual(['facts', 'grounds', 'prayer']);
  });

  it('names every open question of the shown one so answering answers all of them', () => {
    const questions = [
      q('q1', 'When did the notice come?', 'facts'),
      q('q2', 'when did the notice come.', 'grounds'),
      q('q3', 'When did the order come?', 'grounds'),
      q('q4', 'When did the notice come?', 'prayer', 'answered'),
    ];
    expect(questionGroupIds(questions, 'q1')).toEqual(['q1', 'q2']);
    expect(questionGroupIds(questions, 'q3')).toEqual(['q3']);
  });

  it('answers every question of the group in one write with one answer fact', () => {
    const base = { ...emptyMatter(), questions: [
      q('q1', 'When did the notice come?', 'facts'),
      q('q2', 'when did the notice come', 'grounds'),
      q('q3', 'When did the order come?', 'prayer'),
    ] };
    let n = 0;
    const next = answerQuestionGroup(base, 'q1', 'On 3 March', at, () => `new-${++n}`);
    expect(next.questions.map((row) => [row.id, row.status, row.answer])).toEqual([
      ['q1', 'answered', 'On 3 March'],
      ['q2', 'answered', 'On 3 March'],
      ['q3', 'open', null],
    ]);
    expect(next.facts).toHaveLength(1);
    expect(next.facts[0]?.text).toBe('On 3 March');
    expect(answerQuestionGroup(next, 'q1', 'Again', at, () => `new-${++n}`)).toBe(next);
  });

  it('puts the same detail asked with another case or final stop together, and answering answers all of them', () => {
    const base = { ...emptyMatter(), questions: [
      q('q1', 'What is the date of the sale deed?', 'facts'),
      q('q2', 'what is the date of the sale deed', 'grounds'),
      q('q3', 'What is the date of the sale agreement?', 'prayer'),
    ] };
    const groups = groupQuestions(base.questions);
    expect(groups).toHaveLength(2);
    expect(groups[0]?.questions.map((row) => row.id)).toEqual(['q1', 'q2']);
    let n = 0;
    const next = answerQuestionGroup(base, 'q1', 'On 3 March', at, () => `new-${++n}`);
    expect(next.questions.map((row) => [row.id, row.status])).toEqual([
      ['q1', 'answered'], ['q2', 'answered'], ['q3', 'open'],
    ]);
  });

  it('puts a question that stops the paper first and the others folded under More questions', () => {
    const groups = groupQuestions([
      q('q1', 'When did the notice come?', 'facts'),
      { ...q('q2', 'A drafted paragraph was left out: "The notice was served." It gave no fact to stand on.', 'facts'),
        origin: 'grounding', leftOutReason: 'no_fact' },
      q('q3', 'Who signed the receipt?', 'grounds'),
    ]);
    expect(firstGroups(groups).map((g) => g.question.id)).toEqual(['q2']);
    expect(restGroups(groups).map((g) => g.question.id)).toEqual(['q1', 'q3']);
  });

  it('shows a question that stops the paper first and unfolded whatever is known elsewhere', () => {
    const base = { ...emptyMatter(), parties: [{ id: 'p1', role: 'petitioner' as const, order: 1, name: 'Ram Kumar',
        aliases: [], description: '' }],
      questions: [
        { ...q('q1', 'Who is Ram Kumar?', 'facts'), factKey: 'clientName' },
        q('q2', 'Who signed the receipt?', 'grounds'),
      ] };
    const groups = visibleOpenGroups(base.questions, base);
    expect(groups.map((g) => g.question.id)).toEqual(['q1', 'q2']);
    expect(groups[0]?.seemsAnsweredIn).toEqual([]);
    expect(firstGroups(groups).map((g) => g.question.id)).toEqual(['q1']);
    expect(restGroups(groups).map((g) => g.question.id)).toEqual(['q2']);
  });

  it('does not ask a question already answered in the party sheet, the dates, the case details or an answer', () => {
    const base = { ...emptyMatter(), caseDetails: { court: 'District Court, Meerut', caseNumber: 'OS 41 of 2031' },
      facts: [{ id: 'f1', text: 'The notice was served on 3 March 2031.', source: 'advocate' as const,
        status: 'confirmed' as const, quote: null, createdAt: at }],
      questions: [
        q('q1', 'What is the case number?', 'facts'),
        q('q2', 'When was the notice served?', 'facts'),
        q('q3', 'Who signed the receipt?', 'facts'),
        q('q4', 'Was there an appeal?', 'facts', 'answered'),
      ] };
    expect(alreadyAnswered(base.questions[0]!, base)).toBe(true);
    expect(alreadyAnswered(base.questions[1]!, base)).toBe(true);
    expect(alreadyAnswered(base.questions[2]!, base)).toBe(false);
    const groups = visibleOpenGroups(base.questions, base);
    expect(groups.map((g) => g.question.id)).toEqual(['q1', 'q2', 'q3']);
    expect(groups.map((g) => g.seemsAnsweredIn)).toEqual([['caseDetails'], ['facts'], []]);
  });

  it('says Seems answered in only where one entry of the place holds every meaningful word', () => {
    const base = { ...emptyMatter(),
      facts: [{ id: 'f1', text: 'The clerk signed the memo.', source: 'advocate' as const,
        status: 'confirmed' as const, quote: null, createdAt: at }],
      chronology: [{ id: 'c1', date: null, dateText: '', event: 'The receipt was issued.', factIds: [],
        annexureId: null, quote: null, status: 'confirmed' as const }],
      questions: [q('q1', 'Who signed the receipt?', 'facts')] };
    const groups = visibleOpenGroups(base.questions, base);
    expect(groups[0]?.seemsAnsweredIn).toEqual([]);
    expect(restGroups(groups).map((g) => g.question.id)).toEqual(['q1']);
  });

  it('never drops an open question because the same text was answered; it folds beside the answer', () => {
    const base = { ...emptyMatter(), questions: [
      { ...q('a1', 'Was the notice served?', 'facts', 'answered'), answer: 'On 3 March', answeredAt: at },
      { ...q('o1', 'Was the notice served?', 'facts') },
    ] };
    const groups = visibleOpenGroups(base.questions, base);
    expect(groups.map((g) => g.question.id)).toEqual(['o1']);
    expect(groups[0]?.answeredBy?.id).toBe('a1');
    expect(groups[0]?.answeredBy?.answer).toBe('On 3 March');
    expect(firstGroups(groups)).toEqual([]);
    expect(restGroups(groups).map((g) => g.question.id)).toEqual(['o1']);
  });

  it('keeps a question that stops the paper open and needed when the same text was answered before', () => {
    const base = { ...emptyMatter(), questions: [
      { ...q('a1', 'Was the notice served?', 'facts', 'answered'), answer: 'On 3 March', answeredAt: at },
      { ...q('o1', 'Was the notice served?', 'facts'), origin: 'grounding' as const },
    ] };
    const groups = visibleOpenGroups(base.questions, base);
    expect(groups.map((g) => g.question.id)).toEqual(['o1']);
    expect(groups[0]?.answeredBy?.id).toBe('a1');
    expect(firstGroups(groups).map((g) => g.question.id)).toEqual(['o1']);
    expect(restGroups(groups)).toEqual([]);
  });

  it('never hides what seems answered: it folds under More questions and does not count', () => {
    const base = { ...emptyMatter(), parties: [{ id: 'p1', role: 'petitioner' as const, order: 1, name: 'Ram Kumar',
        aliases: [], description: '' }],
      questions: [
        q('q1', 'Who is Ram Kumar?', 'facts'),
        q('q2', 'Who signed the receipt?', 'facts'),
      ] };
    const groups = visibleOpenGroups(base.questions, base);
    expect(groups.map((g) => g.question.id)).toEqual(['q1', 'q2']);
    expect(groups[0]?.seemsAnsweredIn).toEqual(['parties']);
    expect(firstGroups(groups)).toEqual([]);
    expect(restGroups(groups).map((g) => g.question.id)).toEqual(['q1', 'q2']);
  });

  it('names the reply section of a replication when no document type is given', () => {
    const t = ((key: string) => translate('en', key as Parameters<typeof translate>[1])) as Parameters<typeof sectionName>[0];
    expect(sectionName(t, 'reply')).toBe('Reply to the written statement');
    expect(sectionName(t, 'reply', 'replication')).toBe('Reply to the written statement');
    expect(sectionName(t, 'reply', 'rejoinder')).toBe('Reply to the replication');
  });

  it('dismisses every open question of the group', () => {
    const base = { ...emptyMatter(), questions: [
      q('q1', 'When did the notice come?', 'facts'),
      q('q2', 'when did the notice come', 'grounds'),
      q('q3', 'When did the order come?', 'prayer'),
    ] };
    const next = dismissQuestionGroup(base, 'q1');
    expect(next.questions.map((row) => [row.id, row.status])).toEqual([
      ['q1', 'dismissed'], ['q2', 'dismissed'], ['q3', 'open'],
    ]);
  });
});
