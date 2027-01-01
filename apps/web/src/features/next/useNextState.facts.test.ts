// The next-line state fills the two facts fields: how many facts are confirmed, and whether the next section to
// draft needs a confirmed fact (through sectionRequiresFacts, never a copy of it). Only invented data.
import { describe, expect, it } from 'vitest';
import { emptyMatter } from '@arzi/core/matterOps';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { nextStep } from '@arzi/core/nextStep';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { buildNextState } from './useNextState';

const NOW = '2026-12-01T10:00:00.000Z';
const party = (role: 'petitioner' | 'respondent', name: string): Party =>
  ({ id: `${role}-1`, role, order: 1, name, aliases: [], description: '' });
const named = (): Party[] => [party('petitioner', 'Zorvan Quillfeather'), party('respondent', 'Mirel Tandakar')];
const fact = (id: string, status: 'proposed' | 'confirmed') => ({
  id, text: `Invented fact ${id}.`, source: 'bare_facts' as const, status, quote: null, createdAt: NOW,
});
const body = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({ ...emptyMatter(), ...over });
const petition = ALL_DEFINITIONS.find((definition) => definition.id === 'petition') ?? null;
const stateOf = (over: Partial<MatterBodyV1> = {}) => buildNextState({
  docType: 'petition', matter: body(over), definition: petition, blockingCount: 0, lastDownloaded: null,
});

const sectionDraft = (key: string) => ({
  sectionId: key, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'p1', text: 'Invented paragraph.', factIds: [], basis: 'personal_knowledge' }] }],
});

describe('buildNextState: factsConfirmed and nextNeedsFact', () => {
  it('counts only confirmed facts, and an unconfirmed proposed fact leaves the new line in place', () => {
    const state = stateOf({ parties: named(), bareFacts: 'Invented words.', facts: [fact('f1', 'proposed')] });
    expect(state.factsConfirmed).toBe(0);
    expect(state.nextNeedsFact).toBe(true);
    const step = nextStep(state);
    expect(step.key).toBe('next_step.confirm_one_fact');
    expect(step.button).toBe('next_step.btn_check_facts');
  });

  it('one confirmed fact moves the line on, and the rest of the facts are only mentioned as left out', () => {
    const state = stateOf({ parties: named(), bareFacts: 'Invented words.',
      facts: [fact('f1', 'confirmed'), fact('f2', 'proposed')] });
    expect(state.factsConfirmed).toBe(1);
    expect(state.nextNeedsFact).toBe(true);
    expect(nextStep(state).key).toBe('next_step.before_send');
    const later = stateOf({ parties: named(), bareFacts: 'Invented words.',
      facts: [fact('f1', 'confirmed'), fact('f2', 'proposed')],
      sections: { facts: sectionDraft('facts') } as unknown as MatterBodyV1['sections'] });
    expect(nextStep(later).key).toBe('next_step.facts_one');
  });

  it('a fact left out on purpose (not proposed, not confirmed) never counts as waiting', () => {
    const leftOut = { ...fact('f1', 'proposed'), status: 'left_out' as unknown as 'proposed' };
    const state = stateOf({ parties: named(), bareFacts: 'Invented words.',
      facts: [fact('f0', 'confirmed'), leftOut] });
    expect(state.factsConfirmed).toBe(1);
    expect(state.factsUnconfirmed).toBe(0);
    expect(nextStep(state).key).toBe('next_step.before_send');
  });

  it('nextNeedsFact is false when the next section does not require facts', () => {
    const sections = Object.fromEntries(['synopsis', 'facts', 'grounds', 'prayer', 'affidavit']
      .map((key) => [key, sectionDraft(key)])) as unknown as MatterBodyV1['sections'];
    const state = stateOf({ parties: named(), bareFacts: 'Invented words.',
      facts: [fact('f1', 'proposed')], sections });
    expect(state.sections.nextKey).toBe('verification');
    expect(state.nextNeedsFact).toBe(false);
    expect(nextStep(state).key).not.toBe('next_step.confirm_one_fact');
  });

  it('counts a typed date as a confirmed fact, as the drafting gate does', () => {
    const notice = ALL_DEFINITIONS.find((definition) => definition.id === 'notice_ni_138') ?? null;
    const state = buildNextState({ docType: 'notice_ni_138', definition: notice, blockingCount: 0,
      lastDownloaded: null,
      matter: body({ parties: named(), bareFacts: 'Invented words.', facts: [fact('f1', 'proposed')],
        dateValues: { notice_date: '2026-11-01' },
        sections: { notice_subject: sectionDraft('notice_subject') } as unknown as MatterBodyV1['sections'] }) });
    expect(state.nextNeedsFact).toBe(true);
    expect(state.factsConfirmed).toBe(1);
    expect(nextStep(state).key).toBe('next_step.facts_one');
  });

  it('a stored date fact whose date field was cleared is not counted, as the drafting gate drops it', () => {
    const notice = ALL_DEFINITIONS.find((definition) => definition.id === 'notice_ni_138') ?? null;
    const state = buildNextState({ docType: 'notice_ni_138', definition: notice, blockingCount: 0,
      lastDownloaded: null,
      matter: body({ parties: named(), bareFacts: 'Invented words.',
        facts: [{ id: 'date:notice_date', text: 'Date of the notice: 1 October 2026.', source: 'advocate',
          status: 'confirmed', quote: null, createdAt: NOW }],
        dateValues: { notice_date: '' },
        sections: { notice_subject: sectionDraft('notice_subject') } as unknown as MatterBodyV1['sections'] }) });
    expect(state.factsConfirmed).toBe(0);
    expect(state.nextNeedsFact).toBe(true);
    expect(nextStep(state).key).toBe('next_step.confirm_one_fact');
  });

  it('a cheque notice with cheque_amount answered and no stored confirmed fact keeps today line', () => {
    const notice = ALL_DEFINITIONS.find((definition) => definition.id === 'notice_ni_138') ?? null;
    const state = buildNextState({ docType: 'notice_ni_138', definition: notice, blockingCount: 0,
      lastDownloaded: null,
      matter: body({ parties: named(), bareFacts: 'Invented words.', facts: [fact('f1', 'proposed')],
        docAnswers: { cheque_amount: '250000' } }) });
    expect(state.factsConfirmed).toBe(1);
    expect(nextStep(state).key).toBe('next_step.before_send');
    expect(nextStep(state).button).toBe('next_step.btn_review_sending');
    const nextBody = buildNextState({ docType: 'notice_ni_138', definition: notice, blockingCount: 0,
      lastDownloaded: null,
      matter: body({ parties: named(), bareFacts: 'Invented words.', facts: [fact('f1', 'proposed')],
        docAnswers: { cheque_amount: '250000' },
        sections: { notice_subject: sectionDraft('notice_subject') } as unknown as MatterBodyV1['sections'] }) });
    expect(nextBody.nextNeedsFact).toBe(true);
    expect(nextBody.factsConfirmed).toBe(1);
    expect(nextStep(nextBody).key).toBe('next_step.facts_one');
  });

  it('nextNeedsFact is false when the paper has no definition', () => {
    const state = buildNextState({ docType: 'petition', matter: body({ parties: named(),
      bareFacts: 'Invented words.', facts: [fact('f1', 'proposed')] }), definition: null, blockingCount: 0,
    lastDownloaded: null });
    expect(state.factsConfirmed).toBe(0);
    expect(state.nextNeedsFact).toBe(false);
  });
});
