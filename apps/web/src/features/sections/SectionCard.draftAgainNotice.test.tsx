// The card's notice button asks the same single question before drafting again with nothing changed, and no two
// buttons share the name 'Draft again' while the question stands. Invented data only.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SectionCard } from './SectionCard';
import type { SectionDraft, SectionSpec } from '@arzi/core/matter';

const Q_EN = 'Nothing has changed since this draft. Draft it again? This uses AI credit.';
const GO_EN = 'Draft again';
const AT = '2026-02-01T10:00:00.000Z';
const spec: SectionSpec = { id: 'grounds', document: 'petition', title: 'Grounds', source: 'model',
  requiresFacts: false, contextFrom: [] };
const draft: SectionDraft = {
  sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: 'invented-model', promptVersion: 'v1',
    paragraphs: [{ id: 'g1', text: 'An invented ground for Qorvath.', factIds: [], basis: null }] }],
};

const mount = (over: Partial<React.ComponentProps<typeof SectionCard>> = {}) => {
  const props: React.ComponentProps<typeof SectionCard> = {
    spec, draft, labels: new Map([['g1', '1']]), render: (text) => text, busy: false, instruction: '',
    onGenerate: vi.fn(), onRevise: vi.fn(), onInstruction: vi.fn(), onSelectRevision: vi.fn(),
    onApprove: vi.fn(), onSetBasis: vi.fn(), ...over,
  };
  render(<SectionCard {...props} />);
  return { ...props, card: within(screen.getByRole('region', { name: 'Grounds' })) };
};

describe('SectionCard notice Draft again with nothing changed', () => {
  it('asks before drafting again instead of sending at once', async () => {
    const { card, onGenerate } = mount({ notices: [{ text: 'One paragraph was left out.', draftAgain: true }] });
    await userEvent.click(card.getByRole('button', { name: GO_EN }));
    expect(card.getByRole('group', { name: Q_EN })).toBeInTheDocument();
    expect(onGenerate).not.toHaveBeenCalled();
  });

  it('keeps one button named Draft again while the question stands', async () => {
    const { card, onGenerate } = mount({ notices: [{ text: 'One paragraph was left out.', draftAgain: true }] });
    await userEvent.click(card.getByRole('button', { name: /^Draft this section / }));
    const group = card.getByRole('group', { name: Q_EN });
    expect(card.getAllByRole('button', { name: GO_EN })).toHaveLength(1);
    await userEvent.click(within(group).getByRole('button', { name: GO_EN }));
    expect(onGenerate).toHaveBeenCalledTimes(1);
    expect(card.queryByRole('group', { name: Q_EN })).not.toBeInTheDocument();
  });
});
