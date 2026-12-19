// Admin page LATER item (12): set or clear the one-line announcement. The text is checked with announcementText
// (packages/core/src/announcement.ts) before sending; an invalid text shows its message and sends nothing.
import { useEffect, useRef, useState, type FC } from 'react';
import { ANNOUNCEMENT_MAX_CHARS, type AdminAnnounceResponse } from '@arzi/core/apiAdminLater';
import { announcementText } from '@arzi/core/announcement';
import type { AdminCall } from '../contractAdmin';
import type { AnnouncementFormProps } from '../contractAdminLater';
import { newIdempotencyId } from './adminAct';

const INVALID_TEXT = 'Plain text on one line, no links.';

const refusalText = (call: Extract<AdminCall<AdminAnnounceResponse>, { ok: false; kind: 'refused' | 'network' }>):
string => {
  if (call.kind === 'network') return 'Could not reach the relay. Try again.';
  if (call.code === 'bad_request') return 'The relay did not accept this text.';
  if (call.code === 'rate_limited') return 'Too many changes in a short time. Wait a while, then try again.';
  return `The relay refused the change (${call.code}).`;
};

interface Failure {
  text: string;
  /** The checked text to resend with the same id, or null when Retry is not offered. */
  retryText: string | null;
}

export const AnnouncementForm: FC<AnnouncementFormProps> = ({ current, onAnnounce, newId = newIdempotencyId }) => {
  const [text, setText] = useState(current);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const pendingRef = useRef<{ key: string; id: string } | null>(null);

  useEffect(() => {
    setText(current);
  }, [current]);

  const send = async (raw: string): Promise<void> => {
    if (busyRef.current) return;
    const checked = announcementText(raw);
    if (checked === null) {
      setMessage(null);
      setFailure({ text: INVALID_TEXT, retryText: null });
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setFailure(null);
    setMessage(null);
    const kept = pendingRef.current;
    let id: string;
    if (kept !== null && kept.key === checked) {
      id = kept.id;
    } else {
      try {
        id = newId();
      } catch {
        id = '';
      }
      if (id === '') {
        busyRef.current = false;
        setBusy(false);
        setFailure({ text: 'This browser cannot generate a safe request id. Use a current browser and try again.',
          retryText: null });
        return;
      }
      pendingRef.current = { key: checked, id };
    }
    const answer = await onAnnounce({ text: checked, idempotencyId: id });
    busyRef.current = false;
    setBusy(false);
    if (answer.ok) {
      pendingRef.current = null;
      setText(checked);
      setMessage(checked === '' ? 'Announcement cleared.' : 'Announcement set.');
      return;
    }
    if (answer.kind === 'gone') {
      pendingRef.current = null;
      setFailure({ text: 'This page is not available.', retryText: null });
      return;
    }
    setFailure({ text: refusalText(answer), retryText: checked });
  };

  return (
    <div className="admin-announce">
      <div className="admin-announce__field">
        <label htmlFor="admin-announcement-input">Announcement</label>
        <input
          id="admin-announcement-input"
          type="text"
          maxLength={ANNOUNCEMENT_MAX_CHARS}
          autoComplete="off"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setFailure(null);
            setMessage(null);
          }}
        />
      </div>
      <div className="admin-drawer__actions">
        <button
          type="button"
          className="admin-btn admin-btn--primary"
          onClick={() => { void send(text); }}
          disabled={busy}
        >
          Set
        </button>
        <button
          type="button"
          className="admin-btn"
          onClick={() => { void send(''); }}
          disabled={busy}
        >
          Clear
        </button>
      </div>
      {failure !== null ? (
        <div className="admin-failure" role="alert">
          <p className="admin-failure__text">{failure.text}</p>
          {failure.retryText !== null ? (
            <button
              type="button"
              className="admin-btn"
              onClick={() => { void send(failure.retryText ?? ''); }}
              disabled={busy}
            >
              Retry
            </button>
          ) : null}
        </div>
      ) : null}
      {message !== null ? <p className="admin-drawer__result" role="status">{message}</p> : null}
    </div>
  );
};
