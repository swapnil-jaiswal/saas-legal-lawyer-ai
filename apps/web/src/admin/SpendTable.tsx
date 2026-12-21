// Admin page: the two spending tables. Presentational only: every figure comes in as a prop and money is whole
// micro-USD (1 dollar = 1 000 000) shown with two decimals. Anything missing, negative or not a number reads as a
// dash, never NaN, a minus sign or an empty cell. The first table's column heads sort it (aria-sort on the sorted
// one); on a phone each row becomes a card, as in AdvocateTable. The second table is largest spend first.
import { useId, useMemo, useState, type FC } from 'react';
import './spendTable.css';

export interface SpendRow {
  email: string;
  spentMicroUsd: number;
  calls: number;
  drafts: number;
  daysSince: number | null;
  daysUsed: number;
  reached: string | null;
  /** Settled money of the current allowance, the same stretch of time that `drafts` counts. The average and the
   *  projection divide THIS by the drafts, never the month's money. Missing = the month's money. */
  allowanceSpentMicroUsd?: number;
}

export interface PaperSpend {
  name: string;
  calls: number;
  spentMicroUsd: number;
  drafts: number;
  /** As in SpendRow: the money that belongs to `drafts`. */
  allowanceSpentMicroUsd?: number;
}

/** The money that belongs to the counted drafts. */
const basis = (row: { spentMicroUsd: number; allowanceSpentMicroUsd?: number }): number =>
  row.allowanceSpentMicroUsd ?? row.spentMicroUsd;

export interface SpendSort {
  key: SpendSortKey;
  dir: 'asc' | 'desc';
}

export type SpendSortKey =
  | 'email'
  | 'spent'
  | 'calls'
  | 'drafts'
  | 'average'
  | 'projection'
  | 'days'
  | 'reached';

export interface SpendTableProps {
  rows: readonly SpendRow[];
  allowanceMicroUsd: number;
  papers: readonly PaperSpend[];
}

const DASH = '—';
const MICRO_PER_DOLLAR = 1_000_000;
const DRAFTS_BEFORE_PROJECTION = 5;

/** Whole micro-dollars as dollars with two decimals. Missing, negative and non-finite values read as a dash. */
const money = (micro: number | null): string => {
  if (micro === null || !Number.isFinite(micro) || micro < 0) return DASH;
  const shown = (micro / MICRO_PER_DOLLAR).toFixed(2);
  return shown === '-0.00' ? '$0.00' : `$${shown}`;
};

/** A plain count: never negative, never NaN. */
const countText = (value: number): string =>
  Number.isFinite(value) && value >= 0 ? String(value) : DASH;

/** Spend divided by drafts as money; a dash at no drafts (nothing to divide by). */
const average = (micro: number, drafts: number): string => {
  if (!Number.isFinite(micro) || micro < 0 || !Number.isFinite(drafts) || drafts <= 0) return DASH;
  return money(micro / drafts);
};

/** How many drafts the allowance would buy at this rate, one decimal; below five drafts it says it is too early. */
const draftsPer = (micro: number, drafts: number, allowanceMicro: number): string => {
  if (!Number.isFinite(drafts) || drafts < 0) return DASH;
  if (drafts < DRAFTS_BEFORE_PROJECTION) {
    return `Too early to say (${String(drafts)} of ${String(DRAFTS_BEFORE_PROJECTION)} drafts).`;
  }
  if (!Number.isFinite(micro) || micro <= 0) return DASH;
  if (!Number.isFinite(allowanceMicro) || allowanceMicro <= 0) return DASH;
  const value = (drafts * allowanceMicro) / micro;
  // A value this large no longer prints as plain digits; a dash is safer than an exponent nobody reads.
  if (!Number.isFinite(value) || value >= 1e21) return DASH;
  return `${value.toFixed(1)} drafts per ${money(allowanceMicro)}, based on ${String(drafts)} drafts.`;
};

/** Days since the period began and the days used; one day is singular. */
const daysText = (since: number | null, used: number): string => {
  if (since === null || !Number.isFinite(since) || since < 0) return DASH;
  if (!Number.isFinite(used) || used < 0) return DASH;
  const unit = since === 1 ? 'day' : 'days';
  return `${String(since)} ${unit} since the period began, used on ${String(used)}.`;
};

const reachedText = (reached: string | null): string =>
  reached === null || reached.trim() === '' ? DASH : reached;

type SortValue = number | string | null;

/** The value a column sorts by, or null when the cell shows a dash (those stay at the end either way). */
const sortValue = (row: SpendRow, key: SpendSortKey, allowanceMicro: number): SortValue => {
  switch (key) {
    case 'email':
      return row.email;
    case 'spent':
      return Number.isFinite(row.spentMicroUsd) && row.spentMicroUsd >= 0 ? row.spentMicroUsd : null;
    case 'calls':
      return Number.isFinite(row.calls) && row.calls >= 0 ? row.calls : null;
    case 'drafts':
      return Number.isFinite(row.drafts) && row.drafts >= 0 ? row.drafts : null;
    case 'average':
      return Number.isFinite(basis(row)) && basis(row) >= 0
        && Number.isFinite(row.drafts) && row.drafts > 0
        ? basis(row) / row.drafts
        : null;
    case 'projection':
      return Number.isFinite(row.drafts) && row.drafts >= DRAFTS_BEFORE_PROJECTION
        && Number.isFinite(basis(row)) && basis(row) > 0
        && Number.isFinite(allowanceMicro) && allowanceMicro > 0
        ? (row.drafts * allowanceMicro) / basis(row)
        : null;
    case 'days':
      return row.daysSince !== null && Number.isFinite(row.daysSince) && row.daysSince >= 0 ? row.daysSince : null;
    case 'reached':
      return row.reached !== null && row.reached.trim() !== '' ? row.reached : null;
  }
};

const sortSpendRows = (rows: readonly SpendRow[], sort: SpendSort, allowanceMicro: number): SpendRow[] => {
  const sign = sort.dir === 'asc' ? 1 : -1;
  return rows
    .map((row, index) => ({ row, index, value: sortValue(row, sort.key, allowanceMicro) }))
    .sort((a, b) => {
      if (a.value === null && b.value === null) return a.index - b.index;
      if (a.value === null) return 1;
      if (b.value === null) return -1;
      let diff: number;
      if (typeof a.value === 'number' && typeof b.value === 'number') {
        diff = a.value - b.value;
      } else {
        const left = String(a.value).toLowerCase();
        const right = String(b.value).toLowerCase();
        diff = left < right ? -1 : left > right ? 1 : 0;
      }
      return diff === 0 ? a.index - b.index : diff * sign;
    })
    .map((entry) => entry.row);
};

/** The spend a paper sorts by: a negative or non-finite figure already shows as a dash, so it counts as missing. */
const paperSpend = (paper: PaperSpend): number =>
  Number.isFinite(paper.spentMicroUsd) && paper.spentMicroUsd >= 0 ? paper.spentMicroUsd : Number.NEGATIVE_INFINITY;

/** Largest spend first; equal spend keeps the caller's order and a missing spend goes last. */
const sortPapers = (papers: readonly PaperSpend[]): PaperSpend[] =>
  papers
    .map((paper, index) => ({ paper, index }))
    .sort((a, b) => {
      const left = paperSpend(a.paper);
      const right = paperSpend(b.paper);
      if (left !== right) return right - left;
      return a.index - b.index;
    })
    .map((entry) => entry.paper);

interface Column {
  key: SpendSortKey;
  label: string;
}

export const SpendTable: FC<SpendTableProps> = ({ rows, allowanceMicroUsd, papers }) => {
  const headingId = useId();
  const [sort, setSort] = useState<SpendSort>({ key: 'spent', dir: 'desc' });

  const shown = useMemo(() => sortSpendRows(rows, sort, allowanceMicroUsd), [rows, sort, allowanceMicroUsd]);
  const shownPapers = useMemo(() => sortPapers(papers), [papers]);

  const allowanceLabel = `Drafts per ${money(allowanceMicroUsd)}`;
  const columns: readonly Column[] = [
    { key: 'email', label: 'Advocate' },
    { key: 'spent', label: 'Spent this month' },
    { key: 'calls', label: 'Calls' },
    { key: 'drafts', label: 'Drafts' },
    { key: 'average', label: 'Average per draft' },
    { key: 'projection', label: allowanceLabel },
    { key: 'days', label: 'Days' },
    { key: 'reached', label: 'Limit reached' },
  ];

  const totals = useMemo(() => {
    let spent = 0;
    let calls = 0;
    let drafts = 0;
    let forDrafts = 0;
    for (const row of rows) {
      spent += row.spentMicroUsd;
      forDrafts += basis(row);
      calls += row.calls;
      drafts += row.drafts;
    }
    return { spent, calls, drafts, forDrafts };
  }, [rows]);

  const toggle = (key: SpendSortKey): void => {
    setSort((current) => (current.key === key
      ? { key, dir: current.dir === 'asc' ? 'desc' : 'asc' }
      : { key, dir: 'asc' }));
  };

  if (rows.length === 0 && papers.length === 0) {
    return (
      <section className="admin-spend" aria-labelledby={headingId}>
        <h2 id={headingId} className="admin-spend__title">Spending</h2>
        <p className="admin-spend__empty">Nothing has been spent yet.</p>
      </section>
    );
  }

  return (
    <section className="admin-spend" aria-labelledby={headingId}>
      <h2 id={headingId} className="admin-spend__title">Spending</h2>

      {rows.length > 0 ? (
        <table className="admin-spend__table admin-spend__table--advocates">
          <caption>By advocate</caption>
          <thead>
            <tr>
              {columns.map((column) => {
                const active = sort.key === column.key;
                const ariaSort = active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined;
                return (
                  <th key={column.key} scope="col" aria-sort={ariaSort}>
                    <button
                      type="button"
                      className="admin-spend__sort"
                      onClick={() => { toggle(column.key); }}
                    >
                      {column.label}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {shown.map((row, index) => (
              <tr key={`${row.email}-${String(index)}`} className="admin-spend__row">
                <th scope="row">{row.email}</th>
                <td data-label="Spent this month">{money(row.spentMicroUsd)}</td>
                <td data-label="Calls">{countText(row.calls)}</td>
                <td data-label="Drafts">{countText(row.drafts)}</td>
                <td data-label="Average per draft">{average(basis(row), row.drafts)}</td>
                <td data-label={allowanceLabel}>{draftsPer(basis(row), row.drafts, allowanceMicroUsd)}</td>
                <td data-label="Days">{daysText(row.daysSince, row.daysUsed)}</td>
                <td data-label="Limit reached">{reachedText(row.reached)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="admin-spend__row admin-spend__row--total">
              <th scope="row">All advocates</th>
              <td data-label="Spent this month">{money(totals.spent)}</td>
              <td data-label="Calls">{countText(totals.calls)}</td>
              <td data-label="Drafts">{countText(totals.drafts)}</td>
              <td data-label="Average per draft">{average(totals.forDrafts, totals.drafts)}</td>
              <td data-label={allowanceLabel}>{draftsPer(totals.forDrafts, totals.drafts, allowanceMicroUsd)}</td>
              <td data-label="Days">{DASH}</td>
              <td data-label="Limit reached">{DASH}</td>
            </tr>
          </tfoot>
        </table>
      ) : null}
      {rows.length > 0 ? (
        <p className="admin-spend__note">
          Drafts, averages and days belong to the current allowance of each advocate. The average counts everything an
          advocate used in it: sections, corrections, summaries, reviews and questions.
        </p>
      ) : null}

      {papers.length > 0 ? (
        <table className="admin-spend__table admin-spend__table--papers">
          <caption>By paper</caption>
          <thead>
            <tr>
              <th scope="col">Paper</th>
              <th scope="col">Calls</th>
              <th scope="col">Spent</th>
              <th scope="col">Per draft</th>
            </tr>
          </thead>
          <tbody>
            {shownPapers.map((paper, index) => (
              <tr key={`${paper.name}-${String(index)}`} className="admin-spend__row">
                <th scope="row">{paper.name}</th>
                <td data-label="Calls">{countText(paper.calls)}</td>
                <td data-label="Spent">{money(paper.spentMicroUsd)}</td>
                <td data-label="Per draft">{average(basis(paper), paper.drafts)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </section>
  );
};
