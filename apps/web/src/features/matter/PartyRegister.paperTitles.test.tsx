import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { Party } from '@arzi/core/matter';
import { UiLangProvider } from '../../i18n/language';
import { PartyRegister } from './PartyRegister';

const realMatchMedia = window.matchMedia;
beforeEach(() => {
  window.matchMedia = ((media: string) => ({ matches: false, media, addEventListener: () => {},
    removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} })) as unknown as typeof window.matchMedia;
});
afterEach(() => { cleanup(); window.matchMedia = realMatchMedia; });

const Register = ({ paper }: { paper: string }) => {
  const [parties, setParties] = useState<Party[]>([]);
  return <PartyRegister parties={parties} onChange={setParties} paper={paper} />;
};

const rolesFor = (paper: string): string[] => {
  render(<Register paper={paper} />);
  fireEvent.click(screen.getByRole('button', { name: 'Add party' }));
  const select = screen.getByLabelText('Choose the role');
  return within(select).getAllByRole('option').map((option) => option.textContent ?? '');
};

const rolesForHindi = (paper: string): string[] => {
  render(<UiLangProvider value="hi"><Register paper={paper} /></UiLangProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'पक्षकार जोड़ें' }));
  const select = screen.getByLabelText('भूमिका चुनें');
  return within(select).getAllByRole('option').map((option) => option.textContent ?? '');
};

const APPLICANT_APPS = ['misc_application', 'condonation_application', 'early_hearing_application',
  'amendment_application', 'substitution_application'] as const;
const olderParty: Party[] = [{ id: 'p1', role: 'proforma_respondent', order: 1, name: 'Zorvan Quillfeather',
  aliases: [], description: '' }];

describe('the words of the paper', () => {
  it.each([
    ['notice_ni_138', 'Sender', 'Addressee'], ['notice_tpa_106', 'Sender', 'Addressee'],
    ['first_appeal', 'Appellant', 'Respondent'], ['second_appeal', 'Appellant', 'Respondent'],
    ['counter_affidavit', 'Petitioner', 'Respondent'],
    ['interim_relief_application', 'Petitioner', 'Respondent'],
    ['petition', 'Petitioner', 'Respondent'],
  ])('%s titles the two sides %s and %s', (paper, first, second) => {
    expect(rolesFor(paper).slice(1, 3)).toEqual([first, second]);
  });

  it.each(APPLICANT_APPS)('%s titles the two sides Applicant and Opposite party', (paper) => {
    expect(rolesFor(paper).slice(1, 3)).toEqual(['Applicant', 'Opposite party']);
  });

  it.each(APPLICANT_APPS)('%s titles the two sides आवेदक and प्रत्यर्थी in Hindi', (paper) => {
    expect(rolesForHindi(paper).slice(1, 3)).toEqual(['आवेदक', 'प्रत्यर्थी']);
  });

  it('numbers a row by the same title', () => {
    render(<Register paper="notice_ni_138" />);
    fireEvent.click(screen.getByRole('button', { name: 'Add party' }));
    fireEvent.change(screen.getByLabelText('Choose the role'), { target: { value: 'petitioner' } });
    expect(screen.getByText('Sender 1')).toBeTruthy();
  });

  it('keeps the stored role word of an older party until the advocate picks a side', () => {
    const Existing = ({ paper }: { paper: string }) => {
      const [parties, setParties] = useState<Party[]>(olderParty);
      return <><PartyRegister parties={parties} onChange={setParties} paper={paper} />
        <span data-testid="stored-role">{parties[0]?.role}</span></>;
    };
    for (const paper of APPLICANT_APPS) {
      cleanup();
      render(<Existing paper={paper} />);
      expect(screen.getByText('Proforma respondent 1')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
      const select = screen.getByLabelText('Choose the role') as HTMLSelectElement;
      expect(select.value).toBe('');
      expect(select.options[select.selectedIndex]?.textContent).toBe('Choose a role');
      expect(screen.getByTestId('stored-role').textContent).toBe('proforma_respondent');
      fireEvent.change(select, { target: { value: 'petitioner' } });
      expect(screen.getByTestId('stored-role').textContent).toBe('petitioner');
      expect(screen.getByText('Applicant 1')).toBeTruthy();
    }
  });

  it('shows the stored role word of an older party in Hindi', () => {
    const Existing = ({ paper }: { paper: string }) => {
      const [parties, setParties] = useState<Party[]>(olderParty);
      return <UiLangProvider value="hi"><PartyRegister parties={parties} onChange={setParties} paper={paper} /></UiLangProvider>;
    };
    render(<Existing paper="misc_application" />);
    expect(screen.getByText('प्रपत्र प्रतिवादी 1')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'संपादित करें' }));
    const select = screen.getByLabelText('भूमिका चुनें') as HTMLSelectElement;
    expect(select.value).toBe('');
    expect(select.options[select.selectedIndex]?.textContent).toBe('भूमिका चुनें');
  });
});
