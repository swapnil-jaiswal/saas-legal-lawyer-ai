// gf141: a section right after it is drafted says it is current; only a real change of a fact or a paragraph it
// rests on (or another input the request carried) makes it out of date.
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { appendRevision } from '@arzi/core/sections';
import { withSectionAnswer } from './answerDelta';

const AT = '2026-12-13T10:00:00.000Z';
const rev = (revNo: number, id: string, text: string, factIds: string[] = []) => ({
  rev: revNo, createdAt: AT, instruction: null, model: null, promptVersion: null,
  paragraphs: [{ id, text, factIds, basis: null }],
});

const base = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '',
  reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quilfeather', aliases: [], description: '' }],
  facts: [{ id: 'f1', text: 'A confirmed fact for this draft.', source: 'bare_facts', status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {
    facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null, revisions: [rev(1, 'a1', 'The facts para.', ['f1'])] },
    grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null, revisions: [rev(1, 'b1', 'The grounds para.', ['f1'])] },
    prayer: { sectionId: 'prayer', status: 'drafted', currentRev: 1, staleBecause: null, revisions: [rev(1, 'c1', 'The prayer para.', ['f1'])] },
  }, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  ...over,
} as unknown as MatterBodyV1);

const synopsis = (from: MatterBodyV1, text = 'The synopsis para.'): MatterBodyV1 =>
  appendRevision({ ...from }, 'synopsis', [{ id: 's1', text, factIds: ['f1'], basis: null }],
    { instruction: null, model: null, promptVersion: null, at: AT });

const hiddenWord: Party = { id: 'hw1', role: 'respondent', order: 2, name: 'Zentapur School', aliases: [], description: '', hidden: true } as Party;

describe('gf141: the Synopsis right after it was drafted', () => {
  it('a first draft is current', () => {
    const sent = base();
    const next = withSectionAnswer(JSON.parse(JSON.stringify(sent)), sent, synopsis(sent), 'synopsis', 'reason', 'petition');
    expect(next?.sections.synopsis?.status).toBe('drafted');
    expect(next?.sections.synopsis?.staleBecause).toBeNull();
  });

  it('a redraft is current', () => {
    const drafted = synopsis(base());
    const answer = appendRevision({ ...drafted }, 'synopsis',
      [{ id: 's2', text: 'The synopsis again.', factIds: ['f1'], basis: null }],
      { instruction: 'Shorten it.', model: null, promptVersion: null, at: AT });
    const next = withSectionAnswer(JSON.parse(JSON.stringify(drafted)), drafted, answer, 'synopsis', 'reason', 'petition');
    expect(next?.sections.synopsis?.status).toBe('drafted');
    expect(next?.sections.synopsis?.staleBecause).toBeNull();
  });

  it('a word hidden while the call ran (a hidden party added by the guard) does not make it out of date', () => {
    const sent = base();
    const current = base({ parties: [...base().parties, hiddenWord] });
    const next = withSectionAnswer(current, sent, synopsis(sent), 'synopsis', 'reason', 'petition');
    expect(next?.sections.synopsis?.status).toBe('drafted');
    expect(next?.sections.synopsis?.staleBecause).toBeNull();
  });

  it('a changed fact makes it out of date', () => {
    const sent = base();
    const current = base({ facts: [{ ...sent.facts[0]!, text: 'The fact really changed.' }] });
    const next = withSectionAnswer(current, sent, synopsis(sent), 'synopsis', 'reason', 'petition');
    expect(next?.sections.synopsis?.status).toBe('stale');
    expect(next?.sections.synopsis?.staleBecause).toBe('reason');
  });

  it('a changed paragraph of the grounds it rests on makes it out of date', () => {
    const sent = base();
    const current = base();
    const grounds = current.sections.grounds!
    current.sections = { ...current.sections, grounds: { ...grounds,
      revisions: [rev(2, 'b1', 'The grounds para, rewritten.')] } };
    const next = withSectionAnswer(current, sent, synopsis(sent), 'synopsis', 'reason', 'petition');
    expect(next?.sections.synopsis?.status).toBe('stale');
  });
});
