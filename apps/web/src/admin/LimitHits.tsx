// Admin page: limits reached. Presentational only: every row comes in as a prop, newest first, then by email.
// Each row's own dry flag decides whether it reads "Would have stopped" or "Stopped"; ruleOn only decides the
// line under the heading. A row whose limit is unknown or whose numbers are damaged is skipped. On a phone each
// row becomes a card, as in AdvocateTable.
import { useId, useMemo, type FC } from 'react';
import type { LimitKind } from '@arzi/core/limits';
import { formatIst } from './AuditStrip';
import './LimitHits.css';

export interface LimitHit {
  email: string;
  limit: LimitKind;
  count: number;
  lastMs: number;
  dry: boolean;
}

export interface LimitHitsProps {
  rows: readonly LimitHit[];
  ruleOn: boolean;
}

/** The plain name of every limit kind. */
const LIMIT_NAMES: Record<LimitKind, string> = {
  period_dollars: 'Dollars of the allowance',
  period_drafts: 'Drafts of the allowance',
  period_days: 'Days of the allowance',
  paper_dollars: 'Dollars on one document',
  hour_dollars: 'Dollars in one hour',
  day_dollars: 'Dollars in one day',
  day_drafts: 'Drafts in one day',
};

/** The plain name of one limit kind, as the page shows it. */
export const limitKindName = (kind: LimitKind): string => LIMIT_NAMES[kind];

const isLimit = (value: unknown): value is LimitKind =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(LIMIT_NAMES, value);

const isWhole = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

const isEmail = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '' && value.includes('@');

/** A row is kept only when its limit is known and its numbers (and email and dry flag) are sound. */
const sound = (row: LimitHit): boolean =>
  isEmail(row.email) && isLimit(row.limit) && isWhole(row.count) && isWhole(row.lastMs)
  && typeof row.dry === 'boolean';

/** Newest first, then by email; a full tie keeps the caller's order. */
export const sortLimitHits = (rows: readonly LimitHit[]): LimitHit[] =>
  [...rows].sort((a, b) => {
    if (a.lastMs !== b.lastMs) return b.lastMs - a.lastMs;
    if (a.email < b.email) return -1;
    if (a.email > b.email) return 1;
    return 0;
  });

const shownRows = (rows: readonly LimitHit[]): LimitHit[] =>
  sortLimitHits(rows.filter((row) => sound(row)));

export const LimitHits: FC<LimitHitsProps> = ({ rows, ruleOn }) => {
  const headingId = useId();
  const shown = useMemo(() => shownRows(rows), [rows]);
  // The ticket said "Only a trial count: nobody was stopped." — true only while no row was really stopped. If a row
  // says "Stopped" (from when the rule was on), say what the rule off means from here on instead.
  const anyStopped = shown.some((row) => !row.dry);

  return (
    <section className="admin-limit-hits" aria-labelledby={headingId}>
      <h2 id={headingId} className="admin-limit-hits__title">Limits reached</h2>
      {!ruleOn ? (
        <p className="admin-limit-hits__note">
          {anyStopped
            ? 'The rule is off now: counts from now on are only a trial.'
            : 'Only a trial count: nobody was stopped.'}
        </p>
      ) : null}
      {shown.length === 0 ? (
        <p className="admin-limit-hits__empty">No limit has been reached.</p>
      ) : (
        <table className="admin-limit-hits__table">
          <caption>By advocate and limit</caption>
          <thead>
            <tr>
              <th scope="col">Advocate</th>
              <th scope="col">Limit</th>
              <th scope="col">Count</th>
              <th scope="col">Last time</th>
              <th scope="col">Result</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((row, index) => (
              <tr key={`${row.email}-${row.limit}-${String(row.lastMs)}-${String(index)}`} className="admin-limit-hits__row">
                <th scope="row">{row.email}</th>
                <td data-label="Limit">{limitKindName(row.limit)}</td>
                <td data-label="Count">{String(row.count)}</td>
                <td data-label="Last time">{formatIst(row.lastMs)}</td>
                <td data-label="Result">{row.dry ? 'Would have stopped' : 'Stopped'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
};
