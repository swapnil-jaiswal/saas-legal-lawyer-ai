// Choice for this test (not in the table): each due item is a list item (role listitem).
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { DraftMeta } from '@arzi/core/types';
import { DueList } from './DueList';

const meta = (id: string, title: string, dueDate: string): DraftMeta => ({
  id,
  title,
  status: 'in_progress',
  dueDate,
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

describe('DueList', () => {
  it('renders one row per item', () => {
    render(
      <DueList
        items={[meta('d1', 'Invented bail plea', '2026-12-13'), meta('d2', 'Invented appeal', '2026-12-14')]}
        today="2026-12-12"
        onOpen={vi.fn()}
      />,
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('labels an item due before today as Overdue', () => {
    render(<DueList items={[meta('d1', 'Invented bail plea', '2026-12-10')]} today="2026-12-12" onOpen={vi.fn()} />);
    expect(screen.getByText('Overdue')).toBeInTheDocument();
  });

  it('says Nothing due when empty', () => {
    render(<DueList items={[]} today="2026-12-12" onOpen={vi.fn()} />);
    expect(screen.getByText('Nothing due')).toBeInTheDocument();
  });
});
