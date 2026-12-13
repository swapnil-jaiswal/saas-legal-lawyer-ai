// F152E: the same question for the same section and the same text is asked once. A section drafted again asks its one
// question about a doubtful figure with a fresh id every time, so before this piece five drafts left five identical
// questions in the matter, answered or not. The copy the matter already holds is the question: it is not added again.
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1, ModelSectionId, Question } from '@arzi/core/matter';
import { withSectionAnswer } from './answerDelta';

const AT = '2026-12-13T10:00:00.000Z';

const asked = 'This paragraph says 5 lakh. Your facts do not show this figure. Please check it.';

const q = (id: string, text: string, over: Partial<Question> = {}): Question => ({
  id, origin: 'grounding', sectionId: 'facts' as ModelSectionId, text, factKey: null, status: 'open',
  answer: null, createdAt: AT, answeredAt: null, ...over,
});

const base = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: 'typed before the call',
  reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [], chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], ...over,
});

const revision = (rev: number, id: string, text: string) => ({
  rev, createdAt: AT, paragraphs: [{ id, text, factIds: ['f1'], basis: null }], instruction: null, model: null,
  promptVersion: null,
});

// One answer of runSection: the snapshot it was given, one revision, and the question the check raised this time.
const answerWith = (sent: MatterBodyV1, question: Question, sectionId: ModelSectionId = 'facts'): MatterBodyV1 => ({
  ...sent,
  questions: [question],
  sections: {
    [sectionId]: { sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [revision(1, `p-${question.id}`, `The fee was 5 lakh, drafted on the call ${question.id}.`)] },
  },
});

describe('the same question in the same section with the same text', () => {
  it('is not added again on a new draft, in its own words', () => {
    const sent = base();
    const first = withSectionAnswer(sent, sent, answerWith(sent, q('q1', asked)), 'facts', 'reason');
    expect(first?.questions.map((row) => row.id)).toEqual(['q1']);

    // The section is drafted again: a new snapshot, a new revision, and the same question with a new id.
    const again = withSectionAnswer(first ?? sent, first ?? sent, answerWith(first ?? sent, q('q2', asked)), 'facts', 'reason');
    expect(again?.questions.map((row) => row.id)).toEqual(['q1']);
    expect(again?.sections.facts?.revisions).toHaveLength(2);
  });

  it('is not added again once the advocate has answered it, and it stays answered', () => {
    const sent = base();
    const answered = q('q1', asked, { status: 'answered', answer: 'The compensation was 5 lakh.', answeredAt: AT });
    const current = base({ questions: [answered] });
    const next = withSectionAnswer(current, sent, answerWith(sent, q('q2', asked)), 'facts', 'reason');
    expect(next?.questions).toHaveLength(1);
    expect(next?.questions[0]).toMatchObject({ id: 'q1', status: 'answered', answer: 'The compensation was 5 lakh.' });
  });

  it('is not added again through the path that keeps an empty answer', () => {
    // A revision with no word left in it is never written, but its question still reaches the body once, and once only.
    const sent = base();
    const empty = (question: Question): MatterBodyV1 => ({
      ...sent, questions: [question],
      sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
        revisions: [revision(1, `p-${question.id}`, '')] } },
    });
    const first = withSectionAnswer(sent, sent, empty(q('q1', asked)), 'facts', 'reason');
    expect(first?.questions.map((row) => row.id)).toEqual(['q1']);
    const again = withSectionAnswer(first ?? sent, first ?? sent, empty(q('q2', asked)), 'facts', 'reason');
    expect(again).toBeNull();
  });

  it('is added when the words differ, and when the section differs', () => {
    const sent = base();
    const current = base({ questions: [q('q1', asked)] });
    const other = withSectionAnswer(current, sent, answerWith(sent, q('q2', 'This paragraph says 2 crore. Your facts do not show this figure. Please check it.')), 'facts', 'reason');
    expect(other?.questions.map((row) => row.id)).toEqual(['q1', 'q2']);
    const elsewhere = withSectionAnswer(current, sent, answerWith(sent, q('q3', asked, { sectionId: 'grounds' }), 'grounds'), 'grounds', 'reason');
    expect(elsewhere?.questions.map((row) => row.id)).toEqual(['q1', 'q3']);
  });

  it('lands two identical questions of one answer as one', () => {
    const sent = base();
    const answer: MatterBodyV1 = {
      ...sent,
      questions: [q('q1', asked), q('q2', `  ${asked.replace('.', '.\n')}`)],
      sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
        revisions: [revision(1, 'p1', 'The fee was 5 lakh.')] } },
    };
    const next = withSectionAnswer(sent, sent, answer, 'facts', 'reason');
    expect(next?.questions.map((row) => row.id)).toEqual(['q1']);
  });
});
