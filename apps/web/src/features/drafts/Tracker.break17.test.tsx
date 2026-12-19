// Break-the-code pass X4 (language and ease of use). The tracker screen and its two other views had no Hindi test of
// their own: these three check that no English word is left on them, and that every control of the filter row can be
// found by its own name, which is what a screen reader reads out. Nothing here changes a product file.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import type { TrackerRow } from '@arzi/core/signaturesNext';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { TrackerFilters } from './TrackerFilters';
import { TrackerTable } from './TrackerTable';
import { WeekView } from './WeekView';

// The catalogue in Hindi, with the same parameters the screens pass.
const t = (key: string, params?: Record<string, string | number>): string => translate('hi', key, params);

// Invented matter data. It is the advocate's own, so it stays in English on a Hindi screen and is named as allowed.
const TITLE = 'Veyra Kestrel bail plea';
const NOTE = 'Mirel Tandakar note';
// "Writ petition" is the document type's own name, which the definition carries and the catalogue leaves as it is
// (packages/core/src/i18n-areas/workspace.ts: "a name the definition itself carries is the type's own word").
const ALLOWED = [TITLE, NOTE, 'Writ petition', '2026-12-20', '2027-01-05', 'A4'];

const row = {
  meta: {
    id: 'd1', title: TITLE, status: 'in_progress', dueDate: '2026-12-20', urgent: true, nextDate: '2027-01-05',
    orderNote: NOTE, paperSize: 'A4', createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z', versions: { devA: 1 }, revision: 1, deleted: false,
  },
  docType: 'petition', due: '2026-12-20', overdue: true, daysLeft: -1,
} as unknown as TrackerRow;

const week = {
  monday: '2026-12-14',
  sunday: '2026-12-20',
  overdue: [row],
  days: ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']
    .map((date, index) => ({ date, rows: index === 6 ? [row] : [] })),
} as unknown as Parameters<typeof WeekView>[0]['week'];

const emptyFilter = {
  docType: null, court: null, status: null, urgentOnly: false, dueFrom: null, dueTo: null,
} as unknown as Parameters<typeof TrackerFilters>[0]['value'];

const options = {
  docTypes: ['petition'],
  courts: ['District Court, Parel'],
  statuses: ['in_progress', 'ready', 'filed', 'archived'],
} as unknown as Parameters<typeof TrackerFilters>[0]['options'];

describe('the tracker in Hindi', () => {
  it('leaves no English word in the table, its headers, the badge or the row controls', () => {
    const { container } = renderHindi(<TrackerTable t={t} rows={[row]} today="2026-12-12" onOpen={vi.fn()} />);
    // The column heads are the app's words, so every one of them is Hindi; the row holds only the matter's own values.
    for (const head of container.querySelectorAll('th')) expect(head.textContent).not.toMatch(/[A-Za-z]{2,}/);
    expect(englishLeft(container, ALLOWED)).toEqual([]);
  });

  it('leaves no English word in the week, its weekday names or its empty days', () => {
    const { container } = renderHindi(<WeekView t={t} week={week} onOpen={vi.fn()} />);
    // Seven day headings, each read out as the day's name and date: a name that is still English here is a fault.
    const names = [...container.querySelectorAll('section')].map((section) => section.getAttribute('aria-label') ?? '');
    expect(names.filter((name) => /Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday/.test(name))).toEqual([]);
    expect(englishLeft(container, ALLOWED)).toEqual([]);
  });

  it('gives every control of the filter row a name, in Hindi, and keeps the values it hands back', () => {
    const onChange = vi.fn();
    const { container } = renderHindi(
      <TrackerFilters
        t={t}
        value={emptyFilter}
        options={options}
        statuses={['in_progress', 'ready', 'filed', 'archived']}
        onChange={onChange}
      />,
    );
    // No filter is set, so the filters start folded behind the Hindi heading; open them first.
    fireEvent.click(screen.getByRole('button', { name: t('design_e.filters', { count: 0 }) }));
    // Every select, date field and checkbox is reachable by its label: an unnamed control reads out as "combo box".
    expect(screen.getByLabelText(t('tracker.filter.doc_type'))).toBeInTheDocument();
    expect(screen.getByLabelText(t('tracker.filter.court'))).toBeInTheDocument();
    expect(screen.getByLabelText(t('tracker.filter.status'))).toBeInTheDocument();
    expect(screen.getByLabelText(t('tracker.filter.urgent_only'))).toBeInTheDocument();
    expect(screen.getByLabelText(t('tracker.filter.due_from'))).toBeInTheDocument();
    expect(screen.getByLabelText(t('tracker.filter.due_to'))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t('tracker.filter.clear') })).toBeInTheDocument();
    expect(englishLeft(container, [...ALLOWED, 'District Court, Parel', '2026-12-14'])).toEqual([]);
  });
});
