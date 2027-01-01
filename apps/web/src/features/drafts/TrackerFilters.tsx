// Piece N-8-tracker-web: the tracker filters. Every change sends the whole next filter, so the parent keeps one value.
// Text arrives through `t`; the only core reading here is the title of a document type.
import { LAST_DATE } from '../shared/lastDate';
import { useId, useState } from 'react';
import type { CSSProperties } from 'react';
import type { TrackerFilter } from '@arzi/core/signaturesNext';
import type { TrackerFiltersProps } from '../../contractNext';
import { docTypeTitle } from './TrackerTable';
import { DateWords, dateBoxDescribedBy } from '../shared/DateWords';
import { Fold } from '../../ui/Fold';
import { useDraftPanelOpen } from './draftPanel';

const gridStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'flex-end',
  gap: 12,
  maxWidth: '100%',
  padding: 0,
};

const fieldStyle: CSSProperties = { flex: '1 1 180px', minWidth: 0 };

const labelStyle: CSSProperties = { display: 'block', fontSize: 'var(--small-text, 13px)', marginBottom: 4 };

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  minWidth: 0,
  padding: '6px 8px',
  fontSize: '1rem',
};

const checkStyle: CSSProperties = {
  ...fieldStyle,
  flex: '0 0 auto',
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  paddingBottom: 6,
  // It keeps the same line's room as a field, so its own control stays level with the controls beside it.
  marginBottom: 20,
};

const clearStyle: CSSProperties = { flex: '0 0 auto', minWidth: 0, padding: '6px 12px', fontSize: '0.9375rem' };

// Every field keeps one line's room under its control, whether or not it holds a date to write out. The row is then
// the same height with a date typed or not, so no control of the row moves under the finger while a date is typed.
const wordsRoom: CSSProperties = { minHeight: 20, minWidth: 0 };

// Drops every field left empty, so a cleared filter is exactly {} and an unset urgentOnly never travels as false.
const compact = (filter: TrackerFilter): TrackerFilter => {
  const next: TrackerFilter = {};
  if (filter.docType) next.docType = filter.docType;
  if (filter.court && filter.court.trim() !== '') next.court = filter.court;
  if (filter.status) next.status = filter.status;
  if (filter.urgentOnly === true) next.urgentOnly = true;
  if (filter.dueFrom) next.dueFrom = filter.dueFrom;
  if (filter.dueTo) next.dueTo = filter.dueTo;
  return next;
};

// How many filters are not at their default: the count spoken in the fold's heading.
const activeCount = (filter: TrackerFilter): number =>
  (filter.docType ? 1 : 0) +
  (typeof filter.court === 'string' && filter.court.trim() !== '' ? 1 : 0) +
  (filter.status ? 1 : 0) +
  (filter.urgentOnly === true ? 1 : 0) +
  (filter.dueFrom ? 1 : 0) +
  (filter.dueTo ? 1 : 0);

export const TrackerFilters = ({ t, value, options, statuses, onChange }: TrackerFiltersProps) => {
  const fieldId = useId();
  const fromId = `${fieldId}-from`;
  const toId = `${fieldId}-to`;
  const send = (patch: Partial<TrackerFilter>): void => onChange(compact({ ...value, ...patch }));
  // Decision 13: the fold starts open only when a filter was already set at the first render.
  const [openAtFirst] = useState(() => activeCount(value) > 0);
  const panelOpen = useDraftPanelOpen();

  // The New draft panel is in front: the list tools stand aside until it closes.
  if (panelOpen) return null;

  return (
    <Fold title={t('design_e.filters', { count: activeCount(value) })} defaultOpen={openAtFirst} level={2}>
    <div style={gridStyle}>
      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor={`${fieldId}-type`}>
          {t('tracker.filter.doc_type')}
        </label>
        <select
          id={`${fieldId}-type`}
          style={controlStyle}
          value={value.docType ?? ''}
          onChange={(event) => send({ docType: event.target.value || undefined })}
        >
          <option value="">{t('tracker.filter.any')}</option>
          {options.docTypes.map((docType) => (
            <option key={docType} value={docType}>
              {docTypeTitle(docType, t)}
            </option>
          ))}
        </select>
        <div style={wordsRoom} />
      </div>

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor={`${fieldId}-court`}>
          {t('tracker.filter.court')}
        </label>
        <select
          id={`${fieldId}-court`}
          style={controlStyle}
          value={value.court ?? ''}
          onChange={(event) => send({ court: event.target.value || undefined })}
        >
          <option value="">{t('tracker.filter.any')}</option>
          {options.courts.map((court) => (
            <option key={court} value={court}>
              {court}
            </option>
          ))}
        </select>
        <div style={wordsRoom} />
      </div>

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor={`${fieldId}-status`}>
          {t('tracker.filter.status')}
        </label>
        <select
          id={`${fieldId}-status`}
          style={controlStyle}
          value={value.status ?? ''}
          onChange={(event) => send({ status: (event.target.value || undefined) as TrackerFilter['status'] })}
        >
          <option value="">{t('tracker.filter.any')}</option>
          {statuses.map((status) => (
            <option key={status} value={status}>
              {t(`status.${status}`)}
            </option>
          ))}
        </select>
        <div style={wordsRoom} />
      </div>

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor={fromId}>
          {t('tracker.filter.due_from')}
        </label>
        <input
          id={fromId}
          style={controlStyle}
          type="date"
          max={LAST_DATE}
          value={value.dueFrom ?? ''}
          aria-describedby={dateBoxDescribedBy(fromId, value.dueFrom ?? '')}
          onChange={(event) => send({ dueFrom: event.target.value || undefined })}
        />
        <div style={wordsRoom}>
          <DateWords id={fromId} value={value.dueFrom ?? ''} />
        </div>
      </div>

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor={toId}>
          {t('tracker.filter.due_to')}
        </label>
        <input
          id={toId}
          style={controlStyle}
          type="date"
          max={LAST_DATE}
          value={value.dueTo ?? ''}
          aria-describedby={dateBoxDescribedBy(toId, value.dueTo ?? '')}
          onChange={(event) => send({ dueTo: event.target.value || undefined })}
        />
        <div style={wordsRoom}>
          <DateWords id={toId} value={value.dueTo ?? ''} />
        </div>
      </div>

      {value.dueFrom !== undefined && value.dueTo !== undefined && value.dueFrom > value.dueTo ? (
        <p role="status" style={{ flex: '1 1 100%', margin: '0 0 8px', color: 'var(--warn)' }}>
          {t('tracker.filter.due_backwards')}
        </p>
      ) : null}

      <div style={checkStyle}>
        <input
          id={`${fieldId}-urgent`}
          type="checkbox"
          checked={value.urgentOnly === true}
          onChange={(event) => send({ urgentOnly: event.target.checked })}
        />
        <label style={{ ...labelStyle, marginBottom: 0 }} htmlFor={`${fieldId}-urgent`}>
          {t('tracker.filter.urgent_only')}
        </label>
      </div>

      <div style={{ flex: '0 0 auto', marginBottom: 20 }}>
        <button type="button" style={clearStyle} onClick={() => onChange({})}>
          {t('tracker.filter.clear')}
        </button>
      </div>
    </div>
    </Fold>
  );
};
