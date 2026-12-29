// The capacity a signatory acts in is offered on the party who signs the affidavit, whatever that party's role is.
// Invented words only.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { translate } from '@arzi/core/i18n';
import type { Party } from '@arzi/core/matter';
import { renderHindi } from '../../i18n/testing';
import { PartySheet } from './PartySheet';

const ram: Party = { id: 'p1', role: 'petitioner', order: 1, name: 'Ram Prakash', aliases: [], description: '',
  age: '40', parentage: 'son of Invented Father', address: 'Invented Lane' };

const openDetails = async (lang: 'en' | 'hi' = 'en') => {
  await userEvent.click(screen.getByRole('button', { name: translate(lang, 'stagesix_parties.address_details') }));
};

describe('the signing capacity controls on the party sheet', () => {
  it('offers Signs as on a petitioner who signs the affidavit on an ordinary petition', async () => {
    const onPatch = vi.fn();
    render(<PartySheet open party={ram} paper="petition" onPatch={onPatch} onClose={() => {}} />);
    await openDetails();
    const signsAs = screen.getByLabelText(translate('en', 'parties.register.signing_as'));
    expect(signsAs).toBeInTheDocument();
    await userEvent.selectOptions(signsAs, 'guardian');
    expect(onPatch).toHaveBeenCalledWith({ signingAs: 'guardian' });
  });

  it('offers Signs for on that petitioner once the capacity is guardian and records the minor name', async () => {
    const onPatch = vi.fn();
    render(<PartySheet open party={{ ...ram, signingAs: 'guardian' }} paper="petition"
      onPatch={onPatch} onClose={() => {}} />);
    await openDetails();
    const signsFor = screen.getByLabelText(translate('en', 'parties.register.signing_for'));
    fireEvent.change(signsFor, { target: { value: 'Zorvan Minor' } });
    expect(onPatch).toHaveBeenLastCalledWith({ signingFor: 'Zorvan Minor' });
  });

  it('names a person of unsound mind in the Hindi hint with the legal word', async () => {
    renderHindi(<PartySheet open party={{ ...ram, role: 'deponent' }} onPatch={() => {}} onClose={() => {}} />);
    await openDetails('hi');
    expect(document.body.textContent).toContain('विकृतचित्त व्यक्ति');
    expect(document.body.textContent).not.toContain('विकलांग');
  });
});
