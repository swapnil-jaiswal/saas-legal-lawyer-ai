import { describe, expect, it } from 'vitest';
import { indexDraftQuotations } from './checks';

describe('4,000 repeated citations in one paragraph stay fast', () => {
  it('indexes near the 1.6.1 time', () => {
    const oneSentence = `The court said “A dismissal without notice is void” in Zed v. State {{cite:a1#p1}}; `;
    const text = oneSentence.repeat(4000);
    const started = performance.now();
    const index = indexDraftQuotations(text);
    const elapsed = performance.now() - started;
    expect(index.spans.length).toBe(4000);
    expect(elapsed).toBeLessThan(500);
  });
});
