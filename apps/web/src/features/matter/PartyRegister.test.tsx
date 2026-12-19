// Expects export PartyRegister: React component taking PartyRegisterProps (apps/web/src/contract.ts) from './PartyRegister'.
// Labels: heading "Party register"; one list item per party, shown by `order`; in it text boxes "Name", "Aliases"
// (one per line) and "Description", a select "Role" (options "Petitioner", "Respondent", "Proforma respondent",
// "Deponent", "Other person"), buttons "Move up", "Move down", "Remove"; below the list a button "Add party" with id
// "party-register-add". Each item shows the mask label code gives the party ([[PARTY_n]], n = 1.. by order). No
// checkbox and no unmask or opt-out control exist.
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
  it('has a visible Party register heading and an Add button with a stable id', () => {
    setup();
    const heading = screen.getByRole('heading', { level: 3, name: 'Party register' });
    expect(heading.className).toContain('section-title');
    expect(screen.getByRole('button', { name: 'Add party' })).toHaveAttribute('id', 'party-register-add');
  });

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

  it('keeps spaces and line breaks while typing aliases, one per line', () => {
    const { last } = setup();
    const box = within(items()[0]!).getByRole('textbox', { name: 'Aliases' });
    fireEvent.change(box, { target: { value: 'Blue Stone' } });
    expect(box).toHaveValue('Blue Stone');
    fireEvent.change(box, { target: { value: 'Blue Stone\n' } });
    expect(box).toHaveValue('Blue Stone\n');
    fireEvent.change(box, { target: { value: 'Blue Stone\nWind Crest' } });
    expect(box).toHaveValue('Blue Stone\nWind Crest');
    fireEvent.blur(box);
    expect(last().find((p) => p.id === 'p1')?.aliases).toEqual(['Blue Stone', 'Wind Crest']);
  });

  it('trims an alias only on blur, not while it is being typed', () => {
    const { onChange, last, view } = setup();
    const box = within(items()[0]!).getByRole('textbox', { name: 'Aliases' });
    fireEvent.change(box, { target: { value: '  Blue Stone  \nWind Crest ' } });
    // The workspace echoes what it stored back as a prop; the typed text in the box stays as it was typed.
    view.rerender(<PartyRegister parties={last()} onChange={onChange} />);
    expect(box).toHaveValue('  Blue Stone  \nWind Crest ');
    fireEvent.blur(box);
    expect(box).toHaveValue('Blue Stone\nWind Crest');
    expect(last().find((p) => p.id === 'p1')?.aliases).toEqual(['Blue Stone', 'Wind Crest']);
  });

  it('gives one alias per line for pasted multi-line text and drops blank lines', () => {
    const { last } = setup();
    const box = within(items()[0]!).getByRole('textbox', { name: 'Aliases' });
    fireEvent.change(box, { target: { value: 'Blue Stone\n\n  Wind Crest  \n' } });
    expect(box).toHaveValue('Blue Stone\n\n  Wind Crest  \n');
    fireEvent.blur(box);
    expect(last().find((p) => p.id === 'p1')?.aliases).toEqual(['Blue Stone', 'Wind Crest']);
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

// FM4: the three particulars of a party, optional, printing in the deponent's affidavit line alone.
describe('PartyRegister: the age, parentage and address of a party', () => {
  const PARTICULARS = ['Age', 'Parentage (for example son of ...)', 'Address'] as const;

  it('gives every party an empty box for each particular, and a hint saying where they print', () => {
    setup();
    for (const item of items()) {
      for (const label of PARTICULARS) expect(within(item).getByRole('textbox', { name: label })).toHaveValue('');
      const described = within(item).getByRole('textbox', { name: 'Age' }).getAttribute('aria-describedby');
      expect(described).not.toBeNull();
      const hint = document.getElementById(described!);
      expect(hint).not.toBeNull();
      expect(hint!.textContent!.trim().toLowerCase()).toContain("deponent's affidavit");
    }
  });

  it('stores a particular as text on that party alone', () => {
    const typed: readonly { label: string; value: string; field: 'age' | 'parentage' | 'address' }[] = [
      { label: 'Age', value: 'Zq-age-41', field: 'age' },
      { label: 'Parentage (for example son of ...)', value: 'Zq parentage', field: 'parentage' },
      { label: 'Address', value: 'Zq address', field: 'address' },
    ];
    for (const { label, value, field } of typed) {
      const { onChange, view } = setup();
      const rows = within(view.container).getAllByRole('listitem');
      fireEvent.change(within(rows[1]!).getByRole('textbox', { name: label }), { target: { value } });
      const updated = onChange.mock.calls.at(-1)![0];
      expect(updated.find((p) => p.id === 'p2'), label).toMatchObject({ [field]: value });
      expect(updated.find((p) => p.id === 'p1'), label).toEqual(zorvan);
      view.unmount();
    }
  });

  it('adds no particular to a party the advocate did not type one into', () => {
    const { last } = setup();
    fireEvent.change(within(items()[0]!).getByRole('textbox', { name: 'Age' }), { target: { value: 'Zq-age-30' } });
    expect(Object.keys(last().find((p) => p.id === 'p2')!).sort())
      .toEqual(['aliases', 'description', 'id', 'name', 'order', 'role']);
    expect(Object.keys(last().find((p) => p.id === 'p1')!).sort()).toEqual(['age', 'aliases', 'description', 'id',
      'name', 'order', 'role']);
  });

  it('shows the particulars it was given and replaces them when a new prop arrives', () => {
    const { view } = setup([{ ...zorvan, age: 'Zq-age-41', parentage: 'Zq parentage', address: 'Zq address' }]);
    expect(within(items()[0]!).getByRole('textbox', { name: 'Age' })).toHaveValue('Zq-age-41');
    view.rerender(<PartyRegister parties={[{ ...zorvan, age: 'Zq-age-42' }]} onChange={vi.fn()} />);
    expect(within(items()[0]!).getByRole('textbox', { name: 'Age' })).toHaveValue('Zq-age-42');
    expect(within(items()[0]!).getByRole('textbox', { name: 'Address' })).toHaveValue('');
  });
});
