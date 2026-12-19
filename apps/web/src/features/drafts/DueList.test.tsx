// Choice for this test (not in the table): each due item is a list item (role listitem), grouped under a heading,
// inside the .due-list. Overdue stays a danger badge with the word and the exact date.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { DraftMeta } from '@arzi/core/types';
import { DueList } from './DueList';

const meta = (id: string, title: string, dueDate: string | null): DraftMeta => ({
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

const sectionOf = (heading: string): HTMLElement => {
  const h = screen.getByRole('heading', { name: heading });
  const section = h.closest('section');
  if (!section) throw new Error(`no section for ${heading}`);
  return section;
};

describe('DueList', () => {
  it('renders one row per item inside the due-list', () => {
    const { container } = render(
      <DueList
        items={[meta('d1', 'Invented bail plea', '2026-12-13'), meta('d2', 'Invented appeal', '2026-12-14')]}
        today="2026-12-12"
        onOpen={vi.fn()}
      />,
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(container.querySelector('.due-list')).not.toBeNull();
  });

  it('groups the rows as Overdue, Today, This week and Later by the given today', () => {
    render(
      <DueList
        items={[
          meta('overdue', 'Invented overdue plea', '2026-12-10'),
          meta('today', 'Invented today plea', '2026-12-12'),
          meta('week', 'Invented week appeal', '2026-12-15'),
          meta('later', 'Invented later writ', '2026-12-25'),
        ]}
        today="2026-12-12"
        onOpen={vi.fn()}
      />,
    );
    for (const heading of ['Overdue', 'Today', 'This week', 'Later']) {
      expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument();
    }
    expect(sectionOf('Overdue')).toHaveTextContent('Invented overdue plea');
    expect(sectionOf('Today')).toHaveTextContent('Invented today plea');
    expect(sectionOf('This week')).toHaveTextContent('Invented week appeal');
    expect(sectionOf('Later')).toHaveTextContent('Invented later writ');
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
  });

  it('shows no empty group heading', () => {
    render(<DueList items={[meta('d1', 'Invented today plea', '2026-12-12')]} today="2026-12-12" onOpen={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Overdue' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Later' })).not.toBeInTheDocument();
  });

  it('labels an item due before today as Overdue, in red with the word and its exact date', () => {
    render(<DueList items={[meta('d1', 'Invented bail plea', '2026-12-10')]} today="2026-12-12" onOpen={vi.fn()} />);
    const badge = screen.getByText('Overdue · 2026-12-10');
    expect(badge).toHaveClass('badge--danger');
    expect(screen.getByRole('heading', { name: 'Overdue' })).toBeInTheDocument();
  });

  it('keeps the exact date on every row', () => {
    render(
      <DueList
        items={[meta('d1', 'Invented bail plea', '2026-12-10'), meta('d2', 'Invented appeal', '2026-12-15')]}
        today="2026-12-12"
        onOpen={vi.fn()}
      />,
    );
    expect(screen.getByText('Overdue · 2026-12-10')).toBeInTheDocument();
    expect(screen.getByText(/2026-12-15/)).toBeInTheDocument();
  });

  it('says Nothing due in the empty state when empty', () => {
    const { container } = render(<DueList items={[]} today="2026-12-12" onOpen={vi.fn()} />);
    expect(screen.getByText('Nothing due')).toBeInTheDocument();
    expect(container.querySelector('.due-list .empty-state')).not.toBeNull();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });
});
