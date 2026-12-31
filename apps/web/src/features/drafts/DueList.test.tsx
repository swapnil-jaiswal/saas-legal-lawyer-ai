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
    // Item 6 (changed on purpose): the date link is 44 px on a laptop and 48 px on a phone, through --tap-target.
    expect(add.style.minHeight).toBe('var(--tap-target, 44px)');
    await userEvent.click(add);
    expect(onOpen).toHaveBeenCalledWith('d2', add, 'brief');
  });

  // Phone round, item 9 (changed on purpose): the bold 16 px lead is now the row's one date line, "Work due <date> ·
  // <how near>", and the date is said once in the row.
  it('leads each row with one bold 16 px date line, then the serif 18 px title and a grey court line', () => {
    const { container } = render(
      <DueList items={[{ ...meta('d1', 'Invented bail plea', '2026-12-12'), court: 'Invented High Court' }]} today="2026-12-12" onOpen={vi.fn()} />,
    );
    // Final design check, item 5(c): the relative phrase sits in its own nowrap span inside the same date line.
    const lead = dateLineOf('Invented bail plea');
    expect(lead?.textContent).toBe('Work due 12 December 2026 · today');
    expect(lead?.tagName).toBe('STRONG');
    expect(lead?.style.fontSize).toBe('1rem');
    expect(lead?.querySelector('.due-row__relative')?.textContent).toBe('today');
    expect(container.querySelectorAll('.due-row__date')).toHaveLength(1);
    expect(container.textContent?.match(/12 December 2026/g)).toHaveLength(1);
    const title = screen.getByRole('button', { name: 'Invented bail plea' });
    expect(title.style.fontFamily).toBe('var(--font-serif)');
    expect(title.style.fontSize).toBe('1.125rem');
    // The court stands in the grey 14 px line under the title.
    const court = screen.getByText(/Invented High Court/);
    expect(court.tagName).toBe('DIV');
    expect(court.style.fontSize).toBe('0.875rem');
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

  // Final design check, item 5(c): the relative phrase stays on one line ("in 4 days", never "in 4 / days").
  it('keeps the relative phrase in one nowrap span at the end of the date line', () => {
    const { container } = render(
      <DueList items={[meta('a', 'Invented far plea', '2026-12-16'), meta('b', 'Invented today plea', '2026-12-12')]}
        today="2026-12-12" onOpen={vi.fn()} />,
    );
    const far = dateLineOf('Invented far plea');
    const relative = far?.querySelector<HTMLElement>('.due-row__relative');
    expect(relative?.textContent).toBe('in 4 days');
    expect(relative?.style.whiteSpace).toBe('nowrap');
    expect(dateLineOf('Invented today plea')?.querySelector<HTMLElement>('.due-row__relative')?.style.whiteSpace).toBe('nowrap');
    // The phrase is the whole tail of the line after the separator, so no word of it can wrap away from the rest.
    expect(far?.textContent).toBe('Work due 16 December 2026 · in 4 days');
    // The Overdue badge keeps its own word and is not a relative phrase.
    expect(container.querySelectorAll('.due-row__relative')).toHaveLength(2);
  });

  // Final design check, item 5(b): a row with no date or hearing draws no date column at all. Review 23 (changed on
  // purpose): Urgent alone is not a date, so an undated Urgent row draws no column either; its badge sits beside the
  // title, and a dated Urgent row keeps the badge in its date column.
  it('draws a date column only on a row that has a date to put in it', () => {
    render(
      <DueList
        items={[
          meta('dated', 'Invented dated plea', '2026-12-12'),
          meta('hearing', 'Invented hearing plea', null, '2026-12-14'),
          meta('urgent', 'Invented urgent plea', null),
          meta('urgentDated', 'Invented urgent dated plea', '2026-12-13'),
          meta('bare', 'Invented bare plea', null),
        ].map((item) => (item.id.startsWith('urgent') ? { ...item, urgent: true } : item))}
        today="2026-12-12"
        onOpen={vi.fn()}
      />,
    );
    const rowOf = (title: string): HTMLElement => screen.getByRole('button', { name: title }).closest('li') as HTMLElement;
    expect(rowOf('Invented dated plea').querySelector('.due-row__when')).not.toBeNull();
    expect(rowOf('Invented hearing plea').querySelector('.due-row__when .due-row__hearing')).not.toBeNull();
    const urgentRow = rowOf('Invented urgent plea');
    expect(urgentRow.querySelector('.due-row__when')).toBeNull();
    const beside = urgentRow.querySelector('.due-row__matter > .badge--danger');
    expect(beside?.textContent).toBe('Urgent');
    // Beside the title: the element right after the title button, on its line.
    expect(screen.getByRole('button', { name: 'Invented urgent plea' }).nextElementSibling).toBe(beside);
    expect((beside as HTMLElement).style.marginLeft).toBe('8px');
    expect(urgentRow.querySelectorAll('.badge--danger')).toHaveLength(1);
    const datedUrgent = rowOf('Invented urgent dated plea');
    expect(datedUrgent.querySelector('.due-row__when .badge--danger')?.textContent).toBe('Urgent');
    expect(datedUrgent.querySelector('.due-row__matter .badge--danger')).toBeNull();
    // Nothing to say on the left: the column is gone, so no blank band sits over the title.
    expect(rowOf('Invented bare plea').querySelector('.due-row__when')).toBeNull();
    // The title is still there, with its grey type line and the date link, and no empty date column before it.
    expect(rowOf('Invented bare plea').textContent).toBe('Invented bare pleaWritAdd date');
  });

  // Final design check, item 5(d): the date links are 15 px sans, not bold serif, so the title is the row's one serif link.
  it('styles Add date and Change dates as 15 px sans links, leaving the serif title as the only serif link', () => {
    render(
      <DueList
        items={[meta('d1', 'Invented dated plea', '2026-12-12'), meta('d2', 'Invented undated plea', null)]}
        today="2026-12-12"
        onOpen={vi.fn()}
        onUpdateMeta={vi.fn()}
        statuses={['in_progress', 'filed']}
      />,
    );
    const title = screen.getByRole('button', { name: 'Invented dated plea' });
    const titleLink = screen.getByRole('button', { name: 'Invented undated plea' });
    for (const button of [title, titleLink]) {
      expect(button).toHaveClass('title-link');
      expect(button.style.fontFamily).toBe('var(--font-serif)');
      expect(button.style.fontSize).toBe('1.125rem');
      expect(button.style.fontWeight).toBe('600');
    }
    for (const name of ['Change dates', 'Add date']) {
      const link = screen.getByRole('button', { name });
      expect(link).not.toHaveClass('title-link');
      expect(link.style.fontSize).toBe('0.9375rem');
      expect(link.style.fontWeight).toBe('400');
      expect(link.style.fontFamily).not.toContain('Arzi Serif');
      expect(link.style.fontFamily).not.toContain('font-serif');
      expect(link.style.fontFamily).toContain('Arzi Sans');
      expect(link.style.color).toBe('var(--accent)');
      expect(link.style.textDecoration).toBe('underline');
      // Item 6 (changed on purpose): 44 px on a laptop, 48 px on a phone (--tap-target).
      expect(link.style.minHeight).toBe('var(--tap-target, 44px)');
    }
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
      // Changed on purpose (due dates fix): only fields whose save is not yet acknowledged travel again. The stored
      // date already came back stored, so toggling Urgent sends Urgent alone and cannot write an older date back
      // over a newer one saved from another tab.
      expect(onUpdateMeta).toHaveBeenLastCalledWith('d2', { urgent: true });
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

  // Follow-up after the phone round (review 20): a row opens the draft on the stage it was last on, which the shell
  // keeps on this device and hands in as `stageOf`; Brief without one. The stage is never read from the draft's meta.
  describe('the stage a row opens the draft on', () => {
    const STAGE_OF = (id: string) => (id === 'd1' ? 'draft' as const : 'brief' as const);

    it('passes the stage the shell kept for the draft to onOpen with the row as the opener', async () => {
      const onOpen = vi.fn();
      render(
        <DueList
          items={[meta('d1', 'Invented saved-stage plea', '2026-12-12'), meta('d2', 'Invented other plea', '2026-12-12')]}
          today="2026-12-12"
          onOpen={onOpen}
          stageOf={STAGE_OF}
        />,
      );
      const row = screen.getByRole('button', { name: 'Invented saved-stage plea' });
      await userEvent.click(row);
      expect(onOpen).toHaveBeenLastCalledWith('d1', row, 'draft');
      const other = screen.getByRole('button', { name: 'Invented other plea' });
      await userEvent.click(other);
      expect(onOpen).toHaveBeenLastCalledWith('d2', other, 'brief');
    });

    it('passes Brief when the shell keeps no stage, whatever an old record carries in its meta', async () => {
      const onOpen = vi.fn();
      // A record written by the build that kept the stage in the synced meta: the field is ignored.
      const old = { ...meta('d2', 'Invented odd-stage plea', '2026-12-12'), lastStage: 'check' } as DraftMeta;
      render(
        <DueList
          items={[meta('d1', 'Invented old plea', '2026-12-12'), old]}
          today="2026-12-12"
          onOpen={onOpen}
        />,
      );
      const oldRow = screen.getByRole('button', { name: 'Invented old plea' });
      await userEvent.click(oldRow);
      expect(onOpen).toHaveBeenLastCalledWith('d1', oldRow, 'brief');
      const oddRow = screen.getByRole('button', { name: 'Invented odd-stage plea' });
      await userEvent.click(oddRow);
      expect(onOpen).toHaveBeenLastCalledWith('d2', oddRow, 'brief');
    });
  });
});

// Review 30, Sol 2: at 640 px and up the row is two shrinkable tracks so a long title and the date stay side by side;
// the date column is capped, and an undated row (no date block) gives the whole row to the matter.
describe('dueList.css: the two tracks on a laptop', () => {
  it('gives the matter a zero basis it can shrink from and caps the date column at 640 px and up', async () => {
    const fs = await import(/* @vite-ignore */ ['node', 'fs'].join(':')) as { readFileSync(path: string): Uint8Array };
    const css = new TextDecoder('utf-8').decode(fs.readFileSync(`${process.cwd()}/apps/web/src/features/drafts/dueList.css`));
    const laptop = /@media screen and \(min-width: 640px\)\s*\{([\s\S]*)\}\s*$/.exec(css)?.[1] ?? '';
    const matter = /\.due-row__matter\s*\{([^}]*)\}/.exec(laptop)?.[1] ?? '';
    const when = /\.due-row__when\s*\{([^}]*)\}/.exec(laptop)?.[1] ?? '';
    expect(matter).toMatch(/flex:\s*1 1 0;/);
    expect(matter).toMatch(/min-width:\s*0;/);
    expect(when).toMatch(/max-width:\s*40%;/);
    expect(when).toMatch(/flex:\s*0 1 auto;/);
    // The phone stack keeps its own bases and date-first order (nothing here changes the base rules).
    expect(css).toMatch(/\.due-row__when\s*\{\s*flex:\s*1 1 220px;/);
    expect(css).toMatch(/\.due-row__matter\s*\{\s*flex:\s*1 1 260px;/);
  });
});
