// Admin spending: a plain inline SVG bar chart of the spend on each India day, with a light line at the top value
// and its amount, the first, middle and last date under it, and a button that swaps the picture for a real table
// and back. Presentational: days and the not-counted amount come in as props; nothing here fetches, stores or reads
// a clock. Money is whole micro-USD shown with two decimals, and a dash when a value cannot be shown.
import { useId, useState, type FC } from 'react';
import './SpendChart.css';

export interface SpendDay {
  /** India day, yyyy-mm-dd. */
  day: string;
  spentMicroUsd: number;
}

export interface SpendChartProps {
  /** At most 31 India days; a day left out between the first and the last counts as 0. */
  days: SpendDay[];
  notByDayMicroUsd: number;
}

const DASH = '—';
const DAY_MS = 86_400_000;
const MONTHS: readonly string[] = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Picture frame in SVG units; the SVG scales to the column width, so it never scrolls sideways at 360 px.
const WIDTH = 320;
const HEIGHT = 110;
const PAD_X = 6;
const PLOT_TOP = 20;
const PLOT_BOTTOM = 100;
const PLOT_HEIGHT = PLOT_BOTTOM - PLOT_TOP;

/** Micro-USD as dollars with two decimals. Not a usable amount: a dash, never NaN, a minus sign or nothing. */
const moneyText = (micro: number): string => {
  if (!Number.isFinite(micro) || micro < 0) return DASH;
  const cents = Math.round(micro / 10_000);
  if (!Number.isSafeInteger(cents)) return `$${(micro / 1_000_000).toFixed(2)}`;
  const whole = Math.floor(cents / 100);
  const fraction = String(cents % 100).padStart(2, '0');
  return `$${whole}.${fraction}`;
};

/** A day as the middle of its UTC date, or null when it is not a real yyyy-mm-dd date. */
const dayMs = (day: string): number | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (match === null) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const date = Number(match[3]);
  const ms = Date.UTC(year, month - 1, date);
  const back = new Date(ms);
  if (back.getUTCFullYear() !== year || back.getUTCMonth() !== month - 1 || back.getUTCDate() !== date) return null;
  return ms;
};

const isoFromMs = (ms: number): string => {
  const date = new Date(ms);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
};

/** A day yyyy-mm-dd as `5 Mar 2026`. Anything else is shown as it came, or a dash when empty. */
const formatDay = (day: string): string => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (match === null) return day === '' ? DASH : day;
  const month = MONTHS[Number(match[2]) - 1] ?? match[2];
  return `${Number(match[3])} ${month} ${match[1]}`;
};

interface Point {
  day: string;
  /** A usable amount for the picture: 0 for a value that is not a number above 0. */
  spentMicroUsd: number;
  /** The amount as it came, for the table: moneyText turns an unusable amount into a dash there. */
  shownMicroUsd: number;
}

/** A usable amount for the picture: a number above 0, else 0 (so a bar or a sum never becomes NaN). */
const clean = (micro: number): number => (Number.isFinite(micro) && micro > 0 ? micro : 0);

/** Sorted by day, one entry for every calendar day from the first to the last; missing days are 0. */
const series = (days: readonly SpendDay[]): Point[] => {
  const byMs = new Map<number, { clean: number; shown: number }>();
  for (const entry of days) {
    const ms = dayMs(entry.day);
    if (ms === null) continue;
    const seen = byMs.get(ms) ?? { clean: 0, shown: 0 };
    byMs.set(ms, { clean: seen.clean + clean(entry.spentMicroUsd), shown: seen.shown + entry.spentMicroUsd });
  }
  if (byMs.size === 0) return [];
  const keys = [...byMs.keys()].sort((a, b) => a - b);
  const first = keys[0];
  const last = keys[keys.length - 1];
  if (first === undefined || last === undefined) return [];
  const points: Point[] = [];
  for (let ms = first; ms <= last; ms += DAY_MS) {
    const seen = byMs.get(ms) ?? { clean: 0, shown: 0 };
    points.push({ day: isoFromMs(ms), spentMicroUsd: seen.clean, shownMicroUsd: seen.shown });
  }
  return points;
};

export const SpendChart: FC<SpendChartProps> = ({ days, notByDayMicroUsd }) => {
  const titleId = useId();
  const [asTable, setAsTable] = useState(false);

  const points = series(days);
  const notByDay = Number.isFinite(notByDayMicroUsd) && notByDayMicroUsd > 0 ? notByDayMicroUsd : 0;

  let dayTotal = 0;
  let max = 0;
  let highest: Point | null = null;
  for (const point of points) {
    dayTotal += point.spentMicroUsd;
    if (point.spentMicroUsd > max) max = point.spentMicroUsd;
    if (highest === null || point.spentMicroUsd > highest.spentMicroUsd) highest = point;
  }
  const empty = dayTotal <= 0 && notByDay <= 0;

  const slot = (WIDTH - 2 * PAD_X) / Math.max(1, points.length);
  const barWidth = Math.max(2, Math.min(24, slot * 0.68));
  const lineY = max > 0 ? PLOT_TOP : PLOT_BOTTOM;
  const midIndex = Math.floor((points.length - 1) / 2);
  const markIndices = [0, midIndex, points.length - 1].filter((value, index, all) => all.indexOf(value) === index);
  const sentence = highest === null
    ? ''
    : `Spent ${moneyText(dayTotal)} over ${points.length} ${points.length === 1 ? 'day' : 'days'}, and the highest`
      + ` day was ${moneyText(highest.spentMicroUsd)} on ${formatDay(highest.day)}.`;

  return (
    <section className="spend-chart" aria-labelledby={titleId}>
      <h3 id={titleId} className="admin-subtitle spend-chart__title">Spent per day (India time)</h3>
      {empty ? (
        <p className="admin-quiet">Nothing has been spent yet.</p>
      ) : points.length > 0 ? (
        <>
          <div className="spend-chart__body">
            {asTable ? (
              <table className="admin-table spend-chart__table">
                <caption>Spent per day (India time)</caption>
                <thead>
                  <tr>
                    <th scope="col">Day</th>
                    <th scope="col">Spent</th>
                  </tr>
                </thead>
                <tbody>
                  {points.map((point) => (
                    <tr key={point.day}>
                      <th scope="row">{formatDay(point.day)}</th>
                      <td>{moneyText(point.shownMicroUsd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <figure className="spend-chart__figure">
                <svg
                  className="spend-chart__svg"
                  viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
                  role="img"
                  aria-label={sentence}
                >
                  <line
                    className="spend-chart__top-line"
                    x1={PAD_X}
                    x2={WIDTH - PAD_X}
                    y1={lineY}
                    y2={lineY}
                    strokeWidth={1}
                  />
                  <text
                    className="spend-chart__top-amount"
                    x={WIDTH - PAD_X}
                    y={max > 0 ? PLOT_TOP - 6 : PLOT_BOTTOM - 6}
                    textAnchor="end"
                    fontSize={11}
                  >
                    {moneyText(max)}
                  </text>
                  {points.map((point, index) => {
                    const height = max > 0 && point.spentMicroUsd > 0
                      ? Math.max(1, (point.spentMicroUsd / max) * PLOT_HEIGHT)
                      : 0;
                    const x = PAD_X + slot * (index + 0.5) - barWidth / 2;
                    return (
                      <rect
                        key={point.day}
                        className="spend-chart__bar"
                        data-day={point.day}
                        x={x}
                        y={PLOT_BOTTOM - height}
                        width={barWidth}
                        height={height}
                        rx={1}
                      />
                    );
                  })}
                </svg>
                <div className="spend-chart__dates">
                  {markIndices.map((index) => (
                    <span key={index} className="spend-chart__date">
                      {formatDay(points[index]?.day ?? '')}
                    </span>
                  ))}
                </div>
              </figure>
            )}
          </div>
          <button
            type="button"
            className="admin-btn spend-chart__toggle"
            onClick={() => { setAsTable((shown) => !shown); }}
          >
            {asTable ? 'Show as a chart' : 'Show as a table'}
          </button>
        </>
      ) : null}
      {notByDay > 0 ? (
        <p className="admin-quiet spend-chart__not-by-day">{`Not counted by day: ${moneyText(notByDay)}.`}</p>
      ) : null}
    </section>
  );
};
