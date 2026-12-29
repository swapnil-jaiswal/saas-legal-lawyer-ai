// F1: the tick list and the roles. Words are read by key, so this test does not wait for the catalogue. Invented names.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { CarryOffer } from '@arzi/core/newPaperTypes';
import type { CarryChoice, CarryListProps } from '../../contractNewPaper';
import { CarryList } from './CarryList';
import { carryChoiceReady, firstCarryChoice } from './carryChoice';

afterEach(cleanup);
const offer = (key: CarryOffer['key'], over: Partial<CarryOffer> = {}): CarryOffer =>
  ({ key, available: true, ticked: true, locked: false, count: 1, ...over });
const OFFERS: CarryOffer[] = [offer('parties', { count: 2 }), offer('court'), offer('case_number', { available: false, ticked: false, count: 0 }),
  offer('advocate'), offer('facts', { ticked: false }), offer('chronology', { ticked: false }), offer('impugned_order', { ticked: false }),
  offer('bare_facts', { ticked: false }), offer('hidden_words', { locked: true })];
const START: CarryChoice = { picks: { parties: true, court: true, case_number: false, advocate: true, facts: false, chronology: false,
  impugned_order: false, bare_facts: false }, roles: {}, rolesConfirmed: false };
const PARTIES: CarryListProps['parties'] = [{ id: 'a', name: 'Zorvan Quillfeather', role: 'petitioner' },
  { id: 'b', name: 'Mirel Tandakar', role: 'respondent', roleChosen: false }, { id: 'c', name: 'Kestrin Vayalor', role: 'deponent' }];
const setup = (over: Partial<CarryListProps> = {}) => {
  const onChange = vi.fn<CarryListProps['onChange']>();
  render(<CarryList t={(key) => key} offers={OFFERS} parties={PARTIES} roleOptions={['petitioner', 'respondent', 'other_person']}
    value={START} onChange={onChange} showRolesRequired={false} {...over} />);
  return onChange;
};
const tick = (key: string) => screen.getByRole('checkbox', { name: new RegExp(`new_paper\\.${key}(?![a-z_])`) }) as HTMLInputElement;
const role = (name: string) => screen.getByLabelText(name) as HTMLSelectElement;

describe('carryChoice', () => {
  it('starts with the ticks of the offers and nothing confirmed', () => {
    expect(firstCarryChoice(OFFERS)).toEqual(START);
  });

  it('is ready once the roles are confirmed and every party has a role, or when no party comes along', () => {
    expect(carryChoiceReady(START)).toBe(false);
    expect(carryChoiceReady({ ...START, rolesConfirmed: true })).toBe(true);
    expect(carryChoiceReady({ ...START, picks: { ...START.picks, parties: false } })).toBe(true);
    // Review M2: a ticked party left on "Role not chosen" blocks Create even after the confirmation tick.
    expect(carryChoiceReady({ ...START, roles: { a: 'petitioner', b: null }, rolesConfirmed: true })).toBe(false);
    expect(carryChoiceReady({ ...START, roles: { a: 'petitioner', b: 'respondent' }, rolesConfirmed: true })).toBe(true);
    // A ticked party absent from roles that was never given a role is still on "Role not chosen".
    const choice: CarryChoice = { ...START, roles: { a: 'petitioner' }, rolesConfirmed: true };
    const parties: CarryListProps['parties'] = [
      { id: 'a', name: 'Zorvan Quillfeather', role: 'petitioner' },
      { id: 'b', name: 'Mirel Tandakar', role: 'respondent', roleChosen: false },
    ];
    expect(carryChoiceReady(choice, parties)).toBe(false);
  });
});

describe('CarryList', () => {
  it('shows each row with its tick, an empty row disabled and the hidden words locked', () => {
    setup();
    expect(tick('carry\\.parties')).toMatchObject({ checked: true, disabled: false });
    expect(tick('carry\\.case_number')).toMatchObject({ checked: false, disabled: true });
    for (const key of ['facts', 'chronology', 'impugned_order', 'bare_facts']) {
      expect(tick(`carry\\.${key}`), key).toMatchObject({ checked: false, disabled: false });
    }
    expect(tick('carry\\.hidden_words')).toMatchObject({ checked: true, disabled: true });
    expect(screen.getByText('new_paper.hidden_always')).toBeTruthy();
    expect(screen.getByText('new_paper.roles_heading')).toBeTruthy();
    expect(screen.getByText('new_paper.roles_intro')).toBeTruthy();
  });

  it('places the role selects under the Parties row and the confirmation directly under them, unticked', () => {
    setup();
    const parties = tick('carry\\.parties');
    const select = role('Zorvan Quillfeather');
    const confirm = tick('roles_confirm');
    const court = tick('carry\\.court');
    expect(confirm.checked).toBe(false);
    expect(parties.compareDocumentPosition(select) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(select.compareDocumentPosition(confirm) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(confirm.compareDocumentPosition(court) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('changes one tick and nothing else', () => {
    const onChange = setup();
    fireEvent.click(tick('carry\\.facts'));
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ ...START, picks: { ...START.picks, facts: true } });
  });

  it('shows the stored role of each party, and none for a role that was never chosen', () => {
    setup();
    expect(role('Zorvan Quillfeather').value).toBe('petitioner');
    expect(role('Mirel Tandakar').value).toBe('');
    expect(role('Kestrin Vayalor').value).toBe('deponent');
  });

  it('hands back a changed role and takes the confirmation back', () => {
    const onChange = setup({ value: { ...START, rolesConfirmed: true } });
    fireEvent.change(role('Zorvan Quillfeather'), { target: { value: 'respondent' } });
    expect(onChange).toHaveBeenLastCalledWith({ ...START, roles: { a: 'respondent' }, rolesConfirmed: false });
    fireEvent.change(role('Zorvan Quillfeather'), { target: { value: '' } });
    expect(onChange).toHaveBeenLastCalledWith({ ...START, roles: { a: null }, rolesConfirmed: false });
  });

  it('asks for the confirmation, and says so when it is missing', () => {
    const onChange = setup({ showRolesRequired: true });
    expect(screen.getByRole('alert').textContent).toContain('new_paper.roles_required');
    fireEvent.click(tick('roles_confirm'));
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ ...START, rolesConfirmed: true });
  });

  it('asks for no role when the parties stay behind', () => {
    setup({ value: { ...START, picks: { ...START.picks, parties: false } }, showRolesRequired: true });
    expect(screen.queryByLabelText('Zorvan Quillfeather')).toBeNull();
    expect(screen.queryByRole('checkbox', { name: /roles_confirm/ })).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
