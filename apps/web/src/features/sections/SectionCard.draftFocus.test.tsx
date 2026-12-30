// The keyboard starts a draft from a section card and is never dropped to the page when the answer arrives or the
// call fails. After a drafted section the Approve button takes the focus; after a failed call the Draft button that
// asked takes it back. Invented data only.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SectionsScreenProps } from '../../contract';
import type { SectionDraft, SectionSpec } from '@arzi/core/matter';
import { SectionsScreen } from './SectionsScreen';

const spec: SectionSpec = { id: 'grounds', document: 'petition', title: 'Grounds', source: 'model',
  requiresFacts: false, contextFrom: [] };
const at = '2026-02-01T10:00:00.000Z';
const drafted: SectionDraft = { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: at, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'g1', text: 'An invented ground for Mirel Tandakar.', factIds: [], basis: null }] }] };

const baseProps = (over: Partial<SectionsScreenProps> = {}): SectionsScreenProps => ({
  catalogue: [spec], document: 'petition', onDocument: vi.fn(), sections: {}, labels: new Map(),
  render: (text) => text, baseParagraphs: () => [], busy: null, error: null, onGenerate: vi.fn(),
  onRevise: vi.fn(), onSelectRevision: vi.fn(), onApprove: vi.fn(), onAnalyzeContradictions: vi.fn(),
  onSetBasis: vi.fn(), ...over,
});
const card = () => within(screen.getByRole('region', { name: 'Grounds' }));

describe('the focus after a section is drafted from its card', () => {
  it('goes to Approve when the drafted section arrives, not to the page', async () => {
    const user = userEvent.setup();
    const props = baseProps();
    const { rerender } = render(<SectionsScreen {...props} />);
    const ask = card().getByRole('button', { name: /^Draft this section / });
    ask.focus();
    await user.click(ask);
    expect(props.onGenerate).toHaveBeenCalledWith('grounds');

    // The call runs: the button is off while the answer is on its way.
    rerender(<SectionsScreen {...props} busy="grounds" />);
    // The answer arrives: the section holds words and the button that asked is gone.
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
});
