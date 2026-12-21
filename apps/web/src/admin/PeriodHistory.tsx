// Past allowances: the closed allowance periods of the admin page, newest first in a real table (a card per row on
// a phone). Presentational only: rows, busy, the load error and Retry come in as props, and the time is a prop (no
// clock here). Dates are India time, money is whole micro-dollars shown with two decimals, and anything that cannot
// be shown honestly (not a number, a minus, a ruined date) reads as a dash.
import { useMemo, useRef, useState, type FC } from 'react';
import { toIndiaTime } from '@arzi/core/indiaTime';
import './PeriodHistory.css';

export type PeriodEndReason = 'dollars' | 'drafts' | 'days' | 'renewed' | 'removed' | 'switch';

export interface PeriodHistoryRow {
  /** The allowance period's number, as the relay counts them. */
  n: number;
  /** When the period began, epoch milliseconds. */
  startMs: number;
  /** When it ended, epoch milliseconds, or null while it is still running. */
  endedMs: number | null;
  /** Why it ended, or null while it is still running. */
  reason: PeriodEndReason | null;
  drafts: number;
  spentMicroUsd: number;
  activeDays: number;
}

export interface PeriodHistoryProps {
  rows: PeriodHistoryRow[];
  busy: boolean;
  error: string | null;
  onRetry(): void | Promise<void>;
}

const DASH = '—';
const FIRST_SHOWN = 12;
const MICRO_PER_DOLLAR = 1_000_000n;
const CENT_MICRO = 10_000n;

const REASON_TEXT: Readonly<Record<PeriodEndReason, string>> = {
  dollars: 'Dollars used up',
  drafts: 'Drafts used up',
  days: 'Time was over',
  renewed: 'Renewed early',
  removed: 'Access removed',
  switch: 'Rule changed',
};

const MONTHS: readonly string[] = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

/** The Indian calendar day of an instant as `15 Jan 2030`, or a dash when there is no real time. */
const dayText = (ms: number | null): string => {
  if (ms === null || !Number.isFinite(ms)) return DASH;
  const india = toIndiaTime(ms);
  const year = india.getUTCFullYear();
  if (!Number.isFinite(year)) return DASH;
  const month = MONTHS[india.getUTCMonth()] ?? String(india.getUTCMonth() + 1);
  return `${india.getUTCDate()} ${month} ${year}`;
};

/** Micro-USD as dollars with two decimals, rounded to the nearest cent by whole numbers; a dash for a ruined amount. */
const usdText = (micro: number): string => {
  if (!Number.isFinite(micro) || micro < 0) return DASH;
  const rounded = Math.round(micro);
  if (!Number.isFinite(rounded) || rounded < 0) return DASH;
  const whole = BigInt(rounded);
  let dollars = whole / MICRO_PER_DOLLAR;
  const rest = whole % MICRO_PER_DOLLAR;
  let cents = (rest + CENT_MICRO / 2n) / CENT_MICRO;
  if (cents >= 100n) {
    dollars += 1n;
    cents = 0n;
  }
  return `$${dollars.toString()}.${cents.toString().padStart(2, '0')}`;
};

/** A whole count with Indian grouping; a dash for a ruined count or one too large to read exactly. */
const countText = (value: number): string => {
  if (!Number.isFinite(value) || value < 0 || value > Number.MAX_SAFE_INTEGER) return DASH;
  return Math.round(value).toLocaleString('en-IN', { maximumFractionDigits: 0 });
};

/** Spent per draft in micro-USD, or null when there is nothing honest to divide. */
const averageMicro = (spentMicroUsd: number, drafts: number): number | null => {
  if (!Number.isFinite(spentMicroUsd) || spentMicroUsd < 0) return null;
  if (!Number.isFinite(drafts) || drafts <= 0) return null;
  const average = spentMicroUsd / drafts;
  return Number.isFinite(average) ? average : null;
};

/** Newest first whatever order the rows arrive in; a ruined start time sinks to the end. */
const newestFirst = (rows: readonly PeriodHistoryRow[]): PeriodHistoryRow[] => {
  const key = (row: PeriodHistoryRow): number => (Number.isFinite(row.startMs) ? row.startMs : -Infinity);
  return [...rows].sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    if (ka === kb) return 0;
    return ka > kb ? -1 : 1;
  });
};

const reasonText = (reason: PeriodEndReason | null): string => (reason === null ? DASH : REASON_TEXT[reason]);

export const PeriodHistory: FC<PeriodHistoryProps> = ({ rows, busy, error, onRetry }) => {
  const [showAll, setShowAll] = useState(false);
  const retryingRef = useRef(false);
  const ordered = useMemo(() => newestFirst(rows), [rows]);
  const shown = showAll ? ordered : ordered.slice(0, FIRST_SHOWN);
  const more = ordered.length > FIRST_SHOWN;

  const retry = (): void => {
    if (busy || retryingRef.current) return;
    retryingRef.current = true;
    let answer: void | Promise<void>;
    try {
      answer = onRetry();
    } catch {
      retryingRef.current = false;
      return;
    }
    void Promise.resolve(answer).finally(() => { retryingRef.current = false; });
  };

  return (
    <section className="ph-history admin-section" aria-labelledby="ph-history-title" aria-busy={busy}>
      <h3 id="ph-history-title" className="admin-subtitle">Past allowances</h3>
      {error !== null ? (
        <div className="admin-failure" role="alert">
          <p className="admin-failure__text">{error}</p>
          <button type="button" className="admin-btn ph-actions__button" disabled={busy} onClick={retry}>
            Retry
          </button>
        </div>
      ) : null}
      {ordered.length === 0 ? (
        error === null ? <p className="admin-quiet">No past allowance yet.</p> : null
      ) : (
        <>
          <table className="admin-table ph-table">
            <caption className="ph-caption">Past allowances</caption>
            <thead>
              <tr>
                <th scope="col">Period</th>
                <th scope="col">From</th>
                <th scope="col">To</th>
                <th scope="col">Ended because</th>
                <th scope="col">Drafts</th>
                <th scope="col">Spent</th>
                <th scope="col">Average per draft</th>
                <th scope="col">Days used</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row, index) => {
                const average = averageMicro(row.spentMicroUsd, row.drafts);
                return (
                  <tr key={`${row.n}-${index}`}>
                    <th scope="row" data-label="Period">{countText(row.n)}</th>
                    <td data-label="From">{dayText(row.startMs)}</td>
                    <td data-label="To">{dayText(row.endedMs)}</td>
                    <td data-label="Ended because">{reasonText(row.reason)}</td>
                    <td data-label="Drafts">{countText(row.drafts)}</td>
                    <td data-label="Spent">{usdText(row.spentMicroUsd)}</td>
                    <td data-label="Average per draft">{average === null ? DASH : usdText(average)}</td>
                    <td data-label="Days used">{countText(row.activeDays)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {more && !showAll ? (
            <div className="ph-more">
              <button type="button" className="admin-btn ph-more__button" onClick={() => { setShowAll(true); }}>
                {`Show all ${ordered.length}`}
              </button>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
};
