// A diary at its entry cap says so in plain words and offers no press that does nothing.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MAX_DIARY_ENTRIES } from '@arzi/core/caseDiary';
import type { DiaryEntry } from '@arzi/core/caseDiary';
import { CaseDiaryPanel } from './CaseDiaryPanel';

const T1 = '2030-01-10T10:00:00.000Z';
const FULL_LINE = 'This diary is full. It keeps 200 entries, deleted ones included.';

const tombstone = (at: number): DiaryEntry => ({
  id: `e${at}`, hearingDate: null, orderNote: '', nextDate: null, courtOrJudge: '', toDo: '',
  createdAt: T1, updatedAt: T1, removedAt: T1,
});

const kept = (count: number): DiaryEntry[] => Array.from({ length: count }, (_, at) => tombstone(at));

const openPanel = async (): Promise<void> => {
  await userEvent.click(screen.getByRole('button', { name: 'Case diary' }));
};

const panelWith = (entries: DiaryEntry[], onAdd = vi.fn()) => (
  <CaseDiaryPanel entries={entries} legacy={{ nextDate: null, orderNote: '' }} undoableId={null}
    onAdd={onAdd} onChange={vi.fn()} onRemove={vi.fn()} onUndo={vi.fn()} />
);

describe('CaseDiaryPanel when the diary is full', () => {
  it('says the diary is full and offers no Add press at the cap, counting entries kept as removed', async () => {
    const onAdd = vi.fn();
    render(panelWith(kept(MAX_DIARY_ENTRIES), onAdd));
    await openPanel();
    expect(screen.getByText(FULL_LINE)).toBeInTheDocument();
    const add = screen.getByRole('button', { name: 'Add an entry' });
    expect(add).toBeDisabled();
    await userEvent.click(add);
    expect(onAdd).not.toHaveBeenCalled();
  });

  it('offers Add with no full line one entry below the cap', async () => {
    const onAdd = vi.fn();
    render(panelWith(kept(MAX_DIARY_ENTRIES - 1), onAdd));
    await openPanel();
    expect(screen.queryByText(FULL_LINE)).toBeNull();
    const add = screen.getByRole('button', { name: 'Add an entry' });
    expect(add).toBeEnabled();
    await userEvent.click(add);
    expect(onAdd).toHaveBeenCalledTimes(1);
  });
});
