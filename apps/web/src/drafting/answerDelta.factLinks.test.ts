// A section answer with the same words but other fact links is a new revision.
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { withSectionAnswer } from './answerDelta';

const AT = '2026-12-13T10:00:00.000Z';

const base = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '',
  reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [], chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], ...over,
});

const rev = (n: number, text: string, factIds: string[]) => ({ rev: n, createdAt: AT,
  paragraphs: [{ id: 'p1', text, factIds, basis: null }], instruction: null, model: null, promptVersion: null });

describe('withSectionAnswer with the same words and other fact links', () => {
  it('adds the new revision when a paragraph now stands on a further fact', () => {
    const stored = { sectionId: 'facts' as const, status: 'drafted' as const, currentRev: 1, staleBecause: null,
      revisions: [rev(1, 'The notice was served.', ['f1'])] };
    const current = base({ sections: { facts: stored } });
    const sent = current;
    const answer: MatterBodyV1 = { ...sent, sections: { facts: { sectionId: 'facts', status: 'drafted',
      currentRev: 2, staleBecause: null,
      revisions: [rev(1, 'The notice was served.', ['f1']), rev(2, 'The notice was served.', ['f1', 'f2'])] } } };

    const next = withSectionAnswer(current, sent, answer, 'facts', 'an input changed');

    expect(next?.sections.facts?.currentRev).toBe(2);
    expect(next?.sections.facts?.revisions[1]?.paragraphs[0]?.factIds).toEqual(['f1', 'f2']);
  });
});
