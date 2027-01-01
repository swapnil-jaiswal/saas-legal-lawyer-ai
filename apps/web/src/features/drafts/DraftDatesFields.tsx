// The Dates form of one draft: its status, the day its work is due, Urgent, the next court date and the order note.
// The Drafts list opens it under a row; Due opens the same form in a sheet from \"Add date\" (phone round, item 9).
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { DraftStatus } from '@arzi/core/types';
import { DATE_MIN, goodDate } from '@arzi/core/drafts';
import type { T } from '../../contractNext';
import type { DraftsListProps } from '../../contract';
import { DateWords, dateBoxDescribedBy } from '../shared/DateWords';

const NOTE_MAX = 280;
const DATE_MAX = '9999-12-31';
// The same field-message style the document type date fields use.
const messageStyle: CSSProperties = { margin: '4px 0 0', fontSize: 'var(--small-text, 13px)', color: 'var(--danger)' };

// A change the parent may report back: the store hook answers true or false once the write settles, the Due sheet
// writes through its queue and answers nothing.
export type DraftDateChange = void | boolean | Promise<void | boolean>;

// Chrome reports a date box's year digit by digit while it is typed (0002, 0020, 0202, 2027): such a value has
// four year digits but a year below the floor. It is a date still being typed, never a reason to clear the saved one.
const isPartialDate = (value: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && Number(value.slice(0, 4)) < 1000;

export type DraftDatesPatch = Parameters<DraftsListProps['onUpdateMeta']>[1];

/** The values the form shows: the fields of a draft's meta it edits. */
export interface DraftDatesValues {
  status: DraftStatus;
  dueDate: string | null;
  urgent: boolean;
  nextDate: string | null;
  orderNote: string;
}

const fieldStyle: CSSProperties = { marginBottom: 8, minWidth: 0 };

const labelStyle: CSSProperties = {
  display: 'block',
  // 14 px on a phone (the --small-text floor), 13 px on a wider screen as before.
  fontSize: 'var(--small-text, 13px)',
  // A whole-pixel line box: a label's height is then a whole number, so a long screen above another one never leaves
  // it a fraction of a pixel off, which is what makes a browser scroll a focused field just past the top edge.
  lineHeight: '20px',
  marginBottom: 4,
};

// The urgent row is a target in its own right: a 24 px box on a row at least 32 px tall, and a label that covers the
// row, so a thumb that lands beside the word still marks the draft.
const checkRowStyle: CSSProperties = { ...fieldStyle, display: 'flex', alignItems: 'stretch', gap: 8, minHeight: 32 };
const checkBoxStyle: CSSProperties = { boxSizing: 'border-box', flex: '0 0 auto', width: 24, height: 24, margin: 0 };
const checkLabelStyle: CSSProperties = { ...labelStyle, display: 'flex', alignItems: 'center', minHeight: 24,
  marginBottom: 0, padding: '4px 0', cursor: 'pointer' };

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  minWidth: 0,
  padding: '6px 8px',
  fontSize: '1rem',
};

export function DraftDatesFields({ fieldId, values, statuses, onChange, t }: {
  /** A prefix unique on the page: each box's id starts with it. */
  fieldId: string;
  values: DraftDatesValues;
  statuses: readonly DraftStatus[];
  onChange(patch: DraftDatesPatch): DraftDateChange;
  t: T;
}) {
  const dueId = `${fieldId}-due`;
  const nextId = `${fieldId}-next`;
  // What the boxes show while a date is being typed. A complete good date goes to the parent at once; the digits
  // of a year in progress stay here, so the saved date is never cleared halfway through typing.
  const [dueText, setDueText] = useState(values.dueDate ?? '');
  const [nextText, setNextText] = useState(values.nextDate ?? '');
  const [dueError, setDueError] = useState(false);
  const [nextError, setNextError] = useState(false);
  const [statusValue, setStatusValue] = useState(values.status);
  const [urgentValue, setUrgentValue] = useState(values.urgent);
  const [noteValue, setNoteValue] = useState(values.orderNote);

  // The latest stored values, for a save that settles after a re-render.
  const valuesRef = useRef(values);
  valuesRef.current = values;
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // For each date box: the last date sent to the parent (undefined before any send), whether the user typed after
  // that send, whether the box holds text the stored value does not, whether Chrome reported an empty value with
  // validity.badInput, and a number that tells one write from a later one.
  const dueLastSent = useRef<string | null | undefined>(undefined);
  const dueTypedSince = useRef(false);
  const dueDirty = useRef(false);
  const dueBadInput = useRef(false);
  const dueSeq = useRef(0);
  // Saves sent and not yet answered: a blur while one is unanswered must not make the box forget its edit.
  const duePending = useRef(0);
  const nextLastSent = useRef<string | null | undefined>(undefined);
  const nextTypedSince = useRef(false);
  const nextDirty = useRef(false);
  const nextBadInput = useRef(false);
  const nextSeq = useRef(0);
  const nextPending = useRef(0);

  // The status, Urgent and note are held on screen at once too, and a change waits for the one before it (one
  // change a field at a time, each carrying the latest words typed): a slow save never empties the note box or flips
  // Urgent back while the write is on its way.
  type PlainField = 'status' | 'urgent' | 'orderNote';
  const plainQueues = useRef<Record<PlainField, {
    busy: boolean;
    pending: { patch: DraftDatesPatch; onFail: () => void; send: typeof onChange } | null;
  }>>({
    status: { busy: false, pending: null },
    urgent: { busy: false, pending: null },
    orderNote: { busy: false, pending: null },
  });
  const sendPlain = (field: PlainField, patch: DraftDatesPatch, onFail: () => void): void => {
    const queue = plainQueues.current[field];
    if (queue.busy) {
      queue.pending = { patch, onFail, send: onChange };
      return;
    }
    queue.busy = true;
    const go = (nextPatch: DraftDatesPatch, nextFail: () => void, send: typeof onChange): void => {
      const settle = (ok: boolean | void): void => {
        if (ok === false && mountedRef.current) nextFail();
        // Words still waiting are sent also when the form was closed in between.
        const waiting = queue.pending;
        queue.pending = null;
        if (waiting !== null) {
          go(waiting.patch, waiting.onFail, waiting.send);
          return;
        }
        queue.busy = false;
      };
      const result = send(nextPatch);
      if (result !== null && typeof result === 'object'
        && typeof (result as PromiseLike<unknown>).then === 'function') {
        void Promise.resolve(result as PromiseLike<unknown>).then(
          (ok) => settle(ok as boolean | void),
          () => settle(false),
        );
      } else {
        settle(result as boolean | void);
      }
    };
    go(patch, onFail, onChange);
  };

  // Values changed from outside the form (a stored write settling, another tab, Discard) show in the boxes, but
  // never while a change of that field is on its way: the stored value of an earlier save must not replace newer words.
  useEffect(() => { if (!plainQueues.current.status.busy) setStatusValue(values.status); }, [values.status]);
  useEffect(() => { if (!plainQueues.current.urgent.busy) setUrgentValue(values.urgent); }, [values.urgent]);
  useEffect(() => { if (!plainQueues.current.orderNote.busy) setNoteValue(values.orderNote); }, [values.orderNote]);

  // A saved date that changes from outside the box (another draft, a discard, a settled save) shows in the box.
  // While the box holds text of its own, only the echo of the exact value it sent is adopted, and only when the
  // user has not typed since that send: a late save never replaces newer typing.
  useEffect(() => {
    const stored = values.dueDate ?? '';
    if (dueDirty.current) {
      const echo = dueLastSent.current !== undefined && stored === (dueLastSent.current ?? '');
      if (!echo || dueTypedSince.current) return;
    }
    setDueText(stored);
    setDueError(false);
    dueLastSent.current = undefined;
    dueTypedSince.current = false;
    dueDirty.current = false;
    dueBadInput.current = false;
    duePending.current = 0;
  }, [values.dueDate]);
  useEffect(() => {
    const stored = values.nextDate ?? '';
    if (nextDirty.current) {
      const echo = nextLastSent.current !== undefined && stored === (nextLastSent.current ?? '');
      if (!echo || nextTypedSince.current) return;
    }
    setNextText(stored);
    setNextError(false);
    nextLastSent.current = undefined;
    nextTypedSince.current = false;
    nextDirty.current = false;
    nextBadInput.current = false;
    nextPending.current = 0;
  }, [values.nextDate]);

  // A failed save leaves the stored date in force: the box shows it again, never a date the store does not hold.
  // A result for an earlier write, or one after newer typing, does not touch the box. The box forgets its dirty
  // mark and last sent value only when a write settles, never while one is still unanswered.
  const watchResult = (
    result: DraftDateChange,
    field: 'due' | 'next',
    seq: number,
    pending: { current: number },
  ): void => {
    const settled = (): void => {
      pending.current = Math.max(0, pending.current - 1);
    };
    const fail = (): void => {
      if (!mountedRef.current) return;
      if (field === 'due') {
        if (seq !== dueSeq.current || dueTypedSince.current) return;
        dueLastSent.current = undefined;
        dueBadInput.current = false;
        dueTypedSince.current = false;
        dueDirty.current = false;
        setDueText(valuesRef.current.dueDate ?? '');
        setDueError(false);
      } else {
        if (seq !== nextSeq.current || nextTypedSince.current) return;
        nextLastSent.current = undefined;
        nextBadInput.current = false;
        nextTypedSince.current = false;
        nextDirty.current = false;
        setNextText(valuesRef.current.nextDate ?? '');
        setNextError(false);
      }
    };
    // The latest save stored its value and nothing is pending or typed since: the box is no longer holding an edit
    // of its own. Without this a pick-then-clear with the pick failed leaves the box dirty for good, so a date
    // later brought in by sync stays hidden and a tab through the empty box erases it. The box keeps the date it
    // shows here: the values effect shows the saved date once the parent re-renders with it, so a save that
    // settles before that re-render, or a re-read that fails, never puts the old stored date back in the box.
    const succeed = (): void => {
      if (!mountedRef.current) return;
      if (field === 'due') {
        if (seq !== dueSeq.current || pending.current > 0 || dueTypedSince.current) return;
        dueLastSent.current = undefined;
        dueBadInput.current = false;
        dueTypedSince.current = false;
        dueDirty.current = false;
      } else {
        if (seq !== nextSeq.current || pending.current > 0 || nextTypedSince.current) return;
        nextLastSent.current = undefined;
        nextBadInput.current = false;
        nextTypedSince.current = false;
        nextDirty.current = false;
      }
    };
    if (result !== null && typeof result === 'object'
      && typeof (result as PromiseLike<unknown>).then === 'function') {
      void Promise.resolve(result as PromiseLike<unknown>).then((ok) => {
        settled();
        if (ok === false) fail();
        else if (ok === true) succeed();
      }, () => {
        settled();
        fail();
      });
    } else {
      settled();
      if (result === false) fail();
      else if (result === true) succeed();
    }
  };

  const sendDue = (value: string | null, patch: DraftDatesPatch): void => {
    const stored = valuesRef.current.dueDate ?? '';
    const nextValue = value ?? '';
    // Sending the value already stored with no save in flight changes nothing and must not leave the box dirty
    // forever: a later sync or diary date still shows.
    if (nextValue === stored && duePending.current === 0) {
      dueLastSent.current = undefined;
      dueTypedSince.current = false;
      dueDirty.current = false;
      return;
    }
    // An edit newer than the stored value, or any save still in flight, keeps the box from adopting a late echo.
    dueDirty.current = nextValue !== stored || duePending.current > 0;
    dueLastSent.current = value;
    dueTypedSince.current = false;
    duePending.current += 1;
    const seq = dueSeq.current + 1;
    dueSeq.current = seq;
    watchResult(onChange(patch), 'due', seq, duePending);
  };
  const sendNext = (value: string | null, patch: DraftDatesPatch): void => {
    const stored = valuesRef.current.nextDate ?? '';
    const nextValue = value ?? '';
    if (nextValue === stored && nextPending.current === 0) {
      nextLastSent.current = undefined;
      nextTypedSince.current = false;
      nextDirty.current = false;
      return;
    }
    nextDirty.current = nextValue !== stored || nextPending.current > 0;
    nextLastSent.current = value;
    nextTypedSince.current = false;
    nextPending.current += 1;
    const seq = nextSeq.current + 1;
    nextSeq.current = seq;
    watchResult(onChange(patch), 'next', seq, nextPending);
  };

  return (
    <div className="form-grid form-grid--narrow">
      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor={`${fieldId}-status`}>
          {t('drafts.field.status')}
        </label>
        <select
          id={`${fieldId}-status`}
          style={controlStyle}
          value={statusValue}
          onChange={(event) => {
            const next = event.target.value as DraftStatus;
            setStatusValue(next);
            sendPlain('status', { status: next }, () => {
              if (plainQueues.current.status.pending === null) setStatusValue(valuesRef.current.status);
            });
          }}
        >
          {statuses.map((status) => (
            <option key={status} value={status}>
              {t(`status.${status}`)}
            </option>
          ))}
        </select>
      </div>

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor={dueId}>
          {t('drafts.field.due_date')}
        </label>
        <input
          id={dueId}
          style={controlStyle}
          type="date"
          min={DATE_MIN}
          max={DATE_MAX}
          value={dueText}
          aria-describedby={dateBoxDescribedBy(dueId, values.dueDate ?? '', dueError ? `${dueId}-error` : null)}
          onChange={(event) => {
            const value = event.target.value;
            const badInput = event.target.validity?.badInput === true;
            if (value === '' && !badInput) {
              // Cleared on purpose: the saved date is cleared.
              setDueText('');
              setDueError(false);
              dueBadInput.current = false;
              sendDue(null, { dueDate: null });
              return;
            }
            if (value === '' && badInput) {
              // Chrome says '' while one part is blanked or impossible (31 Feb): hold it locally, save nothing.
              // The edit is newer than the stored value: never recompute dirty against the stale value.
              setDueText('');
              setDueError(false);
              dueBadInput.current = true;
              dueTypedSince.current = true;
              dueDirty.current = true;
              return;
            }
            if (goodDate(value)) {
              setDueText(value);
              setDueError(false);
              dueBadInput.current = false;
              sendDue(value, { dueDate: value });
              return;
            }
            if (isPartialDate(value)) {
              // A year being typed digit by digit: hold the digits, save nothing and show no error yet.
              setDueText(value);
              setDueError(false);
              dueBadInput.current = false;
              dueTypedSince.current = true;
              dueDirty.current = true;
              return;
            }
            // A complete value the app cannot store: refused, the box keeps showing the date it already held.
            setDueError(true);
          }}
          onBlur={(event) => {
            const liveValue = event.target.value;
            const liveBad = event.target.validity?.badInput === true;
            if (liveValue === '' && !liveBad) {
              // Cleared part by part from the keyboard: the browser fires no change once value is already '',
              // so the live box is cleared on purpose here. Clear the error and save null when a date is stored.
              setDueText('');
              setDueError(false);
              dueBadInput.current = false;
              const stored = valuesRef.current.dueDate ?? '';
              if (stored !== '' || duePending.current > 0) {
                sendDue(null, { dueDate: null });
              } else {
                dueTypedSince.current = false;
                dueDirty.current = false;
                dueLastSent.current = undefined;
              }
              return;
            }
            const bad = liveBad || (liveValue !== '' && !goodDate(liveValue));
            if (bad) {
              // A save still unanswered keeps its dirty mark, last sent value and sequence: only a settled echo
              // or failure clears them. With a valid stored date back in the box the error is cleared too.
              const stored = valuesRef.current.dueDate ?? '';
              setDueText(stored);
              setDueError(!(stored !== '' && goodDate(stored)));
              dueBadInput.current = false;
              dueTypedSince.current = false;
              if (duePending.current === 0) {
                dueDirty.current = false;
                dueLastSent.current = undefined;
              }
            }
          }}
        />
        {dueError ? <p id={`${dueId}-error`} style={messageStyle}>{t('date.not_a_date')}</p> : null}
        <DateWords id={dueId} value={values.dueDate ?? ''} />
      </div>

      <div className="check-cell" style={checkRowStyle}>
        <input
          id={`${fieldId}-urgent`}
          type="checkbox"
          style={checkBoxStyle}
          checked={urgentValue}
          onChange={(event) => {
            const next = event.target.checked;
            setUrgentValue(next);
            sendPlain('urgent', { urgent: next }, () => {
              if (plainQueues.current.urgent.pending === null) setUrgentValue(valuesRef.current.urgent);
            });
          }}
        />
        <label style={checkLabelStyle} htmlFor={`${fieldId}-urgent`}>
          {t('drafts.field.urgent')}
        </label>
      </div>

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor={nextId}>
          {t('drafts.field.next_date')}
        </label>
        <input
          id={nextId}
          style={controlStyle}
          type="date"
          min={DATE_MIN}
          max={DATE_MAX}
          value={nextText}
          aria-describedby={dateBoxDescribedBy(nextId, values.nextDate ?? '', nextError ? `${nextId}-error` : null)}
          onChange={(event) => {
            const value = event.target.value;
            const badInput = event.target.validity?.badInput === true;
            if (value === '' && !badInput) {
              // Cleared on purpose: the saved date is cleared.
              setNextText('');
              setNextError(false);
              nextBadInput.current = false;
              sendNext(null, { nextDate: null, nextDateFrom: 'advocate' });
              return;
            }
            if (value === '' && badInput) {
              // Chrome says '' while one part is blanked or impossible (31 Feb): hold it locally, save nothing.
              // The edit is newer than the stored value: never recompute dirty against the stale value.
              setNextText('');
              setNextError(false);
              nextBadInput.current = true;
              nextTypedSince.current = true;
              nextDirty.current = true;
              return;
            }
            if (goodDate(value)) {
              setNextText(value);
              setNextError(false);
              nextBadInput.current = false;
              sendNext(value, { nextDate: value, nextDateFrom: 'advocate' });
              return;
            }
            if (isPartialDate(value)) {
              // A year being typed digit by digit: hold the digits, save nothing and show no error yet.
              setNextText(value);
              setNextError(false);
              nextBadInput.current = false;
              nextTypedSince.current = true;
              nextDirty.current = true;
              return;
            }
            // A complete value the app cannot store: refused, the box keeps showing the date it already held.
            setNextError(true);
          }}
          onBlur={(event) => {
            const liveValue = event.target.value;
            const liveBad = event.target.validity?.badInput === true;
            if (liveValue === '' && !liveBad) {
              // Cleared part by part from the keyboard: the browser fires no change once value is already '',
              // so the live box is cleared on purpose here. Clear the error and save null when a date is stored.
              setNextText('');
              setNextError(false);
              nextBadInput.current = false;
              const stored = valuesRef.current.nextDate ?? '';
              if (stored !== '' || nextPending.current > 0) {
                sendNext(null, { nextDate: null, nextDateFrom: 'advocate' });
              } else {
                nextTypedSince.current = false;
                nextDirty.current = false;
                nextLastSent.current = undefined;
              }
              return;
            }
            const bad = liveBad || (liveValue !== '' && !goodDate(liveValue));
            if (bad) {
              // A save still unanswered keeps its dirty mark, last sent value and sequence: only a settled echo
              // or failure clears them. With a valid stored date back in the box the error is cleared too.
              const stored = valuesRef.current.nextDate ?? '';
              setNextText(stored);
              setNextError(!(stored !== '' && goodDate(stored)));
              nextBadInput.current = false;
              nextTypedSince.current = false;
              if (nextPending.current === 0) {
                nextDirty.current = false;
                nextLastSent.current = undefined;
              }
            }
          }}
        />
        {nextError ? <p id={`${nextId}-error`} style={messageStyle}>{t('date.not_a_date')}</p> : null}
        <DateWords id={nextId} value={values.nextDate ?? ''} />
      </div>

      <div style={{ ...fieldStyle, marginBottom: 0 }}>
        <label style={labelStyle} htmlFor={`${fieldId}-note`}>
          {t('drafts.field.note')}
        </label>
        <input
          id={`${fieldId}-note`}
          style={controlStyle}
          type="text"
          maxLength={NOTE_MAX}
          value={noteValue}
          onChange={(event) => {
            const next = event.target.value;
            setNoteValue(next);
            sendPlain('orderNote', { orderNote: next }, () => {
              if (plainQueues.current.orderNote.pending === null) setNoteValue(valuesRef.current.orderNote);
            });
          }}
        />
      </div>
    </div>
  );
}
