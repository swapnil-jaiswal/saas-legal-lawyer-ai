// A section drafted while its facts changed says why it is out of date in the interface language, on the card and on
// the paper.
import { describe, expect, it, vi } from 'vitest';
import type { SectionDraft, SectionSpec } from '@arzi/core/matter';
import { renderHindi } from '../../i18n/testing';
import { SectionCard } from './SectionCard';

const spec: SectionSpec = { id: 'grounds', document: 'petition', title: 'Grounds', source: 'model',
  requiresFacts: false, contextFrom: [] };
const draft: SectionDraft = { sectionId: 'grounds', status: 'stale', currentRev: 1,
  staleBecause: 'what this section was drafted from changed while it was drafted',
  revisions: [{ rev: 1, createdAt: '2026-02-01T10:00:00.000Z', instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'g1', text: 'The notice was served.', factIds: [], basis: null }] }] };

describe('the reason a section drafted meanwhile is out of date', () => {
  it('is read in Hindi on the card', () => {
    renderHindi(<SectionCard spec={spec} draft={draft} labels={new Map()} render={(x) => x} busy={false}
      instruction="" onGenerate={vi.fn()} onRevise={vi.fn()} onInstruction={vi.fn()} onSelectRevision={vi.fn()}
      onApprove={vi.fn()} onSetBasis={vi.fn()} />);
    expect(document.body.textContent).not.toContain('changed while it was drafted');
    expect(document.body.textContent).toContain('तैयार होते समय');
  });
});
