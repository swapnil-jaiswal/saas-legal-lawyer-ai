import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NoteField } from './NoteField';

const HINT = 'Court or chamber only, for example "Delhi High Court, Court 32". Do not enter client names or case details.';
const REFUSAL = 'Plain text on one line, no links, at most 120 characters.';

describe('NoteField', () => {
  it('shows the label, the stored note, the hint and a count of code points', () => {
    render(<NoteField note="Delhi High Court, Court 32" onSave={vi.fn()} />);
    const input = screen.getByLabelText('Note');
    expect(input).toHaveValue('Delhi High Court, Court 32');
    expect(screen.getByText('26 of 120')).toBeInTheDocument();
    expect(screen.getByText(HINT)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save note' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove note' })).toBeInTheDocument();
  });

  it('counts a whole emoji as one character', () => {
    render(<NoteField note="" onSave={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: '😀' } });
    expect(screen.getByText('1 of 120')).toBeInTheDocument();
  });

  it('updates the count while typing', async () => {
    render(<NoteField note="" onSave={vi.fn()} />);
    expect(screen.getByText('0 of 120')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Note'), 'Saket');
    expect(screen.getByText('5 of 120')).toBeInTheDocument();
  });

  it('sends the checked text on Save and says it was saved', async () => {
    const onSave = vi.fn().mockResolvedValue({ ok: true });
    render(<NoteField note="" onSave={onSave} />);
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: '  Delhi High Court, Court 32  ' } });
    await userEvent.click(screen.getByRole('button', { name: 'Save note' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith('Delhi High Court, Court 32'));
    expect(screen.getByRole('status')).toHaveTextContent('Note saved.');
    expect(screen.getByLabelText('Note')).toHaveValue('Delhi High Court, Court 32');
    expect(screen.getByText('26 of 120')).toBeInTheDocument();
  });

  it('sends an empty text on Remove note and says it was removed', async () => {
    const onSave = vi.fn().mockResolvedValue({ ok: true });
    render(<NoteField note="Delhi High Court, Court 32" onSave={onSave} />);
    await userEvent.click(screen.getByRole('button', { name: 'Remove note' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(''));
    expect(screen.getByRole('status')).toHaveTextContent('Note removed.');
    expect(screen.getByLabelText('Note')).toHaveValue('');
  });

  it('refuses a link and sends nothing', async () => {
    const onSave = vi.fn();
    render(<NoteField note="" onSave={onSave} />);
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'See www.example.com' } });
    await userEvent.click(screen.getByRole('button', { name: 'Save note' }));
    expect(screen.getByRole('alert')).toHaveTextContent(REFUSAL);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('refuses 121 characters and sends nothing, then accepts 120', async () => {
    const onSave = vi.fn().mockResolvedValue({ ok: true });
    render(<NoteField note="" onSave={onSave} />);
    const input = screen.getByLabelText('Note');
    fireEvent.change(input, { target: { value: 'a'.repeat(121) } });
    expect(screen.getByText('121 of 120')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save note' }));
    expect(screen.getByRole('alert')).toHaveTextContent(REFUSAL);
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: 'a'.repeat(120) } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save note' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith('a'.repeat(120)));
  });

  it('keeps the typed text on a failed save and offers Retry with retry true', async () => {
    const onSave = vi.fn().mockResolvedValueOnce({ ok: false, message: 'The change did not go through.', retry: true })
      .mockResolvedValueOnce({ ok: true });
    render(<NoteField note="" onSave={onSave} />);
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'Delhi High Court, Court 32' } });
    await userEvent.click(screen.getByRole('button', { name: 'Save note' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The change did not go through.');
    expect(screen.getByLabelText('Note')).toHaveValue('Delhi High Court, Court 32');
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(onSave).toHaveBeenLastCalledWith('Delhi High Court, Court 32', true);
    expect(screen.getByRole('status')).toHaveTextContent('Note saved.');
  });

  it('a definite refusal keeps its message and shows no Retry', async () => {
    const onSave = vi.fn().mockResolvedValue({
      ok: false, message: 'The relay did not accept these values. Check them and try again.', retry: false,
    });
    render(<NoteField note="" onSave={onSave} />);
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'Delhi High Court, Court 32' } });
    await userEvent.click(screen.getByRole('button', { name: 'Save note' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The relay did not accept these values. Check them and try again.');
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('keeps the remove direction on retry', async () => {
    const onSave = vi.fn().mockResolvedValueOnce({ ok: false, message: 'The change did not go through.', retry: true })
      .mockResolvedValueOnce({ ok: true });
    render(<NoteField note="Delhi High Court, Court 32" onSave={onSave} />);
    await userEvent.click(screen.getByRole('button', { name: 'Remove note' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(onSave).toHaveBeenLastCalledWith('', true));
    expect(screen.getByRole('status')).toHaveTextContent('Note removed.');
  });

  it('sends one request however fast Save is clicked', async () => {
    let resolve!: (value: { ok: true }) => void;
    const onSave = vi.fn(() => new Promise<{ ok: true }>((r) => { resolve = r; }));
    render(<NoteField note="Delhi High Court" onSave={onSave} />);
    const save = screen.getByRole('button', { name: 'Save note' });
    fireEvent.click(save);
    fireEvent.click(save);
    expect(onSave).toHaveBeenCalledTimes(1);
    resolve({ ok: true });
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Note saved.'));
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('keeps unsaved typing when the note changes in the props and says where it changed', () => {
    const { rerender } = render(<NoteField note="Old note" onSave={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'Typed but unsaved' } });
    rerender(<NoteField note="New note" onSave={vi.fn()} />);
    expect(screen.getByLabelText('Note')).toHaveValue('Typed but unsaved');
    expect(screen.getByText('This note was changed elsewhere: New note')).toBeInTheDocument();
  });

  it('says the note was removed elsewhere when the note becomes empty while typing', () => {
    const { rerender } = render(<NoteField note="Old note" onSave={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'Typed but unsaved' } });
    rerender(<NoteField note="" onSave={vi.fn()} />);
    expect(screen.getByLabelText('Note')).toHaveValue('Typed but unsaved');
    expect(screen.getByText('This note was removed elsewhere.')).toBeInTheDocument();
  });

  it("never reports the admin's own save arriving in the props as changed elsewhere", async () => {
    const onSave = vi.fn().mockResolvedValue({ ok: true });
    const { rerender } = render(<NoteField note="Old note" onSave={onSave} />);
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'Saved note' } });
    await userEvent.click(screen.getByRole('button', { name: 'Save note' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Note saved.'));
    // Typing after the save, then the overview read carrying the save arrives as the new note prop.
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'Saved note, more typing' } });
    rerender(<NoteField note="Saved note" onSave={onSave} />);
    expect(screen.getByLabelText('Note')).toHaveValue('Saved note, more typing');
    expect(screen.queryByText(/elsewhere/)).toBeNull();
  });

  it('clears the changed-elsewhere line when the text equals the stored note again', () => {
    const { rerender } = render(<NoteField note="Old note" onSave={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'Typed but unsaved' } });
    rerender(<NoteField note="New note" onSave={vi.fn()} />);
    expect(screen.getByText('This note was changed elsewhere: New note')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'New note' } });
    expect(screen.queryByText(/changed elsewhere/)).not.toBeInTheDocument();
  });

  it('takes over a changed note when nothing was typed', () => {
    const { rerender } = render(<NoteField note="Old note" onSave={vi.fn()} />);
    rerender(<NoteField note="New note" onSave={vi.fn()} />);
    expect(screen.getByLabelText('Note')).toHaveValue('New note');
    expect(screen.queryByText(/changed elsewhere/)).not.toBeInTheDocument();
  });

  // Bug 56: text typed while a save runs is never wiped when that save settles.
  it('keeps text typed while the save is still running when the answer arrives', async () => {
    let resolve!: (value: { ok: true }) => void;
    const onSave = vi.fn(() => new Promise<{ ok: true }>((r) => { resolve = r; }));
    render(<NoteField note="" onSave={onSave} />);
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'First note' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'Typed while saving' } });
    await act(async () => {
      resolve({ ok: true });
    });
    expect(screen.getByLabelText('Note')).toHaveValue('Typed while saving');
  });
});
