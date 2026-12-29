// The capacity a signatory acts in is offered only on a deponent, the only party whose role the built paper reads
// the capacity from. On every other role the control is not shown and a stored value is left untouched. Invented
// words only.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { translate } from '@arzi/core/i18n';
import type { Party } from '@arzi/core/matter';
import { renderHindi } from '../../i18n/testing';
import { PartySheet } from './PartySheet';

const ram: Party = { id: 'p1', role: 'petitioner', order: 1, name: 'Ram Prakash', aliases: [], description: '',
  age: '40', parentage: 'son of Invented Father', address: 'Invented Lane' };
const deponent: Party = { ...ram, role: 'deponent' };

const openDetails = async (lang: 'en' | 'hi' = 'en') => {
  await userEvent.click(screen.getByRole('button', { name: translate(lang, 'stagesix_parties.address_details') }));
};

describe('the signing capacity controls on the party sheet', () => {
  it('offers Signs as on a deponent and records the capacity', async () => {
    const onPatch = vi.fn();
    render(<PartySheet open party={deponent} paper="misc_application" onPatch={onPatch} onClose={() => {}} />);
    await openDetails();
    const signsAs = screen.getByLabelText(translate('en', 'parties.register.signing_as'));
    expect(signsAs).toBeInTheDocument();
    await userEvent.selectOptions(signsAs, 'guardian');
    expect(onPatch).toHaveBeenCalledWith({ signingAs: 'guardian' });
  });

  it('offers Signs for on that deponent once the capacity is guardian and records the minor name', async () => {
    const onPatch = vi.fn();
    render(<PartySheet open party={{ ...deponent, signingAs: 'guardian' }} paper="misc_application"
      onPatch={onPatch} onClose={() => {}} />);
    await openDetails();
    const signsFor = screen.getByLabelText(translate('en', 'parties.register.signing_for'));
    fireEvent.change(signsFor, { target: { value: 'Zorvan Minor' } });
    expect(onPatch).toHaveBeenLastCalledWith({ signingFor: 'Zorvan Minor' });
  });

  it('offers Signs for on a next friend deponent and records the name', async () => {
    const onPatch = vi.fn();
    render(<PartySheet open party={{ ...deponent, signingAs: 'next_friend' }} paper="misc_application"
      onPatch={onPatch} onClose={() => {}} />);
    await openDetails();
    const signsFor = screen.getByLabelText(translate('en', 'parties.register.signing_for'));
    fireEvent.change(signsFor, { target: { value: 'Zorvan' } });
    expect(onPatch).toHaveBeenLastCalledWith({ signingFor: 'Zorvan' });
  });

  it('does not offer Signs as or Signs for on a petitioner and leaves a stored value untouched', async () => {
    const onPatch = vi.fn();
    render(<PartySheet open party={{ ...ram, signingAs: 'guardian', signingFor: 'Zorvan Minor' }} paper="petition"
      onPatch={onPatch} onClose={() => {}} />);
    await openDetails();
    expect(screen.queryByLabelText(translate('en', 'parties.register.signing_as'))).not.toBeInTheDocument();
    expect(screen.queryByLabelText(translate('en', 'parties.register.signing_for'))).not.toBeInTheDocument();
    expect(onPatch).not.toHaveBeenCalled();
  });

  it.each(['first_appeal', 'notice_ni_138'])(
    '%s: a deponent does not offer Signs as or Signs for and keeps the stored capacity',
    async (paper) => {
      const onPatch = vi.fn();
      const stored: Party = { ...deponent, id: 'p2', order: 2, signingAs: 'guardian', signingFor: 'Zorvan Minor' };
      render(<PartySheet open party={stored} paper={paper} onPatch={onPatch} onClose={() => {}} />);
      await openDetails();
      expect(screen.queryByLabelText(translate('en', 'parties.register.signing_as'))).not.toBeInTheDocument();
      expect(screen.queryByLabelText(translate('en', 'parties.register.signing_for'))).not.toBeInTheDocument();
      expect(onPatch).not.toHaveBeenCalled();
    });

  it.each(['misc_application', 'petition', 'counter_affidavit'])(
    '%s: a deponent is offered Signs as and Signs for and shows the stored capacity',
    async (paper) => {
      const stored: Party = { ...deponent, id: 'p2', order: 2, signingAs: 'guardian', signingFor: 'Zorvan Minor' };
      render(<PartySheet open party={stored} paper={paper} onPatch={() => {}} onClose={() => {}} />);
      await openDetails();
      expect(screen.getByLabelText(translate('en', 'parties.register.signing_as'))).toHaveValue('guardian');
      expect(screen.getByLabelText(translate('en', 'parties.register.signing_for'))).toHaveValue('Zorvan Minor');
    });

  it('evidence_affidavit: a guardian deponent is offered Signs as and Signs for with the stored capacity', async () => {
    const stored: Party = { id: 'p2', role: 'deponent', order: 2, name: 'Ram Prakash', aliases: [], description: '',
      age: '40', parentage: 'son of Invented Father', address: 'Invented Lane',
      signingAs: 'guardian', signingFor: 'Zorvan Minor' };
    render(<PartySheet open party={stored} paper="evidence_affidavit" onPatch={() => {}} onClose={() => {}} />);
    await openDetails();
    expect(screen.getByLabelText(translate('en', 'parties.register.signing_as'))).toHaveValue('guardian');
    expect(screen.getByLabelText(translate('en', 'parties.register.signing_for'))).toHaveValue('Zorvan Minor');
  });

  it('names a person of unsound mind in the Hindi hint with the legal word', async () => {
    renderHindi(<PartySheet open party={deponent} paper="misc_application" onPatch={() => {}} onClose={() => {}} />);
    await openDetails('hi');
    expect(document.body.textContent).toContain('विकृतचित्त व्यक्ति');
    expect(document.body.textContent).not.toContain('विकलांग');
  });
});
