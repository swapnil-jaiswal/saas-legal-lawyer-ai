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

// The table of a new substitution draft prints the typed dates: a date corrected after the drafting would stand beside
// the older date in the text, so it marks the drafted section like any other answer of this paper.
describe('a changed date of a new substitution draft', () => {
  const dated = (dateValues: Record<string, string>, extra: Partial<MatterBodyV1> = {}): MatterBodyV1 =>
    ({ ...draftOf('substitution_application', { deceased_party: 'Invented name' }), dateValues, ...extra });
  const mark = (from: MatterBodyV1, to: MatterBodyV1, type: 'substitution_application' | 'criminal_application' | 'notice_ni_138' = 'substitution_application') =>
    markForAnswers(null, from, to, type).left.sections.application?.status;
  for (const key of ['death_date', 'knowledge_date']) {
    it(`${key}: corrected, cleared and added mark the section`, () => {
      expect(mark(dated({ [key]: '2026-02-03' }), dated({ [key]: '2026-02-13' }))).toBe('stale');
      expect(mark(dated({ [key]: '2026-02-03' }), dated({ [key]: '' }))).toBe('stale');
      expect(mark(dated({}), dated({ [key]: '2026-02-03' }))).toBe('stale');
    });
    it(`${key}: put back to the first date takes the mark away`, () => {
      const from = dated({ [key]: '2026-02-03' });
      const held = markForAnswers(null, from, dated({ [key]: '2026-02-13' }), 'substitution_application');
      const back = markForAnswers(held, held.left, { ...held.left, dateValues: { [key]: '2026-02-03' } }, 'substitution_application');
      expect(back.left.sections.application?.status).toBe('approved');
    });
  }
  it('an empty box is the same as no date', () => {
    expect(mark(dated({}), dated({ death_date: ' ' }))).toBe('approved');
  });
  it('an old draft and a paper whose table prints no date stay as they are', () => {
    const old = { paperLayout: undefined } as Partial<MatterBodyV1>;
    expect(mark(dated({ death_date: '2026-02-03' }, old), dated({ death_date: '2026-02-13' }, old))).toBe('approved');
    for (const type of ['criminal_application', 'notice_ni_138'] as const) {
      expect(mark(dated({ death_date: '2026-02-03' }), dated({ death_date: '2026-02-13' }), type)).toBe('approved');
    }
  });
});
