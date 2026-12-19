import { useId } from 'react';
import type { CSSProperties } from 'react';
import { dateInWords } from '@arzi/core/dateWords';
import type { DraftMeta } from '@arzi/core/types';
import type { T } from '../../contractNext';
import type { DueListProps } from '../../contract';
import type { UiLang } from '@arzi/core/signaturesNext';
import { useT, useUiLang } from '../../i18n/language';
import { Icon } from '../../ui/Icon';
import { EmptyState } from '../../ui/EmptyState';

const DAY_MS = 24 * 60 * 60 * 1000;

const listStyle: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, maxWidth: '100%' };

const rowStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  padding: 14,
};

const groupHeadingStyle: CSSProperties = { margin: '16px 0 8px', fontSize: '1rem' };
const groupStyle: CSSProperties = { minWidth: 0 };

// The title reads as a title and shows it is a control when pointed at, through the shared class.
const titleButtonStyle: CSSProperties = {
  background: 'none',
  border: 'none',
  padding: 0,
  margin: 0,
  fontSize: '1.05rem',
  textAlign: 'left',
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

// Each sign is one whole sentence from the catalogue. A date that is not a date is shown as it came, never as words.
const dueLabel = (dueDate: string, today: string, t: T): { text: string; overdue: boolean } => {
  const days = daysBetween(today, dueDate);
  if (days === null) return { text: dueDate, overdue: false };
  if (days < 0) return { text: t('frame.due.overdue'), overdue: true };
  if (days === 0) return { text: t('frame.due.today'), overdue: false };
  if (days === 1) return { text: t('frame.due.tomorrow'), overdue: false };
  return { text: t('frame.due.in_days', { days }), overdue: false };
};

// Item 13: the two labelled dates of a row, always in words, never YYYY-MM-DD. A value that is not a real date is
// shown as it came, the way the due label does.
const wordsOf = (iso: string, lang: UiLang): string => dateInWords(iso, lang) ?? iso;

// Soonest first. Drafts without a due date cannot be due, so they go last.
const byDueDate = (a: DraftMeta, b: DraftMeta): number => {
  if (a.dueDate === b.dueDate) return 0;
  if (a.dueDate === null) return 1;
  if (b.dueDate === null) return -1;
  return a.dueDate < b.dueDate ? -1 : 1;
};

type GroupId = 'overdue' | 'today' | 'this_week' | 'later';

// The group a draft falls in, by the given day: Overdue, Today, the next seven days, then Later.
// A draft without a readable due date is not due soon, so it waits in Later.
const groupOf = (dueDate: string | null, today: string): GroupId => {
  if (dueDate === null) return 'later';
  const days = daysBetween(today, dueDate);
  if (days === null) return 'later';
  if (days < 0) return 'overdue';
  if (days === 0) return 'today';
  if (days <= 7) return 'this_week';
  return 'later';
};

const GROUP_ORDER: readonly GroupId[] = ['overdue', 'today', 'this_week', 'later'];

// The list hands openDraft the clicked row, so the keyboard returns to it even when the click did not focus it.
type OpenDraft = (id: string, opener?: HTMLElement | null) => void;

export const DueList = ({ items, today, onOpen }: Omit<DueListProps, 'onOpen'> & { onOpen: OpenDraft }) => {
  const t = useT();
  const lang = useUiLang();
  const baseId = useId();
  const rows = items.filter((item) => !item.deleted).sort(byDueDate);

  if (rows.length === 0) {
    return (
      <div className="due-list">
        <EmptyState icon="calendar-days" text={t('frame.due.nothing')} />
      </div>
    );
  }

  const groupTitle: Record<GroupId, string> = {
    overdue: t('design_d.due.group_overdue'),
    today: t('design_d.due.group_today'),
    this_week: t('design_d.due.group_this_week'),
    later: t('design_d.due.group_later'),
  };

  const groups = GROUP_ORDER.map((id) => ({
    id,
    title: groupTitle[id],
    rows: rows.filter((item) => groupOf(item.dueDate, today) === id),
  }));

  return (
    <div className="due-list">
      {groups.map((group) => {
        if (group.rows.length === 0) return null;
        const headingId = `${baseId}-${group.id}`;
        return (
          <section key={group.id} aria-labelledby={headingId} style={groupStyle}>
            <h2 id={headingId} className="section-title" style={groupHeadingStyle}>
              {group.title}
            </h2>
            <ul className="row-list" style={listStyle}>
              {group.rows.map((item) => {
                const label = item.dueDate ? dueLabel(item.dueDate, today, t) : null;
                return (
                  <li key={item.id} style={rowStyle}>
                    {/* The title is the advocate's own words: shown as they came. */}
                    <button type="button" className="title-link" style={titleButtonStyle} onClick={(event) => onOpen(item.id, event.currentTarget)}>
                      {item.title}
                    </button>
                    {label ? (
                      <div style={{ fontSize: 13, marginTop: 4 }}>
                        {label.overdue ? (
                          // Overdue in red with the word; its date follows in words, never as YYYY-MM-DD.
                          <span className="badge badge--danger" style={{ fontSize: 13 }}>
                            <Icon name="triangle-alert" size={18} />
                            {label.text}
                          </span>
                        ) : (
                          <span className="muted">{label.text}</span>
                        )}
                      </div>
                    ) : null}
                    {/* Item 13: the two labelled dates in words, in the interface language. */}
                    {item.dueDate ? (
                      <div style={{ fontSize: 14, marginTop: 4 }}>
                        {t('stagesix_home.due.work_due_by', { date: wordsOf(item.dueDate, lang) })}
                      </div>
                    ) : null}
                    {item.nextDate ? (
                      <div style={{ fontSize: 14, marginTop: 2 }}>
                        {t('stagesix_home.due.next_court_date', { date: wordsOf(item.nextDate, lang) })}
                      </div>
                    ) : null}
                    {item.urgent ? (
                      <div className="badge badge--danger" style={{ fontSize: 13, marginTop: 4 }}>
                        {t('frame.due.urgent')}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
};
