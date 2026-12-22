// Requests by advocates for a larger allowance: the addresses and times, the note as plain text (never HTML, never a
// link), usage so far and what was reached, each with "Renew" and "Not now" behind their own question. One row's
// buttons being busy does not lock the others. No rows: the whole part is hidden. No backend here: every answer is
// the parent's (busyEmail, error), and dates are shown on the Indian clock.
import { useEffect, useRef, useState, type FC } from 'react';
import { formatIst } from './adminAct';
import './MoreRequests.css';
import { focusIsFree } from './focusIsFree';
import { useT } from '../i18n/language';

export interface MoreRequestRow {
  email: string;
  /** When the request was made, on the Indian clock. */
  askedMs: number;
  note: string;
  spent: string;
  drafts: string;
  /** The plain name of the limit the advocate named when asking, or null when none was named. */
  named: string | null;
  reached: string | null;
  /** True when the spend read gave no period for this advocate: the row says "No figures yet", not dashes. */
  noFigures?: boolean;
}

export interface MoreRequestsProps {
  rows: MoreRequestRow[];
  /** Emails whose stored request could not be read: one line each, with Not now to close it, as a normal row. */
  unreadable?: readonly string[];
  /** The address whose buttons are busy now, or null. Only that row is locked. */
  busyEmail: string | null;
  /** The parent's failed answer for the last action, or null. */
  error: string | null;
  /** True while the figures this list was built from failed to refresh: Renew is off and the reason is shown. */
  stale?: boolean;
  /** A status notice such as a repeat that proves an earlier renewal went through: never an error and no Try again. */
  notice?: string | null;
  onRenew(email: string): void | Promise<void>;
  onDecline(email: string): void | Promise<void>;
  /** Reads the list again after a failed read, shown beside the rows. */
  onRetry?(): void;
}

type Action = 'renew' | 'decline';

interface Asking {
  email: string;
  action: Action;
}

const renewQuestion = (email: string): string =>
  `Start a new allowance for ${email} with their saved limits? The current one ends now.`;
const NO_FIGURES = 'No figures yet';
const declineQuestion = (email: string): string => `Say not now to ${email}?`;
const UNREADABLE_LINE = (email: string): string => `The request of ${email} could not be read.`;
const NO_UNREADABLE: readonly string[] = [];

export const MoreRequests: FC<MoreRequestsProps> = ({
  rows, unreadable = NO_UNREADABLE, busyEmail, error, stale = false, notice = null, onRenew, onDecline, onRetry,
}) => {
  const t = useT();
  const [asking, setAsking] = useState<Asking | null>(null);
  // The rows whose answer is on its way: each row is locked for itself, never the others.
  const [sending, setSending] = useState<readonly string[]>([]);
  const sendingRef = useRef(new Set<string>());
  const askingRef = useRef<Asking | null>(null);
  askingRef.current = asking;
  const confirmRef = useRef<HTMLButtonElement>(null);
  const returnRef = useRef<HTMLElement | null>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // The row that asked and its place, for when that row is gone and focus must go to a neighbour.
  const openIndexRef = useRef(-1);
  const pendingRef = useRef<{ email: string; index: number } | null>(null);

  // Focus goes to the question's Yes button when it opens.
  useEffect(() => {
    if (asking !== null) confirmRef.current?.focus();
  }, [asking]);

  // A row that disappears while its question is open takes the question with it.
  useEffect(() => {
    if (asking !== null && !rows.some((row) => row.email === asking.email)
      && !unreadable.includes(asking.email)) setAsking(null);
  }, [asking, rows, unreadable]);

  // After an answer, focus returns to the row that asked if it is still there; when the row is gone, it goes to
  // the next row's first button, else the previous row's, else the heading. Never to the page body.
  useEffect(() => {
    if (asking !== null) return;
    const pending = pendingRef.current;
    if (pending === null) return;
    pendingRef.current = null;
    // If the admin has moved on while the answer was sent, leave the keyboard where they put it.
    if (!focusIsFree(sectionRef.current)) return;
    const rowIndex = rows.findIndex((row) => row.email === pending.email);
    const unreadableIndex = unreadable.indexOf(pending.email);
    // Still there (kept by the relay): its own first button. Gone: the row that took its place, else the one before.
    const asNow = rowIndex >= 0 ? rowIndex : unreadableIndex >= 0 ? rows.length + unreadableIndex : -1;
    const rowEls = Array.from(sectionRef.current?.querySelectorAll<HTMLElement>('.admin-more-requests__row') ?? []);
    const target = asNow >= 0 ? rowEls[asNow] : rowEls[pending.index] ?? rowEls[pending.index - 1];
    const button = target?.querySelector<HTMLButtonElement>('button:not(:disabled)');
    if (button !== null && button !== undefined) button.focus();
    else headingRef.current?.focus();
  }, [asking, rows, unreadable]);

  const shownError = error !== null && error !== '';
  const shownNotice = notice !== null && notice !== '';
  if (rows.length === 0 && unreadable.length === 0 && !shownError && !shownNotice) return null;

  const close = (): void => {
    setAsking(null);
    const back = returnRef.current;
    returnRef.current = null;
    if (back !== null && back.isConnected) back.focus();
  };

  // Called after an answer: the row may be gone, so the effect above chooses what to focus once the list is drawn.
  const closeAfterAnswer = (email: string): void => {
    returnRef.current = null;
    pendingRef.current = { email, index: openIndexRef.current };
    setAsking(null);
  };

  const open = (email: string, action: Action): void => {
    if (action === 'renew' && stale) return;
    const active = document.activeElement;
    returnRef.current = active instanceof HTMLElement ? active : null;
    const rowIndex = rows.findIndex((row) => row.email === email);
    const unreadableIndex = unreadable.indexOf(email);
    openIndexRef.current = rowIndex >= 0 ? rowIndex
      : unreadableIndex >= 0 ? rows.length + unreadableIndex : -1;
    pendingRef.current = null;
    setAsking({ email, action });
  };

  const send = async (email: string, action: Action): Promise<void> => {
    if (sendingRef.current.has(email)) return;
    if (busyEmail !== null && busyEmail === email) return;
    sendingRef.current.add(email);
    setSending([...sendingRef.current]);
    try {
      if (action === 'renew') await onRenew(email);
      else await onDecline(email);
    } catch {
      // The parent says why in `error`; the question stays open so the answer can be given again.
      return;
    } finally {
      sendingRef.current.delete(email);
      setSending([...sendingRef.current]);
    }
    // Only this row's own question closes: another may have been opened meanwhile.
    if (askingRef.current?.email === email) closeAfterAnswer(email);
  };

  const confirmBox = (email: string, busy: boolean, ask: Asking | null) => ask === null ? null : (
    <div
      className="admin-confirm"
      role="dialog"
      aria-modal="true"
      aria-label={ask.action === 'renew' ? `Confirm renew for ${email}` : `Confirm not now for ${email}`}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        if (!busy) close();
      }}
    >
      <p className="admin-confirm__text">
        {ask.action === 'renew' ? renewQuestion(email) : declineQuestion(email)}
      </p>
      <div className="admin-confirm__actions">
        <button type="button" className="admin-btn" data-role="cancel" onClick={close} disabled={busy}>
          Cancel
        </button>
        <button
          ref={confirmRef}
          type="button"
          className="admin-btn admin-btn--primary"
          disabled={busy || (ask.action === 'renew' && stale)}
          onClick={() => { void send(email, ask.action); }}
        >
          {ask.action === 'renew' ? 'Yes, renew' : 'Yes, not now'}
        </button>
      </div>
    </div>
  );

  const headingId = 'admin-more-requests-title';
  const total = rows.length + unreadable.length;

  return (
    <section className="admin-more-requests" aria-labelledby={headingId} ref={sectionRef}>
      <h3 id={headingId} className="admin-subtitle" ref={headingRef} tabIndex={-1}>{`Requests for more (${total})`}</h3>
      {shownNotice ? (
        <p className="admin-more-requests__notice" role="status">{notice}</p>
      ) : null}
      {shownError ? (
        <div className="admin-failure" role="alert">
          <p className="admin-failure__text">{error}</p>
          {onRetry !== undefined ? (
            <button type="button" className="admin-btn" onClick={onRetry}>Try again</button>
          ) : null}
        </div>
      ) : null}
      {stale ? <p className="admin-failure__text" role="status">{t('admin.stale_figures.reason')}</p> : null}
      <ul className="admin-more-requests__list">
        {rows.map((row) => {
          const busy = sending.includes(row.email)
            || busyEmail !== null && busyEmail === row.email;
          const ask = asking !== null && asking.email === row.email ? asking : null;
          return (
            <li key={row.email} className="admin-more-requests__row" aria-busy={busy}>
              <p className="admin-more-requests__email">{row.email}</p>
              <p className="admin-more-requests__asked">{`Asked on ${formatIst(row.askedMs)}`}</p>
              {row.note !== '' ? <p className="admin-more-requests__note">{row.note}</p> : null}
              <p className="admin-more-requests__usage">
                {row.noFigures === true ? NO_FIGURES : `${row.drafts}, ${row.spent}`}
              </p>
              {row.named !== null && row.named !== '' ? (
                <p className="admin-more-requests__named">{`Limit named: ${row.named}`}</p>
              ) : null}
              {row.reached !== null && row.reached !== '' ? (
                <p className="admin-more-requests__reached">{row.reached}</p>
              ) : null}
              <div className="admin-more-requests__actions">
                <button
                  type="button"
                  className="admin-btn admin-btn--primary"
                  aria-label={`Renew for ${row.email}`}
                  disabled={busy || stale}
                  onClick={() => { open(row.email, 'renew'); }}
                >
                  Renew
                </button>
                <button
                  type="button"
                  className="admin-btn"
                  aria-label={`Not now for ${row.email}`}
                  disabled={busy}
                  onClick={() => { open(row.email, 'decline'); }}
                >
                  Not now
                </button>
              </div>
              {confirmBox(row.email, busy, ask)}
            </li>
          );
        })}
        {unreadable.map((email) => {
          const busy = sending.includes(email)
            || busyEmail !== null && busyEmail === email;
          const ask = asking !== null && asking.email === email ? asking : null;
          return (
            <li key={`unreadable-${email}`} className="admin-more-requests__row" aria-busy={busy}>
              <p className="admin-more-requests__unreadable">{UNREADABLE_LINE(email)}</p>
              <div className="admin-more-requests__actions">
                <button
                  type="button"
                  className="admin-btn"
                  aria-label={`Not now for ${email}`}
                  disabled={busy}
                  onClick={() => { open(email, 'decline'); }}
                >
                  Not now
                </button>
              </div>
              {confirmBox(email, busy, ask)}
            </li>
          );
        })}
      </ul>
    </section>
  );
};
