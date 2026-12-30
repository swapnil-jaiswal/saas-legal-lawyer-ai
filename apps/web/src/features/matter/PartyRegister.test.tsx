// Expects export PartyRegister: React component taking PartyRegisterProps (apps/web/src/contract.ts) from './PartyRegister'.
// Decision 6.5: heading "Party register"; one list item (`li.party-row`) per party, shown by `order`, with its role
// word and number ("Petitioner 1"), its name, a small brass "Masked" chip with the crossed-eye icon and one "Edit"
// button on the name row at the right. The sheet shows the mask label code gives it ([[PARTY_n]], n = 1.. by order)
// and holds "Move up", "Move down", "Remove". Edit opens a dialog with the
// party's name; the name field keeps the accessible name "Name" with the longer visible words as its description;
// "Choose the role" is the role select; "Address and other details" folds the rest. Other spellings are rows:
// "Add another spelling" and a remove button per row. Below the list a button "Add party" with id
// "party-register-add". No checkbox and no unmask or opt-out control exist.
import { useState } from 'react';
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
const dialog = () => screen.getByRole('dialog');
const openEdit = async (item: HTMLElement): Promise<HTMLElement> => {
  await userEvent.click(within(item).getByRole('button', { name: 'Edit' }));
  return dialog();
};
const openAddress = async (box: HTMLElement): Promise<void> => {
  await userEvent.click(within(box).getByRole('button', { name: 'Address and other details' }));
};

describe('PartyRegister', () => {
  it('has a visible Party register heading and an Add button with a stable id', () => {
    setup();
    const heading = screen.getByRole('heading', { level: 3, name: 'Party register' });
    expect(heading.className).toContain('section-title');
    expect(screen.getByRole('button', { name: 'Add party' })).toHaveAttribute('id', 'party-register-add');
  });

  it('shows each party by order as one row with role, number, name and Edit', () => {
    setup([mirel, zorvan]);
    expect(items()).toHaveLength(2);
    expect(within(items()[0]!).getByText('Petitioner 1')).toBeInTheDocument();
    expect(within(items()[0]!).getByText('Zorvan Quillfeather')).toBeInTheDocument();
    expect(within(items()[0]!).getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(within(items()[1]!).getByText('Respondent 1')).toBeInTheDocument();
    expect(within(items()[1]!).getByText('Mirel Tandakar')).toBeInTheDocument();
    expect(within(items()[1]!).getByRole('button', { name: 'Edit' })).toBeInTheDocument();
  });

  it('numbers parties that share a role apart', () => {
    setup([zorvan, { ...mirel, role: 'petitioner', order: 2 }]);
    expect(within(items()[0]!).getByText('Petitioner 1')).toBeInTheDocument();
    expect(within(items()[1]!).getByText('Petitioner 2')).toBeInTheDocument();
  });

  it('offers no mask checkbox, unmask or opt-out', async () => {
    setup();
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    await openEdit(items()[0]!);
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(screen.queryByText(/unmask|do not mask|don't mask/i)).not.toBeInTheDocument();
  });

  it('shows masking as a small brass chip with the crossed-eye icon and the word "Masked" (item 10), and shows the code assigns, by order, only in the sheet', async () => {
    setup();
    for (const item of items()) {
      const masked = within(item).getByText('Masked');
      expect(masked.className).toContain('party-row__masked');
      expect(masked.style.fontSize).toBe('var(--small-text, 13px)');
      expect(masked.style.color).toBe('var(--brass)');
      expect(masked.style.border).toContain('var(--brass)');
      expect(masked.querySelector('svg')).not.toBeNull();
      expect(within(item).queryByText('masked')).not.toBeInTheDocument();
      expect(within(item).queryByText(/\[\[PARTY_/)).not.toBeInTheDocument();
      expect(item.style.minHeight).toBe('64px');
      // One button per row: Edit. Moving and removing live in the sheet.
      expect(within(item).getAllByRole('button').map((button) => button.textContent)).toEqual(['Edit']);
    }
    let box = await openEdit(items()[0]!);
    expect(within(box).getByText('Sent as [[PARTY_1]]')).toBeInTheDocument();
    await userEvent.click(within(box).getByRole('button', { name: 'Close' }));
    box = await openEdit(items()[1]!);
    expect(within(box).getByText('Sent as [[PARTY_2]]')).toBeInTheDocument();
  });

  it('puts Edit at the right of the name row, with the role on its own line, in the register card', () => {
    setup();
    const item = items()[0]!;
    const name = within(item).getByText('Zorvan Quillfeather');
    const chip = within(item).getByText('Masked');
    const edit = within(item).getByRole('button', { name: 'Edit' });
    const names = name.parentElement!;
    expect(chip.parentElement).toBe(names);
    expect(names.className).toContain('party-row__names');
    expect(edit.parentElement).toBe(names.parentElement);
    expect(names.parentElement!.style.flexWrap).toBe('wrap');
    expect(edit.style.marginInlineStart).toBe('auto');
    expect(item.style.flexDirection).toBe('column');
    expect(within(item).getByText('Petitioner 1').parentElement).toBe(item);
    const register = document.getElementById('party-register')!;
    expect(register).toHaveClass('card', 'party-register');
    expect(register.style.padding).toBe('16px');
  });

  it('opens a dialog with the party name on Edit, and Name keeps its exact label with longer visible words as description', async () => {
    setup();
    const box = await openEdit(items()[0]!);
    expect(within(box).getByRole('heading', { level: 2, name: 'Zorvan Quillfeather' })).toBeInTheDocument();
    const name = within(box).getByRole('textbox', { name: 'Name' });
    expect(name).toHaveValue('Zorvan Quillfeather');
    const described = name.getAttribute('aria-describedby');
    expect(described).not.toBeNull();
    expect(document.getElementById(described!)?.textContent).toBe('Name as it should appear on the paper');
    expect(within(box).getByRole('combobox', { name: 'Choose the role' })).toHaveValue('petitioner');
    expect(within(box).getByRole('button', { name: 'Address and other details' })).toBeInTheDocument();
  });

  it('closing the dialog returns focus to the Edit button that opened it', async () => {
    setup();
    const edit = within(items()[1]!).getByRole('button', { name: 'Edit' });
    await userEvent.click(edit);
    expect(within(dialog()).getByRole('heading', { level: 2, name: 'Mirel Tandakar' })).toBeInTheDocument();
    await userEvent.click(within(dialog()).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(edit).toHaveFocus();
  });

  it('reports an edited name through onChange and keeps the other party equal', async () => {
    const { last } = setup();
    const box = await openEdit(items()[1]!);
    fireEvent.change(within(box).getByRole('textbox', { name: 'Name' }), { target: { value: 'Mirel A. Tandakar' } });
    expect(last().find((p) => p.id === 'p2')?.name).toBe('Mirel A. Tandakar');
    expect(last().find((p) => p.id === 'p1')).toEqual(zorvan);
  });

  it('putting a name in the sheet keeps every field of the party shape', async () => {
    const { last } = setup([{ ...zorvan, age: 'Zq-age-41', parentage: 'Zq parentage', address: 'Zq address' }]);
    const box = await openEdit(items()[0]!);
    fireEvent.change(within(box).getByRole('textbox', { name: 'Name' }), { target: { value: 'Zorvan Q.' } });
    expect(last()[0]).toEqual({ ...zorvan, age: 'Zq-age-41', parentage: 'Zq parentage', address: 'Zq address', name: 'Zorvan Q.' });
  });

  it('stores no blank spelling and gives every spelling its own row', async () => {
    const { onChange } = setup([{ ...zorvan, aliases: [] }]);
    const box = await openEdit(items()[0]!);
    await openAddress(box);
    await userEvent.click(within(box).getByRole('button', { name: 'Add another spelling' }));
    const input = within(box).getByRole('textbox', { name: 'Other spellings of this name' });
    fireEvent.change(input, { target: { value: '   ' } });
    expect(onChange.mock.calls.at(-1)?.[0][0]?.aliases ?? []).toEqual([]);
    fireEvent.blur(input);
    expect(within(box).queryAllByRole('textbox', { name: 'Other spellings of this name' })).toHaveLength(0);
    await userEvent.click(within(box).getByRole('button', { name: 'Add another spelling' }));
    const blank = within(box).getByRole('textbox', { name: 'Other spellings of this name' });
    fireEvent.blur(blank);
    expect(within(box).queryAllByRole('textbox', { name: 'Other spellings of this name' })).toHaveLength(0);
    expect(onChange.mock.calls.every((call) => (call[0][0]?.aliases ?? []).length === 0)).toBe(true);
  });

  it('keeps "Blue Stone" as one spelling and two spellings as two', async () => {
    const { last } = setup([{ ...zorvan, aliases: [] }]);
    const box = await openEdit(items()[0]!);
    await openAddress(box);
    await userEvent.click(within(box).getByRole('button', { name: 'Add another spelling' }));
    const firstBox = within(box).getByRole('textbox', { name: 'Other spellings of this name' });
    await userEvent.type(firstBox, 'Blue Stone');
    expect(firstBox).toHaveValue('Blue Stone');
    expect(last().find((p) => p.id === 'p1')?.aliases).toEqual(['Blue Stone']);
    await userEvent.click(within(box).getByRole('button', { name: 'Add another spelling' }));
    const boxes = within(box).getAllByRole('textbox', { name: 'Other spellings of this name' });
    expect(boxes).toHaveLength(2);
    await userEvent.type(boxes[1]!, 'Wind Crest');
    expect(boxes[0]).toHaveValue('Blue Stone');
    expect(boxes[1]).toHaveValue('Wind Crest');
    expect(last().find((p) => p.id === 'p1')?.aliases).toEqual(['Blue Stone', 'Wind Crest']);
  });

  it('trims a spelling only when stored, not while it is being typed', async () => {
    const { onChange, last, view } = setup([{ ...zorvan, aliases: [] }]);
    const box = await openEdit(items()[0]!);
    await openAddress(box);
    await userEvent.click(within(box).getByRole('button', { name: 'Add another spelling' }));
    const input = within(box).getByRole('textbox', { name: 'Other spellings of this name' });
    fireEvent.change(input, { target: { value: '  Blue Stone  ' } });
    expect(input).toHaveValue('  Blue Stone  ');
    // The workspace echoes what it stored back as a prop; the typed text in the row stays as it was typed.
    view.rerender(<PartyRegister parties={last()} onChange={onChange} />);
    expect(input).toHaveValue('  Blue Stone  ');
    expect(last().find((p) => p.id === 'p1')?.aliases).toEqual(['Blue Stone']);
    fireEvent.blur(input);
    expect(input).toHaveValue('Blue Stone');
    expect(last().find((p) => p.id === 'p1')?.aliases).toEqual(['Blue Stone']);
  });

  it('removes one spelling row and keeps the others', async () => {
    const { last } = setup([{ ...zorvan, aliases: ['Blue Stone', 'Wind Crest'] }]);
    const box = await openEdit(items()[0]!);
    await openAddress(box);
    const boxes = within(box).getAllByRole('textbox', { name: 'Other spellings of this name' });
    expect(boxes.map((one) => (one as HTMLInputElement).value)).toEqual(['Blue Stone', 'Wind Crest']);
    await userEvent.click(within(box).getAllByRole('button', { name: 'Remove spelling' })[0]!);
    expect(last().find((p) => p.id === 'p1')?.aliases).toEqual(['Wind Crest']);
    expect(within(box).getByRole('textbox', { name: 'Other spellings of this name' })).toHaveValue('Wind Crest');
  });

  it('moving down changes order, not role', async () => {
    const { last } = setup();
    const box = await openEdit(items()[0]!);
    expect(within(box).getByRole('button', { name: 'Move up' })).toBeDisabled();
    await userEvent.click(within(box).getByRole('button', { name: 'Move down' }));
    const z = last().find((p) => p.id === 'p1')!;
    const m = last().find((p) => p.id === 'p2')!;
    expect(z.order).toBeGreaterThan(m.order);
    expect(z.role).toBe('petitioner');
    expect(m.role).toBe('respondent');
  });

  it('moving up changes order, not role', async () => {
    const { last } = setup();
    const box = await openEdit(items()[1]!);
    expect(within(box).getByRole('button', { name: 'Move down' })).toBeDisabled();
    await userEvent.click(within(box).getByRole('button', { name: 'Move up' }));
    const z = last().find((p) => p.id === 'p1')!;
    const m = last().find((p) => p.id === 'p2')!;
    expect(m.order).toBeLessThan(z.order);
    expect([z.role, m.role]).toEqual(['petitioner', 'respondent']);
  });

  it('changes the role through the Choose the role select in the sheet', async () => {
    const { last } = setup();
    const box = await openEdit(items()[1]!);
    await userEvent.selectOptions(within(box).getByRole('combobox', { name: 'Choose the role' }), 'Proforma respondent');
    expect(last().find((p) => p.id === 'p2')?.role).toBe('proforma_respondent');
  });

  it('adds and removes parties through onChange', async () => {
    const { onChange } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Add party' }));
    const added = onChange.mock.calls.at(-1)![0];
    expect(added).toHaveLength(3);
    // The unchosen mark is stored on the party (matter.ts roleChosen), so it survives a reload and a draft switch.
    expect(added[2]).toMatchObject({ role: 'other_person', order: 3, name: '', aliases: [], description: '',
      roleChosen: false });
    const box = await openEdit(items()[0]!);
    const callsBefore = onChange.mock.calls.length;
    await userEvent.click(within(box).getByRole('button', { name: 'Remove' }));
    // The confirm step still holds the party; only the second Remove deletes it.
    expect(onChange.mock.calls.length).toBe(callsBefore);
    await userEvent.click(within(box).getByRole('button', { name: 'Remove' }));
    expect(onChange.mock.calls.at(-1)![0].map((p) => p.id)).toEqual(['p2']);
    // The sheet closes with the party and the focus lands on Add party.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add party' })).toHaveFocus();
  });

  it('asks before removing a party, and Cancel keeps it with the focus on Cancel', async () => {
    const { onChange } = setup();
    const box = await openEdit(items()[0]!);
    await userEvent.click(within(box).getByRole('button', { name: 'Remove' }));
    expect(onChange).not.toHaveBeenCalled();
    expect(within(box).getByText('Remove this party?')).toBeInTheDocument();
    const cancel = within(box).getByRole('button', { name: 'Cancel' });
    expect(cancel).toHaveFocus();
    await userEvent.click(cancel);
    expect(onChange).not.toHaveBeenCalled();
    expect(within(box).queryByText('Remove this party?')).not.toBeInTheDocument();
    // Back to the sheet's own actions; the party is still in the register.
    expect(within(box).getByRole('button', { name: 'Remove' })).toBeInTheDocument();
    expect(items()).toHaveLength(2);
  });

  it('keeps the unchosen mark from the stored party after a remount, and its name masked like any party', async () => {
    const stored: Party = { id: 'n1', role: 'other_person', order: 3, name: 'Zorvan Quillfeather', aliases: [],
      description: '', roleChosen: false };
    const first = setup([zorvan, mirel, stored]);
    expect(within(items()[2]!).getByText('Role not chosen')).toBeInTheDocument();
    expect(within(items()[2]!).getByText('Masked')).toBeInTheDocument();
    expect(items()[2]!).toHaveAttribute('data-role-chosen', 'false');
    const sheet = await openEdit(items()[2]!);
    expect(within(sheet).getByText('Sent as [[PARTY_3]]')).toBeInTheDocument();
    first.view.unmount();
    // A reload or a return to the draft reads the stored flag: the row is still waiting, not "Other person 1".
    setup([zorvan, mirel, stored]);
    expect(within(items()[2]!).getByText('Role not chosen')).toBeInTheDocument();
    expect(within(items()[2]!).queryByText('Other person 1')).not.toBeInTheDocument();
    expect(items()[2]!).toHaveAttribute('data-role-chosen', 'false');
    // The sheet opens with no role chosen for that row.
    const box = await openEdit(items()[2]!);
    expect(within(box).getByRole('combobox', { name: 'Choose the role' })).toHaveValue('');
    expect(within(box).getByRole('combobox', { name: 'Choose the role' })).toHaveAttribute('aria-required', 'true');
  });

  it('clears the stored unchosen mark when a role is chosen, leaving the party as any chosen party', async () => {
    const stored: Party = { id: 'n1', role: 'other_person', order: 3, name: 'Zorvan Quillfeather', aliases: [],
      description: '', roleChosen: false };
    const sent: Party[][] = [];
    const Harness = () => {
      const [parties, setParties] = useState<Party[]>([zorvan, mirel, stored]);
      return <PartyRegister parties={parties} onChange={(next) => { sent.push(next); setParties(next); }} />;
    };
    render(<Harness />);
    const box = await openEdit(items()[2]!);
    await userEvent.selectOptions(within(box).getByRole('combobox', { name: 'Choose the role' }), 'Petitioner');
    const chosen = sent.at(-1)!.find((p) => p.id === 'n1')!;
    expect(chosen.role).toBe('petitioner');
    expect('roleChosen' in chosen).toBe(false);
    expect(within(items()[2]!).getByText('Petitioner 2')).toBeInTheDocument();
    expect(within(items()[2]!).queryByText('Role not chosen')).not.toBeInTheDocument();
    expect(items()[2]!).toHaveAttribute('data-role-chosen', 'true');
  });

  it('counts no unchosen row under the placeholder role and keeps the mark when rows move', async () => {
    const stored: Party = { id: 'n1', role: 'other_person', order: 3, name: 'Kestrel Vindane', aliases: [],
      description: '', roleChosen: false };
    const { last, view, onChange } = setup([zorvan, mirel, stored]);
    const box = await openEdit(items()[2]!);
    await userEvent.click(within(box).getByRole('button', { name: 'Move up' }));
    const moved = last().find((p) => p.id === 'n1')!;
    expect(moved.roleChosen).toBe(false);
    expect(moved.role).toBe('other_person');
    view.rerender(<PartyRegister parties={last()} onChange={onChange} />);
    expect(within(items()[1]!).getByText('Role not chosen')).toBeInTheDocument();
    expect(within(items()[1]!).queryByText(/Other person/)).not.toBeInTheDocument();
  });

  // Review 15: focus in Name only while adding. A nameless row already stored in a draft is an old party: Edit opens
  // it with the focus on the sheet, not in the name. (A new party closed without a name now leaves no row at all, so
  // the stored nameless row is the one a draft from an earlier build holds.)
  it('does not put the focus in Name when an old party with an empty name is opened with Edit', async () => {
    const storedBlank: Party = { id: 'n0', role: 'other_person', order: 3, name: '', aliases: [], description: '',
      roleChosen: false };
    const Harness = () => {
      const [parties, setParties] = useState<Party[]>([zorvan, mirel, storedBlank]);
      return <PartyRegister parties={parties} onChange={setParties} />;
    };
    render(<Harness />);
    // The stored blank row is shown as a row of its own, with the role still waiting.
    expect(items()).toHaveLength(3);
    expect(within(items()[2]!).getByText('Role not chosen')).toBeInTheDocument();

    await userEvent.click(within(items()[2]!).getByRole('button', { name: 'Edit' }));
    const box = await screen.findByRole('dialog', { name: 'New party' });
    const name = within(box).getByRole('textbox', { name: 'Name' });
    expect(name).toHaveValue('');
    expect(name).not.toHaveFocus();
    expect(document.activeElement).not.toBe(name);
  });

  it('records the decision that closing a new party without a name leaves no row', async () => {
    const Harness = () => {
      const [parties, setParties] = useState<Party[]>([zorvan, mirel]);
      return <PartyRegister parties={parties} onChange={setParties} />;
    };
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Add party' }));
    const added = await screen.findByRole('dialog', { name: 'New party' });
    expect(within(added).getByRole('textbox', { name: 'Name' })).toHaveFocus();
    // Cancel means no row: closing the sheet with no name typed drops the row Add made.
    await userEvent.click(within(added).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(items()).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Add party' })).toHaveFocus();
  });

  it('opens the sheet on the new party after Add, with focus in Name', async () => {
    const Harness = () => {
      const [parties, setParties] = useState<Party[]>([zorvan, mirel]);
      return <PartyRegister parties={parties} onChange={setParties} />;
    };
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Add party' }));
    const box = await screen.findByRole('dialog', { name: 'New party' });
    const name = within(box).getByRole('textbox', { name: 'Name' });
    expect(name).toHaveFocus();
    // A core Party cannot have an empty role; the stored value stays Other person until the advocate chooses, and the
    // select shows no role yet so the row is not passed off as one the advocate picked (Sol 9).
    expect(within(box).getByRole('combobox', { name: 'Choose the role' })).toHaveValue('');
    await userEvent.type(name, 'Zorvan Quillfeather');
    expect(screen.getByRole('dialog', { name: 'Zorvan Quillfeather' })).toBeInTheDocument();
    expect(items()).toHaveLength(3);
    // Until a role is chosen the row says so, and the name is still masked.
    expect(within(items()[2]!).getByText('Role not chosen')).toBeInTheDocument();
    expect(within(items()[2]!).getByText('Masked')).toBeInTheDocument();
    expect(within(box).getByText('Sent as [[PARTY_3]]')).toBeInTheDocument();
    expect(items()[2]!).toHaveAttribute('data-role-chosen', 'false');
    // Choosing a role completes the row.
    await userEvent.selectOptions(within(box).getByRole('combobox', { name: 'Choose the role' }), 'Petitioner');
    expect(within(items()[2]!).queryByText('Role not chosen')).not.toBeInTheDocument();
    expect(within(items()[2]!).getByText('Petitioner 2')).toBeInTheDocument();
    expect(items()[2]!).toHaveAttribute('data-role-chosen', 'true');
  });

  it('keeps no name of its own: a new prop replaces what is shown', async () => {
    const { view } = setup();
    view.rerender(<PartyRegister parties={[{ ...zorvan, name: 'Zorvan Quillfeather Senior' }]} onChange={vi.fn()} />);
    expect(within(items()[0]!).getByText('Zorvan Quillfeather Senior')).toBeInTheDocument();
    expect(screen.queryByDisplayValue('Mirel Tandakar')).not.toBeInTheDocument();
    const box = await openEdit(items()[0]!);
    expect(within(box).getByRole('textbox', { name: 'Name' })).toHaveValue('Zorvan Quillfeather Senior');
  });
});

// FM4: the three particulars of a party, optional, printing in the deponent's affidavit line alone.
describe('PartyRegister: the age, parentage and address of a party', () => {
  const PARTICULARS = ['Age', 'Parentage (for example son of ...)', 'Address'] as const;

  it('gives every party an empty box for each particular, and a hint saying where they print', async () => {
    setup();
    for (const item of items()) {
      const box = await openEdit(item);
      await openAddress(box);
      for (const label of PARTICULARS) expect(within(box).getByRole('textbox', { name: label })).toHaveValue('');
      const described = within(box).getByRole('textbox', { name: 'Age' }).getAttribute('aria-describedby');
      expect(described).not.toBeNull();
      const hint = document.getElementById(described!);
      expect(hint).not.toBeNull();
      expect(hint!.textContent!.trim().toLowerCase()).toContain("deponent's affidavit");
      await userEvent.click(within(box).getByRole('button', { name: 'Close' }));
    }
  });

  it('stores a particular as text on that party alone', async () => {
    const typed: readonly { label: string; value: string; field: 'age' | 'parentage' | 'address' }[] = [
      { label: 'Age', value: 'Zq-age-41', field: 'age' },
      { label: 'Parentage (for example son of ...)', value: 'Zq parentage', field: 'parentage' },
      { label: 'Address', value: 'Zq address', field: 'address' },
    ];
    for (const { label, value, field } of typed) {
      const { onChange, view } = setup();
      const box = await openEdit(items()[1]!);
      await openAddress(box);
      fireEvent.change(within(box).getByRole('textbox', { name: label }), { target: { value } });
      const updated = onChange.mock.calls.at(-1)![0];
      expect(updated.find((p) => p.id === 'p2'), label).toMatchObject({ [field]: value });
      expect(updated.find((p) => p.id === 'p1'), label).toEqual(zorvan);
      view.unmount();
    }
  });

  it('adds no particular to a party the advocate did not type one into', async () => {
    const { last } = setup();
    const box = await openEdit(items()[0]!);
    await openAddress(box);
    fireEvent.change(within(box).getByRole('textbox', { name: 'Age' }), { target: { value: 'Zq-age-30' } });
    expect(Object.keys(last().find((p) => p.id === 'p2')!).sort())
      .toEqual(['aliases', 'description', 'id', 'name', 'order', 'role']);
    expect(Object.keys(last().find((p) => p.id === 'p1')!).sort()).toEqual(['age', 'aliases', 'description', 'id',
      'name', 'order', 'role']);
  });

  it('shows the particulars it was given and replaces them when a new prop arrives', async () => {
    const { view } = setup([{ ...zorvan, age: 'Zq-age-41', parentage: 'Zq parentage', address: 'Zq address' }]);
    const box = await openEdit(items()[0]!);
    await openAddress(box);
    expect(within(box).getByRole('textbox', { name: 'Age' })).toHaveValue('Zq-age-41');
    view.rerender(<PartyRegister parties={[{ ...zorvan, age: 'Zq-age-42' }]} onChange={vi.fn()} />);
    expect(within(box).getByRole('textbox', { name: 'Age' })).toHaveValue('Zq-age-42');
    expect(within(box).getByRole('textbox', { name: 'Address' })).toHaveValue('');
  });
});

describe('PartyRegister Edit buttons', () => {
  it('each "Edit" is described by the role and name on its own row', () => {
    setup([zorvan, mirel, { ...mirel, id: 'p3', order: 3, name: '' }]);
    const described = ['Petitioner 1 Zorvan Quillfeather', 'Respondent 1 Mirel Tandakar', 'Respondent 2'];
    items().forEach((item, index) => {
      expect(within(item).getByRole('button', { name: 'Edit' })).toHaveAccessibleDescription(described[index]!);
    });
  });
});

describe('PartyRegister rows with the same order', () => {
  it('reads them in the register order the paper uses: by order, then by id', () => {
    const second: Party = { id: 'p2', role: 'respondent', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' };
    const first: Party = { id: 'p1', role: 'petitioner', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' };
    render(<PartyRegister parties={[second, first]} onChange={vi.fn()} />);
    expect(items().map((item) => item.querySelector('.party-row__name')?.textContent))
      .toEqual(['Mirel Tandakar', 'Zorvan Quillfeather']);
    return openEdit(items()[0]!).then((box) => {
      expect(within(box).getByText('Sent as [[PARTY_1]]')).toBeInTheDocument();
    });
  });
});
