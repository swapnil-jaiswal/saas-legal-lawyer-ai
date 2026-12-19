// Review 7 on the section cards: "Earlier versions" only once there is an earlier one; the paper's "Edit paragraph"
// opens that paragraph's editor in the card, focus in its text box, in one press; and the basis field reads
// "Basis of verification" with "Choose…" and a hint that says who swears to the paragraphs.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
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

describe('SectionsScreen: Edit paragraph from the paper', () => {
  it('opens that paragraph\'s editor with the focus in its text box, in the one request', () => {
    setup({ onEditParagraph, onUndoParagraphEdit, labels: new Map([['p1', '1'], ['p2', '2']]),
      focusParagraph: { sectionId: 'grounds', paragraphId: 'p2', nonce: 1, edit: true } });
    const boxes = screen.getAllByRole('textbox').filter((box) => box.tagName === 'TEXTAREA'
      && (box as HTMLTextAreaElement).value === 'Second ground.');
    expect(boxes).toHaveLength(1);
    expect(document.activeElement).toBe(boxes[0]);
    // Only the asked paragraph opens.
    expect(screen.getAllByRole('textbox').some((box) => (box as HTMLTextAreaElement).value === 'First ground.')).toBe(false);
  });

  it('still only focuses the paragraph, with no editor opened, when the request is not an edit', () => {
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
