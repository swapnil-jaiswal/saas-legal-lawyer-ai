// When the advocate's own words leave the revision while the own-words ask stands, the next press of
// 'Draft this section' opens the nothing-changed ask or drafts, never a silent no-op. Invented data only.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SectionCard } from './SectionCard';
import type { SectionDraft, SectionSpec } from '@arzi/core/matter';

const Q_EN = 'Nothing has changed since this draft. Draft it again? This uses AI credit.';
const ASK_OWN_EN = 'This section holds your own words';
const AT = '2026-02-01T10:00:00.000Z';
const spec: SectionSpec = { id: 'grounds', document: 'petition', title: 'Grounds', source: 'model',
  requiresFacts: false, contextFrom: [] };

const makeDraft = (ownWords: boolean): SectionDraft => ({
  sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{
    rev: 1, createdAt: AT, instruction: null, model: 'invented-model', promptVersion: 'v1',
    paragraphs: [{
      id: 'g1', text: 'An invented ground for Qorvath.', factIds: [], basis: null,
      ...(ownWords ? { editedBy: 'advocate' as const, editedAt: AT } : {}),
    }],
  }],
});

describe('SectionCard Draft this section after the own-words ask loses its reason', () => {
  it('opens the nothing-changed ask instead of doing nothing', async () => {
    const onGenerate = vi.fn();
    const props: React.ComponentProps<typeof SectionCard> = {
      spec, draft: makeDraft(true), labels: new Map([['g1', '1']]), render: (text) => text, busy: false,
      instruction: '', onGenerate, onRevise: vi.fn(), onInstruction: vi.fn(), onSelectRevision: vi.fn(),
      onApprove: vi.fn(), onSetBasis: vi.fn(),
    };
    const { rerender } = render(<SectionCard {...props} />);
    const card = () => within(screen.getByRole('region', { name: 'Grounds' }));
    const draftButton = () => card().getByRole('button', { name: /^Draft this section / });

    await userEvent.click(draftButton());
    expect(card().getByRole('group', { name: ASK_OWN_EN })).toBeInTheDocument();
    expect(onGenerate).not.toHaveBeenCalled();

    // Undo of the last advocate edit removes editedBy: the own words are gone, so the card stops showing that ask.
    rerender(<SectionCard {...props} draft={makeDraft(false)} />);
    expect(card().queryByRole('group', { name: ASK_OWN_EN })).not.toBeInTheDocument();

    await userEvent.click(draftButton());
    expect(card().getByRole('group', { name: Q_EN })).toBeInTheDocument();
    expect(onGenerate).not.toHaveBeenCalled();
  });
});
