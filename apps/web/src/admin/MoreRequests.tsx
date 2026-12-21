// Requests by advocates for a larger allowance: the addresses and times, the note as plain text (never HTML, never a
// link), usage so far and what was reached, each with "Renew" and "Not now" behind their own question. One row's
// buttons being busy does not lock the others. No rows: the whole part is hidden. No backend here: every answer is
// the parent's (busyEmail, error), and dates are shown on the Indian clock.
import { useEffect, useRef, useState, type FC } from 'react';
import { formatIst } from './adminAct';
import './MoreRequests.css';

export interface MoreRequestRow {
  email: string;
  /** When the request was made, on the Indian clock. */
  askedMs: number;
  note: string;
  spent: string;
  drafts: string;
  reached: string | null;
}

export interface MoreRequestsProps {
  rows: MoreRequestRow[];
  /** The address whose buttons are busy now, or null. Only that row is locked. */
  busyEmail: string | null;
  /** The parent's failed answer for the last action, or null. */
  error: string | null;
  onRenew(email: string, retry?: boolean): void | Promise<void>;
  onDecline(email: string, retry?: boolean): void | Promise<void>;
  /** Reads the list again after a failed read, shown beside the rows. */
  onRetry?(): void;
}

type Action = 'renew' | 'decline';

interface Asking {
  email: string;
  action: Action;
}

const renewQuestion = (email: string): string => `Give ${email} a larger allowance?`;
const declineQuestion = (email: string): string => `Say not now to ${email}?`;

export const MoreRequests: FC<MoreRequestsProps> = ({ rows, busyEmail, error, onRenew, onDecline, onRetry }) => {
  const [asking, setAsking] = useState<Asking | null>(null);
  // The rows whose answer is on its way: each row is locked for itself, never the others.
  const [sending, setSending] = useState<readonly string[]>([]);
  const sendingRef = useRef(new Set<string>());
  const attemptedRef = useRef(new Set<string>());
  const askingRef = useRef<Asking | null>(null);
  askingRef.current = asking;
  const confirmRef = useRef<HTMLButtonElement>(null);
  const returnRef = useRef<HTMLElement | null>(null);

  // Focus goes to the question's Yes button when it opens.
  useEffect(() => {
    if (asking !== null) confirmRef.current?.focus();
  }, [asking]);

  // A row that disappears while its question is open takes the question with it.
  useEffect(() => {
    if (asking !== null && !rows.some((row) => row.email === asking.email)) setAsking(null);
  }, [asking, rows]);

  const shownError = error !== null && error !== '';
  if (rows.length === 0 && !shownError) return null;

  const close = (): void => {
    setAsking(null);
    const back = returnRef.current;
    returnRef.current = null;
    if (back !== null && back.isConnected) back.focus();
  };

  const open = (email: string, action: Action): void => {
    const active = document.activeElement;
    returnRef.current = active instanceof HTMLElement ? active : null;
    setAsking({ email, action });
  };

  const send = async (email: string, action: Action): Promise<void> => {
    if (sendingRef.current.has(email)) return;
    if (busyEmail !== null && busyEmail === email) return;
    sendingRef.current.add(email);
    setSending([...sendingRef.current]);
    const askKey = `${action}|${email}`;
    const isRetry = attemptedRef.current.has(askKey);
    attemptedRef.current.add(askKey);
    try {
      if (action === 'renew') {
        if (isRetry) await onRenew(email, true);
        else await onRenew(email);
      } else if (isRetry) await onDecline(email, true);
      else await onDecline(email);
    } catch {
      // The parent says why in `error`; the question stays open so the answer can be given again.
      return;
    } finally {
      sendingRef.current.delete(email);
      setSending([...sendingRef.current]);
    }
    attemptedRef.current.delete(askKey);
    // Only this row's own question closes: another may have been opened meanwhile.
    if (askingRef.current?.email === email) close();
  };

  const headingId = 'admin-more-requests-title';

  return (
    <section className="admin-more-requests" aria-labelledby={headingId}>
      <h3 id={headingId} className="admin-subtitle">{`Requests for more (${rows.length})`}</h3>
      {shownError ? (
        <div className="admin-failure" role="alert">
          <p className="admin-failure__text">{error}</p>
          {onRetry !== undefined ? (
            <button type="button" className="admin-btn" onClick={onRetry}>Try again</button>
          ) : null}
        </div>
      ) : null}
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
              <p className="admin-more-requests__usage">{`${row.drafts}, ${row.spent}`}</p>
              {row.reached !== null && row.reached !== '' ? (
                <p className="admin-more-requests__reached">{row.reached}</p>
              ) : null}
              <div className="admin-more-requests__actions">
                <button
                  type="button"
                  className="admin-btn admin-btn--primary"
                  aria-label={`Renew for ${row.email}`}
                  disabled={busy}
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
              {ask !== null ? (
                <div
                  className="admin-confirm"
                  role="dialog"
                  aria-modal="true"
                  aria-label={ask.action === 'renew' ? `Confirm renew for ${row.email}` : `Confirm not now for ${row.email}`}
                >
                  <p className="admin-confirm__text">
                    {ask.action === 'renew' ? renewQuestion(row.email) : declineQuestion(row.email)}
                  </p>
                  <div className="admin-confirm__actions">
                    <button type="button" className="admin-btn" onClick={close} disabled={busy}>
                      Cancel
                    </button>
                    <button
                      ref={confirmRef}
                      type="button"
                      className="admin-btn admin-btn--primary"
                      disabled={busy}
                      onClick={() => { void send(row.email, ask.action); }}
                    >
                      {ask.action === 'renew' ? 'Yes, renew' : 'Yes, not now'}
                    </button>
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
};
