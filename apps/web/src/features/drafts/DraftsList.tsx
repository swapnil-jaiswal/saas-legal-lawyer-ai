import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { dateInWords } from '@arzi/core/dateWords';
import { isIsoDate } from '@arzi/core/drafts';
import { isSampleMatter } from '@arzi/core/sampleCase';
import { indiaDayOf } from '@arzi/core/indiaTime';
import type { DraftMeta, DraftStatus } from '@arzi/core/types';
import type { T } from '../../contractNext';
import type { DraftsListProps } from '../../contract';
import type { UiLang } from '@arzi/core/signaturesNext';
import { useT, useUiLang } from '../../i18n/language';
import { DraftDatesFields } from './DraftDatesFields';
import { Icon } from '../../ui/Icon';

// The list hands openDraft the clicked row, so the keyboard returns to it even when the click did not focus it.
type OpenDraft = (id: string, opener?: HTMLElement | null) => void;

// Told when a row's Dates form opens, and when it closes or goes away.
type DatesOpened = (id: string, open: boolean) => void;

// The words of the list come from the catalogue: the `t` a caller binds, or the one of the interface language around
// the list, which reads in English when nothing sets it.

const listStyle: CSSProperties = { listStyle: 'none', padding: 0, maxWidth: '100%' };

// A row is at least 80 px tall, and never a fixed height that would cut its words short.
const cardStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  minHeight: 80,
  padding: 16,
};

// The read-only line and its open button share this box: the button covers only the line, never the dates below it.
const topStyle: CSSProperties = { position: 'relative', minWidth: 0 };

// The quiet right-aligned link that opens the dates of a row: a 44 px target that stays above the open button.
const datesButtonStyle: CSSProperties = {
  position: 'absolute',
  top: 0,
  right: 0,
  zIndex: 1,
  minWidth: 44,
  minHeight: 44,
  padding: '6px 4px',
  background: 'none',
  border: 'none',
  color: 'var(--accent)',
  fontSize: '0.9375rem',
  textDecoration: 'underline',
  cursor: 'pointer',
};

// The dates a row opens, in their own labelled region below the row's words.
const datesBodyStyle: CSSProperties = { padding: 16, paddingTop: 0, minWidth: 0 };

// One real button covering the read-only line, so one press anywhere on the row's words opens the draft.
const openButtonStyle: CSSProperties = {
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  margin: 0,
  padding: 0,
  background: 'none',
  border: 'none',
  cursor: 'pointer',
  zIndex: 0,
};

// The read-only line the row shows: the title, then the facts of the draft as plain words.
const readStyle: CSSProperties = { minWidth: 0, paddingRight: 72, overflowWrap: 'anywhere' };

// The title in the serif face at 18px in navy, read as a cause list reads.
const titleTextStyle: CSSProperties = {
  fontFamily: 'var(--font-serif)',
  fontWeight: 600,
  fontSize: '1.125rem',
  color: 'var(--accent)',
  wordBreak: 'break-word',
};

// The title, and beside it the words that say what state the draft is in.
const titleRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 12px' };

const dueBadgeStyle: CSSProperties = { fontSize: 'var(--small-text, 13px)' };

const metaRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '2px 16px',
  marginTop: 4, fontSize: '0.875rem' };
const metaItemStyle: CSSProperties = { minWidth: 0, overflowWrap: 'anywhere' };

// The short label of a draft's document type. A draft made before document types existed is a petition. A type this
// build does not know has no short label and the row shows none.
const docTypeShort = (docType: string | undefined, t: T): string | null => {
  const stored = typeof docType === 'string' ? docType.trim() : '';
  const key = `doctype.short.${stored === '' ? 'petition' : stored}`;
  const word = t(key);
  return word === key ? null : word;
};

// A stored YYYY-MM-DD date compares in date order whatever the time zone; a value that is not a real date is
// overdue for nothing. A row is overdue when either of its dates has gone, as in Due, Week and the Tracker.
const isOverdue = (dueDate: string | null, today: string): boolean => {
  if (!dueDate || !isIsoDate(dueDate) || !isIsoDate(today)) return false;
  return dueDate < today;
};

// Item 13: "Edited 2 days ago", from the record's updated time (updatedAt) and the given day, both read as Indian
// calendar days, so an edit at 1 am IST on the 13th is today and not the 12th on the UTC clock. A time after the
// given day reads as today.
const editedDaysAgo = (updatedAt: string, today: string): number | null => {
  const at = typeof updatedAt === 'string' ? Date.parse(updatedAt) : Number.NaN;
  const day = Number.isFinite(at) ? indiaDayOf(at) : null;
  const then = day === null ? Number.NaN : Date.parse(`${day}T00:00:00Z`);
  const now = Date.parse(`${today}T00:00:00Z`);
  if (Number.isNaN(then) || Number.isNaN(now)) return null;
  return Math.max(0, Math.round((now - then) / (24 * 60 * 60 * 1000)));
};

const editedWords = (updatedAt: string, today: string, t: T): string | null => {
  const days = editedDaysAgo(updatedAt, today);
  if (days === null) return null;
  if (days === 0) return t('stagesix_home.edited.today');
  if (days === 1) return t('stagesix_home.edited.yesterday');
  return t('stagesix_home.edited.days_ago', { days });
};

// A date on the read-only line is written in words (item 13): never YYYY-MM-DD. A value that is not a real date is
// shown as it came.
const wordsOf = (iso: string, lang: UiLang): string => dateInWords(iso, lang) ?? iso;

const DraftRow = memo(function DraftRow({
  draft,
  today,
  statuses,
  onOpen,
  onUpdateMeta,
  t,
  lang,
  onDates,
  active,
  onFocusRow,
}: {
  onDates?: DatesOpened;
  draft: DraftMeta;
  today: string;
  statuses: DraftStatus[];
  onOpen: OpenDraft;
  onUpdateMeta(id: string, patch: Parameters<DraftsListProps['onUpdateMeta']>[1]): Promise<boolean>;
  t: T;
  lang: UiLang;
  active: boolean;
  onFocusRow: (id: string) => void;
}) {
  const fieldId = useId();
  const typeShort = docTypeShort(draft.docType, t);
  const court = typeof draft.court === 'string' ? draft.court.trim() : '';
  const edited = editedWords(draft.updatedAt, today, t);
  const [datesOpen, setDatesOpen] = useState(false);
  const datesButtonId = `${fieldId}-dates-button`;
  const datesBodyId = `${fieldId}-dates-body`;
  const titleId = `${fieldId}-title`;

  useEffect(() => {
    if (!datesOpen) return undefined;
    onDates?.(draft.id, true);
    return () => onDates?.(draft.id, false);
  }, [datesOpen, draft.id, onDates]);

  return (
    <li className="draft-row" style={cardStyle} data-draft-id={draft.id}>
      <div style={topStyle}>
      <div style={readStyle}>
        <div style={titleRowStyle}>
          <span id={titleId} style={titleTextStyle}>{draft.title}</span>
          {isSampleMatter(draft) ? (
            <span className="badge" style={{ fontSize: 'var(--small-text, 13px)' }}>{t('sample_case.badge')}</span>
          ) : null}
          {draft.status === 'archived' ? (
            <span className="badge" style={{ fontSize: 'var(--small-text, 13px)' }}> {t('status.archived')}</span>
          ) : null}
          {draft.status !== 'filed' && draft.status !== 'archived'
            && (isOverdue(draft.dueDate, today) || isOverdue(draft.nextDate, today)) ? (
            <span className="badge badge--danger" style={dueBadgeStyle}>
              <Icon name="triangle-alert" size={18} />
              {t('tracker.overdue')}
            </span>
          ) : null}
        </div>
        {/* Item 13: a cause-list row reads title, then the type, the court and when it was last edited. */}
        <div style={metaRowStyle}>
          {typeShort === null ? null : (
            <span className="badge" style={{ fontSize: 'var(--small-text, 13px)' }}>{typeShort}</span>
          )}
          {court === '' ? null : <span style={metaItemStyle}>{court}</span>}
          {edited === null ? null : <span style={{ ...metaItemStyle, color: 'var(--ink-soft)' }}>{edited}</span>}
          <span style={metaItemStyle}>
            <span className="muted">{t('drafts.field.status')}: </span>
            {t(`status.${draft.status}`)}
          </span>
          {draft.dueDate ? (
            <div style={metaItemStyle}>
              <span className="muted">{t('drafts.field.due_date')}: </span>
              <span>{wordsOf(draft.dueDate, lang)}</span>
            </div>
          ) : null}
          {draft.urgent ? (
            <div style={{ ...metaItemStyle, alignSelf: 'center' }}>
              <span className="badge badge--danger" style={{ fontSize: 'var(--small-text, 13px)' }}>{t('drafts.field.urgent')}</span>
            </div>
          ) : null}
          {draft.nextDate ? (
            <div style={metaItemStyle}>
              <span className="muted">{t('drafts.field.next_date')}: </span>
              <span>{wordsOf(draft.nextDate, lang)}</span>
            </div>
          ) : null}
          {draft.orderNote.trim() === '' ? null : (
            <div style={metaItemStyle}>
              <span className="muted">{t('drafts.field.note')}: </span>
              {draft.orderNote}
            </div>
          )}
        </div>
      </div>

      {/* One real button over the read-only line: a single press anywhere on the row's words opens the draft. */}
      <button
        type="button"
        className="draft-row__open"
        style={openButtonStyle}
        aria-label={draft.title}
        tabIndex={active ? 0 : -1}
        onFocus={() => onFocusRow(draft.id)}
        onClick={(event) => onOpen(draft.id, event.currentTarget)}
      />

      {/* The quiet link at the right of the row opens its dates; it sits above the open button, never inside it. */}
      <button
        type="button"
        id={datesButtonId}
        className="draft-row__dates"
        style={datesButtonStyle}
        // Named by its one visible word, and described by its draft's title, so a screen reader hears which draft
        // each "Dates" belongs to while a search for the title by name still finds only the row's open button.
        aria-describedby={titleId}
        aria-expanded={datesOpen}
        aria-controls={datesBodyId}
        tabIndex={active ? 0 : -1}
        onFocus={() => onFocusRow(draft.id)}
        onClick={() => setDatesOpen((open) => !open)}
      >
        {t('polish_due_drafts.drafts.dates')}
      </button>
      </div>

      <div id={datesBodyId} role="region" aria-labelledby={datesButtonId} className="span-all" style={datesBodyStyle} hidden={!datesOpen}>
        <div className="card" style={{ boxSizing: 'border-box', maxWidth: '100%', minWidth: 0, padding: 14 }}>
          {/* The Dates form; Due opens the same one in a sheet from "Add date". The sample case cannot be marked Filed. */}
          <DraftDatesFields fieldId={fieldId} values={draft} statuses={isSampleMatter(draft) ? statuses.filter((status) => status !== 'filed') : statuses}
            onChange={(patch) => onUpdateMeta(draft.id, patch)} t={t} />
        </div>
      </div>
    </li>
  );
});

export const DraftsList = ({ drafts, today, onOpen, onUpdateMeta, statuses, t: boundT, onDates }: Omit<DraftsListProps, 'onOpen'> & {
  onOpen: OpenDraft; onDates?: DatesOpened }) => {
  // A caller that binds the catalogue keeps that binding; otherwise the list reads in the interface language.
  const fromLang = useT();
  const t = boundT ?? fromLang;
  const lang = useUiLang();
  // Newest edited first, as the Drafts view reads, by the instant its stamp names; equal instants keep input order.
  const visible = useMemo(() => {
    const instant = (draft: DraftMeta): number => {
      const at = Date.parse(draft.updatedAt ?? '');
      return Number.isNaN(at) ? 0 : at;
    };
    return drafts.filter((draft) => !draft.deleted).sort((a, b) => instant(b) - instant(a));
  }, [drafts]);

  // One row in the tab order: the list is walked with the arrow keys, Home and End, so three hundred drafts are not
  // three hundred stops for Tab. A focus landing on a row makes that row the one in the tab order.
  const listRef = useRef<HTMLUListElement | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const active = activeId !== null && visible.some((draft) => draft.id === activeId)
    ? activeId
    : (visible[0]?.id ?? null);
  const onFocusRow = useCallback((id: string): void => { setActiveId(id); }, []);
  const onKeyDown = (event: ReactKeyboardEvent<HTMLUListElement>): void => {
    const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    // A key pressed in the row's open Dates form belongs to that form's own select and inputs, not to the list.
    const el = event.target instanceof Element ? event.target : null;
    if (el === null || el.closest('.draft-row__open, .draft-row__dates') === null) return;
    const rows = Array.from(listRef.current?.querySelectorAll<HTMLLIElement>(':scope > li.draft-row') ?? []);
    if (rows.length === 0) return;
    const target = el.closest<HTMLLIElement>('li.draft-row');
    const at = target === null ? -1 : rows.indexOf(target);
    const next = event.key === 'Home' ? 0
      : event.key === 'End' ? rows.length - 1
        : event.key === 'ArrowDown' ? Math.min(rows.length - 1, Math.max(0, at) + (at < 0 ? 0 : 1))
          : Math.max(0, at - 1);
    const row = rows[next];
    if (row === undefined) return;
    event.preventDefault();
    const id = row.getAttribute('data-draft-id');
    if (id !== null) setActiveId(id);
    row.querySelector<HTMLButtonElement>('.draft-row__open')?.focus();
  };

  if (visible.length === 0) {
    return (
      <p className="empty-state">
        <Icon name="files" size={18} />
        <span>{t('drafts.empty')}</span>
      </p>
    );
  }

  return (
    <ul ref={listRef} className="row-list" style={listStyle} onKeyDown={onKeyDown}>
      {visible.map((draft) => (
        <DraftRow
          key={draft.id}
          draft={draft}
          today={today}
          statuses={statuses}
          onOpen={onOpen}
          onUpdateMeta={onUpdateMeta}
          t={t}
          lang={lang}
          onDates={onDates}
          active={draft.id === active}
          onFocusRow={onFocusRow}
        />
      ))}
    </ul>
  );
};
