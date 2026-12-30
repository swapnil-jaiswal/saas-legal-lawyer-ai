// Every date the diary panel shows or reads aloud is in words, never as a stored ISO date.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DiaryEntry } from '@arzi/core/caseDiary';
import type { CaseDiaryPanelProps } from './CaseDiaryPanel';
import { CaseDiaryPanel } from './CaseDiaryPanel';

const T1 = '2030-01-10T10:00:00.000Z';
const entry = (over: Partial<DiaryEntry> = {}): DiaryEntry => ({
  id: 'e1', hearingDate: '2026-04-02', orderNote: 'Matter adjourned.', nextDate: '2026-05-20', courtOrJudge: '',
  toDo: '', createdAt: T1, updatedAt: T1, removedAt: null, ...over,
});

const show = async (over: Partial<CaseDiaryPanelProps> = {}): Promise<ReturnType<typeof render>> => {
  const view = render(
    <CaseDiaryPanel entries={[entry()]} legacy={{ nextDate: '2026-03-01', orderNote: 'Last order on the list.' }}
      undoableId={null} onAdd={vi.fn()} onChange={vi.fn()} onRemove={vi.fn()} onUndo={vi.fn()} {...over} />,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Case diary' }));
  return view;
};

describe('CaseDiaryPanel dates in words', () => {
  it('reads the hearing date aloud in words, never as the stored ISO date', async () => {
    const { container } = await show();
    const row = screen.getAllByRole('listitem')[1]!;
    const del = within(row).getByRole('button', { name: 'Delete' });
    const describedBy = del.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy!)?.textContent).toBe('2 Apr 2026');
    expect(container.textContent).not.toContain('2026-04-02');
  });

  it('names the entry an undo brings back by its date in words', async () => {
    await show({ entries: [entry({ removedAt: T1 })], undoableId: 'e1' });
    expect(screen.getByRole('button', { name: /^Undo delete\s*2 Apr 2026$/ })).toBeInTheDocument();
  });
});
