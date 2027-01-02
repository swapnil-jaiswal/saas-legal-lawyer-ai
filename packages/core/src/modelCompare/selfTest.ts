// K5 self-test (1.62.0): counts caught planted faults and side picks between a draft and itself.
// Pure calculation only: nothing here sends a request, reads a key, names a model or holds a price.
import type { K5Answer, K5SelfTest } from './keyTypes';

export const SELF_TEST_PLANTED = 8;
export const SELF_TEST_CHANCE_PAIRS = 4;
export const SELF_TEST_MIN_CAUGHT = 7;
export const SELF_TEST_MAX_CHANCE_RATE = 0.25;

export interface SelfTestAnswers {
  /** The answers to the eight planted-fault pairs; a side choice counts as caught. */
  planted: K5Answer[];
  /** The answers to the four pairs of a draft with itself; a side choice counts against chanceRate. */
  chance: K5Answer[];
}

export function selfTest(answers: SelfTestAnswers): K5SelfTest {
  const caught = answers.planted.filter((answer) => answer.choice !== 'same').length;
  const chancePicked = answers.chance.filter((answer) => answer.choice !== 'same').length;
  const chanceRate = answers.chance.length === 0 ? 0 : chancePicked / answers.chance.length;
  const passed =
    answers.planted.length === SELF_TEST_PLANTED &&
    answers.chance.length === SELF_TEST_CHANCE_PAIRS &&
    caught >= SELF_TEST_MIN_CAUGHT &&
    chanceRate <= SELF_TEST_MAX_CHANCE_RATE;
  return {
    planted: SELF_TEST_PLANTED,
    caught,
    chancePairs: SELF_TEST_CHANCE_PAIRS,
    chanceRate,
    passed,
  };
}
