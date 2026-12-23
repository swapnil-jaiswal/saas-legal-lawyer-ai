// The next draft starts on the default paper and document type again after one was made on another.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DocTypeChoice } from '../../contractNext';
import { NewDraftForm } from './NewDraftForm';

const CHOICES: DocTypeChoice[] = [
  { id: 'petition', title: 'Writ petition', confirmed: true, family: 'petition' },
  { id: 'stay', title: 'Stay application', confirmed: true, family: 'application' },
];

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

describe('NewDraftForm resets the document type after a draft is created', () => {
  it('starts the next draft on Writ petition, not the type of the draft just made', async () => {
    const onCreate = vi.fn();
    render(<NewDraftForm onCreate={onCreate} docTypeChoices={CHOICES} />);
    await userEvent.click(screen.getByRole('radio', { name: 'Stay application only' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented stay draft');
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenCalledWith({
      title: 'Invented stay draft', paperSize: 'legal', docType: 'stay', draftLanguage: 'en',
    });
    expect(screen.getByRole('radio', { name: 'Writ petition' })).toBeChecked();
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented next draft');
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenLastCalledWith({
      title: 'Invented next draft', paperSize: 'legal', docType: 'petition', draftLanguage: 'en',
    });
  });
});
