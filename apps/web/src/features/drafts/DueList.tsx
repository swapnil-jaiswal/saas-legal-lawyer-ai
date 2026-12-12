import type { CSSProperties } from 'react';
import type { DraftMeta } from '@arzi/core/types';
import type { DueListProps } from '../../contract';

const DAY_MS = 24 * 60 * 60 * 1000;

const listStyle: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, maxWidth: '100%' };

const rowStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  marginBottom: 8,
  padding: 10,
  border: '1px solid #d0d0d0',
  borderRadius: 8,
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

// Days from `from` to `to`, both YYYY-MM-DD, compared as UTC midnights so the browser's time
// zone cannot shift the result by a day.
const daysBetween = (from: string, to: string): number | null => {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  return Math.round((end - start) / DAY_MS);
};

const dueLabel = (dueDate: string, today: string): { text: string; overdue: boolean } => {
  const days = daysBetween(today, dueDate);
  if (days === null) return { text: dueDate, overdue: false };
  if (days < 0) return { text: 'Overdue', overdue: true };
  if (days === 0) return { text: 'Due today', overdue: false };
  if (days === 1) return { text: 'Due tomorrow', overdue: false };
  return { text: `Due in ${days} days`, overdue: false };
};

// Soonest first. Drafts without a due date cannot be due, so they go last.
const byDueDate = (a: DraftMeta, b: DraftMeta): number => {
  if (a.dueDate === b.dueDate) return 0;
  if (a.dueDate === null) return 1;
  if (b.dueDate === null) return -1;
  return a.dueDate < b.dueDate ? -1 : 1;
};

export const DueList = ({ items, today, onOpen }: DueListProps) => {
  const rows = items.filter((item) => !item.deleted).sort(byDueDate);

  if (rows.length === 0) {
    return <p style={{ margin: 0, color: '#666' }}>Nothing due</p>;
  }

  return (
    <ul style={listStyle}>
      {rows.map((item) => {
        const label = item.dueDate ? dueLabel(item.dueDate, today) : null;
        return (
          <li key={item.id} style={rowStyle}>
            <button type="button" style={titleButtonStyle} onClick={() => onOpen(item.id)}>
              {item.title}
            </button>
            {label ? (
              <div style={{ fontSize: 13, marginTop: 4, color: label.overdue ? '#a33' : '#555' }}>
                <span>{label.text}</span>
                <span style={{ color: '#777' }}> · {item.dueDate}</span>
              </div>
            ) : null}
            {item.urgent ? <div style={{ fontSize: 13, color: '#a33' }}>Urgent</div> : null}
          </li>
        );
      })}
    </ul>
  );
};
