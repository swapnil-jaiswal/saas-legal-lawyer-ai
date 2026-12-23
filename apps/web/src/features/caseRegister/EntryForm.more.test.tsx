// C3b-1 (more): typed words are held for the unsaved guard until saved or discarded, a double press sends once, names
// the advocate unticks are not sent, an order version keeps its finality and state, and a double press on delete
// deletes once.
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { UnsavedEditsContext } from '../../app/unsavedEdits';
import type { UnsavedEdits, UnsavedEntry } from '../../app/unsavedEdits';
import type { EntryInput } from '@arzi/core/caseEntries';
import { DeleteCase } from './DeleteCase';
import { EntryForm } from './EntryForm';
import { t } from './testWords';

const makeEdits = (held: Map<string, UnsavedEntry>): UnsavedEdits => ({
  report: (id, entry) => { if (entry === null) held.delete(id); else held.set(id, entry); },
  pending: () => [...held.keys()],
});
const noNames = (): string[] => [];

it('holds typed words through a refused save, a re-render with new props and a close', () => {
  const held = new Map<string, UnsavedEntry>();
  const edits = makeEdits(held);
  const onSave = vi.fn();
  const onCancel = vi.fn();
  const names2 = (): string[] => [];
  const form = (problem: 'no_standing' | null, namesIn: () => string[]) => (
    <UnsavedEditsContext.Provider value={edits}>
      <EntryForm t={t} kind="new" initial={null} problem={problem} namesIn={namesIn} onSave={onSave} onCancel={onCancel} />
    </UnsavedEditsContext.Provider>
  );
  const view = render(form(null, noNames));
  fireEvent.change(screen.getByLabelText('Words'), { target: { value: 'Typed words that must survive.' } });
  fireEvent.change(screen.getByLabelText('Source document'), { target: { value: 'Counter-affidavit' } });
  expect(held.size).toBe(1);

  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(onSave).toHaveBeenCalledTimes(1);
  // The parent refuses the save and answers with a problem.
  view.rerender(form('no_standing', names2));
  expect(screen.getByRole('alert')).toHaveTextContent('Choose a standing.');
  expect((screen.getByLabelText('Words') as HTMLTextAreaElement).value).toBe('Typed words that must survive.');
  expect(held.size).toBe(1);

  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(onCancel).toHaveBeenCalledTimes(1);
  // Closing does not take the words off the guard's list.
  view.unmount();
  expect(held.size).toBe(1);
});

it('sends a double press once; sends again only after the parent answers with a problem', () => {
  const onSave = vi.fn();
  const form = (problem: 'no_standing' | null) => (
    <EntryForm t={t} kind="new" initial={null} problem={problem} namesIn={noNames} onSave={onSave} onCancel={() => {}} />
  );
  const view = render(form(null));
  fireEvent.change(screen.getByLabelText('Words'), { target: { value: 'The shop was sealed.' } });
  const save = screen.getByRole('button', { name: 'Save' });
  fireEvent.click(save);
  fireEvent.click(save);
  expect(onSave).toHaveBeenCalledTimes(1);

  view.rerender(form('no_standing'));
  fireEvent.click(save);
  expect(onSave).toHaveBeenCalledTimes(2);
});

it('sends no name the advocate unticked', () => {
  const onSave = vi.fn();
  render(<EntryForm t={t} kind="new" initial={null} problem={null} namesIn={() => ['Kestrin Vayalor']} onSave={onSave}
    onCancel={() => {}} />);
  fireEvent.change(screen.getByLabelText('Words'), { target: { value: 'The shop was sealed.' } });
  fireEvent.change(screen.getByLabelText('Source document'), { target: { value: 'Counter-affidavit' } });
  fireEvent.change(screen.getByLabelText('Standing'), { target: { value: 'ours' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(onSave).not.toHaveBeenCalled();
  fireEvent.click(screen.getByLabelText('Kestrin Vayalor'));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(onSave).toHaveBeenCalledWith(expect.anything(), null, []);
});

it('keeps an order version finality and state; sends the chosen reason', () => {
  const onSave = vi.fn();
  const initial: EntryInput = {
    content: { kind: 'order', text: 'The order stands.', court: 'Invented court', date: '2026-11-02', reference: 'Ref 9',
      finality: 'interim', state: 'stayed' },
    standing: 'ours', by: null, source: { kind: 'typed', document: 'Order sheet', date: null, paragraph: '', page: '' },
  };
  render(<EntryForm t={t} kind="version" initial={initial} problem={null} namesIn={noNames} onSave={onSave}
    onCancel={() => {}} />);
  fireEvent.change(screen.getByLabelText('Words'), { target: { value: 'The order is modified.' } });
  fireEvent.change(screen.getByLabelText('Reason for the change'), { target: { value: 'later' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
    content: expect.objectContaining({ kind: 'order', text: 'The order is modified.', finality: 'interim', state: 'stayed' }),
  }), 'later', []);
});

it('deletes once on a double press; then shows the button as sent', () => {
  const onDelete = vi.fn();
  render(<DeleteCase t={t} name="Invented case" entries={4} papers={2} onDelete={onDelete} onCancel={() => {}} />);
  const button = screen.getByRole('button', { name: 'Delete this case' });
  fireEvent.click(button);
  fireEvent.click(button);
  expect(onDelete).toHaveBeenCalledTimes(1);
  expect(button).toBeDisabled();
});
