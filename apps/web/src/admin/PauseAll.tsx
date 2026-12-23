// T4 (PR 2a, F): the one "Pause all AI" button with "Resume as before". Follows PauseSwitches: a confirm box before
// sending, a ref guard so a second click never sends a second request, the caller's message on failure and a Retry
// that repeats the same action with retry true (the caller keeps the idempotency id of a retry). When all three
// switches are already paused one by one (pausedAll false: no remembered mix to restore) the button is disabled and
// asks nothing.
import { useEffect, useRef, useState, type FC } from 'react';
import type { PauseAllProps } from '../contractAdminLater';
import { trapConfirmTab } from './confirmTrap';
import { focusIsFree } from './focusIsFree';

const CONFIRM_PAUSE = 'Pause drafting, Indian Kanoon and dictation for everyone now?';
const CONFIRM_RESUME = 'Put the three switches back as they were before the pause?';
const ALL_PAUSED_TEXT = 'All three are paused. Use the three switches to turn them on again.';

interface Failure {
  /** The paused value that failed: true for pause all, false for resume as before. */
  paused: boolean;
  message: string;
  /** True only while the caller still keeps an idempotency id for this change. */
  retry: boolean;
}

/** The contract props, with the failure answer also saying whether Retry still has a kept id. */
export type PauseAllOwnProps = Omit<PauseAllProps, 'onPauseAll'> & {
  onPauseAll(paused: boolean, retry?: boolean): Promise<{ ok: true } | { ok: false; message: string; retry: boolean }>;
};

export const PauseAll: FC<PauseAllOwnProps & { reloadKey?: number }> = ({ paused, pausedAll, onPauseAll, reloadKey }) => {
  const [asking, setAsking] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  // The button that asked, to give the keyboard back on Cancel, Escape or after the answer.
  const openerRef = useRef<HTMLElement | null>(null);
  const hadAsk = useRef(false);

  // Focus follows the confirm box: into its Yes button when it opens, and back to the button that asked once the box
  // closes and the send has settled, never to the page body.
  useEffect(() => {
    if (asking !== null) {
      hadAsk.current = true;
      confirmRef.current?.focus();
      return;
    }
    if (!hadAsk.current || busy) return;
    hadAsk.current = false;
    if (!focusIsFree(rootRef.current)) return;
    const opener = openerRef.current;
    if (opener !== null && opener.isConnected && !(opener instanceof HTMLButtonElement && opener.disabled)) {
      opener.focus();
      return;
    }
    const next = rootRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)');
    if (next !== null && next !== undefined) next.focus();
  }, [asking, busy]);

  // A successful overview read clears an old failure box (and its Retry), except the failure of a send in flight.
  useEffect(() => {
    if (!busyRef.current) setFailure(null);
  }, [reloadKey]);

  const allPaused = paused.drafting && paused.ik && paused.dictation;
  const locked = !pausedAll && allPaused;

  const send = async (target: boolean, retry: boolean): Promise<void> => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setFailure(null);
    try {
      const result = retry ? await onPauseAll(target, true) : await onPauseAll(target);
      setAsking(null);
      if (!result.ok) setFailure({ paused: target, message: result.message, retry: result.retry });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const label = pausedAll ? 'Resume as before' : 'Pause all AI';

  return (
    <div className="admin-pause-all" ref={rootRef}>
      {locked ? (
        <p className="admin-quiet">{ALL_PAUSED_TEXT}</p>
      ) : (
        <button
          type="button"
          className="admin-btn admin-pause-all__button"
          onClick={() => {
            openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
            setFailure(null);
            setAsking(!pausedAll);
          }}
          disabled={busy}
        >
          {label}
        </button>
      )}
      {asking !== null ? (
        <div
          className="admin-confirm"
          role="dialog"
          aria-modal="true"
          aria-label={asking ? 'Confirm pause all' : 'Confirm resume'}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              if (!busy) setAsking(null);
              return;
            }
            if (event.key === 'Tab') trapConfirmTab(event.currentTarget, event);
          }}
        >
          <p className="admin-confirm__text">{asking ? CONFIRM_PAUSE : CONFIRM_RESUME}</p>
          <div className="admin-confirm__actions">
            <button type="button" className="admin-btn" onClick={() => setAsking(null)} disabled={busy}>Cancel</button>
            <button
              ref={confirmRef}
              type="button"
              className="admin-btn admin-btn--primary"
              onClick={() => { void send(asking, false); }}
              disabled={busy}
            >
              {asking ? 'Yes, pause all AI' : 'Yes, resume as before'}
            </button>
          </div>
        </div>
      ) : null}
      {failure !== null ? (
        <div className="admin-failure" role="alert">
          <p className="admin-failure__text">{failure.message}</p>
          {failure.retry ? (
            <button
              type="button"
              className="admin-btn"
              onClick={() => { void send(failure.paused, true); }}
              disabled={busy}
            >
              Retry
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};
