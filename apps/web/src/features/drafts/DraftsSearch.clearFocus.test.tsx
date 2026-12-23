// Clearing the search returns the keyboard to the search box instead of dropping the focus when the Clear button goes
// away. Invented data only.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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

describe('DraftsSearch Clear and the keyboard', () => {
  it('puts the focus back in the search box when Clear removes itself', async () => {
    render(
      <DraftsSearch drafts={[1, 2, 3, 4, 5, 6, 7, 8].map((n) => meta(`d${n}`))} today="2026-12-12" store={null}
        onOpen={vi.fn()} onUpdateMeta={vi.fn(async () => true)} statuses={['in_progress']} t={t} />,
    );
    const search = screen.getByLabelText(t('draft_search.label'));
    await userEvent.type(search, 'draft d1');
    const clear = screen.getByRole('button', { name: t('draft_search.clear') });
    await userEvent.click(clear);
    expect(clear).not.toBeInTheDocument();
    expect(search).toHaveValue('');
    expect(search).toHaveFocus();
  });
});
