// The same words and the same fact links in another order are the same revision.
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

const rev = (n: number, text: string, factIds: string[], basis: 'records' | null = null) => ({ rev: n, createdAt: AT,
  paragraphs: [{ id: 'p1', text, factIds, basis }], instruction: null, model: null, promptVersion: null });

describe('withSectionAnswer with the same fact links in another order', () => {
  it('adds no revision, keeps the approved section and its basis', () => {
    const first = rev(1, 'The notice was served.', ['f1', 'f2'], 'records');
    const stored = { sectionId: 'facts' as const, status: 'approved' as const, currentRev: 1, staleBecause: null,
      revisions: [first] };
    const current = base({ sections: { facts: stored } });
    const sent = current;
    const answer: MatterBodyV1 = { ...sent, sections: { facts: { sectionId: 'facts', status: 'drafted',
      currentRev: 2, staleBecause: null, revisions: [first,
        rev(2, 'The notice was served.', ['f2', 'f1'])] } } };

    const next = withSectionAnswer(current, sent, answer, 'facts', 'an input changed');

    expect(next).toBe(current);
    expect(next?.sections.facts?.revisions).toHaveLength(1);
    expect(next?.sections.facts?.status).toBe('approved');
    expect(next?.sections.facts?.revisions[0]?.paragraphs[0]?.basis).toBe('records');
  });

  it('adds a new revision when the fact links are a different set', () => {
    const first = rev(1, 'The notice was served.', ['f1', 'f2'], 'records');
    const stored = { sectionId: 'facts' as const, status: 'approved' as const, currentRev: 1, staleBecause: null,
      revisions: [first] };
    const current = base({ sections: { facts: stored } });
    const sent = current;
    const answer: MatterBodyV1 = { ...sent, sections: { facts: { sectionId: 'facts', status: 'drafted',
      currentRev: 2, staleBecause: null, revisions: [first,
        rev(2, 'The notice was served.', ['f1', 'f3'])] } } };

    const next = withSectionAnswer(current, sent, answer, 'facts', 'an input changed');

    expect(next?.sections.facts?.revisions).toHaveLength(2);
    expect(next?.sections.facts?.currentRev).toBe(2);
  });

  it('reads a link that the answer names twice as one link', () => {
    const first = rev(1, 'The notice was served.', ['f1'], 'records');
    const current = base({ sections: { facts: { sectionId: 'facts', status: 'approved', currentRev: 1, staleBecause: null,
      revisions: [first] } } });
    const answer: MatterBodyV1 = { ...current, sections: { facts: { sectionId: 'facts', status: 'drafted',
      currentRev: 2, staleBecause: null, revisions: [first, rev(2, 'The notice was served.', ['f1', 'f1'])] } } };
    expect(withSectionAnswer(current, current, answer, 'facts', 'an input changed')).toBe(current);
  });
});
