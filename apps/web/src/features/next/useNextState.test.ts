// The next-step line reads the draft-wide basis the same way the papers and the gate do: a sworn paragraph with no
// basis of its own but covered by the whole-draft choice is not waiting for a basis.
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { definitionFor } from '@arzi/core/buildDocument';
import { nextStep } from '@arzi/core/nextStep';
import { translate } from '@arzi/core/i18n';
import { buildNextState } from './useNextState';

const AT = '2026-12-29T10:00:00.000Z';

const draftedSections = (definition: NonNullable<ReturnType<typeof definitionFor>>): MatterBodyV1['sections'] =>
  Object.fromEntries(definition.sections.map((section) => [section.key, {
    sectionId: section.key, status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: `p-${section.key}`, text: 'Invented paragraph text.', factIds: [], basis: null }] }],
  }])) as unknown as MatterBodyV1['sections'];

const matterOf = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => {
  const definition = definitionFor('petition')!;
  return {
    kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: 'Invented bare fact.',
    reliefSought: '', stay: { sought: false, interimRelief: '' },
    parties: [
      { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
      { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
    ],
    facts: [{ id: 'f1', text: 'Invented confirmed fact.', source: 'bare_facts', status: 'confirmed', quote: null,
      createdAt: AT }],
    chronology: [], annexures: [], interview: [], sections: draftedSections(definition), questions: [],
    earlierProceedingRefs: [], authorities: [], confirmations: [], ...over,
  };
};

describe('buildNextState: the draft-wide basis', () => {
  const definition = definitionFor('petition');

  it('does not list paragraphs whose basis comes from the whole-draft choice', () => {
    const withoutChoice = buildNextState({ docType: 'petition', matter: matterOf(), definition, blockingCount: 0,
      lastDownloaded: null });
    expect(withoutChoice.basisParagraphs.length).toBeGreaterThan(0);
    const withChoice = buildNextState({ docType: 'petition', matter: matterOf({ oneBasis: 'personal_knowledge' }),
      definition, blockingCount: 0, lastDownloaded: null });
    expect(withChoice.basisParagraphs).toEqual([]);
    expect(nextStep(withChoice)).toMatchObject({ key: 'next_step.download', stage: 'check', place: 'download' });
  });

  it('names the section with each paragraph waiting for a basis', () => {
    const state = buildNextState({ docType: 'petition', matter: matterOf(), definition, blockingCount: 0,
      lastDownloaded: null });
    expect(state.basisParagraphs).toEqual(['Facts, paragraph 1', 'Affidavit, paragraph 1', 'Verification, paragraph 1']);
    const step = nextStep(state);
    expect(step).toMatchObject({
      key: 'next_step.basis_place_many', place: 'basis', stage: 'draft', count: 3,
      params: { paras: 'Facts, paragraph 1; Affidavit, paragraph 1; Verification, paragraph 1' },
    });
    expect(translate('en', step.key, step.params))
      .toBe('Next: choose the basis for Facts, paragraph 1; Affidavit, paragraph 1; Verification, paragraph 1');
    expect(translate('hi', step.key, step.params))
      .toBe('आगे: Facts, paragraph 1; Affidavit, paragraph 1; Verification, paragraph 1 के आधार चुनें');
  });
});
