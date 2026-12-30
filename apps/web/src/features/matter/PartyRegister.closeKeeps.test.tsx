// Closing the sheet of a party Add just made drops its row only while every field is blank. A row with any one typed
// field stays: the name, the description, the age, the address, the parentage, a spelling or a chosen role. A name of
// spaces alone is blank. A spelling of spaces alone stores no spelling: the sheet's editor trims each row and drops a
// blank one before storing, so the party's aliases stay empty. The role starts unchosen (roleChosen false), so it
// counts as blank until the advocate picks one.
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Party } from '@arzi/core/matter';
import { PartyRegister } from './PartyRegister';

const zorvan: Party = { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' };
const items = () => screen.getAllByRole('listitem');

const Harness = ({ initial, saved }: { initial: Party[]; saved: (next: Party[]) => void }) => {
  const [parties, setParties] = useState<Party[]>(initial);
  return (
    <PartyRegister
      parties={parties}
      onChange={(next) => {
        saved(next);
        setParties(next);
      }}
    />
  );
};

const setup = () => {
  const saved = vi.fn<(next: Party[]) => void>();
  render(<Harness initial={[zorvan]} saved={saved} />);
  return saved;
};
const lastSaved = (saved: ReturnType<typeof vi.fn<(next: Party[]) => void>>): Party[] => saved.mock.calls.at(-1)![0];

const addParty = async (): Promise<HTMLElement> => {
  await userEvent.click(screen.getByRole('button', { name: 'Add party' }));
  return screen.getByRole('dialog', { name: 'New party' });
};
const closeSheet = async (sheet: HTMLElement): Promise<void> => {
  await userEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
};
const openAddress = async (sheet: HTMLElement): Promise<void> => {
  await userEvent.click(within(sheet).getByRole('button', { name: 'Address and other details' }));
};

describe('PartyRegister: closing a new party keeps a row with any typed field', () => {
  it('drops the row when a new party is closed with nothing typed', async () => {
    const saved = setup();
    const sheet = await addParty();
    await closeSheet(sheet);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(items()).toHaveLength(1);
    expect(lastSaved(saved)).toHaveLength(1);
  });

  it('drops the row when the name is only spaces', async () => {
    const saved = setup();
    const sheet = await addParty();
    await userEvent.type(within(sheet).getByRole('textbox', { name: 'Name' }), '   ');
    await closeSheet(sheet);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(items()).toHaveLength(1);
    expect(lastSaved(saved)).toHaveLength(1);
  });

  it('keeps the row when only the name is typed', async () => {
    const saved = setup();
    const sheet = await addParty();
    await userEvent.type(within(sheet).getByRole('textbox', { name: 'Name' }), 'Ka');
    await closeSheet(sheet);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(items()).toHaveLength(2);
    expect(lastSaved(saved)).toHaveLength(2);
    expect(lastSaved(saved)[1]).toMatchObject({ name: 'Ka' });
  });

  it('keeps the row when only the description is typed', async () => {
    const saved = setup();
    const sheet = await addParty();
    await openAddress(sheet);
    await userEvent.type(within(sheet).getByRole('textbox', { name: 'Description' }), 'teacher');
    await closeSheet(sheet);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(items()).toHaveLength(2);
    expect(lastSaved(saved)[1]).toMatchObject({ name: '', description: 'teacher' });
  });

  it('keeps the row when only the age is typed', async () => {
    const saved = setup();
    const sheet = await addParty();
    await openAddress(sheet);
    await userEvent.type(within(sheet).getByRole('textbox', { name: 'Age' }), '42');
    await closeSheet(sheet);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(items()).toHaveLength(2);
    expect(lastSaved(saved)[1]).toMatchObject({ name: '', age: '42' });
  });

  it('keeps the row when only the address is typed', async () => {
    const saved = setup();
    const sheet = await addParty();
    await openAddress(sheet);
    await userEvent.type(within(sheet).getByRole('textbox', { name: /^Address/ }), '4 Invented Lane');
    await closeSheet(sheet);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(items()).toHaveLength(2);
    expect(lastSaved(saved)[1]).toMatchObject({ name: '', address: '4 Invented Lane' });
  });

  it('keeps the row when only the parentage is typed', async () => {
    const saved = setup();
    const sheet = await addParty();
    await openAddress(sheet);
    await userEvent.type(within(sheet).getByRole('textbox', { name: 'Parentage (for example son of ...)' }), 'son of Zorvan');
    await closeSheet(sheet);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(items()).toHaveLength(2);
    expect(lastSaved(saved)[1]).toMatchObject({ name: '', parentage: 'son of Zorvan' });
  });

  it('keeps the row when only a spelling is typed', async () => {
    const saved = setup();
    const sheet = await addParty();
    await openAddress(sheet);
    await userEvent.click(within(sheet).getByRole('button', { name: 'Add another spelling' }));
    await userEvent.type(within(sheet).getByRole('textbox', { name: 'Other spellings of this name' }), 'Z. Q');
    await closeSheet(sheet);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(items()).toHaveLength(2);
    expect(lastSaved(saved)[1]).toMatchObject({ name: '', aliases: ['Z. Q'] });
  });

  // The sheet's spelling editor trims each row and drops a blank one before storing (PartySheet cleanSpellings), so
  // spaces typed here never reach party.aliases. The row is dropped because every field, aliases included, stays blank.
  it('drops the row when the only spelling typed is spaces, which the editor stores as no spelling', async () => {
    const saved = setup();
    const sheet = await addParty();
    await openAddress(sheet);
    await userEvent.click(within(sheet).getByRole('button', { name: 'Add another spelling' }));
    await userEvent.type(within(sheet).getByRole('textbox', { name: 'Other spellings of this name' }), '   ');
    await closeSheet(sheet);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(items()).toHaveLength(1);
    expect(lastSaved(saved)).toHaveLength(1);
  });

  it('drops the row when the role is left unchosen, even though a placeholder role is stored', async () => {
    const saved = setup();
    const sheet = await addParty();
    expect(within(sheet).getByRole('combobox', { name: 'Choose the role' })).toHaveValue('');
    await closeSheet(sheet);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(items()).toHaveLength(1);
    expect(lastSaved(saved)).toHaveLength(1);
  });

  it('keeps the row when only the role is chosen', async () => {
    const saved = setup();
    const sheet = await addParty();
    await userEvent.selectOptions(within(sheet).getByRole('combobox', { name: 'Choose the role' }), 'respondent');
    await closeSheet(sheet);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(items()).toHaveLength(2);
    expect(lastSaved(saved)[1]).toMatchObject({ name: '', role: 'respondent' });
    expect(lastSaved(saved)[1]?.roleChosen).toBeUndefined();
  });

  it('drops the row a role pressed on the check added when its sheet is closed with nothing typed', async () => {
    const saved = vi.fn<(next: Party[]) => void>();
    const RoleHarness = () => {
      const [parties, setParties] = useState<Party[]>([zorvan]);
      return (
        <PartyRegister parties={parties}
          onChange={(next) => { saved(next); setParties(next); }}
          addRoleRequest={{ role: 'respondent', nonce: 1 }} />
      );
    };
    render(<RoleHarness />);
    const sheet = await screen.findByRole('dialog', { name: 'New party' });
    await closeSheet(sheet);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(lastSaved(saved).map((party) => party.id)).toEqual(['p1']);
    expect(items()).toHaveLength(1);
  });

  it('keeps the row a role pressed on the check added when a name is typed in it', async () => {
    const saved = vi.fn<(next: Party[]) => void>();
    const RoleHarness = () => {
      const [parties, setParties] = useState<Party[]>([zorvan]);
      return (
        <PartyRegister parties={parties}
          onChange={(next) => { saved(next); setParties(next); }}
          addRoleRequest={{ role: 'respondent', nonce: 1 }} />
      );
    };
    render(<RoleHarness />);
    const sheet = await screen.findByRole('dialog', { name: 'New party' });
    await userEvent.type(within(sheet).getByRole('textbox', { name: 'Name' }), 'Mirel Tandakar');
    await closeSheet(sheet);
    expect(lastSaved(saved).map((party) => party.role)).toEqual(['petitioner', 'respondent']);
  });

  // Other person is the value a new party is stored with as a placeholder (roleChosen false). Picking it by hand is a
  // chosen role like any other, so the row stays; a check keyed on that placeholder value instead of roleChosen fails.
  it('keeps the row when the role is chosen as Other person', async () => {
    const saved = setup();
    const sheet = await addParty();
    await userEvent.selectOptions(within(sheet).getByRole('combobox', { name: 'Choose the role' }), 'other_person');
    await closeSheet(sheet);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(items()).toHaveLength(2);
    expect(lastSaved(saved)[1]).toMatchObject({ name: '', role: 'other_person' });
    expect(lastSaved(saved)[1]?.roleChosen).toBeUndefined();
  });
});
