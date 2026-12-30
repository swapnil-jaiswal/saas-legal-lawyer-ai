// Piece C2 repair: a version 2 answer carries the whole merged section. If the section in force changed while the
// call ran, its untouched paragraphs would be put back to older words, so the write is refused.
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1, Paragraph, SectionDraft, SectionRevision } from '@arzi/core/matter';
import { withSectionAnswer } from './answerDelta';

const AT = '2026-12-13T10:00:00.000Z';

const para = (id: string, text: string): Paragraph => ({ id, text, factIds: ['f1'], basis: null });

const revision = (rev: number, paragraphs: Paragraph[]): SectionRevision =>
  ({ rev, createdAt: AT, paragraphs, instruction: null, model: null, promptVersion: null });

const draft = (rev: number, paragraphs: Paragraph[]): SectionDraft =>
  ({ sectionId: 'facts', status: 'drafted', currentRev: rev, staleBecause: null, revisions: [revision(rev, paragraphs)] });

const base = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [{ id: 'f1', text: 'A fact.', source: 'bare_facts', status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [], ...over,
});

describe('withSectionAnswer: a change-only answer against a section edited meanwhile', () => {
  const sent = base({ sections: { facts: draft(1, [para('p1', 'Old one.'), para('p2', 'Old two.')]) } });
  const answer = base({ sections: { facts: draft(2, [para('p1', 'Old one.'), para('p2', 'New two.')]) } });
  const edited = base({ sections: { facts: draft(1, [para('p1', 'Hand edit one.'), para('p2', 'Old two.')]) } });

  it('writes the answer when the section in force is the one it was built from', () => {
    const next = withSectionAnswer(sent, sent, answer, 'facts', 'reason', undefined, undefined, [], 2);
    expect(next?.sections.facts?.currentRev).toBe(2);
  });

  it('refuses the write when an untouched paragraph changed while the call ran', () => {
    expect(withSectionAnswer(edited, sent, answer, 'facts', 'reason', undefined, undefined, [], 2)).toBeNull();
  });

  it('refuses the write when only the basis of an untouched paragraph changed while the call ran', () => {
    const based = base({ sections: { facts: draft(1, [para('p1', 'Old one.'), para('p2', 'Old two.')]) } });
    const p1 = based.sections.facts?.revisions[0]?.paragraphs[0];
    if (p1 !== undefined) p1.basis = 'records';
    expect(withSectionAnswer(based, sent, answer, 'facts', 'reason', undefined, undefined, [], 2)).toBeNull();
  });

  it('refuses the write when only the hand-edit marks of an untouched paragraph changed while the call ran', () => {
    const marked = base({ sections: { facts: draft(1, [para('p1', 'Old one.'), para('p2', 'Old two.')]) } });
    const p1 = marked.sections.facts?.revisions[0]?.paragraphs[0];
    if (p1 !== undefined) { p1.editedBy = 'advocate'; p1.editedAt = AT; }
    expect(withSectionAnswer(marked, sent, answer, 'facts', 'reason', undefined, undefined, [], 2)).toBeNull();
  });

  it('writes nothing when called a second time on the body the first call made', () => {
    const once = withSectionAnswer(sent, sent, answer, 'facts', 'reason', undefined, undefined, [], 2);
    expect(once).not.toBeNull();
    if (once === null) return;
    const twice = withSectionAnswer(once, sent, answer, 'facts', 'reason', undefined, undefined, [], 2);
    expect(twice).toBe(once);
    expect(twice?.sections.facts?.currentRev).toBe(2);
    expect(twice?.sections.facts?.revisions).toHaveLength(2);
  });
});
