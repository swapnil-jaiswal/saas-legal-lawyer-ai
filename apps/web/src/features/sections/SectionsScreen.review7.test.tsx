// Review 7 on the section cards: "Earlier versions" only once there is an earlier one; a paragraph editor the workspace
// holds open on the cards opens with the focus in its text box (one editor per paragraph: one open on the paper stays
// closed here); and the basis field reads
// "Basis of verification" with "Choose…" and a hint that says who swears to the paragraphs.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SectionDraft, SectionSpec } from '@arzi/core/matter';
import { SectionsScreen } from './SectionsScreen';

type Props = Parameters<typeof SectionsScreen>[0];
const spec = (id: SectionSpec['id'], title: string): SectionSpec =>
  ({ id, document: 'petition', title, source: 'model', requiresFacts: false, contextFrom: [] });
const catalogue = [spec('grounds', 'Grounds'), spec('facts', 'Facts')];
const at = '2026-02-01T10:00:00.000Z';
const revision = (rev: number, texts: readonly string[]) => ({ rev, createdAt: at, instruction: null, model: null,
  promptVersion: null, paragraphs: texts.map((text, index) => ({ id: `p${String(index + 1)}`, text, factIds: [], basis: null })) });
const oneRevision: SectionDraft = { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [revision(1, ['First ground.', 'Second ground.'])] };
const twoRevisions: SectionDraft = { ...oneRevision, currentRev: 2,
  revisions: [revision(1, ['First ground.']), revision(2, ['First ground.', 'Second ground.'])] };
const facts: SectionDraft = { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [revision(1, ['The petitioner was appointed.', 'The order was passed.'])] };
const onEditParagraph = vi.fn();
const onUndoParagraphEdit = vi.fn();

function setup(over: Partial<Props> = {}) {
  const props: Props = {
    catalogue, document: 'petition', onDocument: vi.fn(), sections: { grounds: oneRevision }, labels: new Map(),
    render: (text) => text, baseParagraphs: () => [], busy: null, error: null, onGenerate: vi.fn(), onRevise: vi.fn(),
    onSelectRevision: vi.fn(), onApprove: vi.fn(), onAnalyzeContradictions: vi.fn(), onSetBasis: vi.fn(), ...over,
  };
  return { props, ...render(<SectionsScreen {...props} />) };
}
const card = (name: string) => within(screen.getByRole('region', { name }));

describe('SectionCard: Earlier versions', () => {
  it('offers no "Earlier versions" while the section has one version', () => {
    setup();
    expect(card('Grounds').queryByRole('button', { name: 'Earlier versions' })).not.toBeInTheDocument();
    expect(card('Grounds').queryByRole('combobox', { name: 'Revision' })).not.toBeInTheDocument();
  });

  it('offers it once there is an earlier version', () => {
    setup({ sections: { grounds: twoRevisions } });
    expect(card('Grounds').getByRole('button', { name: 'Earlier versions' })).toBeInTheDocument();
  });
});

describe('SectionsScreen: the paragraph editors the workspace holds open', () => {
  // Review 10 (X1, item 6): an editor the workspace carries onto the cards (a switch of view) opens without taking the
  // focus; only the advocate's own Edit (or Show) moves the focus into the box. Before, a carried box took it.
  it('opens the editor of a paragraph held open on the cards, leaving the focus alone, and no other', () => {
    setup({ onEditParagraph, onUndoParagraphEdit, labels: new Map([['p1', '1'], ['p2', '2']]),
      openEditors: [{ sectionId: 'grounds', paragraphId: 'p2' }], onEditorOpen: vi.fn() });
    const boxes = screen.getAllByRole('textbox').filter((box) => box.tagName === 'TEXTAREA'
      && (box as HTMLTextAreaElement).value === 'Second ground.');
    expect(boxes).toHaveLength(1);
    expect(document.activeElement).not.toBe(boxes[0]);
    expect(document.activeElement).toBe(document.body);
    // Only the asked paragraph opens.
    expect(screen.getAllByRole('textbox').some((box) => (box as HTMLTextAreaElement).value === 'First ground.')).toBe(false);
  });

  it('keeps every card editor closed while the paragraph is open on the paper (not in the list)', () => {
    setup({ onEditParagraph, onUndoParagraphEdit, openEditors: [], onEditorOpen: vi.fn() });
    expect(screen.queryByRole('textbox', { name: 'Paragraph text' })).not.toBeInTheDocument();
  });

  it('tells the workspace when a card editor is opened and closed, under its own section', async () => {
    const onEditorOpen = vi.fn();
    const { props, rerender } = setup({ onEditParagraph, onUndoParagraphEdit, openEditors: [], onEditorOpen });
    await userEvent.click(card('Grounds').getAllByRole('button', { name: 'Edit' })[1]!);
    expect(onEditorOpen).toHaveBeenLastCalledWith('grounds', 'p2', true);
    rerender(<SectionsScreen {...props} openEditors={[{ sectionId: 'grounds', paragraphId: 'p2' }]} />);
    // Opened by the advocate's own Edit: the box takes the focus.
    expect(document.activeElement).toBe(card('Grounds').getByRole('textbox', { name: 'Paragraph text' }));
    await userEvent.click(card('Grounds').getByRole('button', { name: 'Cancel' }));
    expect(onEditorOpen).toHaveBeenLastCalledWith('grounds', 'p2', false);
  });

  it('still only focuses the paragraph, with no editor opened, for a focus request', () => {
    setup({ onEditParagraph, onUndoParagraphEdit,
      focusParagraph: { sectionId: 'grounds', paragraphId: 'p2', nonce: 1 } });
    expect(screen.getAllByRole('textbox').some((box) => (box as HTMLTextAreaElement).value === 'Second ground.')).toBe(false);
    expect(document.activeElement?.id).toBe('paragraph-p2');
  });
});

describe('SectionCard: Basis of verification', () => {
  it('reads "Basis of verification", "Choose…", and says who swears to the paragraphs', () => {
    setup({ catalogue, sections: { grounds: oneRevision, facts } });
    const factsCard = card('Facts');
    const selects = factsCard.getAllByRole('combobox', { name: 'Basis of verification' });
    expect(selects).toHaveLength(2);
    expect(within(selects[0]!).getAllByRole('option')[0]?.textContent).toBe('Choose…');
    expect(factsCard.getByText('Affidavit and Verification swear to these paragraphs. Choose a basis for each before drafting them.'))
      .toBeInTheDocument();
    expect(factsCard.queryByText(/Sworn on/)).not.toBeInTheDocument();
  });
});
