// A changed answer marks a section "an answer changed" in both languages; an old draft that stored the fact words
// still reads as before.
import { describe, expect, it } from 'vitest';
import { emptyMatter } from '@arzi/core/matterOps';
import { translate } from '@arzi/core/i18n';
import type { MatterBodyV1, SectionDraft } from '@arzi/core/matter';
import { markForAnswers } from '../../app/answerMarks';
import { staleWords } from './staleReason';

const NOW = '2030-02-01T10:00:00Z';
const draft: SectionDraft = {
  sectionId: 'facts', status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: 'invented-model', promptVersion: null,
    paragraphs: [{ id: 'p-f', text: 'An invented paragraph.', factIds: [], basis: 'records' }] }],
};

describe('an answer changed', () => {
  const base = { ...emptyMatter(), sections: { facts: draft } } as MatterBodyV1;
  const withAnswer = (answer: string): MatterBodyV1 => ({ ...base,
    interview: [{ key: 'delay', answer, notApplicable: false, answeredAt: NOW }] });

  it('marks the section with the answer reason, not the fact one', () => {
    const marked = markForAnswers(null, base, withAnswer('An invented answer.'), 'petition').left;
    expect(marked.sections.facts?.staleBecause).toBe('an answer changed');
  });

  it('reads in both languages, and an old stored fact reason reads as before', () => {
    const en = (key: string) => translate('en', key);
    const hi = (key: string) => translate('hi', key);
    expect(staleWords('an answer changed', en)).toBe('an answer changed');
    expect(staleWords('an answer changed', hi)).toBe('उत्तर बदला');
    expect(staleWords('a fact changed', en)).toBe('a fact changed');
    expect(staleWords('a fact changed', hi)).toBe('एक तथ्य बदला');
  });
});
