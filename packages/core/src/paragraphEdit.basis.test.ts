// Changing the basis of a paragraph changes the printed verification, so a section already approved must be approved
// again; one step of undo puts the basis and the approval back, and setting the same basis again does nothing.
import { describe, expect, it } from 'vitest';
import { basisSnapshotOf, setParagraphBasis, undoEdit } from './paragraphEdit';
import type { MatterBodyV1, Paragraph, SectionDraft } from './matter';

const AT = '2026-05-04T09:00:00.000Z';

const para = (id: string, text: string, over: Partial<Paragraph> = {}): Paragraph =>
  ({ id, text, factIds: ['f1'], basis: null, ...over });

const section = (status: SectionDraft['status'], paragraphs: Paragraph[]): SectionDraft => ({
  sectionId: 'facts', status, currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs, instruction: null, model: null, promptVersion: null }],
});

const matter = (draft: SectionDraft): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
  sections: { facts: draft }, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
});

describe('setParagraphBasis on an approved section', () => {
  it('takes the approval away when the basis of a paragraph changes', () => {
    const m = matter(section('approved', [para('p1', 'One.'), para('p2', 'Two.')]));
    const out = setParagraphBasis(m, 'facts', 'p1', 'records');
    const draft = out.sections.facts;
    expect(draft?.status).toBe('drafted');
    expect(draft?.staleBecause).toBeNull();
    expect(draft?.revisions[0]?.paragraphs[0]?.basis).toBe('records');
  });

  it('takes the approval away when every unstated basis is set at once', () => {
    const m = matter(section('approved', [para('p1', 'One.'), para('p2', 'Two.', { basis: 'records' })]));
    const out = setParagraphBasis(m, 'facts', null, 'personal_knowledge');
    expect(out.sections.facts?.status).toBe('drafted');
    expect(out.sections.facts?.revisions[0]?.paragraphs.map((p) => p.basis))
      .toEqual(['personal_knowledge', 'records']);
  });

  it('changes nothing at all when the same basis is set again', () => {
    const m = matter(section('approved', [para('p1', 'One.', { basis: 'records' })]));
    expect(setParagraphBasis(m, 'facts', 'p1', 'records')).toBe(m);
    expect(setParagraphBasis(m, 'facts', 'p1', 'records').sections.facts?.status).toBe('approved');
  });

  it('changes nothing when every paragraph already has a basis and all are set at once', () => {
    const m = matter(section('approved', [para('p1', 'One.', { basis: 'records' })]));
    expect(setParagraphBasis(m, 'facts', null, 'records')).toBe(m);
    expect(setParagraphBasis(m, 'facts', 'missing', 'records')).toBe(m);
  });

  it('undo puts back both the basis and the approval the change took away', () => {
    const draft = section('approved', [para('p1', 'One.')]);
    const m = matter(draft);
    const before = basisSnapshotOf(draft.revisions[0]!.paragraphs[0]!, draft);
    const changed = setParagraphBasis(m, 'facts', 'p1', 'records');
    expect(changed.sections.facts?.status).toBe('drafted');
    const back = undoEdit(changed, 'facts', 'p1', before);
    expect(back.sections.facts?.status).toBe('approved');
    expect(back.sections.facts?.revisions[0]?.paragraphs[0]?.basis).toBeNull();
    expect(back.sections.facts?.revisions[0]?.paragraphs[0]?.text).toBe('One.');
  });
});
