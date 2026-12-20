// The party sheet's Remove asks once. Cancel unmounts the button that held the focus, so the focus goes back to
// Remove, never to the page body; Remove inside the question removes.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Party } from '@arzi/core/matter';
import { PartySheet } from './PartySheet';

const zorvan: Party = { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' };
const onPatch = vi.fn();
const onClose = vi.fn();
// The register passes Move as well: the sheet's own actions then hold Move up, Move down and Remove.
const onMove = vi.fn();
const removeParty = vi.fn();

describe('PartySheet remove question', () => {
  it('returns the focus to Remove when Cancel is pressed', async () => {
    const onRemove = vi.fn();
    render(<PartySheet open party={zorvan} onPatch={onPatch} onClose={onClose} onMove={onMove} canMoveDown onRemove={onRemove} />);
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    expect(cancel).toHaveFocus();
    await userEvent.click(cancel);
    expect(screen.queryByText('Remove this party?')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove' })).toHaveFocus();
    expect(document.activeElement).not.toBe(document.body);
    expect(onRemove).not.toHaveBeenCalled();
  });

  it('removes when Remove inside the question is pressed', async () => {
    const onRemove = vi.fn();
    render(<PartySheet open party={zorvan} onPatch={onPatch} onClose={onClose} onMove={onMove} canMoveDown onRemove={onRemove} />);
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  // Astra 13: opening a party to look at it or to change another field does not raise the keyboard over it.
  it('leaves the focus out of the name when an existing party is opened', async () => {
    render(<PartySheet open party={zorvan} onPatch={onPatch} onClose={onClose} onMove={onMove} canMoveDown onRemove={removeParty} />);
    const name = screen.getByRole('textbox', { name: 'Name' });
    expect(name).not.toHaveFocus();
    expect(name).not.toBe(document.activeElement);
  });

  // Being added is said by the register (adding), never guessed from an empty name.
  it('puts the focus in the name for a party being added', async () => {
    const fresh: Party = { id: 'p9', role: 'other_person', order: 2, name: '', aliases: [], description: '', roleChosen: false };
    render(<PartySheet open adding party={fresh} roleChosen={false} onPatch={onPatch} onClose={onClose} />);
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveFocus();
  });

  it('leaves the focus out of the name of an old party whose name is still empty, opened with Edit', async () => {
    const old: Party = { id: 'p8', role: 'other_person', order: 2, name: '', aliases: [], description: '', roleChosen: false };
    render(<PartySheet open party={old} roleChosen={false} onPatch={onPatch} onClose={onClose} />);
    const name = screen.getByRole('textbox', { name: 'Name' });
    expect(name).not.toHaveFocus();
    expect(document.activeElement).not.toBe(name);
  });

  // Astra 13: on a phone Remove takes a line of its own under Move up and Move down. The phone-only rule is the
  // --party-remove-basis token set in global.css; the button reads it, and its row still wraps.
  it('lays Remove out on its own line below Move up and Move down', () => {
    render(<PartySheet open party={zorvan} onPatch={onPatch} onClose={onClose} onMove={onMove} canMoveDown onRemove={removeParty} />);
    const remove = screen.getByRole('button', { name: 'Remove' });
    expect(remove.style.flexBasis).toBe('var(--party-remove-basis, auto)');
    const group = remove.parentElement!;
    expect(group.style.flexWrap).toBe('wrap');
    expect(within(group).getByRole('button', { name: 'Move up' })).toBeInTheDocument();
    expect(within(group).getByRole('button', { name: 'Move down' })).toBeInTheDocument();
  });
});
