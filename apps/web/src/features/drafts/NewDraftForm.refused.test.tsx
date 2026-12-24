// Create when the draft can't be stored: the title stays for another try, and a second press makes no second draft.
import { describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DocTypeChoice } from '../../contractNext';
import { NewDraftForm } from './NewDraftForm';

const CHOICES: DocTypeChoice[] = [
  { id: 'petition', title: 'Writ petition', confirmed: true, family: 'petition' },
  { id: 'stay', title: 'Stay application', confirmed: true, family: 'application' },
];

describe('a Create that is not stored', () => {
  it('keeps the title when onCreate does not create a draft', async () => {
    const onCreate = vi.fn(async () => false);
    render(<NewDraftForm onCreate={onCreate} docTypeChoices={CHOICES} />);
    const title = screen.getByRole('textbox', { name: 'Case title' });
    await userEvent.type(title, 'Invented writ on refused save');
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenCalledTimes(1);
    expect(title).toHaveValue('Invented writ on refused save');
    await act(async () => { await Promise.resolve(); });
    expect(title).toHaveValue('Invented writ on refused save');
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenCalledTimes(2);
  });

  it('clears the title once the draft is stored, and takes no second press before that', async () => {
    let stored: (value: boolean) => void = () => undefined;
    const onCreate = vi.fn(() => new Promise<boolean>((resolve) => { stored = resolve; }));
    render(<NewDraftForm onCreate={onCreate} docTypeChoices={CHOICES} />);
    const title = screen.getByRole('textbox', { name: 'Case title' });
    await userEvent.type(title, 'Invented writ');
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenCalledTimes(1);
    await act(async () => { stored(true); });
    await waitFor(() => expect(title).toHaveValue(''));
  });

  it('keeps the next title typed while the store is still writing', async () => {
    let stored: (value: boolean) => void = () => undefined;
    render(<NewDraftForm onCreate={vi.fn(() => new Promise<boolean>((resolve) => { stored = resolve; }))} docTypeChoices={CHOICES} />);
    const title = screen.getByRole('textbox', { name: 'Case title' });
    await userEvent.type(title, 'First');
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    await userEvent.clear(title);
    await userEvent.type(title, 'Second matter');
    await act(async () => { stored(true); });
    expect(title).toHaveValue('Second matter');
  });
});
