// Piece N-8-tracker-web: the week that holds today, Monday first, with the overdue drafts ahead of it. Each day and
// the overdue list is its own labelled region, so a screen reader can jump between them. Text arrives through `t`.
import type { CSSProperties } from 'react';
import type { TrackerRow } from '@arzi/core/signaturesNext';
import type { WeekViewProps } from '../../contractNext';
import './WeekView.css';

const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

const pageStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%' };

const titleStyle: CSSProperties = { margin: '0 0 4px', fontSize: 20 };
const weekStyle: CSSProperties = { margin: '0 0 12px', fontSize: 15, fontWeight: 500, color: '#555' };

const sectionStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', marginBottom: 16 };
const sectionHeadStyle: CSSProperties = { margin: '0 0 6px', fontSize: 15 };

const listStyle: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, maxWidth: '100%' };

const itemStyle: CSSProperties = {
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

const badgeStyle: CSSProperties = { marginLeft: 6, fontSize: 12, color: '#a33' };
const noteStyle: CSSProperties = { marginTop: 4, fontSize: 13, color: '#555', overflowWrap: 'anywhere' };
const emptyStyle: CSSProperties = { margin: 0, fontSize: 13, color: '#666' };

const Row = ({ t, row, onOpen }: { t: WeekViewProps['t']; row: TrackerRow; onOpen(id: string): void }) => (
  <li style={itemStyle}>
    <button type="button" className="week-title-button" style={titleButtonStyle} onClick={() => onOpen(row.meta.id)}>
      {row.meta.title}
    </button>
    {row.meta.urgent ? <span style={badgeStyle}>{t('tracker.urgent')}</span> : null}
    {row.overdue ? <span style={badgeStyle}>{t('tracker.overdue')}</span> : null}
    {row.due !== null || row.meta.orderNote !== '' ? (
      <div style={noteStyle}>
        {row.due !== null ? <span>{row.due}</span> : null}
        {row.due !== null && row.meta.orderNote !== '' ? <span> · </span> : null}
        {row.meta.orderNote !== '' ? <span>{row.meta.orderNote}</span> : null}
      </div>
    ) : null}
  </li>
);

const DaySection = ({
  t,
  label,
  rows,
  onOpen,
}: {
  t: WeekViewProps['t'];
  label: string;
  rows: TrackerRow[];
  onOpen(id: string): void;
}) => (
  <section aria-label={label} style={sectionStyle}>
    <h4 style={sectionHeadStyle}>{label}</h4>
    {rows.length === 0 ? (
      <p style={emptyStyle}>{t('tracker.nothing_this_day')}</p>
    ) : (
      <ul style={listStyle}>
        {rows.map((row) => (
          <Row key={row.meta.id} t={t} row={row} onOpen={onOpen} />
        ))}
      </ul>
    )}
  </section>
);

export const WeekView = ({ t, week, onOpen }: WeekViewProps) => (
  <div style={pageStyle}>
    <h2 style={titleStyle}>{t('tracker.this_week')}</h2>
    <h3 style={weekStyle}>{t('tracker.week_of', { monday: week.monday, sunday: week.sunday })}</h3>

    {week.overdue.length > 0 ? (
      <section aria-label={t('tracker.overdue_heading')} style={sectionStyle}>
        <h4 style={sectionHeadStyle}>{t('tracker.overdue_heading')}</h4>
        <ul style={listStyle}>
          {week.overdue.map((row) => (
            <Row key={row.meta.id} t={t} row={row} onOpen={onOpen} />
          ))}
        </ul>
      </section>
    ) : null}

    {week.days.map((day, index) => (
      <DaySection
        key={day.date}
        t={t}
        label={`${t(`tracker.weekday.${WEEKDAYS[index] ?? 'mon'}`)} ${day.date}`}
        rows={day.rows}
        onOpen={onOpen}
      />
    ))}
  </div>
);
