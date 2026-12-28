// The Tracker says Overdue beside the date that has gone, and never for a finished draft.
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { DraftMeta } from '@arzi/core/types';
import { trackerRows } from '@arzi/core/tracker';
import { TrackerTable } from './TrackerTable';

const meta = (over: Partial<DraftMeta>): DraftMeta => ({
  id: 'd1', title: 'Invented petition', status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
  orderNote: '', paperSize: 'A4', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z',
  versions: { d: 1 }, revision: 1, deleted: false, ...over,
});
const t = (key: string) => key;
const TODAY = '2026-12-29';
const cells = (draft: DraftMeta) => {
  render(<TrackerTable t={t} rows={trackerRows([draft], { status: draft.status }, TODAY)} today={TODAY}
    onOpen={() => undefined} />);
  const all = screen.getAllByRole('cell');
  return { due: all[4]!, next: all[5]! };
};

describe('the Overdue word in the Tracker', () => {
  it('stands beside the court date that has gone, not beside a due date still to come', () => {
    const { due, next } = cells(meta({ dueDate: '2027-01-10', nextDate: '2026-12-20' }));
    expect(due).not.toHaveTextContent('tracker.overdue');
    expect(next).toHaveTextContent('tracker.overdue');
  });

  it('does not stand in an empty due cell', () => {
    const { due, next } = cells(meta({ nextDate: '2026-12-20' }));
    expect(due).toHaveTextContent(/^$/);
    expect(next).toHaveTextContent('tracker.overdue');
  });

  it('stands beside the due date that has gone', () => {
    const { due, next } = cells(meta({ dueDate: '2026-12-28', nextDate: '2027-01-04' }));
    expect(due).toHaveTextContent('tracker.overdue');
    expect(next).not.toHaveTextContent('tracker.overdue');
  });

  it.each(['filed', 'archived'] as const)('never stands on a %s draft, as in the list of drafts', (status) => {
    const { due, next } = cells(meta({ status, dueDate: '2026-12-10', nextDate: '2026-12-20' }));
    expect(due).not.toHaveTextContent('tracker.overdue');
    expect(next).not.toHaveTextContent('tracker.overdue');
  });
});
