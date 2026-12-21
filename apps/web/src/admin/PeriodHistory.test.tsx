// Past allowances table: every reason text, the empty line, 12 and 13+ rows with Show all, a running period with
// dashes, a zero-draft average, huge and non-finite values, newest-first order, a load error with Retry and a
// repeated click while busy. Dates are India time.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { PeriodHistory, type PeriodHistoryRow } from './PeriodHistory';

const DAY = 86_400_000;
const JAN_15_2030_IST = Date.UTC(2030, 0, 15, 6, 0); // 11:30 IST on 15 Jan 2030

const row = (over: Partial<PeriodHistoryRow> = {}): PeriodHistoryRow => ({
  n: 1,
  startMs: JAN_15_2030_IST,
  endedMs: JAN_15_2030_IST + 10 * DAY,
  reason: 'dollars',
  drafts: 3,
  spentMicroUsd: 1_500_000,
  activeDays: 4,
  ...over,
});

const renderHistory = (
  rows: PeriodHistoryRow[],
  options: { busy?: boolean; error?: string | null; onRetry?: () => void | Promise<void> } = {},
) => {
  const onRetry = vi.fn(options.onRetry ?? (() => {}));
  render(<PeriodHistory rows={rows} busy={options.busy ?? false} error={options.error ?? null} onRetry={onRetry} />);
  return { onRetry };
};

const bodyRows = (): HTMLElement[] => {
  const table = screen.getByRole('table');
  return within(table).getAllByRole('row').slice(1);
};

const cellsOf = (index: number): string[] =>
  within(bodyRows()[index] as HTMLElement).getAllByRole('rowheader').concat(within(bodyRows()[index] as HTMLElement).getAllByRole('cell'))
    .map((cell) => (cell.textContent ?? '').trim());

describe('PeriodHistory', () => {
  it('shows the heading and the empty line when there are no rows', () => {
    renderHistory([]);
    expect(screen.getByRole('heading', { name: 'Past allowances' })).toBeInTheDocument();
    expect(screen.getByText('No past allowance yet.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Show all/ })).not.toBeInTheDocument();
  });

  it('uses a real table with a caption and column and row scopes', () => {
    renderHistory([row()]);
    const table = screen.getByRole('table', { name: 'Past allowances' });
    for (const name of ['Period', 'From', 'To', 'Ended because', 'Drafts', 'Spent', 'Average per draft', 'Days used']) {
      expect(within(table).getByRole('columnheader', { name })).toHaveAttribute('scope', 'col');
    }
    expect(within(table).getByRole('rowheader')).toHaveAttribute('scope', 'row');
  });

  it('shows every reason text word for word', () => {
    const reasons = [
      ['dollars', 'Dollars used up'],
      ['drafts', 'Drafts used up'],
      ['days', 'Time was over'],
      ['renewed', 'Renewed early'],
      ['removed', 'Access removed'],
      ['switch', 'Rule changed'],
    ] as const;
    renderHistory(reasons.map(([reason], i) => row({ n: i + 1, startMs: JAN_15_2030_IST + i * DAY, reason })));
    const shown = bodyRows().map((r) => within(r).getAllByRole('cell')[2]?.textContent);
    // Newest first: the last reason given sits on top.
    expect(shown).toEqual([...reasons].reverse().map(([, text]) => text));
  });

  it('shows dates in India time and money with two decimals', () => {
    // 20:00 UTC on 14 Jan 2030 is 01:30 IST on 15 Jan 2030.
    renderHistory([row({ startMs: Date.UTC(2030, 0, 14, 20, 0), endedMs: Date.UTC(2030, 0, 25, 20, 0), drafts: 4, spentMicroUsd: 1_000_000, activeDays: 6 })]);
    expect(cellsOf(0)).toEqual(['1', '15 Jan 2030', '26 Jan 2030', 'Dollars used up', '4', '$1.00', '$0.25', '6']);
  });

  it('shows a dash for To and Ended because while a period is still running', () => {
    renderHistory([row({ endedMs: null, reason: null, drafts: 0, spentMicroUsd: 0, activeDays: 0 })]);
    expect(cellsOf(0)).toEqual(['1', '15 Jan 2030', '—', '—', '0', '$0.00', '—', '0']);
  });

  it('shows a dash for the average when there are no drafts', () => {
    renderHistory([row({ drafts: 0, spentMicroUsd: 2_500_000 })]);
    expect(cellsOf(0)).toEqual(['1', '15 Jan 2030', '25 Jan 2030', 'Dollars used up', '0', '$2.50', '—', '4']);
  });

  it('rounds the average to cents and never shows NaN, a minus sign or an empty cell', () => {
    renderHistory([
      row({ n: 3, startMs: JAN_15_2030_IST + 2 * DAY, drafts: 3, spentMicroUsd: 1_000_000 }),
      row({
        n: 2,
        startMs: JAN_15_2030_IST + DAY,
        drafts: Number.NaN,
        spentMicroUsd: -5_000_000,
        activeDays: -1,
      }),
      row({
        n: 1,
        startMs: JAN_15_2030_IST,
        endedMs: Number.POSITIVE_INFINITY,
        drafts: Number.POSITIVE_INFINITY,
        spentMicroUsd: Number.NaN,
        activeDays: Number.NaN,
      }),
    ]);
    expect(cellsOf(0)).toEqual(['3', '17 Jan 2030', '25 Jan 2030', 'Dollars used up', '3', '$1.00', '$0.33', '4']);
    expect(cellsOf(1)).toEqual(['2', '16 Jan 2030', '25 Jan 2030', 'Dollars used up', '—', '—', '—', '—']);
    expect(cellsOf(2)).toEqual(['1', '15 Jan 2030', '—', 'Dollars used up', '—', '—', '—', '—']);
    const text = screen.getByRole('table').textContent ?? '';
    expect(text).not.toMatch(/NaN|Infinity/);
    expect(text).not.toContain('-');
    for (const cell of cellsOf(1)) expect(cell).not.toBe('');
  });

  it('handles the largest values exactly', () => {
    renderHistory([
      row({
        n: 1,
        drafts: 1_000_000_000,
        spentMicroUsd: Number.MAX_SAFE_INTEGER,
        activeDays: Number.MAX_SAFE_INTEGER,
      }),
    ]);
    const cells = cellsOf(0);
    expect(cells[4]).toBe('1,00,00,00,000');
    expect(cells[5]).toBe('$9007199254.74');
    expect(cells[6]).toBe('$9.01');
    expect(cells[7]).toBe('9,00,71,99,25,47,40,991');
  });

  it('sorts newest first whatever order the rows come in', () => {
    renderHistory([
      row({ n: 2, startMs: JAN_15_2030_IST + 20 * DAY }),
      row({ n: 4, startMs: JAN_15_2030_IST + 60 * DAY }),
      row({ n: 1, startMs: JAN_15_2030_IST }),
      row({ n: 3, startMs: JAN_15_2030_IST + 40 * DAY }),
    ]);
    expect(bodyRows().map((r) => within(r).getByRole('rowheader').textContent)).toEqual(['4', '3', '2', '1']);
  });

  it('shows all 12 rows with no Show all button at 12 rows', () => {
    renderHistory(Array.from({ length: 12 }, (_, i) => row({ n: i + 1, startMs: JAN_15_2030_IST + i * DAY })));
    expect(bodyRows()).toHaveLength(12);
    expect(screen.queryByRole('button', { name: /Show all/ })).not.toBeInTheDocument();
  });

  it('shows the first 12 of 13 rows and Show all 13 reveals the rest', () => {
    renderHistory(Array.from({ length: 13 }, (_, i) => row({ n: i + 1, startMs: JAN_15_2030_IST + i * DAY })));
    expect(bodyRows()).toHaveLength(12);
    expect(bodyRows()[0]).toHaveTextContent('13');
    const more = screen.getByRole('button', { name: 'Show all 13' });
    fireEvent.click(more);
    expect(bodyRows()).toHaveLength(13);
    expect(screen.queryByRole('button', { name: 'Show all 13' })).not.toBeInTheDocument();
  });

  it('counts every row in Show all for many rows', () => {
    renderHistory(Array.from({ length: 40 }, (_, i) => row({ n: i + 1, startMs: JAN_15_2030_IST + i * DAY })));
    expect(bodyRows()).toHaveLength(12);
    fireEvent.click(screen.getByRole('button', { name: 'Show all 40' }));
    expect(bodyRows()).toHaveLength(40);
  });

  it('gives every cell a label for the phone card layout', () => {
    renderHistory([row()]);
    const cells = Array.from(screen.getByRole('table').querySelectorAll('tbody th, tbody td'));
    expect(cells.map((cell) => cell.getAttribute('data-label'))).toEqual([
      'Period', 'From', 'To', 'Ended because', 'Drafts', 'Spent', 'Average per draft', 'Days used',
    ]);
  });

  it('shows a load error as an alert with Retry and hides the empty line', () => {
    const { onRetry } = renderHistory([], { error: 'The list did not load. Retry is safe.' });
    expect(screen.getByRole('alert')).toHaveTextContent('The list did not load. Retry is safe.');
    expect(screen.queryByText('No past allowance yet.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('keeps the loaded rows under a load error and still offers Retry', () => {
    const { onRetry } = renderHistory([row()], { error: 'The list did not load.' });
    expect(screen.getByRole('alert')).toHaveTextContent('The list did not load.');
    expect(bodyRows()).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('disables Retry while busy and sends nothing on a click', () => {
    const { onRetry } = renderHistory([], { busy: true, error: 'The list did not load.' });
    const retry = screen.getByRole('button', { name: 'Retry' });
    expect(retry).toBeDisabled();
    fireEvent.click(retry);
    expect(onRetry).not.toHaveBeenCalled();
    expect(document.querySelector('.ph-history')?.getAttribute('aria-busy')).toBe('true');
  });

  it('sends one Retry however fast it is clicked while an answer is pending', async () => {
    let resolve!: () => void;
    const pending = new Promise<void>((done) => { resolve = done; });
    const onRetry = vi.fn(() => pending);
    render(<PeriodHistory rows={[]} busy={false} error="The list did not load." onRetry={onRetry} />);
    const retry = screen.getByRole('button', { name: 'Retry' });
    fireEvent.click(retry);
    fireEvent.click(retry);
    expect(onRetry).toHaveBeenCalledTimes(1);
    resolve();
    await waitFor(() => expect(retry).toBeEnabled());
    fireEvent.click(retry);
    expect(onRetry).toHaveBeenCalledTimes(2);
  });

  it('shows a dash for a damaged start time and puts it last', () => {
    renderHistory([
      row({ n: 1, startMs: Number.NaN, endedMs: null, reason: null }),
      row({ n: 2, startMs: JAN_15_2030_IST }),
    ]);
    expect(bodyRows().map((r) => within(r).getByRole('rowheader').textContent)).toEqual(['2', '1']);
    expect(cellsOf(1)[1]).toBe('—');
  });

  it('marks the section not busy when busy is false', () => {
    renderHistory([]);
    expect(document.querySelector('.ph-history')?.getAttribute('aria-busy')).toBe('false');
  });
});
