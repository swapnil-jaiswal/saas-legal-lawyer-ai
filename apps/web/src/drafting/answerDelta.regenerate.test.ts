// A section regenerated back to words an earlier revision held, and the cap on stored revisions.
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

const revision = (rev: number, id: string, text: string) => ({ rev, createdAt: AT,
  paragraphs: [{ id, text, factIds: ['f1'], basis: null }], instruction: null, model: null, promptVersion: null });

describe('withSectionAnswer after a section was edited and regenerated', () => {
  it('adds the new revision when its words match an earlier revision, not the one in force', () => {
    const stored = { sectionId: 'facts' as const, status: 'drafted' as const, currentRev: 2, staleBecause: null,
      revisions: [revision(1, 'p1', 'The notice was served on 4 May 2024.'), revision(2, 'p1', 'The notice was served.')] };
    const current = base({ sections: { facts: stored } });
    const sent = current;
    // The model is asked again and returns the first wording once more.
    const answer: MatterBodyV1 = { ...sent, sections: { facts: { sectionId: 'facts', status: 'drafted',
      currentRev: 3, staleBecause: null,
      revisions: [...stored.revisions, revision(3, 'p1', 'The notice was served on 4 May 2024.')] } } };

    const next = withSectionAnswer(current, sent, answer, 'facts', 'an input changed');

    expect(next?.sections.facts?.currentRev).toBe(3);
    expect(next?.sections.facts?.revisions).toHaveLength(3);
    expect(next?.sections.facts?.revisions[2]?.paragraphs[0]?.text).toBe('The notice was served on 4 May 2024.');
  });

  it('keeps at most twenty revisions, the newest one in force', () => {
    const stored = { sectionId: 'facts' as const, status: 'drafted' as const, currentRev: 20, staleBecause: null,
      revisions: Array.from({ length: 20 }, (_, index) => revision(index + 1, 'p1', `Wording number ${String(index + 1)}.`)) };
    const current = base({ sections: { facts: stored } });
    const sent = current;
    const answer: MatterBodyV1 = { ...sent, sections: { facts: { sectionId: 'facts', status: 'drafted',
      currentRev: 21, staleBecause: null,
      revisions: [...stored.revisions, revision(21, 'p1', 'Wording number 21.')] } } };

    const next = withSectionAnswer(current, sent, answer, 'facts', 'an input changed');

    expect(next?.sections.facts?.revisions).toHaveLength(20);
    expect(next?.sections.facts?.currentRev).toBe(21);
    expect(next?.sections.facts?.revisions[19]?.rev).toBe(21);
    expect(next?.sections.facts?.revisions[0]?.rev).toBe(2);
  });
});
