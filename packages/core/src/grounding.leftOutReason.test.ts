// The reason a paragraph is left out travels as a code on its question, from the check that left it out.
import { describe, expect, it } from 'vitest';
import { enforceGrounding } from './grounding';
import type { SectionOutput } from './matter';

const NOW = '2030-02-01T10:00:00Z';
const ctx = (requiresFacts = true) => ({
  sectionId: 'facts' as const, requiresFacts,
  facts: new Map([['f1', '[[PARTY_1]] received the order dated 15.01.2030 at Lucknow.'], ['f2', '[[PARTY_2]] issued a notice.']]),
  knownTokens: new Set(['[[PARTY_1]]', '[[PARTY_2]]']), existingIds: new Set<string>(),
  now: NOW, newId: (() => { let n = 0; return () => `id-${++n}`; })(),
});
const out = (paragraphs: SectionOutput['paragraphs']): SectionOutput => ({ paragraphs, questions: [] });

describe('enforceGrounding: leftOutReason on the question', () => {
  it('writes the drop reason on each grounding question', () => {
    const cases: [string, string[], string, boolean][] = [
      ['The petitioner was dismissed.', [], 'no_fact', true],
      ['A notice was issued.', ['f9'], 'unknown_fact', true],
      ['[[PARTY_1]] received the order on 16.01.2030.', ['f1'], 'unsupported_date', true],
      ['[[PARTY_7]] issued a notice.', ['f2'], 'unknown_token', true],
    ];
    for (const [text, factIds, reason, requiresFacts] of cases) {
      const r = enforceGrounding(out([{ id: 'p1', text, factIds }]), ctx(requiresFacts));
      expect(r.dropped.map((d) => d.reason), text).toEqual([reason]);
      const question = r.questions.find((q) => q.origin === 'grounding');
      expect(question?.leftOutReason, text).toBe(reason);
    }
  });

  it('writes the amount reason too', () => {
    const r = enforceGrounding(out([{ id: 'p1', text: 'The fee was Rs 9,99,999.', factIds: ['f1'] }]), ctx());
    expect(r.questions.find((q) => q.origin === 'grounding')?.leftOutReason).toBe('unsupported_amount');
  });

  it('leaves a model question with no code of its own', () => {
    const r = enforceGrounding({ paragraphs: [], questions: [{ text: 'When was the notice served?', factKey: null }] }, ctx());
    expect(r.questions[0]).not.toHaveProperty('leftOutReason');
  });
});
