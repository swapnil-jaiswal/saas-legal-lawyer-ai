// Choice for this test (not in the table): each due item is a list item (role listitem), grouped under a heading,
// inside the .due-list. Overdue stays a danger badge with the word; the date itself is in words (item 13), never
// YYYY-MM-DD, and the next court date is a second labelled date in words.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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

  it('puts an undated draft under No date set with a way to add a date', async () => {
    const onOpen = vi.fn();
    render(
      <DueList
        items={[meta('d1', 'Invented dated plea', '2026-12-12'), meta('d2', 'Invented undated plea', null)]}
        today="2026-12-12"
        onOpen={onOpen}
      />,
    );
    const noDate = sectionOf('No date set');
    expect(noDate).toHaveTextContent('Invented undated plea');
    const add = within(noDate).getByRole('button', { name: 'Add date' });
    expect(add.style.minHeight).toBe('44px');
    await userEvent.click(add);
    expect(onOpen).toHaveBeenCalledWith('d2', add);
  });

  it('leads each row with a bold 16 px date and event, then the serif 18 px title and a grey court line', () => {
    render(
      <DueList items={[{ ...meta('d1', 'Invented bail plea', '2026-12-12'), court: 'Invented High Court' }]} today="2026-12-12" onOpen={vi.fn()} />,
    );
    const lead = screen.getByText(/12 December 2026 · Due/);
    expect(lead.tagName).toBe('STRONG');
    expect(lead.style.fontSize).toBe('16px');
    expect(lead.textContent).toContain('Due');
    const title = screen.getByRole('button', { name: 'Invented bail plea' });
    expect(title.style.fontFamily).toBe('var(--font-serif)');
    expect(title.style.fontSize).toBe('18px');
    // The court stands in the grey 14 px line under the title.
    const court = screen.getByText(/Invented High Court/);
    expect(court.tagName).toBe('DIV');
    expect(court.style.fontSize).toBe('14px');
    expect(court).toHaveClass('muted');
  });

  it('does not repeat the most recently edited draft under Later while other drafts sit beside it', () => {
    const rows = [
      meta('old', 'Invented older writ', '2026-12-25'),
      meta('new', 'Invented newest writ', '2026-12-26'),
    ].map((row, index) => ({ ...row, updatedAt: index === 0 ? '2026-12-01T10:00:00.000Z' : '2026-12-02T10:00:00.000Z' }));
    // The Continue card above shows that draft with its own date (the shell says so), so Later does not repeat it.
    render(<DueList items={rows} today="2026-12-12" onOpen={vi.fn()} continueDated />);
    const later = sectionOf('Later');
    expect(later).toHaveTextContent('Invented older writ');
    expect(later).not.toHaveTextContent('Invented newest writ');
  });

  it('does not repeat the Continue draft under Later even as the only row there', () => {
    const rows = [meta('only', 'Invented only writ', '2026-12-26'), meta('soon', 'Invented soon plea', '2026-12-13')]
      .map((row) => ({ ...row, updatedAt: row.id === 'only' ? '2026-12-05T10:00:00.000Z' : '2026-12-01T10:00:00.000Z' }));
    render(<DueList items={rows} today="2026-12-12" onOpen={vi.fn()} continueDated />);
    expect(screen.queryByRole('heading', { name: 'Later' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Invented only writ' })).not.toBeInTheDocument();
    expect(sectionOf('This week')).toHaveTextContent('Invented soon plea');
  });

  it('keeps the dated row of the Continue draft when the Continue card does not show its date', () => {
    const rows = [meta('only', 'Invented only writ', '2026-12-26')];
    render(<DueList items={rows} today="2026-12-12" onOpen={vi.fn()} />);
    const later = sectionOf('Later');
    expect(within(later).getByRole('button', { name: 'Invented only writ' })).toBeInTheDocument();
    expect(later.textContent ?? '').toMatch(/26 December 2026/);
  });

  it('groups and sorts a matter by its earliest event: a hearing tomorrow is never under Later', () => {
    const rows = [
      // Work due next month, but a hearing tomorrow: the hearing decides.
      meta('hear', 'Invented hearing writ', '2027-01-20', '2026-12-13'),
      meta('week', 'Invented week appeal', '2026-12-15'),
      meta('far', 'Invented far writ', '2027-01-10'),
    ];
    render(<DueList items={rows} today="2026-12-12" onOpen={vi.fn()} />);
    const week = sectionOf('This week');
    expect(week).toHaveTextContent('Invented hearing writ');
    expect(sectionOf('Later')).not.toHaveTextContent('Invented hearing writ');
    // Soonest first within the group: the hearing tomorrow before the work due in three days.
    const titlesInWeek = within(week).getAllByRole('button').map((button) => button.textContent);
    expect(titlesInWeek).toEqual(['Invented hearing writ', 'Invented week appeal']);
    // The lead line names the hearing, the event that comes first, with its date in words.
    const lead = within(week).getAllByRole('listitem')[0]!.querySelector('strong');
    expect(lead?.textContent).toBe('13 December 2026 · Next hearing');
    expect(lead?.textContent).not.toMatch(ISO);
  });
});
