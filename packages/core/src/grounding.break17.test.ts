// Break pass: does grounding see an invented date or figure in a drafted paragraph?
import { describe, expect, it } from 'vitest';
import { enforceGrounding } from './grounding';
import type { GroundingResult, ModelSectionId } from './matter';

const AT = '2026-12-13T10:00:00.000Z';
let n = 0;
const ctx = (facts: Map<string, string>) => ({
  sectionId: 'facts' as ModelSectionId,
  requiresFacts: true,
  facts,
  knownTokens: new Set<string>(),
  existingIds: new Set<string>(),
  now: AT,
  newId: () => `id-${++n}`,
});
const run = (text: string, factText: string): GroundingResult =>
  enforceGrounding({ paragraphs: [{ id: 'p1', text, factIds: ['f1'] }], questions: [] },
    ctx(new Map([['f1', factText]])));

describe('grounding: an invented figure', () => {
  it('drops a paragraph whose amount the fact does not carry', () => {
    const out = run('The petitioner paid Rs 12,00,000 as the fee.', 'The petitioner paid Rs 1,20,000 as the fee.');
    expect(out.dropped.length).toBe(1);
  });
});

describe('grounding: an invented date in an unusual shape', () => {
  it('drops a paragraph that states 2031-3-5 when its fact says 12 March 2031', () => {
    expect(run('The order was passed on 2031-3-5.', 'The order was passed on 12 March 2031.').dropped.length).toBe(1);
  });
});
