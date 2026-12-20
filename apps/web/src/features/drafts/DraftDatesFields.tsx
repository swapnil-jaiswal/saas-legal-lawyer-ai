// The Dates form of one draft: its status, the day its work is due, Urgent, the next court date and the order note.
// The Drafts list opens it under a row; Due opens the same form in a sheet from \"Add date\" (phone round, item 9).
import type { CSSProperties } from 'react';
import type { DraftStatus } from '@arzi/core/types';
import type { T } from '../../contractNext';
import type { DraftsListProps } from '../../contract';
import { DateWords, dateBoxDescribedBy } from '../shared/DateWords';

const NOTE_MAX = 280;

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
          value={values.dueDate ?? ''}
          aria-describedby={dateBoxDescribedBy(dueId, values.dueDate ?? '')}
          onChange={(event) => onChange({ dueDate: event.target.value || null })}
        />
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
          value={values.nextDate ?? ''}
          aria-describedby={dateBoxDescribedBy(nextId, values.nextDate ?? '')}
          onChange={(event) => onChange({ nextDate: event.target.value || null, nextDateFrom: 'advocate' })}
        />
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
