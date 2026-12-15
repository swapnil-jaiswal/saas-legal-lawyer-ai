// The calendar paper kind and neutral reference: Hindi on the screen's words, English in the exported file and in the
// English screen, unchanged in both.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { translate } from '@arzi/core/i18n';
import type { DraftMeta } from '@arzi/core/types';
import { CalendarFilePanel } from './CalendarFilePanel';
import { calendarCasesOf, calendarItemsOf, paperKindOf } from './draftsCalendar';

const meta = (over: Partial<DraftMeta> = {}): DraftMeta => ({
  id: 'd1', title: 'Invented petition', status: 'in_progress', dueDate: null, urgent: false, nextDate: '2026-12-24',
  orderNote: '', paperSize: 'A4', docType: 'petition', court: 'Invented High Court',
  createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z',
  versions: { d: 1 }, revision: 1, deleted: false, ...over,
});

const hi = (key: string) => translate('hi', key);
const en = (key: string) => translate('en', key);

describe('calendar paper kind in Hindi and English', () => {
  it('names the paper kind in Hindi only when the screen asks for it', () => {
    expect(paperKindOf('petition')).toBe('Writ petition');
    expect(paperKindOf('petition', en)).toBe('Writ petition');
    expect(paperKindOf('petition', hi)).toBe(hi('doctype.title.petition'));
    expect(paperKindOf('', hi)).toBe(hi('doctype.title.petition'));
    expect(paperKindOf('first_appeal', hi)).toBe(hi('doctype.title.first_appeal'));
  });

  it('keeps the exported file English while the screen reference is Hindi', async () => {
    const save = vi.fn();
    const rows = [meta()];
    render(
      <CalendarFilePanel cases={calendarCasesOf(rows, hi)} items={calendarItemsOf(rows)}
        today="2026-12-13" stamp="2026-12-13T10:00:00.000Z" save={save} t={translate.bind(null, 'hi')} />,
    );
    const cases = calendarCasesOf(rows, hi);
    expect(cases[0]?.reference).toBe(`${hi('doctype.title.petition')}, case number not entered`);
    expect(cases[0]?.fileReference).toBe('Writ petition, case number not entered');
    await userEvent.click(screen.getByRole('button', { name: hi('calendar.save') }));
    const [, text] = save.mock.calls[0] as [string, string];
    expect(text).toContain('SUMMARY:Writ petition\\, case number not entered');
    expect(text).not.toContain(hi('doctype.title.petition'));
  });

  it('gives the English screen and the file without a language exactly the old words', () => {
    const rows = [meta()];
    expect(calendarCasesOf(rows)[0]?.reference).toBe('Writ petition, case number not entered');
    expect(calendarCasesOf(rows, en)[0]?.reference).toBe('Writ petition, case number not entered');
    expect(calendarCasesOf(rows, en)[0]?.fileReference).toBe('Writ petition, case number not entered');
  });
});
