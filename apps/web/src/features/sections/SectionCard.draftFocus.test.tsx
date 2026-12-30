// The keyboard starts a draft from a section card and is never dropped to the page when the answer arrives or the
// call fails. After a drafted section the Approve button takes the focus; after a failed call the button that asked
// takes it back, also when the section already held a draft. While the call runs the focus is on a drawn control of
// the card. A refused press leaves no pending focus for a later change. Invented data only.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SectionsScreenProps } from '../../contract';
import type { SectionDraft, SectionSpec } from '@arzi/core/matter';
import { renderHindi } from '../../i18n/testing';
import { SectionsScreen } from './SectionsScreen';

const spec: SectionSpec = { id: 'grounds', document: 'petition', title: 'Grounds', source: 'model',
  requiresFacts: false, contextFrom: [] };
const at = '2026-02-01T10:00:00.000Z';
const drafted: SectionDraft = { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: at, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'g1', text: 'An invented ground for Mirel Tandakar.', factIds: [], basis: null }] }] };
const redrafted: SectionDraft = { sectionId: 'grounds', status: 'drafted', currentRev: 2, staleBecause: null,
  revisions: [
    ...drafted.revisions,
    { rev: 2, createdAt: at, instruction: 'Make it shorter.', model: null, promptVersion: null,
      paragraphs: [{ id: 'g2', text: 'A shorter invented ground.', factIds: [], basis: null }] },
  ] };
// An old record whose two revisions are both numbered 1.
const twoOnes: SectionDraft = { ...drafted, currentRev: 1, revisions: [
  drafted.revisions[0]!,
  { rev: 1, createdAt: at, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'g0', text: 'An older invented ground.', factIds: [], basis: null }] },
] };

type ScreenProps = SectionsScreenProps & {
  instructions?: Readonly<Partial<Record<'grounds', string>>>;
  onInstruction?(sectionId: 'grounds', text: string): void;
  onStopWaiting?(): void;
};

const baseProps = (over: Partial<ScreenProps> = {}): ScreenProps => ({
  catalogue: [spec], document: 'petition', onDocument: vi.fn(), sections: {}, labels: new Map(),
  render: (text) => text, baseParagraphs: () => [], busy: null, error: null, onGenerate: vi.fn(),
  onRevise: vi.fn(), onSelectRevision: vi.fn(), onApprove: vi.fn(), onAnalyzeContradictions: vi.fn(),
  onSetBasis: vi.fn(), ...over,
});
const card = () => within(screen.getByRole('region', { name: 'Grounds' }));

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 120));

describe('the focus after a section is drafted from its card', () => {
  it('goes to Approve when the drafted section arrives, not to the page', async () => {
    const user = userEvent.setup();
    const props = baseProps();
    const { rerender } = render(<SectionsScreen {...props} />);
    const ask = card().getByRole('button', { name: /^Draft this section / });
    ask.focus();
    await user.click(ask);
    expect(props.onGenerate).toHaveBeenCalledWith('grounds');

    // The call runs: the button is off while the answer is on its way, and a drawn control of the card has the focus.
    rerender(<SectionsScreen {...props} busy="grounds" />);
    expect(card().getByText(/^Drafting now\./)).toHaveFocus();
    // The answer arrives: the section holds words and the button that asked is off (busy is over).
    rerender(<SectionsScreen {...props} sections={{ grounds: drafted }} />);

    expect(card().getByRole('button', { name: 'Approve' })).toHaveFocus();
  });

  it('goes back to Draft this section when the call fails and the card shows the error', async () => {
    const user = userEvent.setup();
    const props = baseProps();
    const { rerender } = render(<SectionsScreen {...props} />);
    const ask = card().getByRole('button', { name: /^Draft this section / });
    ask.focus();
    await user.click(ask);

    rerender(<SectionsScreen {...props} busy="grounds" />);
    rerender(<SectionsScreen {...props} error="The service is unavailable. Try again." />);

    expect(card().getByRole('button', { name: /^Draft this section / })).toHaveFocus();
  });

  it('goes back to Redraft, not Approve, when a redraft of a section that holds a draft fails', async () => {
    const user = userEvent.setup();
    const props = baseProps({ sections: { grounds: drafted }, instructions: { grounds: 'Make it shorter.' } });
    const { rerender } = render(<SectionsScreen {...props} />);
    const ask = card().getByRole('button', { name: 'Redraft' });
    ask.focus();
    await user.click(ask);
    expect(props.onRevise).toHaveBeenCalledWith('grounds', 'Make it shorter.');

    rerender(<SectionsScreen {...props} busy="grounds" />);
    rerender(<SectionsScreen {...props} error="The service is unavailable. Try again." />);

    expect(card().getByRole('button', { name: 'Redraft' })).toHaveFocus();
  });

  it('goes back to Redraft when Stop waiting ends a redraft that left the old draft in place', async () => {
    const user = userEvent.setup();
    const props = baseProps({ sections: { grounds: drafted }, instructions: { grounds: 'Make it shorter.' } });
    const { rerender } = render(<SectionsScreen {...props} />);
    const ask = card().getByRole('button', { name: 'Redraft' });
    ask.focus();
    await user.click(ask);

    rerender(<SectionsScreen {...props} busy="grounds" onStopWaiting={vi.fn()} />);
    rerender(<SectionsScreen {...props} sections={{ grounds: drafted }} />);

    expect(card().getByRole('button', { name: 'Redraft' })).toHaveFocus();
  });

  it('goes to Approve when a redraft arrives with a new revision', async () => {
    const user = userEvent.setup();
    const props = baseProps({ sections: { grounds: drafted }, instructions: { grounds: 'Make it shorter.' } });
    const { rerender } = render(<SectionsScreen {...props} />);
    const ask = card().getByRole('button', { name: 'Redraft' });
    ask.focus();
    await user.click(ask);

    rerender(<SectionsScreen {...props} busy="grounds" />);
    rerender(<SectionsScreen {...props} sections={{ grounds: redrafted }} />);

    expect(card().getByRole('button', { name: 'Approve' })).toHaveFocus();
  });

  it('returns to Draft this section after a failed draft when the instruction is blank and Redraft is off', async () => {
    const user = userEvent.setup();
    const props = baseProps({ sections: { grounds: drafted }, instructions: { grounds: '   ' } });
    const { rerender } = render(<SectionsScreen {...props} />);
    expect(card().getByRole('button', { name: 'Redraft' })).toBeDisabled();
    const ask = card().getByRole('button', { name: /^Draft this section / });
    ask.focus();
    await user.click(ask);

    rerender(<SectionsScreen {...props} busy="grounds" />);
    rerender(<SectionsScreen {...props} error="The service is unavailable. Try again." />);

    expect(card().getByRole('button', { name: /^Draft this section / })).toHaveFocus();
  });

  it('puts the focus on Stop waiting while the call runs when it is offered', async () => {
    const user = userEvent.setup();
    const props = baseProps({ onStopWaiting: vi.fn() });
    const { rerender } = render(<SectionsScreen {...props} />);
    const ask = card().getByRole('button', { name: /^Draft this section / });
    ask.focus();
    await user.click(ask);

    rerender(<SectionsScreen {...props} busy="grounds" onStopWaiting={props.onStopWaiting} />);

    expect(card().getByRole('button', { name: 'Stop waiting' })).toHaveFocus();
  });

  it('focuses Approve after a new draft arrives for an old record with two revisions numbered 1', async () => {
    const user = userEvent.setup();
    const props = baseProps();
    const { rerender } = render(<SectionsScreen {...props} />);
    const ask = card().getByRole('button', { name: /^Draft this section / });
    ask.focus();
    await user.click(ask);

    rerender(<SectionsScreen {...props} busy="grounds" />);
    rerender(<SectionsScreen {...props} sections={{ grounds: twoOnes }} />);

    expect(card().getByRole('button', { name: 'Approve' })).toHaveFocus();
  });

  it('leaves no pending focus when a press is refused and a draft arrives later from another path', async () => {
    const user = userEvent.setup();
    const props = baseProps();
    const { rerender } = render(<SectionsScreen {...props} />);
    const ask = card().getByRole('button', { name: /^Draft this section / });
    ask.focus();
    await user.click(ask);
    await tick();

    rerender(<SectionsScreen {...props} sections={{ grounds: drafted }} />);

    expect(card().getByRole('button', { name: /^Draft this section / })).toHaveFocus();
    expect(card().getByRole('button', { name: 'Approve' })).not.toHaveFocus();
  });
});

describe('the focus after a section draft in Hindi', () => {
  it('names the asking and Approve buttons in Hindi and moves focus to Approve and back', async () => {
    const user = userEvent.setup();
    const props = baseProps();
    const first = renderHindi(<SectionsScreen {...props} />);
    const hindiCard = within(screen.getByRole('region', { name: 'आधार' }));
    const ask = hindiCard.getByRole('button', { name: /^यह खंड तैयार करें / });
    ask.focus();
    await user.click(ask);

    first.rerender(<SectionsScreen {...props} busy="grounds" />);
    expect(hindiCard.getByText(/^मसौदा लिखा जा रहा है।/)).toHaveFocus();
    first.rerender(<SectionsScreen {...props} sections={{ grounds: drafted }} />);
    expect(hindiCard.getByRole('button', { name: 'स्वीकृत करें' })).toHaveFocus();

    first.unmount();
    const redraftProps = baseProps({
      sections: { grounds: drafted }, instructions: { grounds: 'छोटा करें।' }, onStopWaiting: vi.fn(),
    });
    const second = renderHindi(<SectionsScreen {...redraftProps} />);
    const secondCard = within(screen.getByRole('region', { name: 'आधार' }));
    const redraft = secondCard.getByRole('button', { name: 'फिर से तैयार करें' });
    redraft.focus();
    await user.click(redraft);
    second.rerender(<SectionsScreen {...redraftProps} busy="grounds"
      onStopWaiting={redraftProps.onStopWaiting} />);
    expect(secondCard.getByRole('button', { name: 'इंतज़ार बंद करें' })).toHaveFocus();
    second.rerender(<SectionsScreen {...redraftProps} error="सेवा अभी उपलब्ध नहीं है।" />);
    expect(secondCard.getByRole('button', { name: 'फिर से तैयार करें' })).toHaveFocus();
  });
});
