// A nameless row can be read, shown blank and removed; a party whose name is cleared after it was stored keeps its
// row and can be removed, while a new party closed without a name leaves no row.
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Party } from '@arzi/core/matter';
import { PartyRegister } from './PartyRegister';

const zorvan: Party = { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' };
const storedBlank: Party = { id: 'n0', role: 'other_person', order: 2, name: '', aliases: [], description: '', roleChosen: false };
const items = () => screen.getAllByRole('listitem');

const Harness = ({ initial }: { initial: Party[] }) => {
  const [parties, setParties] = useState<Party[]>(initial);
  return <PartyRegister parties={parties} onChange={setParties} />;
};

describe('PartyRegister: a party with no name', () => {
  it('shows a stored nameless row blank and removes it from the register', async () => {
    render(<Harness initial={[zorvan, storedBlank]} />);
    expect(items()).toHaveLength(2);
    expect(within(items()[1]!).getByText('Role not chosen')).toBeInTheDocument();
    await userEvent.click(within(items()[1]!).getByRole('button', { name: 'Edit' }));
    const sheet = screen.getByRole('dialog');
    await userEvent.click(within(sheet).getByRole('button', { name: 'Remove' }));
    await userEvent.click(within(sheet).getByRole('button', { name: 'Remove' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(items()).toHaveLength(1);
    expect(screen.getByText('Zorvan Quillfeather')).toBeInTheDocument();
  });

  it('keeps a stored party whose name is cleared, and removes it from its sheet', async () => {
    render(<Harness initial={[zorvan]} />);
    await userEvent.click(within(items()[0]!).getByRole('button', { name: 'Edit' }));
    let sheet = screen.getByRole('dialog');
    const name = within(sheet).getByRole('textbox', { name: 'Name' });
    await userEvent.clear(name);
    await userEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    // Clearing the name keeps the row: it is still in the register and blank.
    expect(items()).toHaveLength(1);
    await userEvent.click(within(items()[0]!).getByRole('button', { name: 'Edit' }));
    sheet = screen.getByRole('dialog');
    expect(within(sheet).getByRole('textbox', { name: 'Name' })).toHaveValue('');
    await userEvent.click(within(sheet).getByRole('button', { name: 'Remove' }));
    await userEvent.click(within(sheet).getByRole('button', { name: 'Remove' }));
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  });

  it('leaves no row when a new party is closed without a name typed', async () => {
    render(<Harness initial={[zorvan]} />);
    await userEvent.click(screen.getByRole('button', { name: 'Add party' }));
    const sheet = screen.getByRole('dialog', { name: 'New party' });
    await userEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(items()).toHaveLength(1);
  });

  it('keeps a new party closed without a name when another field was typed', async () => {
    render(<Harness initial={[zorvan]} />);
    await userEvent.click(screen.getByRole('button', { name: 'Add party' }));
    const sheet = screen.getByRole('dialog', { name: 'New party' });
    await userEvent.click(within(sheet).getByRole('button', { name: 'Address and other details' }));
    await userEvent.type(within(sheet).getByRole('textbox', { name: 'Address' }), 'House 4, Mirel Lane');
    await userEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(items()).toHaveLength(2);
    await userEvent.click(within(items()[1]!).getByRole('button', { name: 'Edit' }));
    const reopened = screen.getByRole('dialog');
    await userEvent.click(within(reopened).getByRole('button', { name: 'Address and other details' }));
    expect(within(reopened).getByRole('textbox', { name: 'Address' })).toHaveValue('House 4, Mirel Lane');
  });
});
