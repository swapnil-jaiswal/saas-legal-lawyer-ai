import { describe, expect, it } from 'vitest';
import type { Question } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { answerQuestionGroup, dismissQuestionGroup, groupQuestions, questionGroupIds, questionKey }
  from './questionGroups';

const at = '2026-03-01T08:00:00.000Z';
const q = (id: string, text: string, sectionId: Question['sectionId'] = 'facts',
  status: Question['status'] = 'open'): Question =>
  ({ id, origin: 'model', sectionId, text, factKey: null, status, answer: null, createdAt: at, answeredAt: null });

describe('questionGroups', () => {
  it('puts the same question together after lower case, punctuation and small words are dropped', () => {
    expect(questionKey('When did the notice come?')).toBe(questionKey('when did notice come'));
    expect(questionKey('What is the date, of the order?')).toBe(questionKey('what date order'));
    expect(questionKey('Was the sale deed registered?')).toBe(questionKey('WAS THE SALE DEED REGISTERED'));
  });

  it('never puts different questions together', () => {
    expect(questionKey('When did the notice come?')).not.toBe(questionKey('When did the order come?'));
    expect(questionKey('What is the date of the sale deed?')).not.toBe(questionKey('What is the date of the sale agreement?'));
    expect(questionKey('the of')).not.toBe(questionKey('of the'));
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
      q('q2', 'when did notice come', 'grounds'),
      q('q3', 'When did the order come?', 'grounds'),
      q('q4', 'When did the notice come?', 'prayer', 'answered'),
    ];
    expect(questionGroupIds(questions, 'q1')).toEqual(['q1', 'q2']);
    expect(questionGroupIds(questions, 'q3')).toEqual(['q3']);
  });

  it('answers every question of the group in one write with one answer fact', () => {
    const base = { ...emptyMatter(), questions: [
      q('q1', 'When did the notice come?', 'facts'),
      q('q2', 'when did notice come', 'grounds'),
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

  it('dismisses every open question of the group', () => {
    const base = { ...emptyMatter(), questions: [
      q('q1', 'When did the notice come?', 'facts'),
      q('q2', 'when did notice come', 'grounds'),
      q('q3', 'When did the order come?', 'prayer'),
    ] };
    const next = dismissQuestionGroup(base, 'q1');
    expect(next.questions.map((row) => [row.id, row.status])).toEqual([
      ['q1', 'dismissed'], ['q2', 'dismissed'], ['q3', 'open'],
    ]);
  });
});
