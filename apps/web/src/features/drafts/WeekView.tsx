// Piece N-8-tracker-web: the week that holds today, Monday first, with the overdue drafts ahead of it. Each day and
// the overdue list is its own labelled region, so a screen reader can jump between them. Text arrives through `t`.
import type { CSSProperties } from 'react';
import type { TrackerRow } from '@arzi/core/signaturesNext';
import type { WeekViewProps } from '../../contractNext';
import { Icon } from '../../ui/Icon';
import { EmptyState } from '../../ui/EmptyState';
import './WeekView.css';

const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

const pageStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%' };

const titleStyle: CSSProperties = { margin: '0 0 4px', fontSize: 20 };
const weekStyle: CSSProperties = { margin: '0 0 12px', fontSize: 15 };

const sectionStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', marginBottom: 16 };
const sectionHeadStyle: CSSProperties = { margin: '0 0 6px', fontSize: 15 };

const listStyle: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, maxWidth: '100%' };

const itemStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  padding: 14,
};

// The title reads as a title and shows it is a control when pointed at, through the shared class.
const titleButtonStyle: CSSProperties = {
  background: 'none',
  border: 'none',
  padding: 0,
  margin: 0,
  textAlign: 'left',
  cursor: 'pointer',
  wordBreak: 'break-word',
};

const badgeStyle: CSSProperties = { marginLeft: 6, fontSize: 'var(--small-text, 13px)' };
const noteStyle: CSSProperties = { marginTop: 4, fontSize: 'var(--small-text, 13px)', overflowWrap: 'anywhere' };
const emptyStyle: CSSProperties = { margin: 0, fontSize: 'var(--small-text, 13px)' };

// The list hands openDraft the clicked row, so the keyboard returns to it even when the click did not focus it.
type OpenDraft = (id: string, opener?: HTMLElement | null) => void;

const Row = ({ t, row, name, onOpen }: { t: WeekViewProps['t']; row: TrackerRow; name?: string; onOpen: OpenDraft }) => (
  <li style={itemStyle}>
    <button type="button" className="title-link week-title-button" style={titleButtonStyle} aria-label={name} onClick={(event) => onOpen(row.meta.id, event.currentTarget)}>
      {row.meta.title}
    </button>
    {row.meta.urgent ? <span className="badge badge--danger" style={badgeStyle}>{t('tracker.urgent')}</span> : null}
    {row.overdue ? <span className="badge badge--danger" style={badgeStyle}>{t('tracker.overdue')}</span> : null}
    {row.due !== null || row.meta.orderNote !== '' ? (
      <div className="muted" style={noteStyle}>
        {row.due !== null ? <span className="figures">{row.due}</span> : null}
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
  names,
  onOpen,
}: {
  t: WeekViewProps['t'];
  label: string;
  rows: TrackerRow[];
  names: ReadonlyMap<string, string>;
  onOpen: OpenDraft;
}) => (
  <section aria-label={label} style={sectionStyle}>
    <h4 className="section-title" style={sectionHeadStyle}>
      <Icon name="calendar-days" size={18} />
      {label}
    </h4>
    {rows.length === 0 ? (
      <p className="muted" style={emptyStyle}>{t('tracker.nothing_this_day')}</p>
    ) : (
      <ul className="row-list" style={listStyle}>
        {rows.map((row) => (
          <Row key={row.meta.id} t={t} row={row} name={names.get(row.meta.id)} onOpen={onOpen} />
        ))}
      </ul>
    )}
  </section>
);

// A stored title that only says the draft is unnamed, or no title at all, reads alike across several drafts.
const UNTITLED = 'Untitled draft';
const isUntitled = (title: string): boolean => {
  const trimmed = title.trim();
  return trimmed === '' || trimmed === UNTITLED;
};

export const WeekView = ({ t, week, onOpen }: Omit<WeekViewProps, 'onOpen'> & { onOpen: OpenDraft }) => {
  const empty = week.overdue.length === 0 && week.days.every((day) => day.rows.length === 0);
  // One number for each untitled draft across the week, so a row on two days keeps the same name.
  const untitledIds: string[] = [];
  for (const row of [...week.overdue, ...week.days.flatMap((day) => day.rows)]) {
    if (isUntitled(row.meta.title) && !untitledIds.includes(row.meta.id)) untitledIds.push(row.meta.id);
  }
  const names = new Map<string, string>();
  for (const id of untitledIds) {
    names.set(id, untitledIds.length > 1
      ? t('tracker.untitled_draft_number', { number: untitledIds.indexOf(id) + 1 })
      : t('tracker.untitled_draft'));
  }
  return (
  <div className="week-view" style={pageStyle}>
    <h2 className="section-title" style={titleStyle}>{t('tracker.this_week')}</h2>
    <h3 className="section-title muted" style={weekStyle}>{t('tracker.week_of', { monday: week.monday, sunday: week.sunday })}</h3>

    {empty ? (
      <EmptyState icon="calendar-days" text={t('design_e.week_empty')} />
    ) : (
    <>
    {week.overdue.length > 0 ? (
      <section aria-label={t('tracker.overdue_heading')} style={sectionStyle}>
        <h4 className="section-title" style={sectionHeadStyle}>
          <Icon name="calendar-clock" size={18} />
          {t('tracker.overdue_heading')}
        </h4>
        <ul className="row-list" style={listStyle}>
          {week.overdue.map((row) => (
            <Row key={row.meta.id} t={t} row={row} name={names.get(row.meta.id)} onOpen={onOpen} />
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
        names={names}
        onOpen={onOpen}
      />
    ))}
    </>
    )}
  </div>
  );
};
