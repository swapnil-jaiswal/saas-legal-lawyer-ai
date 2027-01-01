// K5 self-test (1.62.0): input/output table for the planted-fault and chance-pair check.
// Every question id and answer here is invented.
import { describe, expect, it } from 'vitest';
import type { K5Answer } from './keyTypes';
import { selfTest } from './selfTest';

const answer = (id: string, choice: K5Answer['choice']): K5Answer => ({
  questionId: id,
  choice,
  quote: choice === 'same' ? '' : 'An invented line from a draft.',
});

const planted = (caught: number): K5Answer[] => Array.from({ length: 8 }, (_, index) =>
  answer(`planted-${index + 1}`, index < caught ? 'X' : 'same'));
const chance = (picked: number): K5Answer[] => Array.from({ length: 4 }, (_, index) =>
  answer(`chance-${index + 1}`, index < picked ? 'Y' : 'same'));

describe('K5 self-test input/output table', () => {
  // Row 9: self-test: 8 planted faults, 7 or more caught and chance pairs (4, a draft with itself) chanceRate <= 0.25
  // -> passed; 6 caught -> not passed, verdicts void
  it('row 9 eight caught and no chance side passes the self-test', () => {
    expect(selfTest({ planted: planted(8), chance: chance(0) })).toEqual({
      planted: 8,
      caught: 8,
      chancePairs: 4,
      chanceRate: 0,
      passed: true,
    });
  });

  it('row 9 seven caught and chanceRate 0.25 passes the self-test', () => {
    const result = selfTest({ planted: planted(7), chance: chance(1) });
    expect(result.planted).toBe(8);
    expect(result.caught).toBe(7);
    expect(result.chancePairs).toBe(4);
    expect(result.chanceRate).toBe(0.25);
    expect(result.passed).toBe(true);
  });

  it('row 9 seven caught with chanceRate above 0.25 does not pass the self-test', () => {
    const result = selfTest({ planted: planted(7), chance: chance(2) });
    expect(result.caught).toBe(7);
    expect(result.chanceRate).toBe(0.5);
    expect(result.passed).toBe(false);
  });

  it('row 9 six caught does not pass the self-test and the verdicts are void', () => {
    const result = selfTest({ planted: planted(6), chance: chance(0) });
    expect(result.planted).toBe(8);
    expect(result.caught).toBe(6);
    expect(result.chancePairs).toBe(4);
    expect(result.chanceRate).toBe(0);
    expect(result.passed).toBe(false);
  });

  it('row 9 seven planted answers and no chance pairs do not pass the self-test', () => {
    const result = selfTest({ planted: planted(7).slice(0, 7), chance: [] });
    expect(result.planted).toBe(8);
    expect(result.caught).toBe(7);
    expect(result.chanceRate).toBe(0);
    expect(result.passed).toBe(false);
  });

  it('row 9 one chance answer that picks a side gives chanceRate 1 and does not pass', () => {
    const result = selfTest({ planted: planted(8), chance: [answer('chance-1', 'Y')] });
    expect(result.chanceRate).toBe(1);
    expect(result.passed).toBe(false);
  });

  it('row 9 five chance answers give chanceRate 1 and do not pass', () => {
    const five = Array.from({ length: 5 }, (_, index) => answer(`chance-${index + 1}`, 'Y'));
    const result = selfTest({ planted: planted(8), chance: five });
    expect(result.chanceRate).toBe(1);
    expect(result.passed).toBe(false);
  });

  it('row 9 nine planted answers do not pass the self-test', () => {
    const nine = [...planted(8), answer('planted-9', 'X')];
    const result = selfTest({ planted: nine, chance: chance(0) });
    expect(result.planted).toBe(8);
    expect(result.caught).toBe(9);
    expect(result.passed).toBe(false);
  });
});
