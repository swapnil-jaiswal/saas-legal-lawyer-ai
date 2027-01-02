// When the nothing-changed question closes because its conditions stop holding, the focus returns to the
// 'Draft this section' button that asked. Invented data only.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SectionCard } from './SectionCard';
import type { SectionDraft, SectionSpec } from '@arzi/core/matter';
import { renderHindi } from '../../i18n/testing';

const Q_EN = 'Nothing has changed since this draft. Draft it again? This uses AI credit.';
const Q_HI = 'इस मसौदे के बाद कुछ नहीं बदला है। फिर से तैयार करें? इसमें AI क्रेडिट लगेगा।';
const AT = '2026-02-01T10:00:00.000Z';
const spec: SectionSpec = { id: 'grounds', document: 'petition', title: 'Grounds', source: 'model',
  requiresFacts: false, contextFrom: [] };

const makeDraft = (status: SectionDraft['status']): SectionDraft => ({
  sectionId: 'grounds', status, currentRev: 1, staleBecause: status === 'stale' ? 'Facts changed' : null,
  revisions: [{
    rev: 1, createdAt: AT, instruction: null, model: 'invented-model', promptVersion: 'v1',
    paragraphs: [{ id: 'g1', text: 'An invented ground for Qorvath.', factIds: [], basis: null }],
  }],
});

const makeProps = (): React.ComponentProps<typeof SectionCard> => ({
  spec, draft: makeDraft('drafted'), labels: new Map([['g1', '1']]), render: (text) => text, busy: false,
  instruction: '', onGenerate: vi.fn(), onRevise: vi.fn(), onInstruction: vi.fn(), onSelectRevision: vi.fn(),
  onApprove: vi.fn(), onSetBasis: vi.fn(),
});

describe('SectionCard focus when the nothing-changed question closes by itself', () => {
  it('returns the focus to Draft this section when the section turns stale', async () => {
    const props = makeProps();
    const { rerender } = render(<SectionCard {...props} />);
    const card = () => within(screen.getByRole('region', { name: 'Grounds' }));
    const draftButton = card().getByRole('button', { name: /^Draft this section / });
    await userEvent.click(draftButton);
    expect(card().getByRole('group', { name: Q_EN })).toBeInTheDocument();
    expect(card().getByRole('button', { name: 'Cancel' })).toHaveFocus();

    rerender(<SectionCard {...props} draft={makeDraft('stale')} />);
    expect(card().queryByRole('group', { name: Q_EN })).not.toBeInTheDocument();
    expect(draftButton).toHaveFocus();
  });

  it('reads the same in Hindi and returns the focus the same way', async () => {
    const props = makeProps();
    const { rerender } = renderHindi(<SectionCard {...props} />);
    const card = () => within(screen.getByRole('region', { name: 'आधार' }));
    const draftButton = card().getByRole('button', { name: /^यह खंड तैयार करें / });
    await userEvent.click(draftButton);
    expect(card().getByRole('group', { name: Q_HI })).toBeInTheDocument();
    expect(card().getByRole('button', { name: 'रद्द करें' })).toHaveFocus();

    rerender(<SectionCard {...props} draft={makeDraft('stale')} />);
    expect(card().queryByRole('group', { name: Q_HI })).not.toBeInTheDocument();
    expect(draftButton).toHaveFocus();
  });
});
