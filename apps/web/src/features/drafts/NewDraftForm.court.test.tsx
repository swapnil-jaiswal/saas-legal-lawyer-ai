// The court template is chosen when a writ petition is created. Lucknow Bench is the default and writes no template
// id, so its drafts stay as they were. Delhi High Court travels as templateId 'delhi-hc' for the document. Other
// document types do not ask for a court. Every label comes from the English and Hindi catalogue.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { translate, UI_CATALOGUE } from '@arzi/core/i18n';
import type { CourtTemplateId } from '@arzi/core/templateData';
import type { DocTypeChoice } from '../../contractNext';
import type { NewDraftFormProps } from '../../contract';
import { NewDraftForm } from './NewDraftForm';

const CHOICES: DocTypeChoice[] = [
  { id: 'petition', title: 'Writ petition', confirmed: true, family: 'petition' },
  { id: 'stay', title: 'Stay application', confirmed: true, family: 'application' },
  { id: 'misc_application', title: 'Miscellaneous application', confirmed: false, family: 'application' },
];

describe('NewDraftForm and the court template', () => {
  it('offers the court choice for a writ petition, starting on Lucknow Bench', () => {
    render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} />);
    const group = screen.getByRole('group', { name: 'Court' });
    expect(within(group).getByRole('radio', { name: 'Lucknow Bench (provisional)' })).toBeChecked();
    expect(within(group).getByRole('radio', { name: 'Delhi High Court' })).not.toBeChecked();
  });

  it('names the first question as the court format and says where the court name is typed', () => {
    render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} />);
    const group = screen.getByRole('group', { name: 'Court' });
    expect(within(group).getByText(/Court format/)).toBeInTheDocument();
    expect(within(group).getByText(/typed in Brief/)).toBeInTheDocument();
    expect(within(group).getByText(/Lucknow Bench is provisional/)).toBeInTheDocument();
  });

  it('hands the Delhi template id when chosen and leaves the default out', async () => {
    const onCreate = vi.fn();
    render(<NewDraftForm onCreate={onCreate} docTypeChoices={CHOICES} />);
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented Delhi writ');
    await userEvent.click(screen.getByRole('radio', { name: 'Delhi High Court' }));
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenCalledWith({
      title: 'Invented Delhi writ', paperSize: 'A4', docType: 'petition', draftLanguage: 'en', templateId: 'delhi-hc',
    });
  });

  it('omits templateId when Lucknow Bench is kept', async () => {
    const onCreate = vi.fn();
    render(<NewDraftForm onCreate={onCreate} docTypeChoices={CHOICES} />);
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented Lucknow writ');
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenCalledWith({
      title: 'Invented Lucknow writ', paperSize: 'legal', docType: 'petition', draftLanguage: 'en',
    });
    expect(onCreate.mock.calls[0]?.[0]).not.toHaveProperty('templateId');
  });

  it('hides the court choice for a stay application and sends no template id', async () => {
    const onCreate = vi.fn();
    render(<NewDraftForm onCreate={onCreate} docTypeChoices={CHOICES} />);
    await userEvent.click(screen.getByRole('radio', { name: 'Delhi High Court' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Stay application only' }));
    expect(screen.queryByRole('group', { name: 'Court' })).not.toBeInTheDocument();
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented stay');
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenCalledWith({
      title: 'Invented stay', paperSize: 'legal', docType: 'stay', draftLanguage: 'en',
    });
    expect(onCreate.mock.calls[0]?.[0]).not.toHaveProperty('templateId');
  });

  it('types the template id as the known court template ids only', () => {
    type OnCreateInput = Parameters<NewDraftFormProps['onCreate']>[0];
    const shown: OnCreateInput = { title: 'Invented Delhi writ', paperSize: 'A4', templateId: 'delhi-hc' };
    const id: CourtTemplateId = 'delhi-hc';
    expect(shown.templateId).toBe(id);
    // @ts-expect-error an unknown template id is refused by the form contract
    const unknown: OnCreateInput = { title: 'Invented Delhi writ', paperSize: 'A4', templateId: 'delhi' };
    expect(unknown.templateId).toBe('delhi');
  });

  it('reads the court labels in Hindi when the catalogue is bound to Hindi', () => {
    const hi = (key: string, params?: Record<string, string | number>): string => translate('hi', key, params);
    render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} t={hi} />);
    const group = screen.getByRole('group', { name: 'न्यायालय' });
    expect(within(group).getByRole('radio', { name: 'लखनऊ बेंच (अनंतिम)' })).toBeChecked();
    expect(within(group).getByRole('radio', { name: 'दिल्ली उच्च न्यायालय' })).toBeInTheDocument();
  });

  it('has real Hindi entries for every court label key', () => {
    const keys = ['stagesix_home.court.label', 'stagesix_home.court.lucknow', 'stagesix_home.court.delhi_hc'] as const;
    for (const key of keys) {
      const entry = UI_CATALOGUE[key];
      expect(entry, key).toBeDefined();
      if (entry === undefined) continue;
      expect(entry.hi, key).toMatch(/[\u0900-\u097F]/);
      expect(entry.hi, key).not.toBe(entry.en);
      expect(entry.hi, key).not.toBe(key);
      expect(translate('hi', key), key).not.toBe(translate('en', key));
      expect(translate('hi', key), key).not.toBe(key);
    }
    expect(translate('hi', 'stagesix_home.court.label')).toBe('न्यायालय');
    expect(translate('hi', 'stagesix_home.court.lucknow')).toBe('लखनऊ बेंच (अनंतिम)');
    expect(translate('hi', 'stagesix_home.court.delhi_hc')).toBe('दिल्ली उच्च न्यायालय');
  });
});
