// The count of the drafts list reads in the singular when the account holds one draft, and the list reads newest first.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import type { DraftMeta } from '@arzi/core/types';
import { DraftsList } from './DraftsList';

const meta = (id: string, title: string, updatedAt: string): DraftMeta => ({
  id, title, status: 'in_progress', dueDate: null, urgent: false, nextDate: null, orderNote: '', paperSize: 'A4',
  createdAt: '2026-12-01T10:00:00.000Z', updatedAt, versions: { devA: 1 }, revision: 1, deleted: false,
});

describe('the drafts list count and order', () => {
  it('reads the count in the singular for one draft and keeps the plural for more', () => {
    const t = (key: string, params?: Readonly<Record<string, string | number>>) => translate('en', key, params);
    expect(t('draft_search.count_one', { shown: 1, total: 1 })).toBe('1 of 1 draft');
    expect(t('draft_search.count', { shown: 1, total: 8 })).toBe('1 of 8 drafts');
    expect(t('draft_search.count_one', { shown: 1, total: 1 })).not.toBe('1 of 1 drafts');
  });

  it('shows the newest edited draft first, whatever order the store returns', () => {
    render(
      <DraftsList
        drafts={[
          meta('a', 'Invented oldest plea', '2026-12-01T10:00:00.000Z'),
          meta('b', 'Invented middle plea', '2026-12-05T10:00:00.000Z'),
          meta('c', 'Invented newest plea', '2026-12-09T10:00:00.000Z'),
        ]}
        today="2026-12-12" onOpen={vi.fn()} onUpdateMeta={vi.fn()} statuses={['in_progress']} />
    );
    const titles = screen.getAllByRole('listitem').map((row) => row.querySelector('.draft-row__open')?.getAttribute('aria-label'));
    expect(titles).toEqual(['Invented newest plea', 'Invented middle plea', 'Invented oldest plea']);
  });
});

describe('the drafts list order reads the instant, not the text of the stamp', () => {
  it('puts a stamp with milliseconds after the same second written without them', () => {
    render(
      <DraftsList
        drafts={[
          meta('a', 'Invented older plea', '2026-12-12T10:00:00Z'),
          meta('b', 'Invented later plea', '2026-12-12T10:00:00.500Z'),
        ]}
        today="2026-12-13" onOpen={vi.fn()} onUpdateMeta={vi.fn()} statuses={['in_progress']} />
    );
    const titles = screen.getAllByRole('listitem').map((row) => row.querySelector('.draft-row__open')?.getAttribute('aria-label'));
    expect(titles).toEqual(['Invented later plea', 'Invented older plea']);
  });
});
