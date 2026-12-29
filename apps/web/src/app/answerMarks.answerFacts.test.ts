// Changing an answer of a paper that sends its answers as facts (the bail application) puts the sections drafted with
// it out of date, just as changing any other answer does. Invented data only.
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1, SectionDraft } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { markForAnswers } from './answerMarks';

const NOW = '2026-12-13T10:00:00.000Z';
const BAIL = 'criminal_application';

const section = (): SectionDraft => ({
  sectionId: 'application', status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: 'invented-model', promptVersion: null,
    paragraphs: [{ id: 'p-application', text: 'An invented paragraph.', factIds: [], basis: 'records' }] }],
});

const matterWith = (docAnswers: MatterBodyV1['docAnswers']): MatterBodyV1 =>
  ({ ...emptyMatter(), docTypeId: BAIL, docAnswers, sections: { application: section() } }) as MatterBodyV1;

describe('markForAnswers on a paper whose answers travel as facts', () => {
  it('marks the section stale when an answer is changed, removed or added', () => {
    const base = matterWith({ custody_period: '14 months' });
    const cases: Record<string, string>[] = [{ custody_period: '15 months' }, {},
      { custody_period: '14 months', trial_stage: 'Chargesheet filed' }];
    for (const next of cases) {
      const out = markForAnswers(null, base, matterWith(next), BAIL);
      expect(out.left.sections.application?.status, JSON.stringify(next)).toBe('stale');
    }
  });

  it('leaves the section approved when the answers did not change', () => {
    const base = matterWith({ custody_period: '14 months' });
    const out = markForAnswers(null, base, matterWith({ custody_period: ' 14 months ' }), BAIL);
    expect(out.left.sections.application?.status).toBe('approved');
  });
});
