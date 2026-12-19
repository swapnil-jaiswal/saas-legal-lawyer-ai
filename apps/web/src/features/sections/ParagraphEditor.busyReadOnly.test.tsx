// Review 12 (piece Z1): while its section's request is in flight, an already-open paragraph box is read-only, not
// merely unsaveable, so no words can be typed that a reply with new paragraph ids would strand. Once the section is
// no longer busy the box takes words again. Words typed before the section turned busy stay as they were.
import { beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Paragraph } from '@arzi/core/matter';
import { UnsavedEditsContext } from '../../app/unsavedEdits';
import type { UnsavedEdits, UnsavedEntry } from '../../app/unsavedEdits';
import { ParagraphEditor, hasPendingParagraphEdit, resetPendingParagraphEdits } from './ParagraphEditor';

const STORED = 'The order was passed without notice.';
const para: Paragraph = { id: 'p1', text: STORED, factIds: [], basis: null };
const renderText = (text: string): string => text;
const onSave = (): undefined => undefined;

const entries = new Map<string, UnsavedEntry>();
const edits: UnsavedEdits = {
  report: (id, entry) => { if (entry === null) entries.delete(id); else entries.set(id, entry); },
  pending: () => [...entries.keys()],
};

const Editor = ({ busy }: { busy: boolean }) => (
  <UnsavedEditsContext.Provider value={edits}>
    <ParagraphEditor paragraph={para} label="1" sectionId="grounds" render={renderText} disabled={busy}
      onSave={onSave} open />
  </UnsavedEditsContext.Provider>
);
const box = (): HTMLTextAreaElement => screen.getByRole('textbox', { name: 'Paragraph text' }) as HTMLTextAreaElement;
const settle = async (): Promise<void> => { await act(async () => { await Promise.resolve(); }); };

beforeEach(() => {
  cleanup();
  resetPendingParagraphEdits();
  entries.clear();
});

describe('an open paragraph box while its section is busy', () => {
  it('is read-only: typing and a change event leave the words, the held copy and the unsaved report alone', async () => {
    const view = render(<Editor busy={false} />);
    expect(box().readOnly).toBe(false);
    view.rerender(<Editor busy />);
    await settle();
    expect(box().readOnly).toBe(true);
    expect(box().hasAttribute('readonly')).toBe(true);
    await userEvent.type(box(), ' Typed while drafting.');
    expect(box().value).toBe(STORED);
    // Even a change that reaches the box some other way is not taken in.
    fireEvent.change(box(), { target: { value: 'Pasted while drafting.' } });
    await settle();
    expect(box().value).toBe(STORED);
    expect(hasPendingParagraphEdit('grounds', 'p1')).toBe(false);
    expect(entries.size).toBe(0);
  });

  it('takes words again once the section is no longer busy', async () => {
    const view = render(<Editor busy />);
    expect(box().readOnly).toBe(true);
    view.rerender(<Editor busy={false} />);
    await settle();
    expect(box().readOnly).toBe(false);
    await userEvent.type(box(), ' More.');
    expect(box().value).toBe(`${STORED} More.`);
    expect(hasPendingParagraphEdit('grounds', 'p1')).toBe(true);
    expect([...entries.keys()]).toEqual(['paragraph:grounds:p1']);
  });

  it('keeps words typed before the section turned busy, unchanged and still reported', async () => {
    const view = render(<Editor busy={false} />);
    await userEvent.type(box(), ' Mine.');
    view.rerender(<Editor busy />);
    await settle();
    await userEvent.type(box(), ' Later.');
    expect(box().value).toBe(`${STORED} Mine.`);
    expect(hasPendingParagraphEdit('grounds', 'p1')).toBe(true);
    expect([...entries.keys()]).toEqual(['paragraph:grounds:p1']);
  });
});
