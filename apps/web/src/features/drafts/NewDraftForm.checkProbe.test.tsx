// Checks for the new-draft form: picks reset after one draft, refusals in English and Hindi, and a title kept on leaving.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { translate } from '@arzi/core/i18n';
import type { DocTypeChoice } from '../../contractNext';
import { NewDraftForm } from './NewDraftForm';

const CHOICES: DocTypeChoice[] = [
  { id: 'petition', title: 'Writ petition', confirmed: true, family: 'petition' },
  { id: 'stay', title: 'Stay application', confirmed: true, family: 'application' },
  { id: 'notice_tpa_106', title: 'Notice under section 106', confirmed: true, family: 'notice' },
];

describe('NewDraftForm check probes', () => {
  it('starts the next draft on the default paper after a draft on the Delhi court template', async () => {
    const onCreate = vi.fn();
    render(<NewDraftForm onCreate={onCreate} docTypeChoices={CHOICES} />);
    await userEvent.click(screen.getByRole('radio', { name: 'Delhi High Court' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented Delhi draft');
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenCalledWith({
      title: 'Invented Delhi draft', paperSize: 'A4', docType: 'petition', draftLanguage: 'en', templateId: 'delhi-hc',
    });
    expect(screen.getByRole('radio', { name: 'Lucknow Bench (provisional)' })).toBeChecked();
    await userEvent.click(screen.getByRole('button', { name: 'More choices' }));
    expect(screen.getByRole('radio', { name: 'Legal (F.S.)' })).toBeChecked();
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented next draft');
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenLastCalledWith({ title: 'Invented next draft', paperSize: 'legal', docType: 'petition', draftLanguage: 'en' });
  });

  it('resets the paper pick to the given default paper, not always legal', async () => {
    const onCreate = vi.fn();
    render(<NewDraftForm onCreate={onCreate} defaultPaperSize="A4" docTypeChoices={CHOICES} defaultDocType="stay" />);
    await userEvent.click(screen.getByRole('button', { name: 'More choices' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Legal (F.S.)' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented legal draft');
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenCalledWith({ title: 'Invented legal draft', paperSize: 'legal', docType: 'stay', draftLanguage: 'en', ownPaper: 'legal' });
    expect(screen.getByRole('radio', { name: 'A4' })).toBeChecked();
  });

  it('starts the next draft on Writ petition after one made under Other document types', async () => {
    const onCreate = vi.fn();
    render(<NewDraftForm onCreate={onCreate} docTypeChoices={CHOICES} />);
    await userEvent.click(screen.getByRole('radio', { name: 'Other document types' }));
    await userEvent.selectOptions(screen.getByLabelText('Document type', { selector: 'select' }), 'notice_tpa_106');
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented notice draft');
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenCalledWith({
      title: 'Invented notice draft', paperSize: 'legal', docType: 'notice_tpa_106', draftLanguage: 'en',
    });
    expect(screen.getByRole('radio', { name: 'Writ petition' })).toBeChecked();
    expect(screen.queryByLabelText('Document type', { selector: 'select' })).not.toBeInTheDocument();
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented after notice');
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenLastCalledWith({
      title: 'Invented after notice', paperSize: 'legal', docType: 'petition', draftLanguage: 'en',
    });
  });

  it('keeps the chosen type after an empty-title refusal, then resets after the draft is made', async () => {
    const onCreate = vi.fn();
    render(<NewDraftForm onCreate={onCreate} docTypeChoices={CHOICES} />);
    await userEvent.click(screen.getByRole('radio', { name: 'Stay application only' }));
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a title before creating the draft.');
    expect(screen.getByRole('radio', { name: 'Stay application only' })).toBeChecked();
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented stay draft');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenCalledWith({ title: 'Invented stay draft', paperSize: 'legal', docType: 'stay', draftLanguage: 'en' });
    expect(screen.getByRole('radio', { name: 'Writ petition' })).toBeChecked();
  });

  it('resets to a saved default type that is Stay when the draft was made as a petition', async () => {
    const onCreate = vi.fn();
    render(<NewDraftForm onCreate={onCreate} docTypeChoices={CHOICES} defaultDocType="stay" />);
    expect(screen.getByRole('radio', { name: 'Stay application only' })).toBeChecked();
    await userEvent.click(screen.getByRole('radio', { name: 'Writ petition' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented petition override');
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenCalledWith({ title: 'Invented petition override', paperSize: 'legal', docType: 'petition', draftLanguage: 'en' });
    expect(screen.getByRole('radio', { name: 'Stay application only' })).toBeChecked();
  });

  it('refuses a title of spaces alone and says so in Hindi on a Hindi form', async () => {
    const onCreate = vi.fn();
    const hi = (key: string): string => translate('hi', key);
    render(<NewDraftForm onCreate={onCreate} t={hi} />);
    await userEvent.type(screen.getByRole('textbox', { name: hi('polish_due_drafts.form.case_title') }), '   ');
    await userEvent.click(screen.getByRole('button', { name: hi('stagesix_home.form.create') }));
    expect(onCreate).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(hi('drafts.form.title_required'));
    expect(hi('drafts.form.title_required')).not.toBe(hi('stagesix_home.form.create'));
  });

  it('keeps a half-typed title and the picks when the panel is closed and opened again', async () => {
    const onCreate = vi.fn();
    const onClose = vi.fn();
    const { rerender } = render(
      <NewDraftForm onCreate={onCreate} onClose={onClose} open docTypeChoices={CHOICES} />,
    );
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented half typed');
    await userEvent.click(screen.getByRole('radio', { name: 'Stay application only' }));
    rerender(<NewDraftForm onCreate={onCreate} onClose={onClose} open={false} docTypeChoices={CHOICES} />);
    rerender(<NewDraftForm onCreate={onCreate} onClose={onClose} open docTypeChoices={CHOICES} />);
    expect(screen.getByRole('textbox', { name: 'Case title' })).toHaveValue('Invented half typed');
    expect(screen.getByRole('radio', { name: 'Stay application only' })).toBeChecked();
    expect(onCreate).not.toHaveBeenCalled();
  });

  it('clears the refusal when a real title is typed after a spaces-only refusal', async () => {
    const onCreate = vi.fn();
    render(<NewDraftForm onCreate={onCreate} />);
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), '  ');
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented real title');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenCalledWith({ title: 'Invented real title', paperSize: 'legal', draftLanguage: 'en' });
  });
});
