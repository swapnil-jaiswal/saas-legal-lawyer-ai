// The model comparison end to end on one made-up result: the six K2 cases, two drafts per side, the K4 rules, the
// blind judge's answers read back (K5) and the verdict by the saved rule (K7). Invented data only; nothing is sent.
import { describe, expect, it } from 'vitest';
import { K2_CASES } from './cases';
import { countDraft, k4Result } from './rules';
import { K5_QUESTIONS, buildRequest, combine, readAnswer } from './judge';
import { selfTest } from './selfTest';
import { verdict } from './verdict';
import type { DraftUnderTest, K2Case, K4Result, K5Answer, K5Verdict, Side } from './keyTypes';

// The new side writes every key value where it belongs; the old side leaves the first key value out.
const sectionsFor = (c: K2Case, leaveOut: boolean): Record<string, string> => {
  const sections: Record<string, string[]> = {};
  c.key.facts.forEach((entry, at) => {
    if (leaveOut && at === 0) return;
    const key = entry.mustAppearIn[0] ?? 'facts';
    (sections[key] ??= []).push(entry.expected);
  });
  return Object.fromEntries(Object.entries(sections).map(([key, lines]) => [key, lines.join('\n')]));
};

const draftOf = (c: K2Case, side: Side, draftNo: 1 | 2): DraftUnderTest => ({
  caseId: c.id, side, draftNo, language: c.language,
  sections: sectionsFor(c, side === 'old side'), citationsSupplied: [], stopReason: 'end',
});

const textOf = (draft: DraftUnderTest): string => Object.values(draft.sections).join('\n');

// A judge that always prefers the new side and quotes its first line word for word.
const judgeAnswer = (c: K2Case, questionId: string, order: 'old-new' | 'new-old'): K5Answer => {
  const question = K5_QUESTIONS.find((one) => one.id === questionId)!;
  const oldText = textOf(draftOf(c, 'old side', 1));
  const newText = textOf(draftOf(c, 'new side', 1));
  const request = buildRequest(c, question, oldText, newText, order);
  const newIsX = order === 'new-old';
  const quote = newText.split('\n')[0]!.trim();
  return readAnswer(`CHOICE: ${newIsX ? 'X' : 'Y'}\nQUOTE: ${quote}`, request);
};

describe('model comparison: K2, K4, K5 and K7 together', () => {
  const k4: K4Result[] = [];
  for (const c of K2_CASES) {
    for (const side of ['old side', 'new side'] as const) {
      for (const draftNo of [1, 2] as const) {
        const draft = draftOf(c, side, draftNo);
        k4.push(k4Result(draft, c, draft.sections));
      }
    }
  }
  const k5: K5Verdict[] = K2_CASES.map((c) => combine(judgeAnswer(c, 'q1-facts', 'old-new'), judgeAnswer(c, 'q1-facts', 'new-old')));
  const same = (questionId: string): K5Answer => ({ questionId, choice: 'same', quote: '' });
  const picked = (questionId: string): K5Answer => ({ questionId, choice: 'X', quote: 'line' });
  const test = selfTest({
    planted: Array.from({ length: 8 }, (_, at) => picked(`p${at}`)),
    chance: [picked('c0'), same('c1'), same('c2'), same('c3')],
  });

  it('counts fewer K4 errors for the side that writes every key value', () => {
    expect(k4).toHaveLength(K2_CASES.length * 4);
    for (const c of K2_CASES) {
      const oldDraft = countDraft(draftOf(c, 'old side', 1), c);
      const newDraft = countDraft(draftOf(c, 'new side', 1), c);
      const missing = (count: typeof oldDraft): number => Object.values(count.byKind).reduce((sum, k) => sum + k.missing, 0);
      expect(missing(newDraft), c.id).toBe(0);
      expect(missing(oldDraft), c.id).toBeGreaterThanOrEqual(missing(newDraft));
    }
    const errors = (side: Side): number => k4.filter((one) => one.side === side)
      .reduce((sum, one) => sum + Object.values(one.after.byKind).reduce((all, k) => all + k.wrong + k.invented + k.missing, 0), 0);
    expect(errors('new side')).toBeLessThan(errors('old side'));
  });

  it('carries each case id from the judge request to the combined verdict', () => {
    expect(k5.map((one) => one.caseId)).toEqual(K2_CASES.map((c) => c.id));
    expect(k5.every((one) => one.winner === 'new side')).toBe(true);
  });

  it('gives Facts clearly better over six cases, English clearly better over four, Hindi no clear difference over two', () => {
    expect(test.passed).toBe(true);
    const [facts] = verdict({ savedAt: '2020-01-01T00:00:00.000Z', minWonMinusLost: 4, decidingQuestion: { Facts: 'q1-facts' } },
      k4, k5, test);
    expect(facts).toMatchObject({ fn: 'Facts', outcome: 'clearly better', en: 'clearly better', hi: 'no clear difference',
      wonMinusLost: K2_CASES.length, vetoes: [] });
  });
});
