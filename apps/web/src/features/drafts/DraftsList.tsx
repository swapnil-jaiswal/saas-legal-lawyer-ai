import { useId } from 'react';
import type { CSSProperties } from 'react';
import type { DraftMeta, DraftStatus } from '@arzi/core/types';
import type { DraftsListProps } from '../../contract';

const NOTE_MAX = 280;

const statusLabels: Record<DraftStatus, string> = {
  in_progress: 'In progress',
  ready: 'Ready',
  filed: 'Filed',
  archived: 'Archived',
};

const listStyle: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, maxWidth: '100%' };

const cardStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  marginBottom: 12,
  padding: 12,
  border: '1px solid #d0d0d0',
  borderRadius: 8,
};

const fieldStyle: CSSProperties = { marginBottom: 8, minWidth: 0 };

const labelStyle: CSSProperties = { display: 'block', fontSize: 13, marginBottom: 4 };

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  minWidth: 0,
  padding: '6px 8px',
  fontSize: 16,
};

const titleButtonStyle: CSSProperties = {
  background: 'none',
  border: 'none',
  padding: 0,
  margin: 0,
  font: 'inherit',
  fontWeight: 600,
  textAlign: 'left',
  textDecoration: 'underline',
  cursor: 'pointer',
  wordBreak: 'break-word',
};

const dueBadgeStyle: CSSProperties = { fontSize: 13, color: '#a33' };

// Compares two YYYY-MM-DD dates as UTC midnights, so the result does not depend on the
// browser's time zone.
const isOverdue = (dueDate: string | null, today: string): boolean => {
  if (!dueDate) return false;
  const due = Date.parse(`${dueDate}T00:00:00Z`);
  const now = Date.parse(`${today}T00:00:00Z`);
  if (Number.isNaN(due) || Number.isNaN(now)) return false;
  return due < now;
};

const DraftRow = ({
  draft,
  today,
  statuses,
  onOpen,
  onUpdateMeta,
}: {
  draft: DraftMeta;
  today: string;
  statuses: DraftStatus[];
  onOpen(id: string): void;
  onUpdateMeta(id: string, patch: Parameters<DraftsListProps['onUpdateMeta']>[1]): void;
}) => {
  const fieldId = useId();

  return (
    <li style={cardStyle}>
      <div style={fieldStyle}>
        <button type="button" style={titleButtonStyle} onClick={() => onOpen(draft.id)}>
          {draft.title}
        </button>
        {draft.status === 'archived' ? <span style={{ fontSize: 13, color: '#666' }}> Archived</span> : null}
        {isOverdue(draft.dueDate, today) ? <div style={dueBadgeStyle}>Overdue</div> : null}
      </div>

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor={`${fieldId}-status`}>
          Status
        </label>
        <select
          id={`${fieldId}-status`}
          style={controlStyle}
          value={draft.status}
          onChange={(event) => onUpdateMeta(draft.id, { status: event.target.value as DraftStatus })}
        >
          {statuses.map((status) => (
            <option key={status} value={status}>
              {statusLabels[status] ?? status}
            </option>
          ))}
        </select>
      </div>

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor={`${fieldId}-due`}>
          Due date
        </label>
        <input
          id={`${fieldId}-due`}
          style={controlStyle}
          type="date"
          value={draft.dueDate ?? ''}
          onChange={(event) => onUpdateMeta(draft.id, { dueDate: event.target.value || null })}
        />
      </div>

      <div style={{ ...fieldStyle, display: 'flex', alignItems: 'center', gap: 8 }}>
        <input
          id={`${fieldId}-urgent`}
          type="checkbox"
          checked={draft.urgent}
          onChange={(event) => onUpdateMeta(draft.id, { urgent: event.target.checked })}
        />
        <label style={{ ...labelStyle, marginBottom: 0 }} htmlFor={`${fieldId}-urgent`}>
          Urgent
        </label>
      </div>

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor={`${fieldId}-next`}>
          Next date
        </label>
        <input
          id={`${fieldId}-next`}
          style={controlStyle}
          type="date"
          value={draft.nextDate ?? ''}
          onChange={(event) => onUpdateMeta(draft.id, { nextDate: event.target.value || null })}
        />
      </div>

      <div style={{ ...fieldStyle, marginBottom: 0 }}>
        <label style={labelStyle} htmlFor={`${fieldId}-note`}>
          Note
        </label>
        <input
          id={`${fieldId}-note`}
          style={controlStyle}
          type="text"
          maxLength={NOTE_MAX}
          value={draft.orderNote}
          onChange={(event) => onUpdateMeta(draft.id, { orderNote: event.target.value })}
        />
      </div>
    </li>
  );
};

export const DraftsList = ({ drafts, today, onOpen, onUpdateMeta, statuses }: DraftsListProps) => {
  const visible = drafts.filter((draft) => !draft.deleted);

  if (visible.length === 0) {
    return <p style={{ margin: 0, color: '#666' }}>No drafts yet</p>;
  }

  return (
    <ul style={listStyle}>
      {visible.map((draft) => (
        <DraftRow
          key={draft.id}
          draft={draft}
          today={today}
          statuses={statuses}
          onOpen={onOpen}
          onUpdateMeta={onUpdateMeta}
        />
      ))}
    </ul>
  );
};
