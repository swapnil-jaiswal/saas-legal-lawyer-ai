// Review 11 (piece Y1): the paper's "Edit paragraph" arms the focus for the editor it asks for. When that editor
// never comes onto the paper (the open request was not carried out), the armed focus is cleared, so a later arrival
// of the same editor (carried from the cards by a switch of view) leaves the focus where the advocate put it.
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { SectionDraft, SectionSpec } from '@arzi/core/matter';
import { PaperSheet } from './PaperSheet';
import type { OpenParagraphEditor } from './SectionsScreen';
import { resetPendingParagraphEdits } from './ParagraphEditor';

const spec = (id: SectionSpec['id'], title: string): SectionSpec =>
  ({ id, document: 'petition', title, source: 'model', requiresFacts: false, contextFrom: [] });
const catalogue = [spec('facts', 'Facts'), spec('grounds', 'Grounds')];
const at = '2026-02-01T10:00:00.000Z';
const draftOf = (sectionId: SectionDraft['sectionId'], text: string): SectionDraft => ({
  sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: at, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'p1', text, factIds: [], basis: null }] }],
});
const sections = { facts: draftOf('facts', 'Facts first.'), grounds: draftOf('grounds', 'Grounds first.') };
const labels = new Map<string, string>();
const renderText = (text: string): string => text;
const noop = (): void => {};
const onEdit = (): null => null;
const NONE: readonly OpenParagraphEditor[] = [];
const GROUNDS_OPEN: readonly OpenParagraphEditor[] = [{ sectionId: 'grounds', paragraphId: 'p1' }];

const Paper = ({ editing, onOpenParagraph }: { editing: readonly OpenParagraphEditor[];
  onOpenParagraph(sectionId: string, paragraphId: string): void }) => (
  <>
    <button type="button">Elsewhere</button>
    <PaperSheet catalogue={catalogue} document="petition" sections={sections} labels={labels} render={renderText}
      wide onOpenSection={noop} editing={editing} onEditParagraph={onEdit} onOpenParagraph={onOpenParagraph} />
  </>
);
const grounds = () => within(screen.getByRole('region', { name: 'Grounds' }));

afterEach(() => {
  cleanup();
  resetPendingParagraphEdits();
});

describe('the paper\'s armed focus for an editor it asked to open', () => {
  it('is cleared when the editor never comes onto the paper, so a later carried editor leaves the focus alone', async () => {
    const view = render(<Paper editing={NONE} onOpenParagraph={noop} />);
    // The request is not carried out: no editor comes onto the paper.
    await act(async () => { fireEvent.click(grounds().getByRole('button', { name: /^Edit paragraph/ })); });
    expect(grounds().queryByRole('textbox', { name: 'Paragraph text' })).toBeNull();
    const elsewhere = screen.getByRole('button', { name: 'Elsewhere' });
    act(() => { elsewhere.focus(); });
    // Later the same editor arrives, carried from the cards: the focus stays where the advocate put it.
    view.rerender(<Paper editing={GROUNDS_OPEN} onOpenParagraph={noop} />);
    await act(async () => { await Promise.resolve(); });
    expect(grounds().getByRole('textbox', { name: 'Paragraph text' })).toBeTruthy();
    expect(document.activeElement).toBe(elsewhere);
  });

  it('still focuses the box when the editor it asked for opens at once', async () => {
    let editing: readonly OpenParagraphEditor[] = NONE;
    const view = render(<Paper editing={editing} onOpenParagraph={noop} />);
    const open = (sectionId: string, paragraphId: string): void => {
      editing = [{ sectionId, paragraphId }];
      view.rerender(<Paper editing={editing} onOpenParagraph={open} />);
    };
    view.rerender(<Paper editing={editing} onOpenParagraph={open} />);
    await act(async () => { fireEvent.click(grounds().getByRole('button', { name: /^Edit paragraph/ })); });
    expect(document.activeElement).toBe(grounds().getByRole('textbox', { name: 'Paragraph text' }));
  });
});
