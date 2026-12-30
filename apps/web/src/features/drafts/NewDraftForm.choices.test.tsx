// Decision 6.11 (item 11): three document-type choices as 56 px rows under Case title, the draft language ("English |
// हिन्दी", English to begin with) in sight before the button, and the button "Create and open draft". The language the
// advocate picks travels in what onCreate receives as draftLanguage; everything onCreate received before still
// travels beside it.
import { describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { translate } from '@arzi/core/i18n';
import type { DocTypeChoice } from '../../contractNext';
import { NewDraftForm } from './NewDraftForm';

const CHOICES: DocTypeChoice[] = [
  { id: 'petition', title: 'Writ petition', confirmed: true, family: 'petition' },
  { id: 'stay', title: 'Stay application', confirmed: true, family: 'application' },
  { id: 'misc_application', title: 'Miscellaneous application', confirmed: false, family: 'application' },
];

const rowOf = (name: string): HTMLElement => {
  const radio = screen.getByRole('radio', { name });
  const row = radio.closest('label');
  if (row === null) throw new Error(`no row for ${name}`);
  return row;
};

describe('NewDraftForm choices and draft language', () => {
  it('offers three choices as 56 px rows, in order, under Case title', () => {
    render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} />);
    const names = ['Writ petition', 'Stay application only', 'Other document types'];
    for (const name of names) {
      const row = rowOf(name);
      expect(row).toHaveClass('draft-choice-row');
      expect(row.style.minHeight).toBe('56px');
      expect(row.style.lineHeight).toBe('20px');
      expect(row.querySelector('input[type="radio"]')).not.toBeNull();
    }
    // The three rows keep that order inside the one radio group.
    const group = screen.getByRole('group', { name: 'Document type' });
    const labels = within(group).getAllByRole('radio').map((radio) => radio.closest('label')?.textContent ?? '');
    expect(labels).toEqual(names);
  });

  it('chooses English to begin with and hands the picked draft language to onCreate', async () => {
    const onCreate = vi.fn();
    render(<NewDraftForm onCreate={onCreate} docTypeChoices={CHOICES} />);
    // Item 12: the paper and language radios sit behind the closed "More choices" fold.
    await userEvent.click(screen.getByRole('button', { name: 'More choices' }));
    expect(screen.getByRole('radio', { name: 'English' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'हिन्दी' })).not.toBeChecked();

    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented Hindi writ');
    await userEvent.click(screen.getByRole('radio', { name: 'हिन्दी' }));
    expect(screen.getByRole('radio', { name: 'हिन्दी' })).toBeChecked();
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenCalledWith({
      title: 'Invented Hindi writ', paperSize: 'legal', docType: 'petition', draftLanguage: 'hi',
    });
  });

  it('sends English when the advocate leaves the language alone', async () => {
    const onCreate = vi.fn();
    render(<NewDraftForm onCreate={onCreate} docTypeChoices={CHOICES} />);
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented English writ');
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate.mock.calls[0]?.[0].draftLanguage).toBe('en');
  });

  it('keeps every input onCreate received before, beside the new draft language', async () => {
    const onCreate = vi.fn();
    render(<NewDraftForm onCreate={onCreate} docTypeChoices={CHOICES} />);
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented A4 stay');
    await userEvent.click(screen.getByRole('radio', { name: 'Stay application only' }));
    // Item 12: the paper and language radios sit behind the closed "More choices" fold.
    await userEvent.click(screen.getByRole('button', { name: 'More choices' }));
    await userEvent.click(screen.getByRole('radio', { name: 'A4' }));
    await userEvent.click(screen.getByRole('radio', { name: 'हिन्दी' }));
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenCalledWith({
      title: 'Invented A4 stay',
      paperSize: 'A4',
      ownPaper: 'A4',
      docType: 'stay',
      draftLanguage: 'hi',
    });
  });

  it('names the one submit button "Create and open draft", with a quiet Cancel beside it', () => {
    // Cancel is there when the shell hands a way to close the panel (an account with drafts).
    render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} onClose={vi.fn()} />);
    const buttons = screen.getAllByRole('button');
    // The panel's controls besides its folds: the navy submit and the Cancel link.
    const plain = buttons.filter((button) => button.closest('.fold') === null);
    expect(plain).toHaveLength(2);
    expect(plain[0]).toHaveAccessibleName('Create and open draft');
    expect(plain[0]).toHaveAttribute('type', 'submit');
    expect(plain[0]).toHaveClass('btn-primary');
    expect(plain[1]).toHaveAccessibleName('Cancel');
    expect(plain[1]).toHaveAttribute('type', 'button');
    expect(buttons.filter((button) => button.getAttribute('type') === 'submit')).toHaveLength(1);
  });

  it('says where an application to vacate an interim order is offered, in English and in Hindi', () => {
    render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} />);
    expect(translate('en', 'stagesix_home.type.other_hint'))
      .toBe('Applications to vacate an interim order are under Other document types.');
    expect(screen.getByText('Applications to vacate an interim order are under Other document types.'))
      .toBeInTheDocument();
    cleanup();
    const hi = (key: string, params?: Record<string, string | number>) => translate('hi', key, params);
    render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} t={hi} />);
    expect(translate('hi', 'stagesix_home.type.other_hint')).toMatch(/[\u0900-\u097F]/);
    expect(screen.getByText(translate('hi', 'stagesix_home.type.other_hint'))).toBeInTheDocument();
  });

  it('reads the choices and the draft language in Hindi when the catalogue is bound to Hindi', async () => {
    const hi = (key: string, params?: Record<string, string | number>) => translate('hi', key, params);
    render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} t={hi} />);
    expect(screen.getByRole('group', { name: hi('doctype.label') })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: hi('stagesix_home.type.petition') })).toBeChecked();
    expect(screen.getByRole('radio', { name: hi('stagesix_home.type.stay') })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: hi('stagesix_home.type.other') })).toBeInTheDocument();
    // Item 12: the summary and the radios it names read in Hindi too; the fold opens to show the radios.
    expect(screen.getByText(`Legal (F.S.) · भाषा: ${hi('settings.lang.en')}`)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: hi('polish_due_drafts.form.more_choices') }));
    expect(screen.getByRole('group', { name: hi('settings.draft_language') })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: hi('settings.lang.en') })).toBeChecked();
    expect(screen.getByRole('radio', { name: hi('settings.lang.hi') })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: hi('stagesix_home.form.create') })).toBeInTheDocument();
  });
});
