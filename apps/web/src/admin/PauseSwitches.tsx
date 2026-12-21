// W2: one pause switch per service. Pausing or resuming asks to confirm first; the caller's answer is shown, and on
// failure a Retry button sends the very same action again (the caller keeps the idempotency id of a retry).
import { useEffect, useRef, useState } from 'react';
import type { FC } from 'react';
import type { AdminService, PauseFlags } from '@arzi/core/apiAdmin';

const SERVICES: readonly AdminService[] = ['drafting', 'ik', 'dictation'];

const LABEL: Readonly<Record<AdminService, string>> = {
  drafting: 'Drafting',
  ik: 'Indian Kanoon',
  dictation: 'Dictation',
};

/** retry true only while the caller still keeps an idempotency id for this change. */
export type PauseResult = { ok: true } | { ok: false; message: string; retry: boolean };

export interface PauseSwitchesProps {
  paused: PauseFlags;
  /** Sends the change. retry is true only for the Retry button of this failure, which reuses the idempotency id; a
   *  new confirm calls with two arguments and mints a new id. */
  onPause(service: AdminService, paused: boolean, retry?: boolean): Promise<PauseResult>;
}

export const PauseSwitches: FC<PauseSwitchesProps & { reloadKey?: number }> = ({ paused, onPause, reloadKey }) => {
  const [asking, setAsking] = useState<{ service: AdminService; pause: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [failure, setFailure] = useState<{ service: AdminService; pause: boolean; message: string; retry: boolean } | null>(null);

  // A successful overview read clears an old failure box (and its Retry), except the failure of a send in flight.
  useEffect(() => {
    if (!busyRef.current) setFailure(null);
  }, [reloadKey]);

  const send = async (service: AdminService, pause: boolean, retry: boolean): Promise<void> => {
    // Decision (AF3, Fable L5): a ref guard stops a second request however fast the button is clicked.
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setFailure(null);
    try {
      const result = retry ? await onPause(service, pause, true) : await onPause(service, pause);
      setAsking(null);
      if (!result.ok) setFailure({ service, pause, message: result.message, retry: result.retry });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="admin-pauses">
      {SERVICES.map((service) => {
        const isPaused = paused[service];
        const verb = isPaused ? 'Resume' : 'Pause';
        return (
          <button
            key={service}
            type="button"
            className={`admin-pause${isPaused ? ' admin-pause--paused' : ''}`}
            onClick={() => { setFailure(null); setAsking({ service, pause: !isPaused }); }}
            disabled={busy}
          >
            {verb} {LABEL[service].toLowerCase()}
          </button>
        );
      })}
      {asking !== null ? (
        <div className="admin-confirm" role="dialog" aria-modal="true" aria-label={`Confirm ${asking.pause ? 'pause' : 'resume'}`}>
          <p className="admin-confirm__text">
            {asking.pause
              ? `Pause ${LABEL[asking.service].toLowerCase()}? Every advocate is refused until it is resumed.`
              : `Resume ${LABEL[asking.service].toLowerCase()}? Advocates may use it again at once.`}
          </p>
          <div className="admin-confirm__actions">
            <button type="button" className="admin-btn" onClick={() => setAsking(null)} disabled={busy}>Cancel</button>
            <button
              type="button"
              className="admin-btn admin-btn--primary"
              onClick={() => { void send(asking.service, asking.pause, false); }}
              disabled={busy}
            >
              Yes, {asking.pause ? 'pause' : 'resume'} {LABEL[asking.service].toLowerCase()}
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
              onClick={() => { void send(failure.service, failure.pause, true); }}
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
