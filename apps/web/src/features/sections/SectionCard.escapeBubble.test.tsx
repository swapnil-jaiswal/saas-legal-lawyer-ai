// The Escape that closes the replace-words question stays in the card: an ancestor's Escape handler never hears it.
// Invented data only.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SectionsScreenProps } from '../../contract';
import type { SectionDraft, SectionSpec } from '@arzi/core/matter';
import { SectionsScreen } from './SectionsScreen';

const spec: SectionSpec = { id: 'grounds', document: 'petition', title: 'Grounds', source: 'model',
  requiresFacts: false, contextFrom: [] };
const at = '2026-02-01T10:00:00.000Z';
const grounds: SectionDraft = { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: at, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'g1', text: 'My own invented ground.', factIds: [], basis: null,
      editedBy: 'advocate', editedAt: at }] }] };

describe('the replace-words question keeps its Escape', () => {
  it('does not let the Escape that closes it reach an ancestor handler', async () => {
    const parent = vi.fn();
    const props: SectionsScreenProps = { catalogue: [spec], document: 'petition', onDocument: vi.fn(),
      sections: { grounds }, labels: new Map([['g1', '1']]), render: (t) => t, baseParagraphs: () => [],
      busy: null, error: null, onGenerate: vi.fn(), onRevise: vi.fn(), onSelectRevision: vi.fn(), onApprove: vi.fn(),
      onAnalyzeContradictions: vi.fn(), onSetBasis: vi.fn() };
    render(<div onKeyDown={parent}><SectionsScreen {...props} /></div>);
    const card = within(screen.getByRole('region', { name: 'Grounds' }));
    await userEvent.click(card.getByRole('button', { name: /^Draft this section / }));
    await userEvent.keyboard('{Escape}');
    expect(parent).not.toHaveBeenCalled();
    expect(card.queryByRole('group', { name: 'This section holds your own words' })).not.toBeInTheDocument();
  });
});
