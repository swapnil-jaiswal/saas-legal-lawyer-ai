// The final check over a request that carries 2,000 different nine-digit account numbers reads the added number
// entries without a regular expression for each. The time is printed, not asserted. Invented numbers and facts only.
import { describe, expect, it } from 'vitest';
import { emptyMatter } from '@arzi/core/matterOps';
import { findUnmasked, maskDeep } from '@arzi/core/masking';
import { withRequestHidden } from './docAnswerNames';

describe('the final check reads many number entries in one pass', () => {
  it('prints the time of withRequestHidden and maskDeep for 2,000 number entries', () => {
    const paragraphs: string[] = [];
    for (let i = 0; i < 2000; i += 1) {
      paragraphs.push(`Account ${String(100000000 + i * 2)}, court of the judge. `);
    }
    const request = {
      task: 'revise_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts', matter: {}, context: [], authorities: [],
      current: { sectionId: 'facts', paragraphs: [{ id: 'p-1', text: paragraphs.join(''), factIds: [], basis: null }] },
      instruction: 'Repeat the point plainly.',
    };
    const started = performance.now();
    const map = withRequestHidden({ entries: [] }, null, emptyMatter(), request);
    const masked = maskDeep(request, map);
    const took = performance.now() - started;
    process.stdout.write(`withRequestHidden and maskDeep with 2000 number entries: ${took.toFixed(0)} ms\n`);
    expect(map.entries).toHaveLength(2000);
    const maskedText = (masked as { current: { paragraphs: { text: string }[] } }).current.paragraphs[0]?.text ?? '';
    expect(maskedText).toContain('[[PARTY_1]]');
    expect(maskedText).not.toContain('100000000');
    expect(findUnmasked(JSON.stringify(masked), map)).toEqual([]);
  }, 120000);
});
