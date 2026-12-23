// An edit reaches only the revision in force, also when older stored revisions share its number.
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1, SectionDraft } from '@arzi/core/matter';
import { editParagraph } from './paragraphEdit';

const AT = '2026-12-13T10:00:00.000Z';

const base = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '',
  reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [], chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], ...over,
});

const rev = (n: number, id: string, text: string) => ({ rev: n, createdAt: AT,
  paragraphs: [{ id, text, factIds: ['f1'], basis: null }], instruction: null, model: null, promptVersion: null });

describe('editParagraph with two stored revisions of one number', () => {
  it('edits the later revision only and leaves the earlier text as stored', () => {
    const draft: SectionDraft = { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [rev(1, 'p1', 'The notice was served in April.'), rev(1, 'p1', 'The notice was served on 4 May 2024.')] };
    const m = base({ sections: { facts: draft } });

    const out = editParagraph(m, { sectionId: 'facts', paragraphId: 'p1',
      text: 'The notice was served on 4 May 2024 at 11 a.m.', at: AT });

    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.matter.sections.facts?.revisions[0]?.paragraphs[0]?.text).toBe('The notice was served in April.');
    expect(out.matter.sections.facts?.revisions[1]?.paragraphs[0]?.text)
      .toBe('The notice was served on 4 May 2024 at 11 a.m.');
  });
});
