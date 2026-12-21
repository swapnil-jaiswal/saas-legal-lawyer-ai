// Admin spending chart: exact texts, 1, 28 and 31 days, all zero, one very high day with small bars still at
// least 1 px, a leap day, a gap in the days, the table view and back, the picture's sentence, money with two
// decimals and a dash for values that are not usable.
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { SpendChart, type SpendDay } from './SpendChart';

const DAY_MS = 86_400_000;
const pad2 = (value: number): string => String(value).padStart(2, '0');
const isoDay = (ms: number): string => {
  const date = new Date(ms);
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
};
const makeDays = (count: number, startMs: number, spent: (index: number) => number): SpendDay[] =>
  Array.from({ length: count }, (_, index) => ({
    day: isoDay(startMs + index * DAY_MS),
    spentMicroUsd: spent(index),
  }));

const MARCH_2026 = Date.UTC(2026, 2, 1);
const FEBRUARY_2026 = Date.UTC(2026, 1, 1);

const renderChart = (days: SpendDay[], notByDayMicroUsd = 0): ReturnType<typeof render> =>
  render(<SpendChart days={days} notByDayMicroUsd={notByDayMicroUsd} />);

const bars = (container: HTMLElement): SVGRectElement[] =>
  Array.from(container.querySelectorAll('svg rect'));

const dateLabels = (container: HTMLElement): string[] =>
  Array.from(container.querySelectorAll('.spend-chart__date')).map((node) => node.textContent ?? '');

const topAmount = (container: HTMLElement): string =>
  container.querySelector('.spend-chart__top-amount')?.textContent ?? '';

describe('SpendChart', () => {
  it('shows the heading and a one-day chart with that single date', () => {
    const days: SpendDay[] = [{ day: '2026-03-05', spentMicroUsd: 2_500_000 }];
    const { container } = renderChart(days);
    expect(screen.getByRole('heading', { level: 3, name: 'Spent per day (India time)' })).toBeInTheDocument();
    expect(bars(container)).toHaveLength(1);
    expect(dateLabels(container)).toEqual(['5 Mar 2026']);
    expect(topAmount(container)).toBe('$2.50');
    expect(container.querySelectorAll('.spend-chart__top-line')).toHaveLength(1);
    expect(screen.getByRole('img', {
      name: 'Spent $2.50 over 1 day, and the highest day was $2.50 on 5 Mar 2026.',
    })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show as a table' })).toBeInTheDocument();
  });

  it('draws 28 days and labels the first, middle and last date', () => {
    const days = makeDays(28, FEBRUARY_2026, (index) => (index + 1) * 1_000_000);
    const { container } = renderChart(days);
    expect(bars(container)).toHaveLength(28);
    expect(dateLabels(container)).toEqual(['1 Feb 2026', '14 Feb 2026', '28 Feb 2026']);
    expect(topAmount(container)).toBe('$28.00');
    expect(screen.getByRole('img', {
      name: 'Spent $406.00 over 28 days, and the highest day was $28.00 on 28 Feb 2026.',
    })).toBeInTheDocument();
  });

  it('draws 31 days and labels the first, middle and last date', () => {
    const days = makeDays(31, MARCH_2026, (index) => (index === 0 ? 5_000_000 : 1_000_000));
    const { container } = renderChart(days);
    expect(bars(container)).toHaveLength(31);
    expect(dateLabels(container)).toEqual(['1 Mar 2026', '16 Mar 2026', '31 Mar 2026']);
    expect(topAmount(container)).toBe('$5.00');
    expect(screen.getByRole('img', {
      name: 'Spent $35.00 over 31 days, and the highest day was $5.00 on 1 Mar 2026.',
    })).toBeInTheDocument();
  });

  it('shows the empty message when every day is zero or there are no days', () => {
    const zeroDays = makeDays(28, FEBRUARY_2026, () => 0);
    const view = renderChart(zeroDays);
    expect(screen.getByRole('heading', { level: 3, name: 'Spent per day (India time)' })).toBeInTheDocument();
    expect(screen.getByText('Nothing has been spent yet.')).toBeInTheDocument();
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    expect(view.container.textContent ?? '').not.toMatch(/NaN|-$|-\$/);
    view.unmount();

    const empty = renderChart([]);
    expect(screen.getByText('Nothing has been spent yet.')).toBeInTheDocument();
    expect(screen.queryByRole('img')).toBeNull();
    expect(empty.container.textContent ?? '').not.toContain('NaN');
  });

  it('shows only the not counted line when there are no days but money is not split by day', () => {
    renderChart([], 1_500_000);
    expect(screen.getByText('Not counted by day: $1.50.')).toBeInTheDocument();
    expect(screen.queryByText('Nothing has been spent yet.')).toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('keeps small bars at least 1 px tall next to one very high day', () => {
    const days = makeDays(31, MARCH_2026, (index) => (index === 10 ? 900_000_000_000 : 10_000));
    const { container } = renderChart(days);
    const drawn = bars(container);
    expect(drawn).toHaveLength(31);
    drawn.forEach((bar, index) => {
      const height = Number(bar.getAttribute('height'));
      expect(Number.isFinite(height)).toBe(true);
      if (index === 10) expect(height).toBeGreaterThan(1);
      else expect(height).toBeGreaterThanOrEqual(1);
      expect(Number(bar.getAttribute('y'))).toBeGreaterThanOrEqual(0);
    });
    expect(topAmount(container)).toBe('$900000.00');
    expect(screen.getByRole('img', {
      name: 'Spent $900000.30 over 31 days, and the highest day was $900000.00 on 11 Mar 2026.',
    })).toBeInTheDocument();
  });

  it('keeps the leap day 29 Feb 2024 as its own bar and row', () => {
    const days: SpendDay[] = [
      { day: '2024-02-28', spentMicroUsd: 1_000_000 },
      { day: '2024-02-29', spentMicroUsd: 2_000_000 },
      { day: '2024-03-01', spentMicroUsd: 3_000_000 },
    ];
    const { container } = renderChart(days);
    expect(bars(container)).toHaveLength(3);
    expect(dateLabels(container)).toEqual(['28 Feb 2024', '29 Feb 2024', '1 Mar 2024']);
    expect(screen.getByRole('img', {
      name: 'Spent $6.00 over 3 days, and the highest day was $3.00 on 1 Mar 2024.',
    })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show as a table' }));
    const table = screen.getByRole('table', { name: 'Spent per day (India time)' });
    const leapRow = within(table).getByRole('rowheader', { name: '29 Feb 2024' }).closest('tr');
    expect(leapRow).not.toBeNull();
    expect(leapRow?.textContent ?? '').toContain('$2.00');
  });

  it('fills a gap in the days with a zero day and sorts unordered days', () => {
    const days: SpendDay[] = [
      { day: '2026-03-01', spentMicroUsd: 2_000_000 },
      { day: '2026-03-03', spentMicroUsd: 4_000_000 },
    ];
    const view = renderChart(days);
    const drawn = bars(view.container);
    expect(drawn).toHaveLength(3);
    expect(Number(drawn[1]?.getAttribute('height'))).toBe(0);
    expect(dateLabels(view.container)).toEqual(['1 Mar 2026', '2 Mar 2026', '3 Mar 2026']);
    expect(screen.getByRole('img', {
      name: 'Spent $6.00 over 3 days, and the highest day was $4.00 on 3 Mar 2026.',
    })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show as a table' }));
    const table = screen.getByRole('table', { name: 'Spent per day (India time)' });
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(4);
    expect(rows[2]?.textContent ?? '').toContain('2 Mar 2026');
    expect(rows[2]?.textContent ?? '').toContain('$0.00');
    view.unmount();

    const reversed = renderChart([...days].reverse());
    expect(dateLabels(reversed.container)).toEqual(['1 Mar 2026', '2 Mar 2026', '3 Mar 2026']);
    expect(screen.getByRole('img', {
      name: 'Spent $6.00 over 3 days, and the highest day was $4.00 on 3 Mar 2026.',
    })).toBeInTheDocument();
  });

  it('swaps to a real table and back, keeping the keyboard on the button', () => {
    const days = makeDays(3, MARCH_2026, (index) => (index + 1) * 1_000_000);
    const { container } = renderChart(days, 1_500_000);
    expect(screen.getByText('Not counted by day: $1.50.')).toBeInTheDocument();
    const button = screen.getByRole('button', { name: 'Show as a table' });
    button.focus();
    fireEvent.click(button);
    expect(button).toHaveFocus();
    expect(button).toHaveTextContent('Show as a chart');
    expect(screen.queryByRole('img')).toBeNull();
    const table = screen.getByRole('table', { name: 'Spent per day (India time)' });
    expect(within(table).getByText('Spent per day (India time)')).toBeInTheDocument();
    const dayHead = within(table).getByRole('columnheader', { name: 'Day' });
    const spentHead = within(table).getByRole('columnheader', { name: 'Spent' });
    expect(dayHead).toHaveAttribute('scope', 'col');
    expect(spentHead).toHaveAttribute('scope', 'col');
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(4);
    const firstRowHead = within(table).getByRole('rowheader', { name: '1 Mar 2026' });
    expect(firstRowHead).toHaveAttribute('scope', 'row');
    expect(rows[1]?.textContent ?? '').toContain('$1.00');
    expect(rows[3]?.textContent ?? '').toContain('3 Mar 2026');
    expect(rows[3]?.textContent ?? '').toContain('$3.00');
    expect(screen.getByText('Not counted by day: $1.50.')).toBeInTheDocument();
    expect(container.querySelectorAll('svg')).toHaveLength(0);

    fireEvent.click(button);
    expect(button).toHaveFocus();
    expect(button).toHaveTextContent('Show as a table');
    expect(screen.getByRole('img', {
      name: 'Spent $6.00 over 3 days, and the highest day was $3.00 on 3 Mar 2026.',
    })).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('the picture sentence names the total and the earliest highest day', () => {
    const days: SpendDay[] = [
      { day: '2026-03-01', spentMicroUsd: 3_000_000 },
      { day: '2026-03-02', spentMicroUsd: 5_000_000 },
      { day: '2026-03-03', spentMicroUsd: 5_000_000 },
    ];
    renderChart(days);
    expect(screen.getByRole('img', {
      name: 'Spent $13.00 over 3 days, and the highest day was $5.00 on 2 Mar 2026.',
    })).toBeInTheDocument();
  });

  it('shows the not counted line only when it is above zero', () => {
    const days = makeDays(3, MARCH_2026, () => 1_000_000);
    const view = renderChart(days, 1_500_000);
    expect(screen.getByText('Not counted by day: $1.50.')).toBeInTheDocument();
    view.unmount();
    renderChart(days, 0);
    expect(screen.queryByText(/Not counted by day/)).toBeNull();
  });

  it('shows a dash, never NaN, a minus sign or an empty cell', () => {
    const days: SpendDay[] = [
      { day: '2026-03-01', spentMicroUsd: 1_500_000 },
      { day: '2026-03-02', spentMicroUsd: Number.NaN },
      { day: '2026-03-03', spentMicroUsd: -2_000_000 },
    ];
    const view = renderChart(days);
    expect(view.container.innerHTML).not.toContain('NaN');
    expect(screen.getByRole('img', {
      name: 'Spent $1.50 over 3 days, and the highest day was $1.50 on 1 Mar 2026.',
    })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show as a table' }));
    const table = screen.getByRole('table', { name: 'Spent per day (India time)' });
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(4);
    const firstCells = within(rows[1] as HTMLElement).getAllByRole('cell');
    const badCells = within(rows[2] as HTMLElement).getAllByRole('cell');
    const negativeCells = within(rows[3] as HTMLElement).getAllByRole('cell');
    expect(firstCells[0]?.textContent).toBe('$1.50');
    expect(badCells[0]?.textContent).toBe('—');
    expect(negativeCells[0]?.textContent).toBe('—');
    for (const row of rows.slice(1)) {
      for (const cell of within(row as HTMLElement).getAllByRole('cell')) {
        expect(cell.textContent ?? '').not.toBe('');
      }
    }
    const tableText = table.textContent ?? '';
    expect(tableText).not.toContain('NaN');
    expect(tableText).not.toMatch(/-[$0-9]/);
  });

  it('shows the largest values with two decimals and no NaN', () => {
    const days: SpendDay[] = [{ day: '2026-03-05', spentMicroUsd: Number.MAX_SAFE_INTEGER }];
    const view = renderChart(days, 9_000_000_000_000);
    expect(topAmount(view.container)).toBe('$9007199254.74');
    expect(screen.getByText('Not counted by day: $9000000.00.')).toBeInTheDocument();
    expect(view.container.innerHTML).not.toContain('NaN');
    fireEvent.click(screen.getByRole('button', { name: 'Show as a table' }));
    const table = screen.getByRole('table', { name: 'Spent per day (India time)' });
    expect(within(table).getByRole('cell', { name: '$9007199254.74' })).toBeInTheDocument();
  });

  it('repeated clicks on the toggle keep the view in step', () => {
    const days = makeDays(3, MARCH_2026, () => 1_000_000);
    const view = renderChart(days);
    const button = screen.getByRole('button', { name: 'Show as a table' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByRole('img')).toBeInTheDocument();
    fireEvent.click(button);
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(view.container.querySelectorAll('table')).toHaveLength(1);
  });
});
