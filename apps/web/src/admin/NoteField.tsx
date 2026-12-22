// T4 (PR 2a, G): the short note about an advocate (court or chamber) in the advocate drawer. One line, checked with
// noteText (@arzi/core/adminNote) before sending; an invalid text shows the refusal and sends nothing. Save sends the
// checked text, Remove sends '' (deletes the note). A failed call keeps the typed text and offers Retry, which
// resends the very same text with retry true (the caller keeps the idempotency id of a retry).
import { useEffect, useId, useRef, useState, type FC } from 'react';
import { NOTE_MAX_CHARS, noteText } from '@arzi/core/adminNote';
import type { NoteFieldProps } from '../contractAdminLater';

const REFUSAL = 'Plain text on one line, no links, at most 120 characters.';
const HINT = 'Court or chamber only, for example "Delhi High Court, Court 32". Do not enter client names or case details.';

interface Failure {
  /** The checked text that failed ('' for a failed remove), sent again by Retry. */
  text: string;
  message: string;
  /** True only while the caller still keeps an idempotency id for this change. */
  retry: boolean;
}

const codePoints = (text: string): number => [...text].length;

export type NoteSaveResult = { ok: true } | { ok: false; message: string; retry: boolean };

/** The contract props, with the failure answer also saying whether Retry still has a kept id. */
export type NoteFieldOwnProps = Omit<NoteFieldProps, 'onSave'> & {
  onSave(text: string, retry?: boolean): Promise<NoteSaveResult>;
};

export const NoteField: FC<NoteFieldOwnProps> = ({ note, onSave }) => {
  const inputId = useId();
  const [text, setText] = useState(note);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [refused, setRefused] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [done, setDone] = useState<string | null>(null);
  /** The note as last stored (from the props or a successful save); text differs from it while typing is unsaved. */
  const storedRef = useRef(note);
  /** The note prop as last seen, so a save updating storedRef is never mistaken for a change in the props. */
  const prevNoteRef = useRef(note);
  /** The changed note that arrived while typing was unsaved, shown beside the kept text; null when none. */
  const [elsewhere, setElsewhere] = useState<string | null>(null);
  // Counts edits to the field, so a save settling never wipes text typed while that save ran.
  const editSeq = useRef(0);

  // A changed note never overwrites unsaved typing: keep the text and say where the note went; with no unsaved
  // typing take the new note over. A note equal to the one last stored is the admin's own save arriving: never
  // report that as changed elsewhere. A successful overview read also clears an old failure box and its Retry.
  useEffect(() => {
    if (note === prevNoteRef.current) return;
    prevNoteRef.current = note;
    const wasUnsaved = text !== storedRef.current;
    setFailure(null);
    if (note === storedRef.current) {
      if (text === note) setElsewhere(null);
      return;
    }
    storedRef.current = note;
    if (wasUnsaved && text !== note) {
      setElsewhere(note);
    } else {
      setText(note);
      setElsewhere(null);
    }
  }, [note, text]);

  const send = async (raw: string, retry: boolean): Promise<void> => {
    if (busyRef.current) return;
    const checked = noteText(raw);
    if (checked === null) {
      setDone(null);
      setFailure(null);
      setRefused(true);
      return;
    }
    setRefused(false);
    busyRef.current = true;
    setBusy(true);
    setFailure(null);
    setDone(null);
    const seqAtSend = editSeq.current;
    try {
      const result = retry ? await onSave(checked, true) : await onSave(checked);
      if (result.ok) {
        storedRef.current = checked;
        // Take the saved text into the field only when nothing was typed since the save was sent.
        if (editSeq.current === seqAtSend) {
          setText(checked);
          setElsewhere(null);
        }
        setDone(checked === '' ? 'Note removed.' : 'Note saved.');
      } else {
        // The typed text stays in the field; Retry sends the same checked text again while its id is kept.
        setFailure({ text: checked, message: result.message, retry: result.retry });
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const count = codePoints(text);

  return (
    <div className="admin-note">
      <div className="admin-note__field">
        <label htmlFor={inputId}>Note</label>
        <input
          id={inputId}
          type="text"
          autoComplete="off"
          value={text}
          aria-describedby={`${inputId}-count ${inputId}-hint`}
          onChange={(event) => {
            const next = event.target.value;
            editSeq.current += 1;
            setText(next);
            if (next === storedRef.current) setElsewhere(null);
            setRefused(false);
            setFailure(null);
            setDone(null);
          }}
        />
        <span id={`${inputId}-count`} className="admin-note__count">{`${count} of ${NOTE_MAX_CHARS}`}</span>
      </div>
      <p id={`${inputId}-hint`} className="admin-note__hint">{HINT}</p>
      <div className="admin-drawer__actions">
        <button
          type="button"
          className="admin-btn admin-btn--primary"
          onClick={() => { void send(text, false); }}
          disabled={busy}
        >
          Save note
        </button>
        <button
          type="button"
          className="admin-btn"
          onClick={() => { void send('', false); }}
          disabled={busy}
        >
          Remove note
        </button>
      </div>
      {refused ? (
        <div className="admin-failure" role="alert">
          <p className="admin-failure__text">{REFUSAL}</p>
        </div>
      ) : null}
      {failure !== null ? (
        <div className="admin-failure" role="alert">
          <p className="admin-failure__text">{failure.message}</p>
          {failure.retry ? (
            <button
              type="button"
              className="admin-btn"
              onClick={() => { void send(failure.text, true); }}
              disabled={busy}
            >
              Retry
            </button>
          ) : null}
        </div>
      ) : null}
      {elsewhere !== null && text !== storedRef.current ? (
        <p className="admin-note__elsewhere">
          {elsewhere === '' ? 'This note was removed elsewhere.' : `This note was changed elsewhere: ${elsewhere}`}
        </p>
      ) : null}
      {done !== null ? <p className="admin-drawer__result" role="status">{done}</p> : null}
    </div>
  );
};
