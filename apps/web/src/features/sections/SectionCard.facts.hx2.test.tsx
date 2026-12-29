// Repair tests HX2 A for SectionCard through the real SectionsScreen: a section that needs a fact shows the line
// beside "Draft this section" and the "Check the facts" button while the matter holds no confirmed fact; a section
// that needs none stays possible.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SectionsScreenProps } from '../../contract';
import type { SectionSpec } from '@arzi/core/matter';
import { SectionsScreen } from './SectionsScreen';

type ScreenProps = SectionsScreenProps & { hasConfirmedFact?: boolean; onOpenEntry?(): void };
const spec = (id: SectionSpec['id'], title: string, requiresFacts: boolean): SectionSpec =>
  ({ id, document: 'petition', title, source: 'model', requiresFacts, contextFrom: [] });
const catalogue = [spec('facts', 'Facts', true), spec('verification', 'Verification', false)];

function setup(over: Partial<ScreenProps> = {}) {
  const props: ScreenProps = { catalogue, document: 'petition', onDocument: vi.fn(), sections: {}, labels: new Map(),
    render: (t) => t, baseParagraphs: () => [], busy: null, error: null, onGenerate: vi.fn(), onRevise: vi.fn(),
    onSelectRevision: vi.fn(), onApprove: vi.fn(), onAnalyzeContradictions: vi.fn(), onSetBasis: vi.fn(), ...over };
  render(<SectionsScreen {...props} />);
  return props;
}
const card = (name: string) => within(screen.getByRole('region', { name }));

describe('SectionCard HX2: no confirmed fact yet', () => {
  it('shows the line beside Draft this section and the Check the facts button on a section that needs a fact', async () => {
    const p = setup({ hasConfirmedFact: false, onOpenEntry: vi.fn() });
    const facts = card('Facts');
    expect(facts.getByText('Confirm at least one fact in the Brief step "Check facts and dates" first.')).toBeInTheDocument();
    expect(facts.getByRole('button', { name: /^Draft this section / })).toBeDisabled();
    await userEvent.click(facts.getByRole('button', { name: /^Check the facts / }));
    expect(p.onOpenEntry).toHaveBeenCalledTimes(1);
    expect(p.onGenerate).not.toHaveBeenCalled();
  });

  it('leaves a section that needs no fact possible, with no line', () => {
    setup({ hasConfirmedFact: false, onOpenEntry: vi.fn() });
    const verification = card('Verification');
    expect(verification.queryByText('Confirm at least one fact in the Brief step "Check facts and dates" first.')).not.toBeInTheDocument();
    expect(verification.getByRole('button', { name: /^Draft this section / })).not.toBeDisabled();
  });

  it('shows no line once a fact is confirmed', () => {
    setup({ hasConfirmedFact: true, onOpenEntry: vi.fn() });
    const facts = card('Facts');
    expect(facts.queryByText('Confirm at least one fact in the Brief step "Check facts and dates" first.')).not.toBeInTheDocument();
    expect(facts.getByRole('button', { name: /^Draft this section / })).not.toBeDisabled();
  });

  it('keeps the old screen when the fact state is not given', () => {
    setup();
    expect(card('Facts').getByRole('button', { name: /^Draft this section / })).not.toBeDisabled();
    expect(card('Facts').queryByText('Confirm at least one fact in the Brief step "Check facts and dates" first.')).not.toBeInTheDocument();
  });
});
