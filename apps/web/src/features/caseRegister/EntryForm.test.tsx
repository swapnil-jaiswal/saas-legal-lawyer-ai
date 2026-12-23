// C3b-1: the entry form and the delete confirmation.
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { DeleteCase } from './DeleteCase';
import { EntryForm } from './EntryForm';
import { t } from './testWords';

const setup = (names: string[] = []) => {
  const onSave = vi.fn();
  render(<EntryForm t={t} kind="new" initial={null} problem={null} namesIn={() => names} onSave={onSave} onCancel={() => {}} />);
  // onSave answers Promise<boolean>: true saved, false not saved (not-saved words shown by the form).
  fireEvent.change(screen.getByLabelText('Words'), { target: { value: 'The shop was sealed.' } });
  fireEvent.change(screen.getByLabelText('Source document'), { target: { value: 'Counter-affidavit' } });
  return onSave;
};

it('starts without a standing and hands over what was typed', () => {
  const onSave = setup();
  const standing = screen.getByLabelText('Standing') as HTMLSelectElement;
  expect(standing.value).toBe('');
  fireEvent.change(standing, { target: { value: 'admitted' } });
  fireEvent.change(screen.getByLabelText('By whom'), { target: { value: 'Mirel Tandakar' } });
  fireEvent.change(screen.getByLabelText('Where'), { target: { value: 'para 4' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ standing: 'admitted', by: { who: 'Mirel Tandakar', where: 'para 4' },
    content: { kind: 'fact', text: 'The shop was sealed.', asOn: null } }), null, []);
});
it('offers the names it found before the entry is saved', () => {
  const onSave = setup(['Kestrin Vayalor']);
  fireEvent.change(screen.getByLabelText('Standing'), { target: { value: 'ours' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(onSave).not.toHaveBeenCalled();
  expect((screen.getByLabelText('Kestrin Vayalor') as HTMLInputElement).checked).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(onSave).toHaveBeenCalledWith(expect.anything(), null, ['Kestrin Vayalor']);
});
it('names what goes before a case is deleted', () => {
  const onDelete = vi.fn();
  render(<DeleteCase t={t} name="Invented case" entries={4} papers={2} onDelete={onDelete} onCancel={() => {}} />);
  expect(screen.getByText(/'Invented case' with 4 entries and unlink 2 papers/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Delete this case' }));
  expect(onDelete).toHaveBeenCalledTimes(1);
});
