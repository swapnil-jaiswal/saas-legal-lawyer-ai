import { afterEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { changeEntry } from '@arzi/core/caseDiary';
import type { DiaryEntry, DiaryEntryPatch } from '@arzi/core/caseDiary';
import { CaseDiaryPanel } from './CaseDiaryPanel';

const T1 = '2030-01-10T10:00:00.000Z';
const T2 = '2030-01-10T10:00:01.000Z';
const T3 = '2030-01-10T10:00:02.000Z';
const entry = (over: Partial<DiaryEntry> = {}): DiaryEntry => ({
  id: 'e1', hearingDate: '2026-04-02', orderNote: '', nextDate: null, courtOrJudge: '', toDo: '',
  createdAt: T1, updatedAt: T1, removedAt: null, ...over,
});

const duplicateKeyWarnings = (spy: { mock: { calls: unknown[][] } }): string[] =>
  spy.mock.calls
    .map((call) => call.map((part) => String(part)).join(' '))
    .filter((line) => line.includes('same key'));

const rows = (): HTMLElement[] => within(screen.getByRole('list', { name: 'Case diary entries' })).getAllByRole('listitem');

function LivePanel({ initial, legacy }: { initial: DiaryEntry[]; legacy: { nextDate: string | null; orderNote: string } }) {
  const [entries, setEntries] = useState<DiaryEntry[]>(initial);
  const onChange = (id: string, patch: DiaryEntryPatch): void => {
    setEntries((current) => changeEntry(current, id, patch, '2030-01-10T10:00:09.000Z'));
  };
  return <CaseDiaryPanel entries={entries} legacy={legacy} undoableId={null}
    onAdd={() => undefined} onChange={onChange} onRemove={() => undefined} onUndo={() => undefined} />;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('CaseDiaryPanel row keys and ids', () => {
  it('keeps a stored entry with id legacy apart from the legacy row while typing', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<LivePanel initial={[entry({ id: 'legacy', orderNote: '' })]}
      legacy={{ nextDate: null, orderNote: 'old note' }} />);
    await userEvent.click(screen.getByRole('button', { name: 'Case diary' }));
    expect(rows()).toHaveLength(2);
    const box = screen.getByRole('textbox', { name: 'Order in short' }) as HTMLTextAreaElement;
    await userEvent.type(box, 'ab');
    expect(box.value).toBe('ab');
    expect(document.activeElement).toBe(box);
    expect(duplicateKeyWarnings(errorSpy)).toEqual([]);
  });

  it('gives each of two entries that share an id its own key, DOM ids and Order in short label', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<CaseDiaryPanel entries={[entry({ id: 'e1', hearingDate: '2026-04-02', updatedAt: T1 }),
      entry({ id: 'e1', hearingDate: '2026-05-02', updatedAt: T2 })]}
      legacy={{ nextDate: null, orderNote: '' }} undoableId={T3}
      onAdd={() => undefined} onChange={() => undefined} onRemove={() => undefined} onUndo={() => undefined} />);
    await userEvent.click(screen.getByRole('button', { name: 'Case diary' }));
    expect(rows()).toHaveLength(2);
    expect(duplicateKeyWarnings(errorSpy)).toEqual([]);
    const ids = Array.from(document.querySelectorAll('[id]')).map((element) => element.id);
    expect(new Set(ids).size).toBe(ids.length);
    const boxes = screen.getAllByRole('textbox', { name: 'Order in short' });
    expect(boxes).toHaveLength(2);
    for (const row of rows()) {
      expect(within(row).getByRole('textbox', { name: 'Order in short' })).toBeInTheDocument();
    }
  });
});
