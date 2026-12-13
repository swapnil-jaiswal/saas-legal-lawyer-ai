// Labels chosen for this test (not in the table): text box "Title", radio buttons "A4" and
// "Legal", submit button "Create draft"; the validation error has role alert.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NewDraftForm } from './NewDraftForm';

describe('NewDraftForm', () => {
  it('requires a title', async () => {
    const onCreate = vi.fn();
    render(<NewDraftForm onCreate={onCreate} />);
    await userEvent.click(screen.getByRole('button', { name: 'Create draft' }));
    expect(onCreate).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('passes the chosen paper size', async () => {
    const onCreate = vi.fn();
    render(<NewDraftForm onCreate={onCreate} />);
    await userEvent.type(screen.getByRole('textbox', { name: 'Title' }), 'Invented petition');
    await userEvent.click(screen.getByRole('radio', { name: 'Legal' }));
    await userEvent.click(screen.getByRole('button', { name: 'Create draft' }));
    // The paper the advocate picks travels as their own paper as well: it is what wins over a set's paper.
    expect(onCreate).toHaveBeenCalledWith({ title: 'Invented petition', paperSize: 'legal', ownPaper: 'legal' });
  });

  it('checks A4 by default', () => {
    render(<NewDraftForm onCreate={vi.fn()} />);
    expect(screen.getByRole('radio', { name: 'A4' })).toBeChecked();
  });
});
