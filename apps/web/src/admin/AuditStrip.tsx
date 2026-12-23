// W2: one audit row in plain words, with its time on India's clock. Never carries content, only counts and emails.
import type { FC } from 'react';
import type { AuditRow } from '@arzi/core/apiAdmin';
import { toIndiaTime } from '@arzi/core/indiaTime';
import { dollars, extraText } from './adminAct';
import { minutesText } from './Meters';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** `19 Dec 2026, 3:30 pm`, on India's clock. */
export const formatIst = (atMs: number): string => {
  const d = toIndiaTime(atMs);
  const day = d.getUTCDate();
  const month = MONTHS[d.getUTCMonth()];
  const year = d.getUTCFullYear();
  const hours24 = d.getUTCHours();
  const minutes = String(d.getUTCMinutes()).padStart(2, '0');
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${day} ${month} ${year}, ${hours12}:${minutes} ${hours24 < 12 ? 'am' : 'pm'}`;
};

const describe = (row: AuditRow): string => {
  const who = row.email ?? '';
  switch (row.action) {
    case 'give-bonus':
      return `gave ${row.kind === null ? `${row.amount ?? 0} bonus` : extraText(row.kind, row.amount ?? 0)} to ${who}`;
    case 'pause':
      return `${row.paused === true ? 'paused' : 'resumed'} ${row.service ?? ''}`;
    case 'allow-add':
      return `allowed ${who}`;
    case 'allow-remove':
      return `removed ${who}`;
    // LATER items (contract AL-0): the announce row never carries the text.
    case 'set-override':
      return `set the limits of ${who}`;
    case 'announce':
      return 'changed the announcement';
    // S8: a shared limit changed on the admin page. service names the limit, amount is the limit that rules after it
    // (micro-USD for drafting and Indian Kanoon, seconds for dictation, shown here in minutes).
    case 'set-limit': {
      const name = row.service === 'ik' ? 'Indian Kanoon' : row.service === 'dictation' ? 'Dictation' : 'Drafting';
      const amount = row.amount ?? 0;
      return row.service === 'dictation'
        ? `changed the ${name} limit to ${minutesText(amount)} minutes`
        : `changed the ${name} limit to ${dollars(amount)}`;
    }
    // PR 2a: pause all and the advocate note. The note text is never in the row, only the advocate's email.
    case 'pause-all':
      return row.paused === true ? 'paused all AI' : 'put the switches back as before the pause';
    case 'set-note':
      return `changed the note of ${who}`;
    // PLAN3 3b/3c (core limits.ts): only the advocate's email is in the row.
    case 'renew-period':
      return `renewed the drafting allowance of ${who}`;
    case 'set-advocate-plan':
      return `changed the drafting limits of ${who}`;
    case 'close-request':
      return `marked the request for more of ${who} as done`;
    case 'reset-counter':
      return `reset a counter of ${who}`;
    // Reference papers switch of one advocate (docs/REFERENCE_PAPERS.md, part S): only the email is in the row.
    case 'papers-on':
      return `turned reference papers on for ${who}`;
    case 'papers-off':
      return `turned reference papers off for ${who}`;
    default:
      // A row written by a newer relay with an action this build does not know: shown plainly, never left blank.
      return 'changed a setting';
  }
};

const outcomeNote = (row: AuditRow): string => {
  if (row.outcome === 'applied') return '';
  if (row.outcome === 'started') return ' (started)';
  if (row.outcome === 'kv_failed') return ' (check the allow-list: the write failed)';
  return ' (done)';
};

export interface AuditStripProps {
  rows: readonly AuditRow[];
  /** When given, a Show all button opens the full audit list. */
  onShowAll?: () => void;
}

/** The rows alone, shared by the strip and the full audit list. */
export const AuditRows: FC<{ rows: readonly AuditRow[]; full?: boolean }> = ({ rows, full = false }) => (
  rows.length === 0 ? (
    <p className="admin-quiet">No actions yet.</p>
  ) : (
    <ul className={`admin-audit__list${full ? ' admin-audit__list--full' : ''}`}>
      {rows.map((row) => (
        <li key={row.id} className="admin-audit__row">
          <span className="admin-audit__at">{formatIst(row.atMs)}</span>{' '}
          <span className="admin-audit__by">{row.by}</span>{' '}
          <span className="admin-audit__what">{describe(row)}{outcomeNote(row)}</span>
        </li>
      ))}
    </ul>
  )
);

export const AuditStrip: FC<AuditStripProps> = ({ rows, onShowAll }) => (
  <section className="admin-audit" aria-label="Last actions">
    <div className="admin-section__head">
      <h2 className="admin-section__title">Last actions</h2>
      {onShowAll !== undefined ? (
        <button type="button" className="admin-btn" onClick={onShowAll}>Show all</button>
      ) : null}
    </div>
    <AuditRows rows={rows} />
  </section>
);
