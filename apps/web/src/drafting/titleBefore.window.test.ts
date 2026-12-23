// The bounded title look-back gives the same answer as reading the whole text before a position.
import { describe, expect, it } from 'vitest';
import { TITLE_BEFORE, titleBeforeAt } from './docAnswerNames';

const TITLES = ['Mr', 'Mrs', 'Dr.', 'Shri', 'Smt', 'Judge', 'Justice', 'Adv', 'Late', 'its proprietor', 'its partner', 'through its',
  'son of', 'daughter of', 'wife of', 'husband of', 'widow of', 'father of', 'mother of', 's/o', 'w/o', 'd/o', 'S/O', 'SON OF'];
const GAPS = [' ', '  ', '\t', ' \t ', '\n', '\n\n', ' '.repeat(40), ' '.repeat(62), ' '.repeat(63), ' '.repeat(64), ' '.repeat(65),
  '\t'.repeat(70), '\n'.repeat(90), ' \n '.repeat(30)];
const PREFIX = ['', 'a', 'Notice to ', 'x'.repeat(70), `${'y'.repeat(200)} `, 'The '.repeat(30), 'Mr', 'ason', 'sons', 'Zorvan', 'é', '१२ '];
const AFTER = [' ', '  ', '\t', ' '.repeat(80), ' \t'.repeat(40), ''];

let seed = 6060;
const rand = (n: number): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
const pick = <T>(list: readonly T[]): T => list[rand(list.length)] as T;

describe('the title look-back', () => {
  it('answers as a search of the whole text before the position on 30,000 generated texts', () => {
    for (let n = 0; n < 30000; n += 1) {
      const title = pick(TITLES).replace(' ', pick(GAPS));
      const text = `${pick(PREFIX)}${title}${pick(AFTER)}Zorvan Quill`;
      const at = text.lastIndexOf('Zorvan');
      const bounded = titleBeforeAt(text, at);
      const whole = TITLE_BEFORE.exec(text.slice(0, at));
      expect(bounded?.[1] ?? null, JSON.stringify(text)).toBe(whole?.[1] ?? null);
    }
  });
});
