// Admin page LATER item (9): error counts by code, one row per UTC day. Codes and counts only, never content.
import type { FC } from 'react';
import type { ErrorDay } from '@arzi/core/apiAdminLater';
import type { ErrorCountsProps } from '../contractAdminLater';
import { formatIst } from './AuditStrip';

// The month names come from AuditStrip's formatIst (not edited): mid-month dates on the year 2000 read through it
// give the twelve short month names.
const MONTH_NAMES: readonly string[] = Array.from({ length: 12 }, (_, m) => {
  const parts = formatIst(Date.UTC(2000, m, 15, 12, 0)).split(', ')[0]?.split(' ') ?? [];
  return parts[1] ?? String(m + 1).padStart(2, '0');
});

/** A UTC day YYYY-MM-DD as `15 Jan 2030`. Anything else is shown as it came. */
export const formatDay = (day: string): string => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (match === null) return day;
  const month = MONTH_NAMES[Number(match[2]) - 1] ?? match[2];
  return `${Number(match[3])} ${month} ${match[1]}`;
};

const entryLines = (counts: ErrorDay['counts']): string[] =>
  Object.entries(counts).flatMap(([code, count]) =>
    count === undefined || count <= 0 ? [] : [`${code} × ${count}`]);

export const ErrorCounts: FC<ErrorCountsProps> = ({ days }) => {
  if (days.length === 0) return <p className="admin-quiet">No errors recorded.</p>;
  return (
    <table className="admin-table admin-errors">
      <thead>
        <tr>
          <th scope="col">Day (UTC)</th>
          <th scope="col">Errors</th>
        </tr>
      </thead>
      <tbody>
        {days.map((day) => (
          <tr key={day.day}>
            <th scope="row">{formatDay(day.day)}</th>
            <td>{entryLines(day.counts).join(', ')}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
};
