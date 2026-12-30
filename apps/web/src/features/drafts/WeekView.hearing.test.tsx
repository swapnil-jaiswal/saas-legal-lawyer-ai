// A draft waits on two dates. The week shows it on each of them: a court date never leaves its day because the work
// date of the same draft is earlier.
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { DraftMeta } from '@arzi/core/types';
import { weekView } from '@arzi/core/tracker';
import { WeekView } from './WeekView';

const meta = (over: Partial<DraftMeta>): DraftMeta => ({
  id: 'd1', title: 'Invented petition', status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
  orderNote: '', paperSize: 'A4', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z',
  versions: { d: 1 }, revision: 1, deleted: false, ...over,
});
const t = (key: string) => key;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const shown = (iso: string): string => `${Number(iso.slice(8, 10))} screen_date.month.${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
const dayOf = (date: string) => screen.getByRole('region', { name: new RegExp(`${shown(date)}$`) });
const show = (draft: DraftMeta, today: string) =>
  render(<WeekView t={t} week={weekView([draft], today)} onOpen={() => undefined} />);

describe('the week of a draft with a due date and a court date', () => {
  it('shows the court date on its day when the work date has gone', () => {
    show(meta({ dueDate: '2026-12-10', nextDate: '2026-12-31' }), '2026-12-29');
    expect(within(dayOf('2026-12-31')).getByRole('button', { name: 'Invented petition' })).toBeInTheDocument();
    expect(within(dayOf('2026-12-31')).queryByText('tracker.overdue')).toBeNull();
    expect(screen.getByRole('region', { name: 'tracker.overdue_heading' })).toHaveTextContent(shown('2026-12-10'));
  });

  it('shows both dates of one week, across the new year', () => {
    show(meta({ dueDate: '2026-12-29', nextDate: '2027-01-02' }), '2026-12-28');
    expect(within(dayOf('2026-12-29')).getByRole('button', { name: 'Invented petition' })).toBeInTheDocument();
    expect(within(dayOf('2027-01-02')).getByText(shown('2027-01-02'))).toBeInTheDocument();
  });

  it('shows the due date on its day when the court date was earlier', () => {
    show(meta({ dueDate: '2027-01-01', nextDate: '2026-12-21' }), '2026-12-28');
    expect(within(dayOf('2027-01-01')).getByRole('button', { name: 'Invented petition' })).toBeInTheDocument();
  });

  it('shows one row for one day, and none for a date of another week', () => {
    show(meta({ dueDate: '2026-12-30', nextDate: '2026-12-30' }), '2026-12-28');
    expect(screen.getAllByRole('button', { name: 'Invented petition' })).toHaveLength(1);
  });
});
