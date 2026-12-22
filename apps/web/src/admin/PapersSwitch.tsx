// S-5 ADMIN SWITCH: the reference papers switch in the advocate drawer (contract PapersSwitchProps in
// ../contractAdminLater.ts). It says whether the advocate's switch is on or off, and a change asks to confirm
// first, as the other admin questions do: the confirm box takes the focus, Escape or Cancel closes it, and focus
// goes back to the switch. After a failure the switch still shows `on` as the relay last sent it, and Retry sends
// the same change with retry true, shown only while the caller keeps an idempotency id for it.
import { useEffect, useId, useRef, useState, type FC } from 'react';
import { translate } from '@arzi/core/i18n';
import type { PapersSwitchProps } from '../contractAdminLater';
import { focusIsFree } from './focusIsFree';

const STATE_ON = 'Reference papers are on for this advocate.';
const STATE_OFF = 'Reference papers are off for this advocate.';
const UNAVAILABLE = 'Unavailable: this advocate has not signed in yet.';
const CONFIRM_NAME = 'Confirm reference papers';

interface Failure {
  /** The value that failed: true for turning on, false for turning off. */
  on: boolean;
  message: string;
  /** True only while the caller still keeps an idempotency id for this change. */
  retry: boolean;
}

export const PapersSwitch: FC<PapersSwitchProps> = ({ email, on, bound, onSet }) => {
  const headingId = useId();
  // The value the open confirm box asks about, or null when no question is open.
  const [asking, setAsking] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const rootRef = useRef<HTMLElement>(null);
  const yesRef = useRef<HTMLButtonElement>(null);
  const returnRef = useRef<HTMLElement | null>(null);

  // Focus goes to the question's Yes button when it opens.
  useEffect(() => {
    if (asking !== null) yesRef.current?.focus();
  }, [asking]);

  // After the question closes, focus goes back to the switch that asked, if the admin has not moved it elsewhere.
  useEffect(() => {
    if (asking !== null || busy) return;
    const back = returnRef.current;
    if (back === null) return;
    returnRef.current = null;
    if (!back.isConnected || !focusIsFree(rootRef.current)) return;
    if (!(back instanceof HTMLButtonElement) || back.disabled) return;
    back.focus();
  }, [asking, busy]);

  const open = (target: boolean): void => {
    setFailure(null);
    if (!bound || busyRef.current) return;
    const active = document.activeElement;
    returnRef.current = active instanceof HTMLElement ? active : null;
    setAsking(target);
  };

  const close = (): void => {
    setAsking(null);
  };

  const send = async (target: boolean, retry: boolean): Promise<void> => {
    // A ref guard stops a second request however fast the button is clicked.
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setFailure(null);
    try {
      const result = retry ? await onSet(target, true) : await onSet(target);
      setAsking(null);
      if (!result.ok) setFailure({ on: target, message: result.message, retry: result.retry });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <section className="admin-papers-switch" aria-labelledby={headingId} ref={rootRef}>
      <h3 id={headingId} className="admin-subtitle">{translate('en', 'reference_papers.heading')}</h3>
      <p className="admin-quiet">{on ? STATE_ON : STATE_OFF}</p>
      {!bound ? <p className="admin-quiet">{UNAVAILABLE}</p> : null}
      <button
        type="button"
        className="admin-btn"
        onClick={() => { open(!on); }}
        disabled={busy || !bound}
      >
        {on ? 'Turn off' : 'Turn on'}
      </button>
      {asking !== null ? (
        <div
          className="admin-confirm"
          role="dialog"
          aria-modal="true"
          aria-label={CONFIRM_NAME}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            event.stopPropagation();
            if (!busy) close();
          }}
        >
          <p className="admin-confirm__text">
            {asking
              ? `Turn on reference papers for ${email}?`
              : `Turn off reference papers for ${email}? Papers already stored stay as they are.`}
          </p>
          <div className="admin-confirm__actions">
            <button type="button" className="admin-btn" onClick={close} disabled={busy}>Cancel</button>
            <button
              ref={yesRef}
              type="button"
              className="admin-btn admin-btn--primary"
              onClick={() => { void send(asking, false); }}
              disabled={busy}
            >
              {asking ? 'Yes, turn on' : 'Yes, turn off'}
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
              onClick={() => { void send(failure.on, true); }}
              disabled={busy}
            >
              Retry
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
};
