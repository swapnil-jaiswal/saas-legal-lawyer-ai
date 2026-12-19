// Choice for this test (not in the table): each due item is a list item (role listitem), grouped under a heading,
// inside the .due-list. Overdue stays a danger badge with the word; the date itself is in words (item 13), never
// YYYY-MM-DD, and the next court date is a second labelled date in words.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import type { DraftMeta } from '@arzi/core/types';
import { DueList } from './DueList';

const meta = (id: string, title: string, dueDate: string | null, nextDate: string | null = null): DraftMeta => ({
  id,
  title,
  status: 'in_progress',
  dueDate,
  urgent: false,
  nextDate,
  orderNote: '',
  paperSize: 'A4',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  versions: { devA: 1 },
  revision: 1,
  deleted: false,
});

const ISO = /\d{4}-\d{2}-\d{2}/;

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

  it('labels an item due before today as Overdue, in red with the word, and gives its date in words', () => {
    render(<DueList items={[meta('d1', 'Invented bail plea', '2026-12-10')]} today="2026-12-12" onOpen={vi.fn()} />);
    const overdue = sectionOf('Overdue');
    const badge = overdue.querySelector('.badge--danger');
    expect(badge).not.toBeNull();
    expect(badge?.textContent).toBe('Overdue');
    expect(within(overdue).getByText('Work due by 10 December 2026')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Overdue' })).toBeInTheDocument();
  });

  it('writes every due date in words and never as YYYY-MM-DD', () => {
    const { container } = render(
      <DueList
        items={[meta('d1', 'Invented bail plea', '2026-12-10'), meta('d2', 'Invented appeal', '2026-12-15')]}
        today="2026-12-12"
        onOpen={vi.fn()}
      />,
    );
    expect(screen.getByText('Work due by 10 December 2026')).toBeInTheDocument();
    expect(screen.getByText('Work due by 15 December 2026')).toBeInTheDocument();
    // Item 13: the dates of the cause list are words, never an ISO date in the text.
    expect(container.textContent).not.toMatch(ISO);
  });

  it('writes the next court date as a second labelled date in words, and leaves it out when there is none', () => {
    const { container } = render(
      <DueList
        items={[
          meta('d1', 'Invented bail plea', '2026-12-15', '2027-02-10'),
          meta('d2', 'Invented appeal', '2026-12-16'),
        ]}
        today="2026-12-12"
        onOpen={vi.fn()}
      />,
    );
    expect(screen.getByText('Next court date: 10 February 2027')).toBeInTheDocument();
    expect(screen.getAllByText(/^Next court date:/)).toHaveLength(1);
    expect(container.textContent).not.toMatch(ISO);
  });

  it('says Nothing due in the empty state when empty', () => {
    const { container } = render(<DueList items={[]} today="2026-12-12" onOpen={vi.fn()} />);
    expect(screen.getByText('Nothing due')).toBeInTheDocument();
    expect(container.querySelector('.due-list .empty-state')).not.toBeNull();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });
});
