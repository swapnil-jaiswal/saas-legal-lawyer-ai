// The counter affidavit's party sheet offers the petitioner and respondent sides, not a separate deponent role.
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { translate } from '@arzi/core/i18n';
import type { Party } from '@arzi/core/matter';
import { UiLangProvider } from '../../i18n/language';
import { PartySheet } from './PartySheet';

const zorvan: Party = { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [],
  description: '' };
afterEach(cleanup);

const sheet = (party: Party, lang: 'en' | 'hi') => {
  const ui = <PartySheet newNames open paper="counter_affidavit" party={party} onPatch={() => {}} onClose={() => {}} />;
  return lang === 'hi' ? render(<UiLangProvider value="hi">{ui}</UiLangProvider>) : render(ui);
};

describe('the counter affidavit party sheet role choice', () => {
  it('offers Petitioner and Respondent in English, without a separate Deponent role', () => {
    sheet(zorvan, 'en');
    const options = within(screen.getByLabelText('Choose the role')).getAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual(['Petitioner', 'Respondent']);
    expect(options.map((option) => (option as HTMLOptionElement).value)).toEqual(['petitioner', 'respondent']);
  });

  it('offers याचिकाकर्ता and प्रतिवादी in Hindi, without a separate शपथकर्ता role', () => {
    sheet(zorvan, 'hi');
    const options = within(screen.getByLabelText('भूमिका चुनें')).getAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual(['याचिकाकर्ता', 'प्रतिवादी']);
    expect(options.map((option) => (option as HTMLOptionElement).value)).toEqual(['petitioner', 'respondent']);
  });

  it('opens the address and particulars fold for the respondent of a counter affidavit', () => {
    const respondent: Party = { ...zorvan, role: 'respondent', name: 'Mirel Tandakar' };
    render(<PartySheet open paper="counter_affidavit" party={respondent} onPatch={() => {}} onClose={() => {}} />);
    const button = screen.getByRole('button', { name: translate('en', 'stagesix_parties.address_details') });
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('textbox', { name: translate('en', 'parties.register.age') })).toBeVisible();
  });

  it('opens the address and particulars fold when a new party is chosen as Respondent', async () => {
    const user = userEvent.setup();
    const Host = () => {
      const [party, setParty] = useState<Party>({ id: 'p1', role: 'other_person', roleChosen: false,
        order: 2, name: 'Mirel Tandakar', aliases: [], description: '' });
      return <PartySheet newNames open paper="counter_affidavit" party={party}
        onPatch={(patch) => setParty((current) => ({ ...current, ...patch }))} onClose={() => {}} />;
    };
    render(<Host />);
    await user.selectOptions(screen.getByLabelText('Choose the role'), 'respondent');
    const button = screen.getByRole('button', { name: translate('en', 'stagesix_parties.address_details') });
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('textbox', { name: translate('en', 'parties.register.age') })).toBeVisible();
  });

  it('asks for a role on an old draft that stored Deponent', () => {
    const stored: Party = { ...zorvan, role: 'deponent' };
    const onPatch = vi.fn();
    render(<PartySheet newNames open paper="counter_affidavit" party={stored} onPatch={onPatch} onClose={() => {}} />);
    const select = screen.getByLabelText('Choose the role') as HTMLSelectElement;
    expect(select.value).toBe('');
    expect(onPatch).not.toHaveBeenCalled();
  });
});
