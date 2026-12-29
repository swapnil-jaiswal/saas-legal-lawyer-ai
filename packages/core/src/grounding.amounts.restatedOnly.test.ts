// A sum written in digits and again in words in brackets is one sum, even with 'only' or 'मात्र' between them:
// "1,00,000/- only (Rupees One Lakh only)" is the notice naming one sum twice, not two sums. Invented text only.
import { describe, expect, it } from 'vitest';
import { enforceGrounding } from './grounding';
import type { GroundingResult, ModelSectionId } from './matter';

const AT = '2026-12-13T10:00:00.000Z';
let n = 0;
const run = (text: string, fact: string): GroundingResult =>
  enforceGrounding({ paragraphs: [{ id: 'p1', text, factIds: ['f1'] }], questions: [] }, {
    sectionId: 'facts' as ModelSectionId, requiresFacts: true, facts: new Map([['f1', fact]]),
    knownTokens: new Set<string>(), existingIds: new Set<string>(), now: AT, newId: () => `id-${++n}`,
  });
const checks = (result: GroundingResult): string[] =>
  result.questions.filter((entry) => entry.text.startsWith('This paragraph says')).map((entry) => entry.text);

describe('a sum named again in words with only or मात्र between the two', () => {
  it('is one doubtful figure, not two', () => {
    const result = run('The notice demands 1,00,000/- only (Rupees One Lakh only).', 'The notice demands Rs 2,00,000.');
    expect(checks(result)).toEqual(['This paragraph says 1,00,000/-. Your facts do not show this figure. Please check it.']);
  });

  it('reads the Hindi form the same way', () => {
    const result = run('नोटिस में 1,00,000/- मात्र (रुपये एक लाख मात्र) की मांग है।', 'नोटिस में रु. 2,00,000 की मांग है।');
    expect(checks(result)).toEqual(['This paragraph says 1,00,000/-. Your facts do not show this figure. Please check it.']);
  });
});
