import { describe, expect, it } from 'vitest';
import { translate } from '@arzi/core/i18n';
import type { Question } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { answerQuestionGroup, dismissQuestionGroup, groupQuestions, questionGroupIds, questionKey, sectionName }
  from './questionGroups';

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
  });

  it('keeps every word, including articles, prepositions, tense and this or that', () => {
    for (const [left, right] of [
      ['Was the amount paid to the landlord?', 'Was the amount paid by the landlord?'],
      ['Was the amount sent from the bank?', 'Was the amount sent to the bank?'],
      ['Was the loan issued for the house?', 'Was the loan issued with the house?'],
      ['Is the tenant in possession?', 'Was the tenant in possession?'],
      ['Did she sign this agreement?', 'Did she sign that agreement?'],
      ['Was the amount paid?', 'Was amount paid?'],
      ['Was an order passed?', 'Was order passed?'],
      ['When did the notice come?', 'When did notice come'],
      ['What is the date, of the order?', 'What is the date of the order?'],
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
