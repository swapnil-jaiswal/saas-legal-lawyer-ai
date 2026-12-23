import { describe, expect, it } from 'vitest';
import { useState } from 'react';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { changeEntry } from '@arzi/core/caseDiary';
import type { DiaryEntry, DiaryEntryPatch } from '@arzi/core/caseDiary';
import { CaseDiaryPanel } from './CaseDiaryPanel';

const T1 = '2030-01-10T10:00:00.000Z';
const T2 = '2030-01-10T10:00:01.000Z';
const entry = (id: string, updatedAt: string): DiaryEntry => ({
  id, hearingDate: '2026-04-02', orderNote: '', nextDate: null, courtOrJudge: '', toDo: '',
  createdAt: T1, updatedAt, removedAt: null,
});

function LivePanel() {
  const [entries, setEntries] = useState<DiaryEntry[]>([entry('e1', T1), entry('e2', T2)]);
  const onChange = (id: string, patch: DiaryEntryPatch): void => {
    setEntries((current) => changeEntry(current, id, patch, '2030-01-10T10:00:09.000Z'));
  };
  return <CaseDiaryPanel entries={entries} legacy={{ nextDate: null, orderNote: '' }} undoableId={null}
    onAdd={() => undefined} onChange={onChange} onRemove={() => undefined} onUndo={() => undefined} />;
}

describe('CaseDiaryPanel row order while typing', () => {
  it('keeps the typed text and focus when editing an older entry on the same hearing date', async () => {
    render(<LivePanel />);
    await userEvent.click(screen.getByRole('button', { name: 'Case diary' }));
    const list = screen.getByRole('list', { name: 'Case diary entries' });
    const boxes = within(list).getAllByRole('textbox', { name: 'Order in short' });
    const second = boxes[1] as HTMLTextAreaElement;
    await userEvent.type(second, 'ab');
    const box = (at: number): HTMLTextAreaElement => within(screen.getByRole('list', { name: 'Case diary entries' }))
      .getAllByRole('textbox', { name: 'Order in short' })[at] as HTMLTextAreaElement;
    expect(box(1)).toBe(second);
    expect(second.value).toBe('ab');
    expect(document.activeElement).toBe(second);
    // Outside the list the last changed entry goes to the top of its date, and keeps its box.
    act(() => screen.getByRole('button', { name: 'Case diary' }).focus());
    expect(box(0)).toBe(second);
    expect(box(0).value).toBe('ab');
  });

  it('offers to bring back an entry that was deleted, and names its date', async () => {
    const undone: string[] = [];
    const gone = { ...entry('e2', T2), removedAt: T2 };
    render(<CaseDiaryPanel entries={[entry('e1', T1), gone]} legacy={{ nextDate: null, orderNote: '' }} undoableId="e2"
      onAdd={() => undefined} onChange={() => undefined} onRemove={() => undefined} onUndo={(id) => { undone.push(id); }} />);
    await userEvent.click(screen.getByRole('button', { name: 'Case diary' }));
    await userEvent.click(screen.getByRole('button', { name: /^Undo delete\s*2026-04-02$/ }));
    expect(undone).toEqual(['e2']);
  });

  it('gives a box whose stored id holds a space one whole DOM id', async () => {
    render(<CaseDiaryPanel entries={[entry('a b', T1)]} legacy={{ nextDate: null, orderNote: '' }} undoableId={null}
      onAdd={() => undefined} onChange={() => undefined} onRemove={() => undefined} onUndo={() => undefined} />);
    await userEvent.click(screen.getByRole('button', { name: 'Case diary' }));
    const box = screen.getByLabelText('Date of hearing');
    expect(box.id).not.toMatch(/\s/);
    for (const id of (box.getAttribute('aria-describedby') ?? '').split(' ')) expect(document.getElementById(id)).not.toBeNull();
  });
});
