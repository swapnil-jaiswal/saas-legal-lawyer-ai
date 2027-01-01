// A new bail or substitution draft, whose answers now also reach the model as facts: changing, clearing or adding an
// answer after a section was drafted marks that section for redrafting, and the same answers with spaces around them do
// not. Invented data only.
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1, SectionDraft } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { markForAnswers } from './answerMarks';

const AT = '2030-01-10T10:00:00.000Z';
const drafted = (sectionId: 'application'): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: 'invented-model', promptVersion: null,
    paragraphs: [{ id: 'p1', text: 'An invented paragraph.', factIds: [], basis: 'records' }] }],
});
const draftOf = (docTypeId: string, docAnswers: Record<string, string | boolean>): MatterBodyV1 =>
  ({ ...emptyMatter(), paperLayout: 2, docTypeId, docAnswers, sections: { application: drafted('application') } }) as unknown as MatterBodyV1;

const CASES = [
  { docTypeId: 'criminal_application', key: 'custody_period', was: 'Fourteen months', now: 'Fifteen months', other: 'trial_stage' },
  { docTypeId: 'substitution_application', key: 'abatement_reason', was: 'Invented reason one', now: 'Invented reason two',
    other: 'deceased_party', extra: { setting_aside_abatement: true } },
] as const;

describe.each(CASES)('a changed answer of a new $docTypeId draft', (c) => {
  const extra = 'extra' in c ? c.extra : {};
  const before = draftOf(c.docTypeId, { ...extra, [c.key]: c.was });
  for (const [name, next] of [
    ['changed', { ...extra, [c.key]: c.now }],
    ['cleared', { ...extra }],
    ['another added', { ...extra, [c.key]: c.was, [c.other]: 'Invented added answer' }],
  ] as const) {
    it(`${name}: the drafted section is marked`, () => {
      const out = markForAnswers(null, before, draftOf(c.docTypeId, next), c.docTypeId);
      expect(out.left.sections.application?.status).toBe('stale');
    });
  }
  it('the same answer with spaces around it: nothing is marked', () => {
    const out = markForAnswers(null, before, draftOf(c.docTypeId, { ...extra, [c.key]: ` ${c.was} ` }), c.docTypeId);
    expect(out.left.sections.application?.status).toBe('approved');
  });
});
