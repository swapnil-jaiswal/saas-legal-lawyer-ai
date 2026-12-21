// Q15: each annexure row has a "Filed with" select listing the main petition and every application of the
// matter. Old annexures without the field show the main petition and are not rewritten until the advocate changes
// the choice. English and Hindi labels come from the catalogue.
import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Annexure } from '@arzi/core/matter'
import type { CourtTemplate } from '@arzi/core/template'
import { AnnexureList } from './AnnexureList'
import { englishLeft, renderHindi } from '../../i18n/testing'

const template: CourtTemplate = { id: 'test-only', defaultPaperSize: 'A4',
  annexure: { pattern: 'Exhibit Q-{n}', style: 'arabic' }, numbering: {} };
const a1: Annexure = { id: 'a1', label: 'Exhibit Q-1', description: 'Notice to Zorvan Quillfeather', date: null, attached: true, scanned: false };
const a2: Annexure = { ...a1, id: 'a2', label: 'Exhibit Q-2', description: 'Reply of Mirel Tandakar', application: 'stay' };
const items = () => screen.getAllByRole('listitem');

function setup(annexures: Annexure[] = [a1, a2], docType?: string) {
  const onChange = vi.fn<(next: Annexure[], numberedAgain?: boolean) => void>();
  render(<AnnexureList annexures={annexures} onChange={onChange} template={template} docType={docType} />);
  return { onChange, last: () => onChange.mock.calls.at(-1)![0] };
}

describe('AnnexureList, filed with', () => {
  it('lists Main petition and each application filed with the matter, defaulting the main petition', () => {
    setup();
    const first = within(items()[0]!).getByRole('combobox', { name: 'Filed with' }) as HTMLSelectElement;
    const second = within(items()[1]!).getByRole('combobox', { name: 'Filed with' }) as HTMLSelectElement;
    expect(first.value).toBe('main');
    expect(second.value).toBe('stay');
    expect(Array.from(first.options).map((option) => option.textContent)).toEqual(['Main petition', 'Stay application',
      'Miscellaneous application', 'Condonation of delay', 'Early hearing application', 'Amendment application',
      'Substitution application', 'Interim relief application', 'Application for temporary injunction']);
  });

  it('stores the application chosen for an annexure, and removes the field when Main petition is chosen', async () => {
    const { last } = setup();
    await userEvent.selectOptions(within(items()[0]!).getByRole('combobox', { name: 'Filed with' }), 'stay');
    expect(last()[0]!.application).toBe('stay');
    expect(last()[1]!.application).toBe('stay');

    await userEvent.selectOptions(within(items()[1]!).getByRole('combobox', { name: 'Filed with' }), 'main');
    expect(Object.prototype.hasOwnProperty.call(last()[1]!, 'application')).toBe(false);
  });

  it('shows the draft default for an unknown stored application and stores a new choice', async () => {
    const unknown = { ...a1, application: 'future_type' };
    const { last } = setup([unknown], 'petition');
    const box = within(items()[0]!).getByRole('combobox', { name: 'Filed with' }) as HTMLSelectElement;
    expect(box.value).toBe('main');
    await userEvent.selectOptions(box, 'stay');
    expect(last()[0]!.application).toBe('stay');
  });

  it('offers an application draft itself and defaults its papers to that application', async () => {
    const { last } = setup([a1], 'misc_application');
    const box = within(items()[0]!).getByRole('combobox', { name: 'Filed with' }) as HTMLSelectElement;
    expect(Array.from(box.options).map((option) => option.textContent))
      .toEqual(['Main petition', 'Miscellaneous application']);
    expect(box.value).toBe('misc_application');
    await userEvent.selectOptions(box, 'main');
    expect(last()[0]!.application).toBe('main');
  });

  it('opens an old annexure without the field as the main petition and leaves it unchanged', () => {
    const { onChange } = setup([a1], 'petition');
    const box = within(items()[0]!).getByRole('combobox', { name: 'Filed with' }) as HTMLSelectElement;
    expect(box.value).toBe('main');
    expect(Object.prototype.hasOwnProperty.call(a1, 'application')).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('keeps an explicit stay choice on reload and defaults an unset petition annexure to the main petition', () => {
    // Decision: the list and the PDF panel share one default, so an annexure without a field is in the main petition.
    const chosen = [a1, a2];
    setup(chosen, 'petition');
    const unsetBox = within(items()[0]!).getByRole('combobox', { name: 'Filed with' }) as HTMLSelectElement;
    const stayBox = within(items()[1]!).getByRole('combobox', { name: 'Filed with' }) as HTMLSelectElement;
    expect(unsetBox.value).toBe('main');
    expect(stayBox.value).toBe('stay');
  });

  it('speaks the select and its options in Hindi', () => {
    renderHindi(<AnnexureList annexures={[a1, a2]} onChange={vi.fn()} template={template} docType="petition" />);
    const box = within(items()[0]!).getByRole('combobox', { name: 'किसके साथ दायर' }) as HTMLSelectElement;
    expect(Array.from(box.options).map((option) => option.textContent)).toEqual(['मुख्य याचिका', 'स्थगन आवेदन',
      'विविध आवेदन', 'विलंब की क्षमा', 'शीघ्र सुनवाई आवेदन', 'संशोधन आवेदन', 'प्रतिस्थापन आवेदन',
      'अंतरिम राहत आवेदन', 'अस्थायी निषेधाज्ञा आवेदन']);
    expect(englishLeft(document.body, ['Exhibit Q-1', 'Exhibit Q-2', 'Notice to Zorvan Quillfeather',
      'Reply of Mirel Tandakar', '2025'])).toEqual([]);
  });
});
