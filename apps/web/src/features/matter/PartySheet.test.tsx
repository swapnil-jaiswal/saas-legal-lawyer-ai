// The party sheet's Remove asks once. Cancel unmounts the button that held the focus, so the focus goes back to
// Remove, never to the page body; Remove inside the question removes.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Party } from '@arzi/core/matter';
import { PartySheet } from './PartySheet';

const zorvan: Party = { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' };
const onPatch = vi.fn();
const onClose = vi.fn();
// The register passes Move as well: the sheet's own actions then hold Move up, Move down and Remove.
const onMove = vi.fn();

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
});
