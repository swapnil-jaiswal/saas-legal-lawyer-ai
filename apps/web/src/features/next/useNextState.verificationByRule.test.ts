// C1 petition verification by rule and the next line: the clause the rule writes is never named as a sworn paragraph
// without a basis, so the line does not send the advocate to give it one; a clause changed by hand is named, as one
// the AI wrote is today. Invented data only.
import { describe, expect, it } from 'vitest';
import { emptyMatter } from '@arzi/core/matterOps';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import type { MatterBodyV1, SectionDraft } from '@arzi/core/matter';
import { buildNextState } from './useNextState';

const AT = '2030-01-01T10:00:00.000Z';
const CLAUSE = 'I, the deponent above named, do hereby verify that the contents of paragraph 1 of the facts are true to my '
  + 'personal knowledge.';
const facts: SectionDraft = { sectionId: 'facts', status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: 'invented-model', promptVersion: 'v3',
    paragraphs: [{ id: 'f1', text: 'Invented fact paragraph.', factIds: [], basis: 'personal_knowledge' }] }] };
const verification = (by: 'rule' | 'ai', handEdited = false): SectionDraft => ({
  sectionId: 'verification', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: by === 'ai' ? 'invented-model' : null,
    promptVersion: by === 'rule' ? 'rule-verification:v1:invented' : 'v3',
    paragraphs: [{ id: 'v1', text: handEdited ? `${CLAUSE} Changed by hand.` : CLAUSE, factIds: [], basis: null,
      ...(handEdited ? { editedBy: 'advocate' as const, editedAt: AT } : {}) }] }],
});
const basisOfState = (v: SectionDraft, lang: 'en' | 'hi' = 'en'): string[] => {
  const matter: MatterBodyV1 = { ...emptyMatter(), sections: { facts, verification: v } };
  return buildNextState({ docType: 'petition', matter, definition: ALL_DEFINITIONS.find((d) => d.id === 'petition') ?? null,
    blockingCount: 0, lastDownloaded: null, lang }).basisParagraphs;
};

describe('the next line and the verification clause', () => {
  it('a clause written by rule is not named, in English or Hindi', () => {
    expect(basisOfState(verification('rule'))).toEqual([]);
    expect(basisOfState(verification('rule'), 'hi')).toEqual([]);
  });
  it('a rule clause changed by hand is named', () => {
    expect(basisOfState(verification('rule', true))).toEqual(['Verification, paragraph 1']);
  });
  it('a clause the AI wrote is named, as today', () => {
    expect(basisOfState(verification('ai'))).toEqual(['Verification, paragraph 1']);
  });
});
