// The inline question before a redraft replaces the advocate's own words takes the keyboard to its safe answer,
// leaves on Escape without changing anything, and gives the focus back to the button that asked. Invented data only.
import { describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SectionsScreenProps } from '../../contract';
import type { SectionDraft, SectionSpec } from '@arzi/core/matter';
import { SectionsScreen } from './SectionsScreen';
import type { SectionsScreenInstructionProps } from './SectionsScreen';

const spec: SectionSpec = { id: 'grounds', document: 'petition', title: 'Grounds', source: 'model',
  requiresFacts: false, contextFrom: [] };
const at = '2026-02-01T10:00:00.000Z';
const grounds: SectionDraft = { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: at, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'g1', text: 'My own invented ground.', factIds: [], basis: null,
      editedBy: 'advocate', editedAt: at }] }] };

function setup(instruction = '') {
  const props: SectionsScreenProps & SectionsScreenInstructionProps = { catalogue: [spec], document: 'petition', onDocument: vi.fn(),
    sections: { grounds }, labels: new Map([['g1', '1']]), render: (t) => t, baseParagraphs: () => [],
    busy: null, error: null, onGenerate: vi.fn(), onRevise: vi.fn(), onSelectRevision: vi.fn(), onApprove: vi.fn(),
    onAnalyzeContradictions: vi.fn(), onSetBasis: vi.fn(),
    instructions: { grounds: instruction } };
  render(<SectionsScreen {...props} />);
  return { ...props, card: within(screen.getByRole('region', { name: 'Grounds' })) };
}

describe('SectionCard ask before replacing the advocate’s own words', () => {
  it('takes focus to the safe answer when the question opens', async () => {
    const { card } = setup();
    await userEvent.click(card.getByRole('button', { name: 'Draft this section' }));
    expect(card.getByRole('group', { name: 'This section holds your own words' })).toBeInTheDocument();
    expect(card.getByRole('button', { name: 'Keep my words' })).toHaveFocus();
  });

  it('closes on Escape without drafting and gives the focus back to the button that asked', async () => {
    const { card, onGenerate } = setup();
    const ask = card.getByRole('button', { name: 'Draft this section' });
    await userEvent.click(ask);
    const keep = card.getByRole('button', { name: 'Keep my words' });
    expect(keep).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(card.queryByRole('group', { name: 'This section holds your own words' })).not.toBeInTheDocument();
    expect(onGenerate).not.toHaveBeenCalled();
    expect(ask).toHaveFocus();
  });

  it('gives the focus back to the button that asked when the advocate keeps their words', async () => {
    const { card, onGenerate } = setup();
    const ask = card.getByRole('button', { name: 'Draft this section' });
    await userEvent.click(ask);
    await userEvent.click(card.getByRole('button', { name: 'Keep my words' }));
    expect(onGenerate).not.toHaveBeenCalled();
    expect(ask).toHaveFocus();
  });
});

// "Go ahead" goes with the question. The send preview takes whatever holds the focus as the place to come back to,
// so the button that asked must hold it when the run is started, never the page.
describe('SectionCard going ahead with a new draft', () => {
  it.each(['Draft this section', 'Redraft'])('leaves the focus on "%s" for the run it starts', async (name) => {
    const { card, onGenerate, onRevise } = setup('Make it shorter');
    let held: Element | null = null;
    const note = () => { held = document.activeElement; };
    vi.mocked(onGenerate).mockImplementation(note);
    vi.mocked(onRevise).mockImplementation(note);
    const ask = card.getByRole('button', { name });
    await userEvent.click(ask);
    await userEvent.click(card.getByRole('button', { name: 'Go ahead' }));
    expect(held).toBe(ask);
  });
});

// "Set every paragraph that has no basis to" goes once every paragraph has one.
describe('focus after the basis is set for every paragraph', () => {
  it('goes to the first paragraph’s own basis box', async () => {
    const facts: SectionSpec = { ...spec, id: 'facts', title: 'Facts' };
    const paragraphs = ['f1', 'f2'].map((id) => ({ id, text: `Invented fact ${id}.`, factIds: [], basis: null }));
    const draft: SectionDraft = { ...grounds, sectionId: 'facts',
      revisions: [{ ...grounds.revisions[0]!, paragraphs }] };
    const Held = () => {
      const [sections, setSections] = useState({ facts: draft });
      return (
        <SectionsScreen catalogue={[facts]} document="petition" onDocument={vi.fn()} sections={sections}
          labels={new Map()} render={(t) => t} baseParagraphs={() => []} busy={null} error={null}
          onGenerate={vi.fn()} onRevise={vi.fn()} onSelectRevision={vi.fn()} onApprove={vi.fn()}
          onAnalyzeContradictions={vi.fn()}
          onSetBasis={(_section, _id, basis) => setSections({ facts: { ...draft,
            revisions: [{ ...draft.revisions[0]!, paragraphs: paragraphs.map((p) => ({ ...p, basis })) }] } })} />
      );
    };
    render(<Held />);
    await userEvent.selectOptions(screen.getByLabelText('Set every paragraph that has no basis to'), 'records');
    expect(screen.queryByLabelText('Set every paragraph that has no basis to')).not.toBeInTheDocument();
    expect(screen.getAllByRole('combobox', { name: 'Basis of verification' })[0]).toHaveFocus();
  });
});
