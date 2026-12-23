// A search that finds no draft says so once: the count and the no-match sentence are not two live status messages at
// the same time. Invented data only.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import type { DraftMeta } from '@arzi/core/types';
import { DraftsSearch } from './DraftsSearch';

const t = (key: string, params?: Readonly<Record<string, string | number>>) => translate('en', key, params);

const meta = (id: string): DraftMeta => ({
  id,
  title: `Invented draft ${id}`,
  status: 'in_progress',
  dueDate: null,
  urgent: false,
  nextDate: null,
  orderNote: '',
  paperSize: 'A4',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  versions: { devA: 1 },
  revision: 1,
  deleted: false,
});

describe('DraftsSearch messages while searching', () => {
  it('keeps one live status when no draft matches the search', () => {
    render(
      <DraftsSearch drafts={[1, 2, 3, 4, 5, 6, 7, 8].map((n) => meta(`d${n}`))} today="2026-12-12" store={null}
        onOpen={vi.fn()} onUpdateMeta={vi.fn(async () => true)} statuses={['in_progress']} t={t} />,
    );
    fireEvent.change(screen.getByLabelText(t('draft_search.label')), { target: { value: 'no such invented draft' } });
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent(t('draft_search.none'));
    // The count is still on the screen as words, just not a second live message.
    expect(screen.getByText(t('draft_search.count', { shown: 0, total: 8 }))).toBeInTheDocument();
  });

  it('keeps the count as the one live status while drafts do match', () => {
    render(
      <DraftsSearch drafts={[1, 2, 3, 4, 5, 6, 7, 8].map((n) => meta(`d${n}`))} today="2026-12-12" store={null}
        onOpen={vi.fn()} onUpdateMeta={vi.fn(async () => true)} statuses={['in_progress']} t={t} />,
    );
    fireEvent.change(screen.getByLabelText(t('draft_search.label')), { target: { value: 'draft d1' } });
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent(t('draft_search.count', { shown: 1, total: 8 }));
  });
});
