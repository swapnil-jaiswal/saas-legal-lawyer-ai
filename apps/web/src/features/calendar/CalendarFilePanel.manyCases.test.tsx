// With several drafts in the list, each date says whose it is, so the advocate can untick the right one.
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { DraftMeta } from '@arzi/core/types';
import { CalendarFilePanel } from './CalendarFilePanel';
import { UiLangProvider } from '../../i18n/language';
import { translate } from '@arzi/core/i18n';
import { calendarCasesOf, calendarItemsOf } from './draftsCalendar';

const meta = (id: string, title: string): DraftMeta => ({
  id, title, status: 'in_progress', dueDate: null, urgent: false, nextDate: '2026-12-31', orderNote: '',
  paperSize: 'A4', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z',
  versions: { d: 1 }, revision: 1, deleted: false,
});
const panel = (drafts: DraftMeta[], save = vi.fn()) => {
  render(<CalendarFilePanel cases={calendarCasesOf(drafts)} items={calendarItemsOf(drafts)} today="2026-12-28"
    stamp="2026-12-28T10:00:00.000Z" save={save} />);
  return save;
};

describe('two hearings on one day in the list of dates', () => {
  it('names the draft beside each date, and the file still holds no title', () => {
    const save = panel([meta('a', 'Invented writ of Zorvan'), meta('b', 'आविष्कृत याचिका')]);
    fireEvent.click(screen.getByLabelText('2026-12-31 (next date) — आविष्कृत याचिका'));
    fireEvent.click(screen.getByRole('button', { name: 'Save as a calendar file' }));
    const text = save.mock.calls[0]![1] as string;
    expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(text).not.toContain('Zorvan');
  });

  it('keeps the short words when there is one draft', () => {
    panel([meta('a', 'Invented writ of Zorvan')]);
    expect(screen.getByLabelText('2026-12-31 (next date)')).toBeChecked();
  });

  it('names several untitled drafts apart in English', () => {
    const rows = [meta('a', 'Untitled draft'), meta('b', 'Untitled draft')];
    panel(rows);
    expect(screen.getByLabelText('2026-12-31 (next date) — Untitled draft 1')).toBeChecked();
    expect(screen.getByLabelText('2026-12-31 (next date) — Untitled draft 2')).toBeChecked();
  });

  it('names several untitled drafts apart in Hindi', () => {
    const rows = [meta('a', 'Untitled draft'), meta('b', 'Untitled draft')];
    const hi = translate.bind(null, 'hi');
    render(
      <UiLangProvider value="hi">
        <CalendarFilePanel cases={calendarCasesOf(rows, hi)} items={calendarItemsOf(rows)} today="2026-12-28"
          stamp="2026-12-28T10:00:00.000Z" save={vi.fn()} />
      </UiLangProvider>,
    );
    const one = hi('calendar.untitled_draft_number', { number: 1 });
    const two = hi('calendar.untitled_draft_number', { number: 2 });
    expect(screen.getByLabelText(new RegExp(`${one}$`))).toBeChecked();
    expect(screen.getByLabelText(new RegExp(`${two}$`))).toBeChecked();
  });
});
