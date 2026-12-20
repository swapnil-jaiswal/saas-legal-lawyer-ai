// Choice for this test (not in the table): each due item is a list item (role listitem), grouped under a heading,
// inside the .due-list. Overdue stays a danger badge with the word; the date itself is in words (item 13), never
// YYYY-MM-DD, and the next court date is a second labelled date in words.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

// The one date line of a row (phone round, item 9).
const dateLineOf = (title: string): HTMLElement | null =>
  screen.getByRole('button', { name: title }).closest('li')?.querySelector<HTMLElement>('.due-row__date') ?? null;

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
    // Item 9: the badge stands at the end of the row's one date line, after its date in words.
    expect(dateLineOf('Invented bail plea')?.textContent).toBe('Work due 10 December 2026 · Overdue');
    expect(dateLineOf('Invented bail plea')?.contains(badge as Node)).toBe(true);
    expect(within(overdue).getAllByText(/10 December 2026/)).toHaveLength(1);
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
    expect(dateLineOf('Invented bail plea')?.textContent).toBe('Work due 10 December 2026 · Overdue');
    expect(dateLineOf('Invented appeal')?.textContent).toBe('Work due 15 December 2026 · in 3 days');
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

  // Phone round, item 9 (changed on purpose): the bold 16 px lead is now the row's one date line, "Work due <date> ·
  // <how near>", and the date is said once in the row.
  it('leads each row with one bold 16 px date line, then the serif 18 px title and a grey court line', () => {
    const { container } = render(
      <DueList items={[{ ...meta('d1', 'Invented bail plea', '2026-12-12'), court: 'Invented High Court' }]} today="2026-12-12" onOpen={vi.fn()} />,
    );
    const lead = screen.getByText('Work due 12 December 2026 · today');
    expect(lead.tagName).toBe('STRONG');
    expect(lead.style.fontSize).toBe('16px');
    expect(container.querySelectorAll('.due-row__date')).toHaveLength(1);
    expect(container.textContent?.match(/12 December 2026/g)).toHaveLength(1);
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
    // Item 9 (changed on purpose): the row's date line is the work's due day; the hearing that put it under This week
    // stands on a line of its own under it, both in words.
    const first = within(week).getAllByRole('listitem')[0]!;
    expect(first.querySelector('.due-row__date')?.textContent).toBe('Work due 20 January 2027 · in 39 days');
    expect(first.querySelector('.due-row__hearing')?.textContent).toBe('Next court date: 13 December 2026');
    expect(first.textContent).not.toMatch(ISO);
  });

  it('gives a draft with only a hearing its hearing line and no work line', () => {
    const { container } = render(
      <DueList items={[meta('h', 'Invented hearing only', null, '2026-12-14')]} today="2026-12-12" onOpen={vi.fn()} />,
    );
    expect(container.querySelector('.due-row__date')).toBeNull();
    expect(container.querySelector('.due-row__hearing')?.textContent).toBe('Next court date: 14 December 2026');
    expect(container.textContent?.match(/14 December 2026/g)).toHaveLength(1);
  });

  it('says tomorrow and in N days on the date line, never Due by and never the date twice', () => {
    const { container } = render(
      <DueList items={[meta('a', 'Invented tomorrow plea', '2026-12-13'), meta('b', 'Invented far plea', '2026-12-16')]}
        today="2026-12-12" onOpen={vi.fn()} />,
    );
    expect(dateLineOf('Invented tomorrow plea')?.textContent).toBe('Work due 13 December 2026 · tomorrow');
    expect(dateLineOf('Invented far plea')?.textContent).toBe('Work due 16 December 2026 · in 4 days');
    expect(container.textContent).not.toMatch(/Work due by|Due in|· Due/);
  });

  describe('Add date opens the Dates form in a sheet', () => {
    const items = [meta('d1', 'Invented dated plea', '2026-12-12'), meta('d2', 'Invented undated plea', null)];
    const statuses = ['in_progress', 'filed'] as const;

    it('shows the same fields as the Drafts list, and opens no draft', async () => {
      const onOpen = vi.fn();
      const onUpdateMeta = vi.fn();
      render(<DueList items={items} today="2026-12-12" onOpen={onOpen} onUpdateMeta={onUpdateMeta} statuses={[...statuses]} />);
      const add = within(sectionOf('No date set')).getByRole('button', { name: 'Add date' });
      expect(add).toHaveAccessibleDescription('Invented undated plea');
      await userEvent.click(add);
      const sheet = screen.getByRole('dialog', { name: 'Dates: Invented undated plea' });
      for (const label of ['Status', 'Due date', 'Urgent', 'Next date', 'Note']) {
        expect(within(sheet).getByLabelText(new RegExp(`^${label}`))).toBeInTheDocument();
      }
      expect(onOpen).not.toHaveBeenCalled();
      expect(onUpdateMeta).not.toHaveBeenCalled();
    });

    // Review 15 (changed on purpose): there is no Save step. Each change is written as it is made, as the Drafts list's
    // form writes it, so nothing typed waits in the sheet for a press that Back or Close would skip.
    it('writes each change as it is made, with no Save step, and stays open', async () => {
      const onUpdateMeta = vi.fn(async () => true);
      render(<DueList items={items} today="2026-12-12" onOpen={vi.fn()} onUpdateMeta={onUpdateMeta} statuses={[...statuses]} />);
      await userEvent.click(screen.getByRole('button', { name: 'Add date' }));
      const sheet = screen.getByRole('dialog');
      expect(within(sheet).queryByRole('button', { name: 'Save dates' })).toBeNull();
      fireEvent.change(within(sheet).getByLabelText(/^Due date/), { target: { value: '2026-12-20' } });
      await waitFor(() => expect(onUpdateMeta).toHaveBeenCalledTimes(1));
      expect(onUpdateMeta).toHaveBeenLastCalledWith('d2', { dueDate: '2026-12-20' });
      await userEvent.click(within(sheet).getByLabelText(/^Urgent/));
      await waitFor(() => expect(onUpdateMeta).toHaveBeenCalledTimes(2));
      // Each write carries everything typed in this sheet so far, so a later write that is stored stores it all.
      expect(onUpdateMeta).toHaveBeenLastCalledWith('d2', { dueDate: '2026-12-20', urgent: true });
      expect(screen.getByRole('dialog')).toBe(sheet);
      await waitFor(() => expect(within(sheet).getByRole('status')).toHaveTextContent('Saved'));
    });

    it('has written what was typed by the time the sheet is closed with Close', async () => {
      const onUpdateMeta = vi.fn(async () => true);
      render(<DueList items={items} today="2026-12-12" onOpen={vi.fn()} onUpdateMeta={onUpdateMeta} statuses={[...statuses]} />);
      await userEvent.click(screen.getByRole('button', { name: 'Add date' }));
      const sheet = screen.getByRole('dialog');
      await userEvent.type(within(sheet).getByLabelText(/^Note/), 'Invented order note');
      await userEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      await waitFor(() => expect(onUpdateMeta).toHaveBeenLastCalledWith('d2', { orderNote: 'Invented order note' }));
    });

    it('marks a next date written in the sheet as the advocate\'s own', async () => {
      const onUpdateMeta = vi.fn(async () => true);
      render(<DueList items={items} today="2026-12-12" onOpen={vi.fn()} onUpdateMeta={onUpdateMeta} statuses={[...statuses]} />);
      await userEvent.click(screen.getByRole('button', { name: 'Add date' }));
      const sheet = screen.getByRole('dialog');
      fireEvent.change(within(sheet).getByLabelText(/^Next date/), { target: { value: '2026-12-21' } });
      await waitFor(() => expect(onUpdateMeta).toHaveBeenCalledWith('d2', { nextDate: '2026-12-21', nextDateFrom: 'advocate' }));
    });
  });
});
