// Piece W2-DRAFTS and decision 6.11 (item 11): the new-draft form offers three choices to begin with - "Writ
// petition", "Stay application only" and "Other document types". The first two travel as the existing ids
// 'petition' and 'stay'; the third opens today's picker, which lists the remaining definitions. An unconfirmed type
// shows its badge. A form given no types is the version 1 form: no choices, no picker, and no docType in what it
// hands back.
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
  { id: 'notice_tpa_106', title: 'Notice under section 106', confirmed: true, family: 'notice' },
];

describe('NewDraftForm document type', () => {
  it('offers the three choices and chooses Writ petition to begin with', () => {
    render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} />);
    const group = screen.getByRole('group', { name: 'Document type' });
    const radios = within(group).getAllByRole('radio');
    expect(radios.map((radio) => radio.getAttribute('value'))).toEqual(['petition', 'stay', 'other']);
    expect(screen.getByRole('radio', { name: 'Writ petition' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Stay application only' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'Other document types' })).not.toBeChecked();
    // Today's picker is not in sight until "Other document types" is chosen.
    expect(screen.queryByLabelText('Document type', { selector: 'select' })).not.toBeInTheDocument();
  });

  it('opens today\'s picker, over the other definitions alone, only through "Other document types"', async () => {
    render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} />);
    await userEvent.click(screen.getByRole('radio', { name: 'Other document types' }));
    const picker = screen.getByLabelText('Document type', { selector: 'select' });
    expect(picker).toHaveValue('misc_application');
    const values = within(picker)
      .getAllByRole('option')
      .map((option) => (option as HTMLOptionElement).value);
    expect(values).toEqual(['misc_application', 'notice_tpa_106']);
    // The two named choices stay one click away and close the picker again.
    await userEvent.click(screen.getByRole('radio', { name: 'Stay application only' }));
    expect(screen.queryByLabelText('Document type', { selector: 'select' })).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Stay application only' })).toBeChecked();
  });

  it('hands the chosen type to onCreate', async () => {
    const onCreate = vi.fn();
    render(<NewDraftForm onCreate={onCreate} docTypeChoices={CHOICES} />);
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented stay');
    await userEvent.click(screen.getByRole('radio', { name: 'Stay application only' }));
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenCalledWith({ title: 'Invented stay', paperSize: 'legal', docType: 'stay', draftLanguage: 'en' });
  });

  it('hands the type chosen through "Other document types" to onCreate', async () => {
    const onCreate = vi.fn();
    render(<NewDraftForm onCreate={onCreate} docTypeChoices={CHOICES} />);
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented notice');
    await userEvent.click(screen.getByRole('radio', { name: 'Other document types' }));
    await userEvent.selectOptions(screen.getByLabelText('Document type', { selector: 'select' }), 'notice_tpa_106');
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenCalledWith({
      title: 'Invented notice', paperSize: 'legal', docType: 'notice_tpa_106', draftLanguage: 'en',
    });
  });

  it('sends the first type when the advocate leaves it alone', async () => {
    const onCreate = vi.fn();
    render(<NewDraftForm onCreate={onCreate} docTypeChoices={CHOICES} />);
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented petition');
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenCalledWith({ title: 'Invented petition', paperSize: 'legal', docType: 'petition', draftLanguage: 'en' });
  });

  it('shows the unconfirmed line while the picker list holds an unconfirmed type, once for the list', async () => {
    render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} />);
    expect(screen.queryByText('Template not yet confirmed')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('radio', { name: 'Other document types' }));
    const picker = screen.getByLabelText('Document type', { selector: 'select' });
    expect(screen.getAllByText('Template not yet confirmed')).toHaveLength(1);

    await userEvent.selectOptions(picker, 'notice_tpa_106');
    expect(screen.getAllByText('Template not yet confirmed')).toHaveLength(1);
  });

  it('is the version 1 form when it is given no types: no choices, no picker, no docType', async () => {
    const onCreate = vi.fn();
    render(<NewDraftForm onCreate={onCreate} />);
    expect(screen.queryByRole('group', { name: 'Document type' })).not.toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'Writ petition' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Document type', { selector: 'select' })).not.toBeInTheDocument();
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented petition');
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenCalledWith({ title: 'Invented petition', paperSize: 'legal', draftLanguage: 'en' });
    expect(onCreate.mock.calls[0]?.[0]).not.toHaveProperty('docType');
  });

  it('reads in Hindi when the catalogue is bound to Hindi', async () => {
    const hi = (key: string) => translate('hi', key);
    render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} t={hi} />);
    expect(screen.getByLabelText(hi('polish_due_drafts.form.case_title'))).toBeInTheDocument();
    expect(screen.getByRole('group', { name: hi('doctype.label') })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: hi('stagesix_home.type.petition') })).toBeChecked();
    expect(screen.getByRole('radio', { name: hi('stagesix_home.type.stay') })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: hi('stagesix_home.form.create') })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('radio', { name: hi('stagesix_home.type.other') }));
    expect(screen.getByLabelText(hi('doctype.label'))).toBeInTheDocument();

    // The validation message is a catalogue string too, not an English one on a Hindi screen.
    await userEvent.click(screen.getByRole('button', { name: hi('stagesix_home.form.create') }));
    expect(screen.getByRole('alert')).toHaveTextContent(hi('drafts.form.title_required'));
  });
});
