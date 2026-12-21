// Sol 7 / Opus M1: the new-draft form starts on the advocate's saved drafting language, a per-draft choice still
// overrides it, and the saved language is used when the advocate leaves the radios alone.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NewDraftForm } from './NewDraftForm';

const openMore = async (): Promise<void> => {
  // Item 12: "More choices" starts closed, so the paper and language radios are opened before they are read.
  await userEvent.click(screen.getByRole('button', { name: 'More choices' }));
};

describe('NewDraftForm saved draft language', () => {
  it('starts on Hindi when the saved language is Hindi and sends Hindi without any override', async () => {
    const onCreate = vi.fn();
    render(<NewDraftForm onCreate={onCreate} defaultDraftLanguage="hi" />);
    await openMore();
    expect(screen.getByRole('radio', { name: 'हिन्दी' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'English' })).not.toBeChecked();
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented Hindi default');
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenCalledWith({ title: 'Invented Hindi default', paperSize: 'legal', draftLanguage: 'hi' });
  });

  it('lets a per-draft choice override the saved Hindi default, for this draft only', async () => {
    const onCreate = vi.fn();
    render(<NewDraftForm onCreate={onCreate} defaultDraftLanguage="hi" />);
    await openMore();
    await userEvent.click(screen.getByRole('radio', { name: 'English' }));
    expect(screen.getByRole('radio', { name: 'English' })).toBeChecked();
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented English override');
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenCalledWith({ title: 'Invented English override', paperSize: 'legal', draftLanguage: 'en' });
    // The next draft starts on the saved default again.
    expect(screen.getByRole('radio', { name: 'हिन्दी' })).toBeChecked();
  });

  it('styles the primary submit button as the one filled next step', () => {
    render(<NewDraftForm onCreate={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Create and open draft' })).toHaveClass('btn-primary');
  });
});
