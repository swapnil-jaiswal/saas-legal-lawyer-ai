// Admin page LATER item (12): set or clear the one-line announcement, with an optional end date ("Show until"): an
// IST calendar day whose last millisecond (23:59:59.999 IST) is sent as `until`; empty means shown until removed.
// The text is checked with announcementText (packages/core/src/announcement.ts) before sending; an invalid text
// shows its message and sends nothing. The end date beside the current announcement is read from currentUntil (or
// the last applied set), else "No end date".
import { useEffect, useRef, useState, type FC } from 'react';
import {
  ANNOUNCEMENT_MAX_CHARS, ANNOUNCEMENT_UNTIL_MAX_DAYS_AHEAD, announcementUntilAllowed, announcementUntilOfDay,
  type AdminAnnounceResponse,
} from '@arzi/core/apiAdminLater';
import { announcementText } from '@arzi/core/announcement';
import { indiaDayOf, toIndiaTime } from '@arzi/core/indiaTime';
import { translate } from '@arzi/core/i18n';
import type { AdminCall } from '../contractAdmin';
import type { AnnouncementFormProps } from '../contractAdminLater';
import { newIdempotencyId } from './adminAct';

const INVALID_TEXT = 'Plain text on one line, no links.';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** `16 Jan 2030`, the IST calendar day of an end instant (23:59:59.999 IST). */
const istDayLabel = (until: number): string => {
  const day = toIndiaTime(until);
  return `${day.getUTCDate()} ${MONTHS[day.getUTCMonth()]} ${day.getUTCFullYear()}`;
};

/** The date input value (YYYY-MM-DD on India's clock) for a stored end instant, or '' when none. */
const dayInputValue = (until: number | undefined): string => (until === undefined ? '' : indiaDayOf(until) ?? '');

const refusalText = (call: Extract<AdminCall<AdminAnnounceResponse>, { ok: false; kind: 'refused' | 'network' }>):
string => {
  if (call.kind === 'network') return 'Could not reach the relay. Try again.';
  if (call.code === 'bad_request') return 'The relay did not accept this announcement.';
  if (call.code === 'rate_limited') return 'Too many changes in a short time. Wait a while, then try again.';
  return `The relay refused the change (${call.code}).`;
};

interface Failure {
  text: string;
  /** The checked text to resend with the same id, or null when Retry is not offered. */
  retryText: string | null;
  /** The Show until date input to resend with it ('' for none). */
  retryDay: string;
}

export const AnnouncementForm: FC<AnnouncementFormProps> = ({
  current, currentUntil, onAnnounce, newId = newIdempotencyId, now = Date.now,
}) => {
  const [text, setText] = useState(current);
  const [untilDate, setUntilDate] = useState(dayInputValue(currentUntil));
  const [shownText, setShownText] = useState(current);
  const [shownUntil, setShownUntil] = useState<number | undefined>(currentUntil);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const pendingRef = useRef<{ key: string; id: string } | null>(null);
  // Latest field values and last shown stored values, so a settling save or a changed stored value never wipes
  // text or a date typed while a save ran or while the page refreshed.
  const textRef = useRef(text);
  textRef.current = text;
  const untilRef = useRef(untilDate);
  untilRef.current = untilDate;
  const shownTextRef = useRef(current);
  const shownUntilRef = useRef(currentUntil);

  useEffect(() => {
    const newDay = dayInputValue(currentUntil);
    if (textRef.current === shownTextRef.current) {
      textRef.current = current;
      setText(current);
    }
    if (untilRef.current === dayInputValue(shownUntilRef.current)) {
      untilRef.current = newDay;
      setUntilDate(newDay);
    }
    shownTextRef.current = current;
    shownUntilRef.current = currentUntil;
    setShownText(current);
    setShownUntil(currentUntil);
  }, [current, currentUntil]);

  const send = async (raw: string, day: string): Promise<void> => {
    if (busyRef.current) return;
    const checked = announcementText(raw);
    if (checked === null) {
      setMessage(null);
      setFailure({ text: INVALID_TEXT, retryText: null, retryDay: '' });
      return;
    }
    let until: number | undefined;
    if (checked !== '' && day !== '') {
      const end = announcementUntilOfDay(day);
      if (end === null) {
        setMessage(null);
        setFailure({ text: translate('en', 'admin.announcement.invalid_date'), retryText: null, retryDay: '' });
        return;
      }
      // Same window as the relay: today through ANNOUNCEMENT_UNTIL_MAX_DAYS_AHEAD days ahead on India's clock.
      if (!announcementUntilAllowed(end, now())) {
        setMessage(null);
        setFailure({
          text: translate('en', 'admin.announcement.until_out_of_range', { days: ANNOUNCEMENT_UNTIL_MAX_DAYS_AHEAD }),
          retryText: null, retryDay: '',
        });
        return;
      }
      until = end;
    }
    busyRef.current = true;
    setBusy(true);
    setFailure(null);
    setMessage(null);
    const key = checked + '\n' + String(until ?? '');
    const kept = pendingRef.current;
    let id: string;
    if (kept !== null && kept.key === key) {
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
          retryText: null, retryDay: '' });
        return;
      }
      pendingRef.current = { key, id };
    }
    const textAtSend = textRef.current;
    const untilAtSend = untilRef.current;
    const answer = await onAnnounce(until === undefined
      ? { text: checked, idempotencyId: id }
      : { text: checked, until, idempotencyId: id });
    busyRef.current = false;
    setBusy(false);
    if (answer.ok) {
      pendingRef.current = null;
      // Take the saved text or date into a field only when nothing was typed in it since the save was sent.
      if (textRef.current === textAtSend) {
        textRef.current = checked;
        setText(checked);
      }
      if (untilRef.current === untilAtSend) {
        const newDay = dayInputValue(until);
        untilRef.current = newDay;
        setUntilDate(newDay);
      }
      shownTextRef.current = checked;
      shownUntilRef.current = until;
      setShownText(checked);
      setShownUntil(until);
      setMessage(checked === '' ? 'Announcement cleared.' : 'Announcement set.');
      return;
    }
    if (answer.kind === 'gone') {
      pendingRef.current = null;
      setFailure({ text: 'This page is not available.', retryText: null, retryDay: '' });
      return;
    }
    setFailure({ text: refusalText(answer), retryText: checked, retryDay: day });
  };

  return (
    <div className="admin-announce">
      <p className="admin-announce__current">
        <span className="admin-announce__current-text">
          {shownText === '' ? translate('en', 'admin.announcement.none') : `Current: ${shownText}`}
        </span>{' '}
        <span className="admin-announce__until">
          {shownUntil === undefined
            ? translate('en', 'admin.announcement.no_end_date')
            : translate('en', 'admin.announcement.shown_until', { date: istDayLabel(shownUntil) })}
        </span>
      </p>
      <div className="admin-announce__field">
        <label htmlFor="admin-announcement-input">Announcement</label>
        <input
          id="admin-announcement-input"
          type="text"
          maxLength={ANNOUNCEMENT_MAX_CHARS}
          autoComplete="off"
          value={text}
          onChange={(event) => {
            textRef.current = event.target.value;
            setText(event.target.value);
            setFailure(null);
            setMessage(null);
          }}
        />
      </div>
      <div className="admin-announce__field">
        <label htmlFor="admin-announcement-until">{translate('en', 'admin.announcement.show_until')}</label>
        <input
          id="admin-announcement-until"
          type="date"
          autoComplete="off"
          value={untilDate}
          onChange={(event) => {
            untilRef.current = event.target.value;
            setUntilDate(event.target.value);
            setFailure(null);
            setMessage(null);
          }}
        />
      </div>
      <div className="admin-drawer__actions">
        <button
          type="button"
          className="admin-btn admin-btn--primary"
          onClick={() => { void send(text, untilDate); }}
          disabled={busy}
        >
          Set
        </button>
        <button
          type="button"
          className="admin-btn"
          onClick={() => { void send('', ''); }}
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
              onClick={() => { void send(failure.retryText ?? '', failure.retryDay); }}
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
