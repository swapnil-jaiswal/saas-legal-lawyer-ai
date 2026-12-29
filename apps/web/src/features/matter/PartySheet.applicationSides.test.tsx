// The five general applications: the party sheet's role choice offers exactly Applicant and Opposite party in
// English and Hindi, never Petitioner or Respondent, and says which party is the applicant.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { Party } from '@arzi/core/matter';
import { UiLangProvider } from '../../i18n/language';
import { PartySheet } from './PartySheet';

const FIVE = ['misc_application', 'condonation_application', 'early_hearing_application',
  'amendment_application', 'substitution_application'] as const;
const HINT = 'The applicant is the one who files this application, whichever side they are on in the main case.';
const HINT_HI = 'आवेदक वही है जो यह आवेदन दाख़िल करता है, मुख्य मामले में वह चाहे किसी भी पक्ष पर हो।';
const zorvan: Party = { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [],
  description: '' };

const sheet = (paper: string, lang: 'en' | 'hi') => {
  const ui = <PartySheet open paper={paper} party={zorvan} onPatch={() => {}} onClose={() => {}} />;
  return lang === 'hi' ? render(<UiLangProvider value="hi">{ui}</UiLangProvider>) : render(ui);
};

afterEach(cleanup);

describe('the party sheet role choice of the five general applications', () => {
  it.each(FIVE)('%s offers exactly Applicant and Opposite party in English', (paper) => {
    sheet(paper, 'en');
    const options = within(screen.getByLabelText('Choose the role')).getAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual(['Applicant', 'Opposite party']);
    expect(options.map((option) => (option as HTMLOptionElement).value)).toEqual(['petitioner', 'respondent']);
    expect(screen.getByText(HINT)).toBeInTheDocument();
  });

  it.each(FIVE)('%s offers exactly आवेदक and प्रत्यर्थी in Hindi', (paper) => {
    sheet(paper, 'hi');
    const options = within(screen.getByLabelText('भूमिका चुनें')).getAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual(['आवेदक', 'प्रत्यर्थी']);
    expect(options.map((option) => (option as HTMLOptionElement).value)).toEqual(['petitioner', 'respondent']);
    expect(screen.getByText(HINT_HI)).toBeInTheDocument();
  });

  it('shows neither the applicant hint nor the application side wording on a writ petition', () => {
    sheet('petition', 'en');
    const options = within(screen.getByLabelText('Choose the role')).getAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual(['Petitioner', 'Respondent', 'Proforma respondent',
      'Deponent', 'Other person']);
    expect(screen.queryByText(HINT)).not.toBeInTheDocument();
  });
});
