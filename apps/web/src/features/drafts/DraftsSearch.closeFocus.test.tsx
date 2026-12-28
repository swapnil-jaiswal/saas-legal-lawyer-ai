// A draft marked Filed under the "Open" filter leaves the list when its Dates form is closed. The pressed button goes
// with the row, so the keyboard is given to the search box and not dropped on the page. Invented data only.
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import type { DraftMeta } from '@arzi/core/types';
import { DraftsSearch } from './DraftsSearch';

const t = (key: string, params?: Readonly<Record<string, string | number>>) => translate('en', key, params);

const meta = (id: string): DraftMeta => ({
  id, title: `Invented draft ${id}`, status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
  orderNote: '', paperSize: 'A4', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z',
  versions: { devA: 1 }, revision: 1, deleted: false,
});

const Harness = () => {
  const [drafts, setDrafts] = useState(() => [1, 2, 3, 4, 5, 6, 7, 8].map((n) => meta(`d${n}`)));
  return (
    <DraftsSearch drafts={drafts} today="2026-12-12" store={null} onOpen={() => undefined}
      onUpdateMeta={async (id, patch) => {
        setDrafts((held) => held.map((d) => (d.id === id ? { ...d, ...patch, revision: d.revision + 1 } : d)));
        return true;
      }}
      statuses={['in_progress', 'filed', 'archived']} t={t} />
  );
};

const narrowToOpen = () => {
  fireEvent.click(screen.getByRole('button', { name: t('design_e.filters', { count: 0 }) }));
  fireEvent.change(screen.getByLabelText(t('draft_search.state')), { target: { value: 'open' } });
};
const openDates = () => {
  const row = screen.getByRole('button', { name: 'Invented draft d1' }).closest('li')!;
  const toggle = within(row).getByRole('button', { name: t('polish_due_drafts.drafts.dates') });
  toggle.focus();
  fireEvent.click(toggle);
  return { row, toggle };
};
const setStatus = (row: HTMLElement, value: string) =>
  fireEvent.change(within(row).getByLabelText(t('drafts.field.status')), { target: { value } });

describe('closing Dates on a row that no longer answers the filter', () => {
  it.each(['filed', 'archived'])('gives the keyboard to the search box after %s', (status) => {
    render(<Harness />);
    narrowToOpen();
    const { row, toggle } = openDates();
    setStatus(row, status);
    toggle.focus();
    fireEvent.click(toggle);
    expect(screen.queryByRole('button', { name: 'Invented draft d1' })).toBeNull();
    expect(screen.getByLabelText(t('draft_search.label'))).toHaveFocus();
  });

  it('leaves the keyboard on Dates when the row stays', () => {
    render(<Harness />);
    narrowToOpen();
    const { toggle } = openDates();
    fireEvent.click(toggle);
    expect(toggle).toHaveFocus();
  });

  it('does not call up the search box after a tap that focused nothing', () => {
    render(<Harness />);
    narrowToOpen();
    const { row, toggle } = openDates();
    setStatus(row, 'filed');
    toggle.blur();
    fireEvent.click(toggle);
    expect(document.activeElement).toBe(document.body);
  });
});
