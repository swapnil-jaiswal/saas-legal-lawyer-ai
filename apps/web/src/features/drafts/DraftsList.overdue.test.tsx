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

  // Due, Week and the Tracker go by the nearer of the two dates; the list must not stay silent about the same draft.
  it.each([[null], ['2026-12-20']])('is shown when the next date has passed and the due date is %s', (dueDate) => {
    render(
      <DraftsList drafts={[meta({ dueDate, nextDate: '2026-12-11' })]} today="2026-12-12"
        onOpen={vi.fn()} onUpdateMeta={vi.fn()} statuses={statuses} />,
    );
    expect(screen.getByText('Overdue', shown)).toBeInTheDocument();
  });

  it.each(['filed', 'archived'] as const)('is not shown for a %s draft whose next date has passed', (status) => {
    render(
      <DraftsList drafts={[meta({ status, dueDate: null, nextDate: '2026-12-11' })]} today="2026-12-12"
        onOpen={vi.fn()} onUpdateMeta={vi.fn()} statuses={statuses} />,
    );
    expect(screen.queryByText('Overdue', shown)).not.toBeInTheDocument();
  });

  it('is not shown for a next date of today', () => {
    render(
      <DraftsList drafts={[meta({ dueDate: null, nextDate: '2026-12-12' })]} today="2026-12-12"
        onOpen={vi.fn()} onUpdateMeta={vi.fn()} statuses={statuses} />,
    );
    expect(screen.queryByText('Overdue', shown)).not.toBeInTheDocument();
  });

  it('is not shown for a stored date that is not a real day', () => {
    render(
      <DraftsList drafts={[meta({ dueDate: '2026-02-30', nextDate: '2026-02-29' })]} today="2026-03-03"
        onOpen={vi.fn()} onUpdateMeta={vi.fn()} statuses={statuses} />,
    );
    expect(screen.queryByText('Overdue', shown)).not.toBeInTheDocument();
  });
});
