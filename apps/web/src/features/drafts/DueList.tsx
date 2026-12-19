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

// One row: when the next event is on the left, the matter on the right. The two blocks wrap onto their own lines
// on a phone, so the date always reads first.
const rowStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'flex-start',
  gap: '6px 24px',
  maxWidth: '100%',
  minHeight: 64,
  padding: 14,
};

const whenStyle: CSSProperties = { boxSizing: 'border-box', flex: '1 1 220px', minWidth: 0, maxWidth: '100%' };
const matterStyle: CSSProperties = { boxSizing: 'border-box', flex: '1 1 260px', minWidth: 0, maxWidth: '100%' };

// The bold lead of the row: the next event and the day it falls on, in words, at 16 px.
const leadStyle: CSSProperties = { display: 'block', fontSize: 16, fontWeight: 600, lineHeight: '22px', overflowWrap: 'anywhere' };

const groupHeadingStyle: CSSProperties = { margin: '16px 0 8px', fontSize: '1rem' };
const groupStyle: CSSProperties = { minWidth: 0 };

// The title reads as a title, in the serif face at 18 px, and shows it is a control when pointed at.
const titleButtonStyle: CSSProperties = {
  background: 'none',
  border: 'none',
  padding: 0,
  margin: 0,
  fontFamily: 'var(--font-serif)',
  fontWeight: 600,
  fontSize: 18,
  textAlign: 'left',
  cursor: 'pointer',
  wordBreak: 'break-word',
};

// The one grey line under the title: the court and the kind of document, at 14 px.
const metaStyle: CSSProperties = { marginTop: 4, fontSize: 14, lineHeight: '20px', overflowWrap: 'anywhere' };

const addDateStyle: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  minHeight: 44,
  padding: '6px 0',
  marginTop: 2,
  background: 'none',
  border: 'none',
  fontSize: 15,
  textDecoration: 'underline',
  cursor: 'pointer',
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

// The next event of a draft: the earlier of the day its work is due and its next court date, so a hearing tomorrow is
// never filed under Later because the work on the matter is due next month.
const eventDateOf = (item: DraftMeta): string | null => {
  const due = item.dueDate ?? null;
  const next = item.nextDate ?? null;
  if (due === null) return next;
  if (next === null) return due;
  return next < due ? next : due;
};

// Whether that next event is the court date (a hearing) rather than the day the work is due.
const eventIsHearing = (item: DraftMeta): boolean => {
  const next = item.nextDate ?? null;
  return next !== null && eventDateOf(item) === next && (item.dueDate ?? null) !== next;
};

// The short label of a draft's document type. A draft made before document types existed is a petition. A type this
// build does not know has no short label and the row shows none.
const docTypeShort = (docType: string | undefined, t: T): string | null => {
  const stored = typeof docType === 'string' ? docType.trim() : '';
  const key = `doctype.short.${stored === '' ? 'petition' : stored}`;
  const word = t(key);
  return word === key ? null : word;
};

// Soonest first, by the next event. Drafts with no date at all go last.
const byNextEvent = (a: DraftMeta, b: DraftMeta): number => {
  const da = eventDateOf(a);
  const db = eventDateOf(b);
  if (da === db) return 0;
  if (da === null) return 1;
  if (db === null) return -1;
  return da < db ? -1 : 1;
};

type GroupId = 'overdue' | 'today' | 'this_week' | 'later' | 'nodate';

// The group a draft falls in, by its next event and the given day: Overdue, Today, the next seven days, Later,
// and No date set for a draft that carries neither a due date nor a next date.
const groupOf = (item: DraftMeta, today: string): GroupId => {
  const date = eventDateOf(item);
  if (date === null) return 'nodate';
  const days = daysBetween(today, date);
  if (days === null) return 'nodate';
  if (days < 0) return 'overdue';
  if (days === 0) return 'today';
  if (days <= 7) return 'this_week';
  return 'later';
};

const GROUP_ORDER: readonly GroupId[] = ['overdue', 'today', 'this_week', 'later', 'nodate'];

// The draft the Continue card offers: the most recently edited, chosen the way the home screen chooses it.
const continueIdOf = (rows: readonly DraftMeta[]): string | null => {
  let last: DraftMeta | null = null;
  for (const row of rows) {
    if (last === null || (row.updatedAt ?? '') > (last.updatedAt ?? '')) last = row;
  }
  return last === null ? null : last.id;
};

// The list hands openDraft the clicked row, so the keyboard returns to it even when the click did not focus it.
type OpenDraft = (id: string, opener?: HTMLElement | null) => void;

// continueDated: the Continue card above shows the most recently edited draft with both its labelled dates and its
// Urgent mark. Only then is that draft left out of Later; otherwise its dated row stays, so a date is never traded for
// an undated link. Today and This week keep the row: it also says how near the due day is and the court and type,
// which the card does not.
export const DueList = ({ items, today, onOpen, continueDated = false }: Omit<DueListProps, 'onOpen'> & {
  onOpen: OpenDraft;
  continueDated?: boolean;
}) => {
  const t = useT();
  const lang = useUiLang();
  const baseId = useId();
  const rows = items.filter((item) => !item.deleted).sort(byNextEvent);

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
    nodate: t('polish_due_drafts.due.no_date'),
  };

  const grouped = GROUP_ORDER.map((id) => ({
    id,
    title: groupTitle[id],
    rows: rows.filter((item) => groupOf(item, today) === id),
  }));

  // The Continue card at the top already offers the most recently edited draft with its date: it is not said a second
  // time under Later, even as the only row there. A Continue card without the date leaves the dated row in place.
  // Chosen over the live drafts in the order the shell holds them, as the shell chooses the card's draft, so a tie in
  // edit time never leaves one draft on the card and another out of Later.
  const continueId = continueIdOf(items.filter((item) => !item.deleted));
  const groups = grouped.map((group) => (
    group.id === 'later' && continueDated
      ? { ...group, rows: group.rows.filter((item) => item.id !== continueId) }
      : group
  ));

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
                const eventDate = eventDateOf(item);
                const label = item.dueDate ? dueLabel(item.dueDate, today, t) : null;
                // The leading line names the earliest event: the hearing when it comes first, else the due day.
                const eventWord = eventIsHearing(item)
                  ? t('polish_due_drafts.due.event_next')
                  : t('polish_due_drafts.due.event_due');
                const typeShort = docTypeShort(item.docType, t);
                const court = typeof item.court === 'string' ? item.court.trim() : '';
                const metaParts = [court, typeShort].filter((part): part is string => part !== null && part !== '');
                return (
                  <li key={item.id} className="due-row" style={rowStyle}>
                    <div className="due-row__when" style={whenStyle}>
                      {eventDate === null ? null : (
                        <strong style={leadStyle}>
                          {wordsOf(eventDate, lang)} · {eventWord}
                        </strong>
                      )}
                      {label ? (
                        <div style={{ fontSize: 14, marginTop: 4 }}>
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
                    </div>
                    <div className="due-row__matter" style={matterStyle}>
                      {/* The title is the advocate's own words: shown as they came. */}
                      <button type="button" className="title-link" style={titleButtonStyle} onClick={(event) => onOpen(item.id, event.currentTarget)}>
                        {item.title}
                      </button>
                      {metaParts.length === 0 ? null : (
                        <div className="muted" style={metaStyle}>
                          {metaParts.join(' · ')}
                        </div>
                      )}
                      {eventDate === null ? (
                        <button type="button" className="title-link" style={addDateStyle} onClick={(event) => onOpen(item.id, event.currentTarget)}>
                          {t('polish_due_drafts.due.add_date')}
                        </button>
                      ) : null}
                    </div>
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
