import { describe, it, expect } from 'vitest';
import { statedDates, statedSums } from './grounding';
import { detailGaps } from './factDetails';

// Text pasted from Word or a PDF carries characters that print nothing: a soft hyphen where a word or a number was
// broken across a line, and a zero-width space. The reading copy drops them, as it already drops the joiners.
describe('text pasted with soft hyphens and zero-width spaces', () => {
  it('reads a sum with a soft hyphen or zero-width space inside it by its value', () => {
    expect(statedSums('Rs 1,20,000')).toEqual([{ value: 12000000, written: 'Rs 1,20,000' }]);
    expect(statedSums('Rs 1,20,0\u00ad00')).toEqual([{ value: 12000000, written: 'Rs 1,20,000' }]);
    expect(statedSums('Rs 1,20,\u200b000')).toEqual([{ value: 12000000, written: 'Rs 1,20,000' }]);
  });

  it('reads a date with a zero-width space or a soft hyphen inside it as the whole date', () => {
    expect(statedDates('15\u200b March 2031').map((d) => d.date)).toEqual([{ day: 15, month: 3, year: 2031 }]);
    expect(statedDates('15 Marc\u00adh 2031').map((d) => d.date)).toEqual([{ day: 15, month: 3, year: 2031 }]);
  });

  it('holds a fact whose amount a pasted draft states with a soft hyphen', () => {
    const gaps = detailGaps({
      facts: [{ id: 'f1', text: 'The cheque of Rs 1,20,0\u00ad00 was paid.', status: 'confirmed' }],
      draft: 'The cheque of Rs 1,20,000 was paid.',
    });
    expect(gaps).toEqual([]);
  });

  it('holds a date a pasted fact states with a zero-width space', () => {
    const gaps = detailGaps({
      facts: [{ id: 'f1', text: 'The order dated 15\u200b March 2031 was passed.', status: 'confirmed' }],
      draft: 'The order dated 15 March 2031 was passed.',
    });
    expect(gaps).toEqual([]);
  });
});

describe('other characters that print nothing', () => {
  it('reads a sum and a date across a combining grapheme joiner and a variation selector', () => {
    expect(statedSums('Rs 1,20,\u034f000')).toEqual([{ value: 12000000, written: 'Rs 1,20,000' }]);
    expect(statedDates('15 Marc\u034fh 2031').map((d) => d.date)).toEqual([{ day: 15, month: 3, year: 2031 }]);
    expect(statedDates('15 March 203\uFE0f1').map((d) => d.date)).toEqual([{ day: 15, month: 3, year: 2031 }]);
  });

  it('holds a fact whose amount carries a variation selector', () => {
    const gaps = detailGaps({
      facts: [{ id: 'f1', text: 'The cheque of Rs 1,20,\uFE0f000 was paid.', status: 'confirmed' }],
      draft: 'The cheque of Rs 1,20,000 was paid.',
    });
    expect(gaps).toEqual([]);
  });
});
