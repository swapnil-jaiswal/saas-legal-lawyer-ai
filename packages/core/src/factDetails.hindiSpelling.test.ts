import { describe, expect, it } from 'vitest';
import { detailGaps } from './factDetails';

describe('detailGaps: a Hindi detail keeps the spelling of the fact', () => {
  it('shows a date and a number with the Devanagari digits the fact writes', () => {
    const gaps = detailGaps({
      facts: [{ id: 'f1', text: 'खसरा संख्या २४५/१ दर्ज है और नोटिस 15 मार्च २०३१ को मिला।', status: 'confirmed' }],
      draft: 'The notice was received.',
    });
    expect(gaps.map((gap) => [gap.kind, gap.detail])).toEqual([
      ['date', '15 मार्च २०३१'],
      ['number', 'खसरा २४५/१'],
    ]);
    expect(gaps[0]?.from).toContain('15 मार्च २०३१');
    expect(gaps[1]?.from).toContain('२४५/१');
  });

  it('keeps a nukta spelling of a label in the number detail', () => {
    const gaps = detailGaps({
      facts: [{ id: 'f1', text: 'वाहन की गाड़ी संख्या UP32AB1234 दर्ज है।', status: 'confirmed' }],
      draft: 'The vehicle is recorded.',
    });
    expect(gaps.filter((gap) => gap.kind === 'number').map((gap) => gap.detail)).toEqual(['गाड़ी UP32AB1234']);
  });
});
