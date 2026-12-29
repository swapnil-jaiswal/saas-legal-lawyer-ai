// A question the matter already holds is one question whatever its case, spacing or last mark. Invented data only.
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1, ModelSectionId, Question } from '@arzi/core/matter';
import { withExtractAnswer } from './answerDelta';

const AT = '2026-12-13T10:00:00.000Z';
const q = (id: string, text: string, over: Partial<Question> = {}): Question => ({
  id, origin: 'model', sectionId: 'facts' as ModelSectionId, text, factKey: null, status: 'open',
  answer: null, createdAt: AT, answeredAt: null, ...over,
});
const base = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: 'typed before the call',
  reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [], chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], ...over,
});

describe('a question the matter already holds, in another case, spacing or last mark', () => {
  for (const status of ['open', 'answered', 'dismissed'] as const) {
    it(`is not asked again when it is ${status}`, () => {
      const held = q('q1', 'Who served the notice?', status === 'answered'
        ? { status, answer: 'The clerk.', answeredAt: AT } : { status });
      const current = base({ questions: [held] });
      const answer = { ...current, questions: [...current.questions, q('q2', '  who served the   NOTICE  ')] };
      const next = withExtractAnswer(current, current, answer);
      expect(next.questions.map((row) => row.id)).toEqual(['q1']);
    });
  }

  it('keeps the question about another date beside the answered one', () => {
    const asked = (date: string): string =>
      `The extracted entry "Order passed" gives the date ${date}, which its quote does not state. Please confirm it or leave it out.`;
    const held = q('q1', asked('20 April 2026'), { origin: 'extraction', sectionId: null, status: 'answered',
      answer: 'It is 20 April 2026.', answeredAt: AT });
    const current = base({ questions: [held] });
    const answer = { ...current, questions: [...current.questions,
      q('q2', asked('21 April 2026'), { origin: 'extraction', sectionId: null })] };
    const next = withExtractAnswer(current, current, answer);
    expect(next.questions.map((row) => row.id)).toEqual(['q1', 'q2']);
  });

  it('treats a danda and a question mark as the same last mark', () => {
    const current = base({ questions: [q('q1', 'क्या नोटिस दी गई थी?')] });
    const answer = { ...current, questions: [...current.questions, q('q2', 'क्या नोटिस दी गई थी।')] };
    const next = withExtractAnswer(current, current, answer);
    expect(next.questions.map((row) => row.id)).toEqual(['q1']);
  });
});
