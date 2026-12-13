// Piece W2-DRAFTS: the new-draft form shows the document type picker. The first definition offered is chosen to begin
// with (petition first), an unconfirmed type shows its badge, and the type reaches onCreate so the draft's meta holds
// it. A form given no types is the version 1 form: no picker, and no docType in what it hands back.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { translate } from '@arzi/core/i18n';
import type { DocTypeChoice } from '../../contractNext';
import { NewDraftForm } from './NewDraftForm';

const CHOICES: DocTypeChoice[] = [
  { id: 'petition', title: 'Writ petition', confirmed: true, family: 'petition' },
  { id: 'stay', title: 'Stay application', confirmed: true, family: 'application' },
  { id: 'misc_application', title: 'Miscellaneous application', confirmed: false, family: 'application' },
];

describe('NewDraftForm document type', () => {
  it('offers petition first and chooses it to begin with', () => {
    render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} />);
    const picker = screen.getByLabelText('Document type');
    expect(picker).toHaveValue('petition');
    const values = within(picker)
      .getAllByRole('option')
      .map((option) => (option as HTMLOptionElement).value);
    expect(values[0]).toBe('petition');
    expect(values).toEqual(['petition', 'stay', 'misc_application']);
  });

  it('hands the chosen type to onCreate', async () => {
    const onCreate = vi.fn();
    render(<NewDraftForm onCreate={onCreate} docTypeChoices={CHOICES} />);
    await userEvent.type(screen.getByRole('textbox', { name: 'Title' }), 'Invented stay');
    await userEvent.selectOptions(screen.getByLabelText('Document type'), 'stay');
    await userEvent.click(screen.getByRole('button', { name: 'Create draft' }));
    expect(onCreate).toHaveBeenCalledWith({ title: 'Invented stay', paperSize: 'A4', docType: 'stay' });
  });

  it('sends the first type when the advocate leaves it alone', async () => {
    const onCreate = vi.fn();
    render(<NewDraftForm onCreate={onCreate} docTypeChoices={CHOICES} />);
    await userEvent.type(screen.getByRole('textbox', { name: 'Title' }), 'Invented petition');
    await userEvent.click(screen.getByRole('button', { name: 'Create draft' }));
    expect(onCreate).toHaveBeenCalledWith({ title: 'Invented petition', paperSize: 'A4', docType: 'petition' });
  });

  it('shows the badge while the chosen type is unconfirmed, and clears it for a confirmed one', async () => {
    render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} />);
    const picker = screen.getByLabelText('Document type');
    expect(screen.queryByText('Not yet confirmed')).not.toBeInTheDocument();

    await userEvent.selectOptions(picker, 'misc_application');
    expect(screen.getByText('Not yet confirmed')).toBeInTheDocument();

    await userEvent.selectOptions(picker, 'stay');
    expect(screen.queryByText('Not yet confirmed')).not.toBeInTheDocument();
  });

  it('is the version 1 form when it is given no types: no picker, no docType', async () => {
    const onCreate = vi.fn();
    render(<NewDraftForm onCreate={onCreate} />);
    expect(screen.queryByLabelText('Document type')).not.toBeInTheDocument();
    await userEvent.type(screen.getByRole('textbox', { name: 'Title' }), 'Invented petition');
    await userEvent.click(screen.getByRole('button', { name: 'Create draft' }));
    expect(onCreate).toHaveBeenCalledWith({ title: 'Invented petition', paperSize: 'A4' });
    expect(onCreate.mock.calls[0]?.[0]).not.toHaveProperty('docType');
  });

  it('reads in Hindi when the catalogue is bound to Hindi', async () => {
    const hi = (key: string) => translate('hi', key);
    render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} t={hi} />);
    expect(screen.getByLabelText(hi('drafts.form.title'))).toBeInTheDocument();
    expect(screen.getByLabelText(hi('doctype.label'))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: hi('drafts.form.create') })).toBeInTheDocument();

    // The validation message is a catalogue string too, not an English one on a Hindi screen.
    await userEvent.click(screen.getByRole('button', { name: hi('drafts.form.create') }));
    expect(screen.getByRole('alert')).toHaveTextContent(hi('drafts.form.title_required'));
  });
});
