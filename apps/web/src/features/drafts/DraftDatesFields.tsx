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
  fontSize: 16,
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
  const nextLastSent = useRef<string | null | undefined>(undefined);
  const nextTypedSince = useRef(false);
  const nextDirty = useRef(false);
  const nextBadInput = useRef(false);
  const nextSeq = useRef(0);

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
    dueLastSent.current = undefined;
    dueTypedSince.current = false;
    dueDirty.current = false;
    dueBadInput.current = false;
  }, [values.dueDate]);
  useEffect(() => {
    const stored = values.nextDate ?? '';
    if (nextDirty.current) {
      const echo = nextLastSent.current !== undefined && stored === (nextLastSent.current ?? '');
      if (!echo || nextTypedSince.current) return;
    }
    setNextText(stored);
    nextLastSent.current = undefined;
    nextTypedSince.current = false;
    nextDirty.current = false;
    nextBadInput.current = false;
  }, [values.nextDate]);

  // A failed save leaves the stored date in force: the box shows it again, never a date the store does not hold.
  // A result for an earlier write, or one after newer typing, does not touch the box.
  const watchResult = (result: DraftDateChange, field: 'due' | 'next', seq: number): void => {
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
    if (result !== null && typeof result === 'object'
      && typeof (result as PromiseLike<unknown>).then === 'function') {
      void Promise.resolve(result as PromiseLike<unknown>).then((ok) => {
        if (ok === false) fail();
      }, fail);
    } else if (result === false) {
      fail();
    }
  };

  const sendDue = (value: string | null, patch: DraftDatesPatch): void => {
    dueLastSent.current = value;
    dueTypedSince.current = false;
    dueDirty.current = value !== (valuesRef.current.dueDate ?? '');
    const seq = dueSeq.current + 1;
    dueSeq.current = seq;
    watchResult(onChange(patch), 'due', seq);
  };
  const sendNext = (value: string | null, patch: DraftDatesPatch): void => {
    nextLastSent.current = value;
    nextTypedSince.current = false;
    nextDirty.current = value !== (valuesRef.current.nextDate ?? '');
    const seq = nextSeq.current + 1;
    nextSeq.current = seq;
    watchResult(onChange(patch), 'next', seq);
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
          value={values.status}
          onChange={(event) => onChange({ status: event.target.value as DraftStatus })}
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
              setDueText('');
              setDueError(false);
              dueBadInput.current = true;
              dueTypedSince.current = true;
              dueDirty.current = '' !== (valuesRef.current.dueDate ?? '');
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
              dueDirty.current = value !== (valuesRef.current.dueDate ?? '');
              return;
            }
            // A complete value the app cannot store: refused, the box keeps showing the date it already held.
            setDueError(true);
          }}
          onBlur={() => {
            const bad = dueBadInput.current || (dueText !== '' && !goodDate(dueText));
            if (bad) {
              setDueError(true);
              setDueText(values.dueDate ?? '');
              dueBadInput.current = false;
              dueTypedSince.current = false;
              dueDirty.current = false;
              dueLastSent.current = undefined;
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
          checked={values.urgent}
          onChange={(event) => onChange({ urgent: event.target.checked })}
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
              setNextText('');
              setNextError(false);
              nextBadInput.current = true;
              nextTypedSince.current = true;
              nextDirty.current = '' !== (valuesRef.current.nextDate ?? '');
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
              nextDirty.current = value !== (valuesRef.current.nextDate ?? '');
              return;
            }
            // A complete value the app cannot store: refused, the box keeps showing the date it already held.
            setNextError(true);
          }}
          onBlur={() => {
            const bad = nextBadInput.current || (nextText !== '' && !goodDate(nextText));
            if (bad) {
              setNextError(true);
              setNextText(values.nextDate ?? '');
              nextBadInput.current = false;
              nextTypedSince.current = false;
              nextDirty.current = false;
              nextLastSent.current = undefined;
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
          value={values.orderNote}
          onChange={(event) => onChange({ orderNote: event.target.value })}
        />
      </div>
    </div>
  );
}
