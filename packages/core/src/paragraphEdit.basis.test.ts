// Changing the basis of a paragraph changes the printed verification, so a section already approved must be approved
// again; one step of undo puts the basis and the approval back, and setting the same basis again does nothing.
import { describe, expect, it } from 'vitest';
import { basisSnapshotOf, editParagraph, setAllBasisSnapshotOf, setParagraphBasis, undoEdit, undoSetBasis } from './paragraphEdit';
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

  it('undo of a basis change stays drafted when another paragraph changed after it', () => {
    const draft = section('approved', [para('p1', 'One.'), para('p2', 'Two.')]);
    const m = matter(draft);
    const before = basisSnapshotOf(draft.revisions[0]!.paragraphs[0]!, draft);
    const changed = setParagraphBasis(m, 'facts', 'p1', 'records');
    const edited = setParagraphBasis(changed, 'facts', 'p2', 'legal_advice');
    const back = undoEdit(edited, 'facts', 'p1', before);
    expect(back.sections.facts?.status).toBe('drafted');
    expect(back.sections.facts?.revisions[0]?.paragraphs[0]?.basis).toBeNull();
  });

  it('undo of a word edit gives the approval back only when nothing else changed', () => {
    const draft = section('approved', [para('p1', 'One.'), para('p2', 'Two.')]);
    const m = matter(draft);
    const out = editParagraph(m, { sectionId: 'facts', paragraphId: 'p1', text: 'One, changed.', at: AT });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.matter.sections.facts?.status).toBe('drafted');
    expect(undoEdit(out.matter, 'facts', 'p1', out.before).sections.facts?.status).toBe('approved');
    const alsoEdited = setParagraphBasis(out.matter, 'facts', 'p2', 'records');
    expect(undoEdit(alsoEdited, 'facts', 'p1', out.before).sections.facts?.status).toBe('drafted');
  });

  it('set all records one undo that puts back every basis and the approval', () => {
    const draft = section('approved', [para('p1', 'One.'), para('p2', 'Two.'), para('p3', 'Three.', { basis: 'records' })]);
    const m = matter(draft);
    const before = setAllBasisSnapshotOf(draft);
    expect(before).not.toBeNull();
    const changed = setParagraphBasis(m, 'facts', null, 'personal_knowledge');
    expect(changed.sections.facts?.status).toBe('drafted');
    const back = undoSetBasis(changed, 'facts', before!);
    expect(back.sections.facts?.status).toBe('approved');
    expect(back.sections.facts?.revisions[0]?.paragraphs.map((p) => p.basis))
      .toEqual([null, null, 'records']);
  });

  it('keeps a stale mark and its reason when a basis is chosen', () => {
    const draft: SectionDraft = { ...section('stale', [para('p1', 'One.'), para('p2', 'Two.')]), staleBecause: 'case facts changed' };
    const m = matter(draft);
    const one = setParagraphBasis(m, 'facts', 'p1', 'records');
    expect(one.sections.facts?.status).toBe('stale');
    expect(one.sections.facts?.staleBecause).toBe('case facts changed');
    expect(one.sections.facts?.revisions[0]?.paragraphs[0]?.basis).toBe('records');
    const all = setParagraphBasis(m, 'facts', null, 'records');
    expect(all.sections.facts?.status).toBe('stale');
    expect(all.sections.facts?.staleBecause).toBe('case facts changed');
  });

  it('undo of a basis change stays stale when the section became stale after it', () => {
    const draft = section('approved', [para('p1', 'One.', { basis: 'personal_knowledge' }), para('p2', 'Two.')]);
    const m = matter(draft);
    const before = basisSnapshotOf(draft.revisions[0]!.paragraphs[0]!, draft);
    const changed = setParagraphBasis(m, 'facts', 'p1', 'records');
    const stale: SectionDraft = { ...changed.sections.facts!, status: 'stale', staleBecause: 'an answer changed' };
    const back = undoEdit({ ...changed, sections: { ...changed.sections, facts: stale } }, 'facts', 'p1', before);
    expect(back.sections.facts?.status).toBe('stale');
    expect(back.sections.facts?.staleBecause).toBe('an answer changed');
    expect(back.sections.facts?.revisions[0]?.paragraphs[0]?.basis).toBe('personal_knowledge');
  });

  it('set all undo stays stale when the section became stale after it', () => {
    const draft = section('approved', [para('p1', 'One.'), para('p2', 'Two.')]);
    const m = matter(draft);
    const before = setAllBasisSnapshotOf(draft)!;
    const changed = setParagraphBasis(m, 'facts', null, 'records');
    const stale: SectionDraft = { ...changed.sections.facts!, status: 'stale', staleBecause: 'an answer changed' };
    const back = undoSetBasis({ ...changed, sections: { ...changed.sections, facts: stale } }, 'facts', before);
    expect(back.sections.facts?.status).toBe('stale');
    expect(back.sections.facts?.staleBecause).toBe('an answer changed');
  });

  it('set all undo stays drafted when a paragraph word changed again after it', () => {
    const draft = section('approved', [para('p1', 'One.'), para('p2', 'Two.')]);
    const m = matter(draft);
    const before = setAllBasisSnapshotOf(draft)!;
    const changed = setParagraphBasis(m, 'facts', null, 'records');
    const edited = editParagraph(changed, { sectionId: 'facts', paragraphId: 'p2', text: 'Two, changed.', at: AT });
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    const back = undoSetBasis(edited.matter, 'facts', before);
    expect(back.sections.facts?.status).toBe('drafted');
    expect(back.sections.facts?.revisions[0]?.paragraphs.map((p) => p.basis)).toEqual([null, null]);
  });
});
