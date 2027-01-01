// The words behind the person-name question and the answers kept with a draft. Invented names only.
import { describe, expect, it } from 'vitest';
import { emptyMatter, parseMatterBody } from './matterOps';
import { findPossibleNamesIn, readNameAnswers, withNotNames, withoutGoneNameAnswers } from './possibleNames';

const asked = (text: string, exclude: string[] = []): string[] =>
  findPossibleNamesIn([text], { exclude, sentenceStarts: true }).names;

describe('the words the question asks about', () => {
  it.each([
    ['The receipt was signed by Renu. [[PARTY_1]] delivered it.', ['Renu']],
    ['Renu signed the receipt.', ['Renu']],
    ['रसीद पर रेनू ने हस्ताक्षर किए।', ['रेनू']],
    ['The Petitioner paid the Court Fee in March at Lucknow.', []],
    ['On 4 May 2026 the notice was served. However, no reply came. The rent is due.', []],
    ['Meanwhile the rent fell due. Thereafter the notice was served. Moreover, no reply came. Finally the shop was locked.', []],
  ])('%s', (text, want) => { expect(asked(text)).toEqual(want); });

  it('asks nothing about a word already answered', () => {
    expect(asked('Renu signed the receipt.', Object.keys(withNotNames({}, ['Renu'])))).toEqual([]);
  });

  it('leaves every other reader as it was: a word only at a sentence start is not given without the option', () => {
    expect(findPossibleNamesIn(['Renu signed the receipt.']).names).toEqual([]);
  });
});

describe('the answers kept with the draft', () => {
  it('keeps only known answers and never fails on a strange value', () => {
    expect(readNameAnswers({ Renu: 'not_name', other: 'hidden', '': 'not_name' })).toEqual({ renu: 'not_name' });
    for (const bad of [null, undefined, 'x', 3, ['Renu']]) expect(readNameAnswers(bad)).toEqual({});
  });

  it('gives the same object back when nothing is new', () => {
    const answers = withNotNames({}, ['Quill']);
    expect(withNotNames(answers, ['quill'])).toBe(answers);
  });

  it('survives saving and opening again', () => {
    const saved = JSON.stringify({ ...emptyMatter(), nameAnswers: withNotNames({}, ['Quill', 'Zorvax']) });
    const again = parseMatterBody(JSON.parse(saved));
    expect(again.ok && readNameAnswers((again.matter as unknown as Record<string, unknown>).nameAnswers))
      .toEqual({ quill: 'not_name', zorvax: 'not_name' });
  });
});

describe('an answer goes when its word is gone from the text', () => {
  const body = (answers: unknown) => ({ ...emptyMatter(), nameAnswers: answers });
  const answersOf = (value: object): unknown => (value as Record<string, unknown>).nameAnswers;

  it('drops the word that the new text no longer holds and keeps the rest', () => {
    const next = body({ renu: 'not_name', 'रेनू': 'not_name', quill: 'not_name' });
    expect(answersOf(withoutGoneNameAnswers(next, 'Renu and Quill. रेनू।', 'Quill signed. रेनू।')))
      .toEqual({ 'रेनू': 'not_name', quill: 'not_name' });
  });

  it('reads whole words: Renuka does not keep an answer about Renu', () => {
    expect(answersOf(withoutGoneNameAnswers(body({ renu: 'not_name' }), 'Renu signed.', 'Renuka signed.'))).toBeUndefined();
  });

  it('leaves no empty record behind when the last word goes', () => {
    const left = withoutGoneNameAnswers(body({ renu: 'not_name' }), 'Renu signed.', '');
    expect('nameAnswers' in left).toBe(false);
  });

  it('hands the same body back while the text stands, and for a draft without answers', () => {
    const answered = body({ renu: 'not_name' });
    expect(withoutGoneNameAnswers(answered, 'Renu signed.', 'Renu signed.')).toBe(answered);
    expect(withoutGoneNameAnswers(answered, 'Renu signed.', 'Later Renu signed.')).toBe(answered);
    const plain = emptyMatter();
    expect(withoutGoneNameAnswers(plain, 'Renu signed.', '')).toBe(plain);
  });
});
