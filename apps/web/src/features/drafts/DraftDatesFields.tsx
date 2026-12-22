// The Dates form of one draft: its status, the day its work is due, Urgent, the next court date and the order note.
// The Drafts list opens it under a row; Due opens the same form in a sheet from \"Add date\" (phone round, item 9).
import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import type { DraftStatus } from '@arzi/core/types';
import { isIsoDate } from '@arzi/core/drafts';
import type { T } from '../../contractNext';
import type { DraftsListProps } from '../../contract';
import { DateWords, dateBoxDescribedBy } from '../shared/DateWords';

const NOTE_MAX = 280;
const DATE_MIN = '1000-01-01';
const DATE_MAX = '9999-12-31';
// The same field-message style the document type date fields use.
const messageStyle: CSSProperties = { margin: '4px 0 0', fontSize: 'var(--small-text, 13px)', color: 'var(--danger)' };
// A date box value this app can store: empty clears the date, anything else must be a real four-digit-year date
// no earlier than 1000-01-01. The store uses this same check, so the form and the store agree on what a date is.
export const goodDate = (value: unknown): boolean =>
  typeof value === 'string' && (value === '' || (isIsoDate(value) && value >= DATE_MIN));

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
  onChange(patch: DraftDatesPatch): void;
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

  // A saved date that changes from outside the box (another draft, a discard, a settled save) shows in the box.
  useEffect(() => {
    setDueText(values.dueDate ?? '');
  }, [values.dueDate]);
  useEffect(() => {
    setNextText(values.nextDate ?? '');
  }, [values.nextDate]);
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
            if (value === '') {
              // Cleared on purpose: the saved date is cleared.
              setDueText('');
              setDueError(false);
              onChange({ dueDate: null });
              return;
            }
            if (goodDate(value)) {
              setDueText(value);
              setDueError(false);
              onChange({ dueDate: value });
              return;
            }
            if (isPartialDate(value)) {
              // A year being typed digit by digit: hold the digits, save nothing and show no error yet.
              setDueText(value);
              setDueError(false);
              return;
            }
            // A complete value the app cannot store: refused, the box keeps showing the date it already held.
            setDueError(true);
          }}
          onBlur={() => {
            if (dueText !== '' && !goodDate(dueText)) setDueError(true);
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
            if (value === '') {
              // Cleared on purpose: the saved date is cleared.
              setNextText('');
              setNextError(false);
              onChange({ nextDate: null, nextDateFrom: 'advocate' });
              return;
            }
            if (goodDate(value)) {
              setNextText(value);
              setNextError(false);
              onChange({ nextDate: value, nextDateFrom: 'advocate' });
              return;
            }
            if (isPartialDate(value)) {
              // A year being typed digit by digit: hold the digits, save nothing and show no error yet.
              setNextText(value);
              setNextError(false);
              return;
            }
            // A complete value the app cannot store: refused, the box keeps showing the date it already held.
            setNextError(true);
          }}
          onBlur={() => {
            if (nextText !== '' && !goodDate(nextText)) setNextError(true);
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
