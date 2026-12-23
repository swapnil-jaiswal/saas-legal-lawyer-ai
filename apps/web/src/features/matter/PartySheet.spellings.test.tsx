// The party sheet: spellings that are cleared and removed, and Add party pressed twice.
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Party } from '@arzi/core/matter';
import { PartyRegister } from './PartyRegister';

afterEach(cleanup);
let latest: Party[] = [];
function Harness({ start }: { start: Party[] }) {
  const [parties, setParties] = useState(start);
  latest = parties;
  return <PartyRegister parties={parties} onChange={(next) => setParties([...next])} />;
}
const one: Party = { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan', aliases: ['Zed', 'Quill', 'Feather'], description: '' };

describe('other spellings', () => {
  it('clearing a spelling and pressing its X removes only that spelling', async () => {
    const user = userEvent.setup();
    render(<Harness start={[one]} />);
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const box = screen.getByRole('dialog');
    await user.click(within(box).getByRole('button', { name: 'Address and other details' }));
    const inputs = within(box).getAllByRole('textbox', { name: 'Other spellings of this name' });
    await user.clear(inputs[0]!);
    await user.click(within(box).getAllByRole('button', { name: 'Remove spelling' })[0]!);
    expect(latest[0]!.aliases).toEqual(['Quill', 'Feather']);
  });

  it('a cleared spelling that is left goes away, and the typing in the next one is kept', async () => {
    const user = userEvent.setup();
    render(<Harness start={[one]} />);
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const box = screen.getByRole('dialog');
    await user.click(within(box).getByRole('button', { name: 'Address and other details' }));
    const boxes = () => within(box).getAllByRole('textbox', { name: 'Other spellings of this name' });
    await user.clear(boxes()[0]!);
    await user.click(boxes()[1]!);
    await user.keyboard('er');
    expect(boxes()).toHaveLength(2);
    expect(latest[0]!.aliases).toEqual(['Quiller', 'Feather']);
  });
});

describe('Add party twice with the sheet open (wide screen, page stays reachable)', () => {
  it('leaves no blank row behind after the sheet is closed', async () => {
    const user = userEvent.setup();
    render(<Harness start={[]} />);
    const add = screen.getByRole('button', { name: 'Add party' });
    await user.click(add);
    await user.click(add);
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }));
    expect(latest).toHaveLength(0);
  });
});

describe('focus after removing the last spelling', () => {
  it('stays inside the sheet', async () => {
    const user = userEvent.setup();
    render(<Harness start={[{ ...one, aliases: ['Zed'] }]} />);
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const box = screen.getByRole('dialog');
    await user.click(within(box).getByRole('button', { name: 'Address and other details' }));
    within(box).getByRole('button', { name: 'Remove spelling' }).focus();
    await user.keyboard('{Enter}');
    expect(box.contains(document.activeElement)).toBe(true);
  });
});
