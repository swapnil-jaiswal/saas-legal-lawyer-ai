import { withNumber } from './importNumbering';
import { describe, expect, it } from 'vitest';

describe('footnotes left out', () => {
  it('keeps the number before words that only look like one, and takes long runs of spaces in its stride', () => {
    for (const [label, text] of [['(a) ', 'A. Sharma was appointed'], ['3. ', '3 - 4 months later'], ['i. ', 'I. Khan came'],
      ['7. ', '7 - storeyed'], ['(c) ', 'C. Ramesh'],
      ['10. ', '10:30 a.m. he came']] as const) expect(withNumber(label, text)).toBe(label + text);
    for (const [label, text] of [['(a) ', '(a) typed'], ['(a) ', 'a) typed'], ['1. ', '1.\ttyped'], ['1. ', '(1) typed'],
      ['A. ', 'A. typed']] as const) expect(withNumber(label, text)).toBe(text);
    const spaces = ' '.repeat(200_000);
    const start = performance.now();
    expect(withNumber('1. ', `${spaces}x`)).toBe(`1. ${spaces}x`);
    expect(performance.now() - start).toBeLessThan(500);
  });
});
