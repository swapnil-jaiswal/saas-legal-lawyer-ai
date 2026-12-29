// The five general applications: the party sheet's role choice offers the two sides, Applicant and Opposite party,
// and the deponent beside them, in English and Hindi, never Petitioner or Respondent, and says which party is the
// applicant. An old draft holding role deponent keeps it and shows it chosen.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { Party, PartyRole } from '@arzi/core/matter';
import { UiLangProvider } from '../../i18n/language';
import { PartySheet } from './PartySheet';

const FIVE = ['misc_application', 'condonation_application', 'early_hearing_application',
  'amendment_application', 'substitution_application'] as const;
const NOT_OFFERED_ROLES: readonly PartyRole[] = ['proforma_respondent', 'other_person'];
const HINT = 'The applicant is the one who files this application, whichever side they are on in the main case.';
const HINT_HI = 'आवेदक वही है जो यह आवेदन दाख़िल करता है, मुख्य मामले में वह चाहे किसी भी पक्ष पर हो।';
const zorvan: Party = { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [],
  description: '' };

const sheet = (paper: string, lang: 'en' | 'hi') => {
  const ui = <PartySheet newNames open paper={paper} party={zorvan} onPatch={() => {}} onClose={() => {}} />;
  return lang === 'hi' ? render(<UiLangProvider value="hi">{ui}</UiLangProvider>) : render(ui);
};

afterEach(cleanup);

describe('the party sheet role choice of the five general applications', () => {
  it('shows the deponent particulars on the first screen of an injunction plaintiff, not behind the fold', () => {
    render(<PartySheet open paper="injunction_application" party={zorvan} onPatch={() => {}} onClose={() => {}} />);
    expect(screen.getByRole('textbox', { name: 'Age' })).toBeVisible();
    expect(screen.getByRole('textbox', { name: /Parentage/ })).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Address' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Address and other details' })).toBeInTheDocument();
  });

  it('shows the deponent particulars on the first screen in Hindi', () => {
    render(<UiLangProvider value="hi"><PartySheet open paper="injunction_application" party={zorvan}
      onPatch={() => {}} onClose={() => {}} /></UiLangProvider>);
    expect(screen.getByRole('textbox', { name: 'आयु' })).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'पता' })).toBeVisible();
  });

  it.each(FIVE)('%s offers Applicant, Opposite party and Deponent in English', (paper) => {
    sheet(paper, 'en');
    const options = within(screen.getByLabelText('Choose the role')).getAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual(['Applicant', 'Opposite party', 'Deponent']);
    expect(options.map((option) => (option as HTMLOptionElement).value))
      .toEqual(['petitioner', 'respondent', 'deponent']);
    expect(screen.getByText(HINT)).toBeInTheDocument();
  });

  it.each(FIVE)('%s offers आवेदक, प्रत्यर्थी and शपथकर्ता in Hindi', (paper) => {
    sheet(paper, 'hi');
    const options = within(screen.getByLabelText('भूमिका चुनें')).getAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual(['आवेदक', 'प्रत्यर्थी', 'शपथकर्ता']);
    expect(options.map((option) => (option as HTMLOptionElement).value))
      .toEqual(['petitioner', 'respondent', 'deponent']);
    expect(screen.getByText(HINT_HI)).toBeInTheDocument();
  });

  it.each(FIVE)('%s with stored role deponent keeps it and shows Deponent chosen', (paper) => {
    const stored: Party = { id: 'p1', role: 'deponent', order: 1, name: 'Zorvan Quillfeather', aliases: [],
      description: '' };
    const onPatch = vi.fn();
    render(<PartySheet newNames open paper={paper} party={stored} onPatch={onPatch} onClose={() => {}} />);
    const select = screen.getByLabelText('Choose the role') as HTMLSelectElement;
    expect(within(select).getAllByRole('option').map((option) => option.textContent))
      .toEqual(['Applicant', 'Opposite party', 'Deponent']);
    expect(select.value).toBe('deponent');
    expect(select.selectedIndex).toBe(2);
    expect(select.options[select.selectedIndex]?.textContent).toBe('Deponent');
    expect(onPatch).not.toHaveBeenCalled();
  });

  it.each(FIVE)('%s with stored role deponent shows शपथकर्ता chosen in Hindi', (paper) => {
    const stored: Party = { id: 'p1', role: 'deponent', order: 1, name: 'Zorvan Quillfeather', aliases: [],
      description: '' };
    const onPatch = vi.fn();
    render(<UiLangProvider value="hi"><PartySheet newNames open paper={paper} party={stored} onPatch={onPatch} onClose={() => {}} /></UiLangProvider>);
    const select = screen.getByLabelText('भूमिका चुनें') as HTMLSelectElement;
    expect(within(select).getAllByRole('option').map((option) => option.textContent))
      .toEqual(['आवेदक', 'प्रत्यर्थी', 'शपथकर्ता']);
    expect(select.value).toBe('deponent');
    expect(select.selectedIndex).toBe(2);
    expect(select.options[select.selectedIndex]?.textContent).toBe('शपथकर्ता');
    expect(onPatch).not.toHaveBeenCalled();
  });

  it('shows neither the applicant hint nor the application side wording on a writ petition', () => {
    sheet('petition', 'en');
    const options = within(screen.getByLabelText('Choose the role')).getAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual(['Petitioner', 'Respondent', 'Proforma respondent',
      'Deponent', 'Other person']);
    expect(screen.queryByText(HINT)).not.toBeInTheDocument();
  });

  it.each(FIVE.flatMap((paper) => NOT_OFFERED_ROLES.map((role) => [paper, role] as const)))(
    '%s with stored role %s asks for a role instead of showing Applicant',
    (paper, role) => {
      const stored: Party = { id: 'p1', role, order: 1, name: 'Zorvan Quillfeather', aliases: [],
        description: '' };
      const onPatch = vi.fn();
      render(<PartySheet newNames open paper={paper} party={stored} onPatch={onPatch} onClose={() => {}} />);
      const select = screen.getByLabelText('Choose the role') as HTMLSelectElement;
      expect(within(select).getAllByRole('option').map((option) => option.textContent))
        .toEqual(['Choose a role', 'Applicant', 'Opposite party', 'Deponent']);
      expect(select.value).toBe('');
      expect(select.selectedIndex).toBe(0);
      expect(select.options[select.selectedIndex]?.textContent).toBe('Choose a role');
      expect(screen.queryByText('Applicant', { selector: 'option:checked' })).not.toBeInTheDocument();
      expect(onPatch).not.toHaveBeenCalled();
    });

  it.each(FIVE.flatMap((paper) => NOT_OFFERED_ROLES.map((role) => [paper, role] as const)))(
    '%s with stored role %s asks for a role in Hindi',
    (paper, role) => {
      const stored: Party = { id: 'p1', role, order: 1, name: 'Zorvan Quillfeather', aliases: [],
        description: '' };
      render(<UiLangProvider value="hi"><PartySheet newNames open paper={paper} party={stored} onPatch={() => {}} onClose={() => {}} /></UiLangProvider>);
      const select = screen.getByLabelText('भूमिका चुनें') as HTMLSelectElement;
      expect(within(select).getAllByRole('option').map((option) => option.textContent))
        .toEqual(['भूमिका चुनें', 'आवेदक', 'प्रत्यर्थी', 'शपथकर्ता']);
      expect(select.value).toBe('');
      expect(select.selectedIndex).toBe(0);
      expect(select.options[select.selectedIndex]?.textContent).toBe('भूमिका चुनें');
      expect(select.options[select.selectedIndex]?.textContent).not.toBe('आवेदक');
    });
});
