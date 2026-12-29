// What a model answer adds, and when it is already on the body. A corrected paragraph, a new paragraph, a figure on
// its own, a repeated chronology entry or question, and a revision that repeats an older wording must each land or
// stay exactly once; an answer whose inputs did not move stays current.
import { describe, expect, it } from 'vitest';
import type { ChronologyEntry, MatterBodyV1, Question, SectionDraft } from '@arzi/core/matter';
import { extractDelta, withExtractAnswer, withSectionAnswer } from './answerDelta';

const AT = '2026-12-13T10:00:00.000Z';

const q = (id: string, text: string): Question =>
  ({ id, origin: 'model', sectionId: 'facts', text, factKey: null, status: 'open', answer: null, createdAt: AT, answeredAt: null });

const base = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: 'typed before the call',
  reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [], chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], ...over,
});

const entry = (id = 'c1'): ChronologyEntry =>
  ({ id, date: '2026-01-05', dateText: '5 January 2026', event: 'The order was served', factIds: [],
    annexureId: null, quote: null, status: 'confirmed' });

const para = (id: string, text: string) => ({ id, text, factIds: ['f1'], basis: null });

const revision = (rev: number, paragraphs: { id: string; text: string; factIds: string[]; basis: null }[]) =>
  ({ rev, createdAt: AT, instruction: null, model: null, promptVersion: null, paragraphs });

const draft = (revisions: SectionDraft['revisions'], currentRev: number): SectionDraft =>
  ({ sectionId: 'facts', status: 'drafted', currentRev, staleBecause: null, revisions });

const answerWith = (sent: MatterBodyV1, paragraphs: { id: string; text: string; factIds: string[]; basis: null }[]) =>
  ({ ...sent, sections: { facts: draft([revision(1, paragraphs)], 1) } } as MatterBodyV1);

describe('withSectionAnswer: a revision that differs from what the body holds', () => {
  it('adds a new revision when the wording of an existing paragraph changed', () => {
    const sent = base();
    const current = base({ sections: { facts: draft([revision(1, [para('p1', 'The fee was Rs 5 lakh.')])], 1) } });
    const answer = answerWith(sent, [para('p1', 'The fee was Rs 6 lakh.')]);

    const next = withSectionAnswer(current, sent, answer, 'facts', 'changed');

    expect(next?.sections.facts?.currentRev).toBe(2);
    expect(next?.sections.facts?.revisions.at(-1)?.paragraphs[0]?.text).toBe('The fee was Rs 6 lakh.');
  });

  it('adds a new revision when the answer brings an extra paragraph', () => {
    const sent = base();
    const current = base({ sections: { facts: draft([revision(1, [para('p1', 'The notice was served.')])], 1) } });
    const answer = answerWith(sent, [para('p1', 'The notice was served.'), para('p2', 'The order was dated 5 January 2026.')]);

    const next = withSectionAnswer(current, sent, answer, 'facts', 'changed');

    expect(next?.sections.facts?.currentRev).toBe(2);
    expect(next?.sections.facts?.revisions.at(-1)?.paragraphs.map((p) => p.text))
      .toEqual(['The notice was served.', 'The order was dated 5 January 2026.']);
  });

  it('keeps a revision whose paragraph holds only a figure', () => {
    const sent = base();
    const current = base({ sections: { facts: draft([revision(1, [para('p1', 'The fee was paid.')])], 1) } });
    const answer = answerWith(sent, [para('p2', '2031.')]);

    const next = withSectionAnswer(current, sent, answer, 'facts', 'changed');

    expect(next?.sections.facts?.currentRev).toBe(2);
    expect(next?.sections.facts?.revisions.at(-1)?.paragraphs.map((p) => p.text)).toEqual(['2031.']);
  });

  it('adds a revision whose paragraph has a new id with the same words', () => {
    const sent = base();
    const current = base({ sections: { facts: draft([revision(1, [para('p1', 'The fee was Rs 5 lakh.')])], 1) } });
    const answer = answerWith(sent, [para('p2', 'The fee was Rs 5 lakh.')]);

    const next = withSectionAnswer(current, sent, answer, 'facts', 'changed');

    expect(next?.sections.facts?.currentRev).toBe(2);
    expect(next?.sections.facts?.revisions.at(-1)?.paragraphs[0]?.id).toBe('p2');
  });

  it('adds an answer that repeats an older wording when the revision in force differs', () => {
    const sent = base();
    const current = base({ sections: { facts: draft([
      revision(1, [para('p1', 'The fee was Rs 5 lakh.')]),
      revision(2, [para('p1', 'The fee was Rs 6 lakh.')]),
    ], 2) } });
    const answer = answerWith(sent, [para('p1', 'The fee was Rs 5 lakh.')]);

    const next = withSectionAnswer(current, sent, answer, 'facts', 'changed');

    expect(next?.sections.facts?.currentRev).toBe(3);
    expect(next?.sections.facts?.revisions).toHaveLength(3);
    expect(next?.sections.facts?.revisions.at(-1)?.paragraphs[0]?.text).toBe('The fee was Rs 5 lakh.');
  });

  it('numbers the new revision after the highest stored one, whatever the order', () => {
    const sent = base();
    const current = base({ sections: { facts: draft([
      revision(3, [para('p1', 'third')]),
      revision(1, [para('p1', 'first')]),
    ], 3) } });
    const answer = answerWith(sent, [para('p2', 'the new wording')]);

    const next = withSectionAnswer(current, sent, answer, 'facts', 'changed');

    expect(next?.sections.facts?.currentRev).toBe(4);
    expect(next?.sections.facts?.revisions.at(-1)?.rev).toBe(4);
  });

  it('leaves the answer current when a confirmed fact is unchanged', () => {
    const fact = { id: 'f1', text: 'The fee was Rs 1,20,000.', source: 'advocate' as const, status: 'confirmed' as const,
      quote: null, createdAt: AT };
    const sent = base({ facts: [fact] });
    const current = base({ facts: [fact] });
    const answer = answerWith(sent, [para('p1', 'The fee was Rs 1,20,000.')]);

    const next = withSectionAnswer(current, sent, answer, 'facts', 'changed');

    expect(next?.sections.facts?.status).toBe('drafted');
    expect(next?.sections.facts?.staleBecause).toBeNull();
  });
});

describe('withSectionAnswer and withExtractAnswer: a row already on the body is not added again', () => {
  it('keeps the existing question when the answer reuses its id with other words', () => {
    const sent = base();
    const current = base({ questions: [q('q1', 'Who served the notice?')] });
    const answer: MatterBodyV1 = { ...sent, questions: [q('q1', 'When was the notice served?')] };

    const next = withSectionAnswer(current, sent, answer, 'facts', 'changed');

    expect(next).toBeNull();
  });

  it('does not add a chronology entry the newest body already holds', () => {
    const sent = base();
    const answer: MatterBodyV1 = { ...sent, chronology: [entry()] };
    const current = base({ chronology: [entry()] });

    const next = withExtractAnswer(current, sent, answer);

    expect(next.chronology.map((row) => row.id)).toEqual(['c1']);
  });

  it('does not add an extraction question the newest body already asks in other words', () => {
    const sent = base();
    const answer: MatterBodyV1 = { ...sent, questions: [q('q2', 'When was the order served?')] };
    const current = base({ questions: [q('q1', 'When was the order served?')] });

    const next = withExtractAnswer(current, sent, answer);

    expect(next.questions.map((row) => row.id)).toEqual(['q1']);
  });

  it('reports only the facts the extraction answer adds beyond the snapshot', () => {
    const f1 = { id: 'f1', text: 'The order was served.', source: 'bare_facts' as const, status: 'confirmed' as const,
      quote: null, createdAt: AT };
    const f2 = { id: 'f2', text: 'The fee was Rs 1,20,000.', source: 'bare_facts' as const, status: 'proposed' as const,
      quote: null, createdAt: AT };
    const sent = base({ facts: [f1], chronology: [entry()] });
    const answer: MatterBodyV1 = { ...sent, facts: [f1, f2], chronology: [entry(), { ...entry('c2'), event: 'The fee was paid' }] };

    const delta = extractDelta(sent, answer);

    expect(delta.kind).toBe('extract');
    if (delta.kind !== 'extract') return;
    expect(delta.facts.map((row) => row.id)).toEqual(['f2']);
    expect(delta.chronology.map((row) => row.id)).toEqual(['c2']);
  });
});
