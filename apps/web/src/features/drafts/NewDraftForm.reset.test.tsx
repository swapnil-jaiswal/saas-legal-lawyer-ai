// The next draft starts on the default paper again after a draft was made on A4.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NewDraftForm } from './NewDraftForm';

describe('NewDraftForm resets the paper pick after a draft is created', () => {
  it('starts the next draft on the default paper, not the paper of the draft just made', async () => {
    const onCreate = vi.fn();
    render(<NewDraftForm onCreate={onCreate} />);
    await userEvent.click(screen.getByRole('button', { name: 'More choices' }));
    await userEvent.click(screen.getByRole('radio', { name: 'A4' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented first draft');
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenCalledWith({
      title: 'Invented first draft', paperSize: 'A4', draftLanguage: 'en', ownPaper: 'A4',
    });
    expect(screen.getByRole('radio', { name: 'Legal (F.S.)' })).toBeChecked();
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented second draft');
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenLastCalledWith({
      title: 'Invented second draft', paperSize: 'legal', draftLanguage: 'en',
    });
  });
});
