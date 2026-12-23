// C3b-1 (wording): a refusal with its own catalogue line shows that line and a typed source takes the date of its paper.
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { EntryForm } from './EntryForm';
import { t } from './testWords';

const form = (problem: 'in_conflict' | 'unreadable' | null, onSave = vi.fn()) => (
  <EntryForm t={t} kind="version" initial={null} problem={problem} namesIn={() => []} onSave={onSave} onCancel={() => {}} />
);

it('shows the line of a conflicted entry, not the general one', () => {
  const view = render(form(null));
  view.rerender(form('in_conflict'));
  expect(screen.getByRole('alert')).toHaveTextContent('Two devices changed this entry. Settle it first.');
  expect(screen.getByRole('alert')).not.toHaveTextContent('could not be saved');
});

it('shows the line of an entry that cannot be read in full', () => {
  const view = render(form(null));
  view.rerender(form('unreadable'));
  expect(screen.getByRole('alert')).toHaveTextContent('Cannot be read in full');
  expect(screen.getByRole('alert')).not.toHaveTextContent('could not be saved');
});

it('hands over the date of the paper that a typed source names', () => {
  const onSave = vi.fn();
  render(<EntryForm t={t} kind="new" initial={null} problem={null} namesIn={() => []} onSave={onSave} onCancel={() => {}} />);
  fireEvent.change(screen.getByLabelText('Words'), { target: { value: 'The shop was sealed.' } });
  fireEvent.change(screen.getByLabelText('Source document'), { target: { value: 'Counter-affidavit' } });
  fireEvent.change(screen.getByLabelText('Standing'), { target: { value: 'ours' } });
  fireEvent.change(screen.getByLabelText('Date of the paper'), { target: { value: '2026-11-02' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
    source: expect.objectContaining({ kind: 'typed', document: 'Counter-affidavit', date: '2026-11-02' }),
  }), null, []);
});
