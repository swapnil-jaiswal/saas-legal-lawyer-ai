// Expects export PartyRegister: React component taking PartyRegisterProps (apps/web/src/contract.ts) from './PartyRegister'.
// Labels: one list item per party, shown by `order`; in it text boxes "Name", "Aliases" (one per line) and
// "Description", a select "Role" (options "Petitioner", "Respondent", "Proforma respondent", "Deponent",
// "Other person"), buttons "Move up", "Move down", "Remove"; below the list a button "Add party". Each item shows the
// mask label code gives the party ([[PARTY_n]], n = 1.. by order). No checkbox and no unmask or opt-out control exist.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentType } from 'react';
import type { PartyRegisterProps } from '../../contract';
import type { Party } from '@arzi/core/matter';

const modPath = './PartyRegister';
const { PartyRegister } = (await import(/* @vite-ignore */ modPath)) as { PartyRegister: ComponentType<PartyRegisterProps> };

const zorvan: Party = { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: ['Z. Quillfeather'], description: 'teacher' };
const mirel: Party = { id: 'p2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: 'officer' };

function setup(parties: Party[] = [zorvan, mirel]) {
  const onChange = vi.fn<(p: Party[]) => void>();
  const view = render(<PartyRegister parties={parties} onChange={onChange} />);
  return { onChange, view, last: () => onChange.mock.calls.at(-1)![0] };
}
const items = () => screen.getAllByRole('listitem');

describe('PartyRegister', () => {
  it('shows each party by order with its name', () => {
    setup([mirel, zorvan]);
    expect(within(items()[0]!).getByRole('textbox', { name: 'Name' })).toHaveValue('Zorvan Quillfeather');
    expect(within(items()[1]!).getByRole('textbox', { name: 'Name' })).toHaveValue('Mirel Tandakar');
  });

  it('offers no mask checkbox, unmask or opt-out', () => {
    setup();
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.queryByText(/unmask|do not mask|don't mask/i)).not.toBeInTheDocument();
  });

  it('shows the mask label code assigns, by order', () => {
    setup();
    expect(within(items()[0]!).getByText(/\[\[PARTY_1\]\]/)).toBeInTheDocument();
    expect(within(items()[1]!).getByText(/\[\[PARTY_2\]\]/)).toBeInTheDocument();
  });

  it('reports an edited name through onChange', () => {
    const { last } = setup();
    fireEvent.change(within(items()[1]!).getByRole('textbox', { name: 'Name' }), { target: { value: 'Mirel A. Tandakar' } });
    expect(last().find((p) => p.id === 'p2')?.name).toBe('Mirel A. Tandakar');
    expect(last().find((p) => p.id === 'p1')).toEqual(zorvan);
  });

  it('drops blank aliases', () => {
    const { last } = setup();
    const box = within(items()[0]!).getByRole('textbox', { name: 'Aliases' });
    fireEvent.change(box, { target: { value: 'Z. Quillfeather\n   \n\nZorvan Q.' } });
    fireEvent.blur(box);
    expect(last().find((p) => p.id === 'p1')?.aliases).toEqual(['Z. Quillfeather', 'Zorvan Q.']);
  });

  it('moving down changes order, not role', async () => {
    const { last } = setup();
    await userEvent.click(within(items()[0]!).getByRole('button', { name: 'Move down' }));
    const z = last().find((p) => p.id === 'p1')!;
    const m = last().find((p) => p.id === 'p2')!;
    expect(z.order).toBeGreaterThan(m.order);
    expect(z.role).toBe('petitioner');
    expect(m.role).toBe('respondent');
  });

  it('moving up changes order, not role', async () => {
    const { last } = setup();
    await userEvent.click(within(items()[1]!).getByRole('button', { name: 'Move up' }));
    const z = last().find((p) => p.id === 'p1')!;
    const m = last().find((p) => p.id === 'p2')!;
    expect(m.order).toBeLessThan(z.order);
    expect([z.role, m.role]).toEqual(['petitioner', 'respondent']);
  });

  it('changes the role through the Role select', async () => {
    const { last } = setup();
    await userEvent.selectOptions(within(items()[1]!).getByRole('combobox', { name: 'Role' }), 'Proforma respondent');
    expect(last().find((p) => p.id === 'p2')?.role).toBe('proforma_respondent');
  });

  it('adds and removes parties through onChange', async () => {
    const { onChange } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Add party' }));
    expect(onChange.mock.calls.at(-1)![0]).toHaveLength(3);
    await userEvent.click(within(items()[0]!).getByRole('button', { name: 'Remove' }));
    expect(onChange.mock.calls.at(-1)![0].map((p) => p.id)).toEqual(['p2']);
  });

  it('keeps no name of its own: a new prop replaces what is shown', () => {
    const { view } = setup();
    view.rerender(<PartyRegister parties={[{ ...zorvan, name: 'Zorvan Quillfeather Senior' }]} onChange={vi.fn()} />);
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Zorvan Quillfeather Senior');
    expect(screen.queryByDisplayValue('Mirel Tandakar')).not.toBeInTheDocument();
  });
});
