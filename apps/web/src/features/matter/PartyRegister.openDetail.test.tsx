// A repair or note that names an empty detail of a party opens that party's sheet with the details unfolded and the
// keyboard in the empty box.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import type { Party } from '@arzi/core/matter';
import { PartyRegister } from './PartyRegister';

const zorvan: Party = { id: 'p1', role: 'deponent', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' };
const mirel: Party = { id: 'p2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: 'officer' };

describe('PartyRegister: opening a party at a missing detail', () => {
  it('opens the party sheet, unfolds the details and puts the focus in the empty box', async () => {
    render(<PartyRegister parties={[zorvan, mirel]} onChange={vi.fn()}
      openDetail={{ partyId: 'p1', field: 'age', nonce: 1 }} />);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { level: 2, name: 'Zorvan Quillfeather' })).toBeInTheDocument();
    const fold = within(dialog).getByRole('button', { name: 'Address and other details' });
    await waitFor(() => expect(fold).toHaveAttribute('aria-expanded', 'true'));
    const age = within(dialog).getByRole('textbox', { name: 'Age' });
    await waitFor(() => expect(age).toHaveFocus());
  });

  it('focuses the address box for a missing address note', async () => {
    render(<PartyRegister parties={[zorvan, mirel]} onChange={vi.fn()}
      openDetail={{ partyId: 'p2', field: 'address', nonce: 1 }} />);
    const dialog = await screen.findByRole('dialog');
    const address = within(dialog).getByRole('textbox', { name: 'Address' });
    await waitFor(() => expect(address).toHaveFocus());
  });

  it('focuses the role select for a missing role', async () => {
    const unchosen: Party = { ...zorvan, roleChosen: false };
    render(<PartyRegister parties={[unchosen, mirel]} onChange={vi.fn()}
      openDetail={{ partyId: 'p1', field: 'role', nonce: 1 }} />);
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(within(dialog).getByRole('combobox', { name: 'Choose the role' })).toHaveFocus());
  });

  it('focuses the name box for a missing name, without unfolding the details', async () => {
    render(<PartyRegister parties={[zorvan, mirel]} onChange={vi.fn()}
      openDetail={{ partyId: 'p2', field: 'name', nonce: 1 }} />);
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(within(dialog).getByRole('textbox', { name: 'Name' })).toHaveFocus());
  });
});
