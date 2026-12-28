// A row whose Dates form is open stays in a searched or filtered list, although the change being written in it no
// longer answers the search: the box would otherwise go away under the advocate's hands. Invented data only.
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import type { DraftMeta } from '@arzi/core/types';
import { DraftsSearch } from './DraftsSearch';

const t = (key: string, params?: Readonly<Record<string, string | number>>) => translate('en', key, params);

const meta = (id: string, over: Partial<DraftMeta> = {}): DraftMeta => ({
  id, title: `Invented draft ${id}`, status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
  orderNote: '', paperSize: 'A4', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z',
  versions: { devA: 1 }, revision: 1, deleted: false, ...over,
});

const Harness = () => {
  const [drafts, setDrafts] = useState(() => [meta('d1', { orderNote: 'adjourned' }),
    ...[2, 3, 4, 5, 6, 7, 8].map((n) => meta(`d${n}`, { nextDate: '2027-03-01' }))]);
  return (
    <DraftsSearch drafts={drafts} today="2026-12-12" store={null} onOpen={() => undefined}
      onUpdateMeta={async (id, patch) => {
        setDrafts((now) => now.map((d) => (d.id === id ? { ...d, ...patch, revision: d.revision + 1 } : d)));
        return true;
      }}
      statuses={['in_progress', 'filed']} t={t} />
  );
};

const openDates = () => {
  const row = screen.getByRole('button', { name: 'Invented draft d1' }).closest('li')!;
  const toggle = within(row).getByRole('button', { name: t('polish_due_drafts.drafts.dates') });
  fireEvent.click(toggle);
  return { row, toggle };
};
const search = (value: string) => fireEvent.change(screen.getByLabelText(t('draft_search.label')), { target: { value } });

describe('a row with its Dates open in a narrowed list', () => {
  it('stays while the note that the search found it by is rewritten, and goes once Dates is closed', () => {
    render(<Harness />);
    search('adjourned');
    const { row, toggle } = openDates();
    const note = within(row).getByLabelText(t('drafts.field.note'));
    fireEvent.change(note, { target: { value: 'adj' } });
    expect(note).toBeInTheDocument();
    fireEvent.change(note, { target: { value: 'next week' } });
    expect(within(row).getByLabelText(t('drafts.field.note'))).toHaveValue('next week');
    fireEvent.click(toggle);
    expect(screen.queryByRole('button', { name: 'Invented draft d1' })).toBeNull();
  });

  it('stays under "No next date" after the date is typed, so the note can follow', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: t('design_e.filters', { count: 0 }) }));
    fireEvent.change(screen.getByLabelText(t('draft_search.next_date')), { target: { value: 'none' } });
    const { row } = openDates();
    fireEvent.change(within(row).getByLabelText(t('drafts.field.next_date')), { target: { value: '2027-01-05' } });
    expect(row).toBeInTheDocument();
    expect(screen.getByText(t('draft_search.count', { shown: 1, total: 8 }))).toBeInTheDocument();
  });

  it('a new search drops it, and it does not come back with a search it never answered', () => {
    render(<Harness />);
    search('adjourned');
    openDates();
    search('draft d2');
    expect(screen.queryByRole('button', { name: 'Invented draft d1' })).toBeNull();
    search('nothing at all');
    expect(screen.queryByRole('button', { name: 'Invented draft d1' })).toBeNull();
  });
});
