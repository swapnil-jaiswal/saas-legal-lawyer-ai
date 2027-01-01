// Piece N-6-date-fields. Shows the dates a document type asks for and what is wrong with each one. No period, last
// day or count of days is computed here: the panel repeats the status the view gives it.
import { LAST_DATE } from '../shared/lastDate';
import { useId } from 'react';
import type { CSSProperties } from 'react';
import type { DateFieldRow, DateFieldsView } from '@arzi/core/signaturesNext';
import type { DateFieldsPanelProps } from '../../contractNext';
import { DateWords, dateBoxDescribedBy } from '../shared/DateWords';
import { Fold } from '../../ui/Fold';
import { dateFieldName } from './docTypeName';

const listStyle: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, maxWidth: '100%' };

const itemStyle: CSSProperties = { marginBottom: 12, minWidth: 0, maxWidth: '100%' };

const labelStyle: CSSProperties = { display: 'block', fontSize: 'var(--small-text, 13px)', marginBottom: 4 };

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  minWidth: 0,
  padding: '6px 8px',
  fontSize: '1rem',
};

const messageStyle: CSSProperties = { margin: '4px 0 0', fontSize: 'var(--small-text, 13px)', color: 'var(--danger)' };

const offerStyle: CSSProperties = { margin: '4px 0 0', fontSize: 'var(--small-text, 13px)' };

const noticeStyle: CSSProperties = { margin: '12px 0 0', fontSize: 'var(--small-text, 13px)', color: 'var(--ink-soft)' };

// The one thing to say about a field, or null when there is nothing to say. A missing required field comes first:
// it is empty or not a date, so its own status would only repeat that.
const problemFor = (row: DateFieldRow, missingRequired: readonly string[]): string | null => {
  if (missingRequired.includes(row.key)) return 'date.required';
  if (row.status === 'not_a_date') return 'date.not_a_date';
  if (row.status === 'after_today') return 'date.after_today';
  return null;
};

export const DateFieldsPanel = ({ t, view, onChange, offers, onUseOffer }: DateFieldsPanelProps & {
  offers?: Readonly<Record<string, string>>; onUseOffer?: (key: string) => void
}) => {
  // One prefix per panel, so two panels on one page still give every input and message its own id.
  const prefix = useId();
  const more = view.rows.filter((row) => row.group === 'more_details');
  const main = view.rows.filter((row) => row.group !== 'more_details');

  const renderRow = (row: DateFieldsView['rows'][number], index: number) => {
    const inputId = `${prefix}-date-${index}`;
    const messageId = `${prefix}-date-message-${index}`;
    const problem = problemFor(row, view.missingRequired);
    return (
      <li key={row.key} style={itemStyle}>
        <label style={labelStyle} htmlFor={inputId}>
          {dateFieldName(row.key, row.label, t)}
        </label>
        <input
          id={inputId}
          type="date"
          max={LAST_DATE}
          style={controlStyle}
          value={row.value}
          required={row.required}
          aria-describedby={dateBoxDescribedBy(inputId, row.value, problem === null ? null : messageId)}
          onChange={(event) => onChange(row.key, event.target.value)}
        />
        <DateWords id={inputId} value={row.value} />
        {offers?.[row.key] === undefined ? null : (
          <p style={offerStyle}>
            <span>{t('date.from_facts', { date: offers[row.key]! })}</span>{' '}
            <button type="button" onClick={() => onUseOffer?.(row.key)}>{t('date.use_this_date')}</button>
          </p>
        )}
        {problem === null ? null : (
          <p id={messageId} style={messageStyle}>
            {t(problem)}
          </p>
        )}
      </li>
    );
  };

  return (
    <section style={{ maxWidth: '100%' }}>
      {main.length === 0 ? null : (
        <ul style={listStyle}>
          {main.map((row) => renderRow(row, view.rows.indexOf(row)))}
        </ul>
      )}
      {more.length === 0 ? null : (
        <Fold title={t('doctype.more_details')} defaultOpen={false}>
          <ul style={listStyle}>
            {more.map((row) => renderRow(row, view.rows.indexOf(row)))}
          </ul>
        </Fold>
      )}
      {view.showLimitationNotice ? (
        <p role="note" style={noticeStyle}>
          {t('doctype.limitation_notice')}
        </p>
      ) : null}
    </section>
  );
};
