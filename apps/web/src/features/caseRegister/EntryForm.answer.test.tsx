// C3b-2 (answer): onSave and onDelete answer Promise<boolean>. A true answer lets the typed words go from the unsaved
// guard; a false answer or a rejection keeps them and shows the not-saved line; a new order starts at not known.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { UnsavedEditsContext } from '../../app/unsavedEdits';
import type { UnsavedEdits, UnsavedEntry } from '../../app/unsavedEdits';
import { DeleteCase } from './DeleteCase';
import { EntryForm } from './EntryForm';
import { t } from './testWords';

const NOT_SAVED = 'The register could not be saved. Try again.';

const makeEdits = (held: Map<string, UnsavedEntry>): UnsavedEdits => ({
  report: (id, entry) => { if (entry === null) held.delete(id); else held.set(id, entry); },
  pending: () => [...held.keys()],
});
const noNames = (): string[] => [];

// A save that is still with the parent until the test answers it.
const pendingAnswer = () => {
  const answer: { settle: (ok: boolean) => void } = { settle: () => {} };
  const onSave = vi.fn(() => new Promise<boolean>(resolve => { answer.settle = resolve; }));
  return { onSave, answer };
};

const fill = () => {
  fireEvent.change(screen.getByLabelText('Words'), { target: { value: 'The shop was sealed.' } });
  fireEvent.change(screen.getByLabelText('Source document'), { target: { value: 'Counter-affidavit' } });
  fireEvent.change(screen.getByLabelText('Standing'), { target: { value: 'ours' } });
};

const formIn = (held: Map<string, UnsavedEntry>, onSave: () => Promise<boolean>) => (
  <UnsavedEditsContext.Provider value={makeEdits(held)}>
    <EntryForm t={t} kind="new" initial={null} problem={null} namesIn={noNames} onSave={onSave} onCancel={() => {}} />
  </UnsavedEditsContext.Provider>
);

it('lets the typed words go from the guard once the save is stored', async () => {
  const held = new Map<string, UnsavedEntry>();
  const { onSave, answer } = pendingAnswer();
  render(formIn(held, onSave));
  fill();
  const entry = [...held.values()][0];
  if (entry === undefined) throw new Error('the words are not held');
  // While the save is with the parent the guard is answered false, so its question stays open.
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(entry.save()).toBe(false);
  expect(onSave).toHaveBeenCalledTimes(1);
  await act(async () => answer.settle(true));
  expect(held.size).toBe(0);
  // The guard's next press goes through, and nothing is sent again.
  expect(entry.save()).toBe(true);
  expect(onSave).toHaveBeenCalledTimes(1);
});

it('keeps the words and shows the not-saved line on a false answer; the button works again at once', async () => {
  const held = new Map<string, UnsavedEntry>();
  const onSave = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  render(formIn(held, onSave));
  fill();
  const save = screen.getByRole('button', { name: 'Save' });
  fireEvent.click(save);
  await act(async () => {});
  expect(screen.getByRole('alert')).toHaveTextContent(NOT_SAVED);
  expect((screen.getByLabelText('Words') as HTMLTextAreaElement).value).toBe('The shop was sealed.');
  expect(held.size).toBe(1);
  fireEvent.click(save);
  expect(onSave).toHaveBeenCalledTimes(2);
});

it('treats a rejected save like a refused one', async () => {
  const held = new Map<string, UnsavedEntry>();
  const onSave = vi.fn().mockRejectedValueOnce(new Error('write failed'));
  render(formIn(held, onSave));
  fill();
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await act(async () => {});
  expect(screen.getByRole('alert')).toHaveTextContent(NOT_SAVED);
  expect(held.size).toBe(1);
});

it('sends a double press once while the save is still out, however slow the answer', async () => {
  const held = new Map<string, UnsavedEntry>();
  const { onSave, answer } = pendingAnswer();
  render(formIn(held, onSave));
  fill();
  const save = screen.getByRole('button', { name: 'Save' });
  fireEvent.click(save);
  fireEvent.click(save);
  expect(onSave).toHaveBeenCalledTimes(1);
  await act(async () => answer.settle(false));
  fireEvent.click(save);
  expect(onSave).toHaveBeenCalledTimes(2);
});

it('keeps the words held when the form closes during a save that is then refused', async () => {
  const held = new Map<string, UnsavedEntry>();
  const { onSave, answer } = pendingAnswer();
  const view = render(formIn(held, onSave));
  fill();
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  view.unmount();
  await act(async () => answer.settle(false));
  expect(held.size).toBe(1);
});

it('releases the words after the form closes when the save was stored', async () => {
  const held = new Map<string, UnsavedEntry>();
  const { onSave, answer } = pendingAnswer();
  const view = render(formIn(held, onSave));
  fill();
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  view.unmount();
  await act(async () => answer.settle(true));
  expect(held.size).toBe(0);
});

it('starts a new order at not known for finality and state, and sends them', async () => {
  const onSave = vi.fn(async () => true);
  render(<EntryForm t={t} kind="new" initial={null} problem={null} namesIn={noNames} onSave={onSave} onCancel={() => {}} />);
  fireEvent.click(screen.getByLabelText('Order'));
  expect(screen.getAllByDisplayValue('Not known')).toHaveLength(2);
  fill();
  fireEvent.change(screen.getByLabelText('Court'), { target: { value: 'Invented court' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
    content: expect.objectContaining({ kind: 'order', court: 'Invented court', finality: 'not_known', state: 'not_known' }),
  }), null, []);
});

it('keeps the delete button off while the answer is out, and shows the not-saved line on a false answer', async () => {
  const onDelete = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  render(<DeleteCase t={t} name="Invented case" entries={4} papers={2} onDelete={onDelete} onCancel={() => {}} />);
  const button = screen.getByRole('button', { name: 'Delete this case' });
  fireEvent.click(button);
  expect(button).toBeDisabled();
  await act(async () => {});
  expect(screen.getByRole('alert')).toHaveTextContent(NOT_SAVED);
  expect(button).toBeEnabled();
  fireEvent.click(button);
  await act(async () => {});
  expect(onDelete).toHaveBeenCalledTimes(2);
  expect(button).toBeDisabled();
});
