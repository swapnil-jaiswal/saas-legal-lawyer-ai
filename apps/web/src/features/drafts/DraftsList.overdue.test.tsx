// A filed or archived draft is a finished paper: a due date already gone is not something the advocate is late for, so
// the drafts list shows no overdue badge for it. A live draft with the same date still says it is overdue.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { DraftMeta, DraftStatus } from '@arzi/core/types';
import { DraftsList } from './DraftsList';

const statuses: DraftStatus[] = ['in_progress', 'ready', 'filed', 'archived'];

const meta = (over: Partial<DraftMeta> = {}): DraftMeta => ({
  id: 'd1',
  title: 'Invented writ petition',
  status: 'in_progress',
  dueDate: '2026-12-01',
  urgent: false,
  nextDate: null,
  orderNote: '',
  paperSize: 'A4',
  createdAt: '2026-11-01T10:00:00.000Z',
  updatedAt: '2026-11-01T10:00:00.000Z',
  versions: { devA: 1 },
  revision: 1,
  deleted: false,
  ...over,
});

const shown = { ignore: '[hidden], [hidden] *, script, style' };

describe('the overdue badge of a drafts list row', () => {
  it('is not shown for a filed draft whose due date has gone', () => {
    render(
      <DraftsList drafts={[meta({ id: 'f1', status: 'filed', dueDate: '2026-12-01' })]} today="2026-12-12"
        onOpen={vi.fn()} onUpdateMeta={vi.fn()} statuses={statuses} />,
    );
    expect(screen.queryByText('Overdue', shown)).not.toBeInTheDocument();
  });

  it('is not shown for an archived draft whose due date has gone', () => {
    render(
      <DraftsList drafts={[meta({ id: 'a1', status: 'archived', dueDate: '2026-12-01' })]} today="2026-12-12"
        onOpen={vi.fn()} onUpdateMeta={vi.fn()} statuses={statuses} />,
    );
    expect(screen.queryByText('Overdue', shown)).not.toBeInTheDocument();
  });

  it('is still shown for a draft in progress whose due date has gone', () => {
    render(
      <DraftsList drafts={[meta({ id: 'p1', status: 'in_progress', dueDate: '2026-12-01' })]} today="2026-12-12"
        onOpen={vi.fn()} onUpdateMeta={vi.fn()} statuses={statuses} />,
    );
    expect(screen.getByText('Overdue', shown)).toBeInTheDocument();
  });
});
