// On a laptop the sheet leaves the register free, so another party can be opened while a new one is still blank. The
// blank row goes then too, as it does when its own sheet is closed.
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Party } from '@arzi/core/matter';
import { PartyRegister } from './PartyRegister';

const zorvan: Party = { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' };
const items = () => screen.getAllByRole('listitem');

const Harness = () => {
  const [parties, setParties] = useState<Party[]>([zorvan]);
  return <PartyRegister parties={parties} onChange={setParties} />;
};

describe('PartyRegister: another party opened while a new one is blank', () => {
  it('leaves no blank row behind', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Add party' }));
    await userEvent.click(within(items()[0]!).getByRole('button', { name: 'Edit' }));
    expect(items()).toHaveLength(1);
    expect(screen.getByRole('dialog', { name: 'Zorvan Quillfeather' })).toBeInTheDocument();
  });

  it('keeps the new row once a name was typed in it', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Add party' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), 'Mirel Stonecrop');
    await userEvent.click(within(items()[0]!).getByRole('button', { name: 'Edit' }));
    expect(items()).toHaveLength(2);
    expect(screen.getByText('Mirel Stonecrop')).toBeInTheDocument();
  });
});
