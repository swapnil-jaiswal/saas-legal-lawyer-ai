// Review 11, B, in the editor itself (piece Y1): another revision comes into force under the same paragraph id (a
// redraft that kept the ids, an earlier revision chosen). A box that holds only the words it opened with takes the
// new stored words and reports no unsaved edit; words the advocate typed are kept and still reported.
// Also: the app's screens use SectionParagraphEditor, whose section is required.
import { beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Paragraph } from '@arzi/core/matter';
import { UnsavedEditsContext } from '../../app/unsavedEdits';
import type { UnsavedEdits, UnsavedEntry } from '../../app/unsavedEdits';
import {
  ParagraphEditor, SectionParagraphEditor, hasPendingParagraphEdit, resetPendingParagraphEdits,
} from './ParagraphEditor';
import type { SectionParagraphEditorProps } from './ParagraphEditor';

const OLD = 'The order was passed without notice.';
const NEW = 'A redrafted ground from the model.';
const MINE = 'My own ground.';
const para = (text: string): Paragraph => ({ id: 'p1', text, factIds: [], basis: null });
const renderText = (text: string): string => text;
const onSave = (): null => null;

const entries = new Map<string, UnsavedEntry>();
const edits: UnsavedEdits = {
  report: (id, entry) => { if (entry === null) entries.delete(id); else entries.set(id, entry); },
  pending: () => [...entries.keys()],
};

// Opened by the workspace (open) or by its own Edit (open absent).
const Editor = ({ text, open }: { text: string; open?: boolean }) => (
  <UnsavedEditsContext.Provider value={edits}>
    <ParagraphEditor paragraph={para(text)} label="1" sectionId="grounds" render={renderText} disabled={false}
      onSave={onSave} {...(open === undefined ? {} : { open })} />
  </UnsavedEditsContext.Provider>
);
const box = (): HTMLTextAreaElement => screen.getByRole('textbox', { name: 'Paragraph text' }) as HTMLTextAreaElement;
const settle = async (): Promise<void> => { await act(async () => { await Promise.resolve(); }); };

beforeEach(() => {
  cleanup();
  resetPendingParagraphEdits();
  entries.clear();
});

describe('an open box follows a new revision in force under the same paragraph id', () => {
  it('opened by its own Edit with nothing typed: shows the new words, no unsaved edit', async () => {
    const view = render(<Editor text={OLD} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(box().value).toBe(OLD);
    view.rerender(<Editor text={NEW} />);
    await settle();
    expect(box().value).toBe(NEW);
    expect(entries.size).toBe(0);
    expect(hasPendingParagraphEdit('grounds', 'p1')).toBe(false);
  });

  it('held open by the workspace with nothing typed: shows the new words, no unsaved edit', async () => {
    const view = render(<Editor text={OLD} open />);
    expect(box().value).toBe(OLD);
    view.rerender(<Editor text={NEW} open />);
    await settle();
    expect(box().value).toBe(NEW);
    expect(entries.size).toBe(0);
  });

  it('typed, then typed back to the old words: the new words, and the copy held in the browser is dropped', async () => {
    const view = render(<Editor text={OLD} open />);
    fireEvent.change(box(), { target: { value: MINE } });
    fireEvent.change(box(), { target: { value: `${OLD} ` } });
    expect(hasPendingParagraphEdit('grounds', 'p1')).toBe(true);
    view.rerender(<Editor text={NEW} open />);
    await settle();
    expect(box().value).toBe(NEW);
    expect(entries.size).toBe(0);
    expect(hasPendingParagraphEdit('grounds', 'p1')).toBe(false);
  });

  it('keeps words the advocate typed, still reported and still held', async () => {
    const view = render(<Editor text={OLD} open />);
    fireEvent.change(box(), { target: { value: MINE } });
    await settle();
    expect([...entries.keys()]).toEqual(['paragraph:grounds:p1']);
    view.rerender(<Editor text={NEW} open />);
    await settle();
    expect(box().value).toBe(MINE);
    expect([...entries.keys()]).toEqual(['paragraph:grounds:p1']);
    expect(hasPendingParagraphEdit('grounds', 'p1')).toBe(true);
  });

  it('a closed box stays closed and shows the new words', async () => {
    const view = render(<Editor text={OLD} />);
    view.rerender(<Editor text={NEW} />);
    await settle();
    expect(screen.queryByRole('textbox', { name: 'Paragraph text' })).toBeNull();
    expect(screen.getByText(NEW)).toBeTruthy();
  });
});

describe('SectionParagraphEditor: the section is required for the app\'s own screens', () => {
  it('reports its unsaved edit under the section, and the type refuses a call without one', async () => {
    const props: SectionParagraphEditorProps = {
      paragraph: para(OLD), label: '1', sectionId: 'facts', render: renderText, disabled: false, onSave, open: true,
    };
    // @ts-expect-error The section is required: an in-app caller cannot leave it out.
    const missing: SectionParagraphEditorProps = { paragraph: para(OLD), label: '1', render: renderText, disabled: false };
    expect(missing.sectionId).toBeUndefined();
    render(
      <UnsavedEditsContext.Provider value={edits}>
        <SectionParagraphEditor {...props} />
      </UnsavedEditsContext.Provider>,
    );
    fireEvent.change(box(), { target: { value: MINE } });
    await settle();
    expect([...entries.keys()]).toEqual(['paragraph:facts:p1']);
    expect(hasPendingParagraphEdit('facts', 'p1')).toBe(true);
  });
});

describe('a stored paragraph that ends in white space', () => {
  it('is no edit when the box is opened and saved with nothing typed', async () => {
    const saved: string[] = [];
    render(
      <UnsavedEditsContext.Provider value={edits}>
        <ParagraphEditor paragraph={para(`${OLD}\n`)} label="1" sectionId="grounds" render={renderText} disabled={false}
          onSave={(_id, text) => { saved.push(text); return null; }} />
      </UnsavedEditsContext.Provider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    await settle();
    expect([...entries.keys()]).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(saved).toEqual([]);
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});

describe('words stored in the paragraph after the edit began', () => {
  const note = (): string => document.querySelector('[data-changed-since]')?.textContent ?? '';
  const present = (): string | null => document.querySelector('[data-present-words]')?.textContent ?? null;

  it('are named above Save, also after the box was closed and opened again, and never for the advocate\'s own typing', async () => {
    const view = render(<Editor text={OLD} open />);
    fireEvent.change(box(), { target: { value: MINE } });
    expect(note()).toBe('');
    view.rerender(<Editor text={NEW} open />);
    await settle();
    expect(box().value).toBe(MINE);
    expect(note()).toContain('changed after you began to edit it');
    expect(present()).toBe(NEW);
    view.unmount();
    render(<Editor text={NEW} open />);
    await settle();
    expect(box().value).toBe(MINE);
    expect(present()).toBe(NEW);
  });

  it('are named no more once the edit is given up or the old words are back', async () => {
    const view = render(<Editor text={OLD} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(box(), { target: { value: MINE } });
    view.rerender(<Editor text={NEW} />);
    view.rerender(<Editor text={OLD} />);
    await settle();
    expect(note()).toBe('');
    view.rerender(<Editor text={NEW} />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(box(), { target: { value: MINE } });
    expect(note()).toBe('');
  });
});
