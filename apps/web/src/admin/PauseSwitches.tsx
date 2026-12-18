// W2: one pause switch per service. Pausing or resuming asks to confirm first; the caller's answer is shown, and on
// failure a Retry button sends the very same action again (the caller keeps the idempotency id of a retry).
import { useState } from 'react';
import type { FC } from 'react';
import type { AdminService, PauseFlags } from '@arzi/core/apiAdmin';

const SERVICES: readonly AdminService[] = ['drafting', 'ik', 'dictation'];

const LABEL: Readonly<Record<AdminService, string>> = {
  drafting: 'Drafting',
  ik: 'Indian Kanoon',
  dictation: 'Dictation',
};

export type PauseResult = { ok: true } | { ok: false; message: string };

export interface PauseSwitchesProps {
  paused: PauseFlags;
  /** Sends the change; the same service and value again is a retry of the same action. */
  onPause(service: AdminService, paused: boolean): Promise<PauseResult>;
}

export const PauseSwitches: FC<PauseSwitchesProps> = ({ paused, onPause }) => {
  const [asking, setAsking] = useState<{ service: AdminService; pause: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ service: AdminService; pause: boolean; message: string } | null>(null);

  const send = async (service: AdminService, pause: boolean): Promise<void> => {
    setBusy(true);
    setFailure(null);
    try {
      const result = await onPause(service, pause);
      setAsking(null);
      if (!result.ok) setFailure({ service, pause, message: result.message });
    } finally {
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
              onClick={() => { void send(asking.service, asking.pause); }}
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
          <button
            type="button"
            className="admin-btn"
            onClick={() => { void send(failure.service, failure.pause); }}
            disabled={busy}
          >
            Retry
          </button>
        </div>
      ) : null}
    </div>
  );
};
