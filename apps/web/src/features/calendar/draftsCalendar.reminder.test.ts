// The calendar file of the drafts list carries the reminder choice the same way: none by default, one alarm per
// event once the advocate ticks it, and nothing about the reminder is kept between openings.
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { DraftMeta } from '@arzi/core/types';
import { CalendarFilePanel } from './CalendarFilePanel';
import { calendarCasesOf, calendarItemsOf } from './draftsCalendar';

const ROWS: DraftMeta[] = [
  {
    id: 'd1', title: 'Invented petition', status: 'in_progress', dueDate: '2026-12-20', urgent: false,
    nextDate: '2026-12-24', orderNote: '', paperSize: 'A4', docType: 'petition', court: 'Invented High Court',
    createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z',
    versions: { d: 1 }, revision: 1, deleted: false,
  },
];
const CASES = calendarCasesOf(ROWS);
const ITEMS = calendarItemsOf(ROWS);
const TODAY = '2026-12-13';
const STAMP = '2026-12-13T10:00:00.000Z';
const LABEL = 'Remind me at 9 AM the day before';
const TRIGGER = 'TRIGGER;RELATED=START:-PT15H';
const save = vi.fn();

const openPanel = () => render(createElement(CalendarFilePanel, {
  cases: CASES, items: ITEMS, today: TODAY, stamp: STAMP, save,
}));

describe('drafts list calendar file and the reminder', () => {
  it('has no alarm by default and one alarm per event when the box is ticked', () => {
    save.mockClear();
    const first = openPanel();
    const box = screen.getByLabelText(LABEL);
    expect(box).not.toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Save as a calendar file' }));
    const [, plain] = save.mock.calls[0] as [string, string];
    expect(plain).not.toContain('BEGIN:VALARM');
    const eventCount = plain.split('BEGIN:VEVENT').length - 1;
    expect(eventCount).toBe(2);

    fireEvent.click(box);
    expect(box).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Save as a calendar file' }));
    const [, withAlarm] = save.mock.calls[1] as [string, string];
    const alarms = withAlarm.split('BEGIN:VALARM').slice(1).map((part) => part.split('END:VALARM')[0] ?? '');
    expect(alarms).toHaveLength(eventCount);
    for (const alarm of alarms) expect(alarm).toContain(TRIGGER);
    first.unmount();

    openPanel();
    expect(screen.getByLabelText(LABEL)).not.toBeChecked();
  });
});
