import { afterEach, describe, expect, it } from 'vitest';
import {
  clearAllClientQuestionsMemos,
  clearClientQuestionsMemo,
  readClientQuestionsMemo,
  saveClientQuestionsMemo,
} from './clientQuestionsMemo';

const memo = { ticks: { a: false, b: true }, opening: 'Namaste, please tell me:' };

afterEach(() => {
  window.localStorage.clear();
});

describe('the client questions memo kept on this device', () => {
  it('survives a reload for the same account and draft, and reads nothing for another', () => {
    expect(saveClientQuestionsMemo('sub-0001', 'd1', memo)).toBe(true);
    expect(readClientQuestionsMemo('sub-0001', 'd1')).toEqual(memo);
    expect(readClientQuestionsMemo('sub-0002', 'd1')).toBeNull();
    expect(readClientQuestionsMemo('sub-0001', 'd2')).toBeNull();
  });

  it('clears the entry for one draft when the memo is empty', () => {
    saveClientQuestionsMemo('sub-0001', 'd1', memo);
    expect(saveClientQuestionsMemo('sub-0001', 'd1', { ticks: {}, opening: null })).toBe(true);
    expect(readClientQuestionsMemo('sub-0001', 'd1')).toBeNull();
  });

  it('reads a damaged entry as nothing and never throws', () => {
    window.localStorage.setItem('arzi.clientQuestionsMemo.sub-0001.d1', '{not json');
    expect(readClientQuestionsMemo('sub-0001', 'd1')).toBeNull();
    window.localStorage.setItem('arzi.clientQuestionsMemo.sub-0001.d1', JSON.stringify({ ticks: { a: 'yes' }, opening: 7 }));
    expect(readClientQuestionsMemo('sub-0001', 'd1')).toBeNull();
    window.localStorage.clear();
    expect(saveClientQuestionsMemo('sub-0001', 'd1', memo)).toBe(true);
    clearClientQuestionsMemo('sub-0001', 'd1');
    expect(readClientQuestionsMemo('sub-0001', 'd1')).toBeNull();
    expect(readClientQuestionsMemo('', 'd1')).toBeNull();
  });

  it('forgets every draft memo of one account and keeps another account\'s', () => {
    saveClientQuestionsMemo('sub-0001', 'd1', memo);
    saveClientQuestionsMemo('sub-0001', 'd2', memo);
    saveClientQuestionsMemo('sub-0002', 'd1', memo);
    saveClientQuestionsMemo('sub-00011', 'd1', memo);

    clearAllClientQuestionsMemos('sub-0001');

    expect(readClientQuestionsMemo('sub-0001', 'd1')).toBeNull();
    expect(readClientQuestionsMemo('sub-0001', 'd2')).toBeNull();
    expect(readClientQuestionsMemo('sub-0002', 'd1')).toEqual(memo);
    expect(readClientQuestionsMemo('sub-00011', 'd1')).toEqual(memo);
  });
});
