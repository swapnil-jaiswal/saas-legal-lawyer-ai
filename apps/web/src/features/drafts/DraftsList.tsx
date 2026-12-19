import { useId, useState } from 'react';
import type { CSSProperties } from 'react';
import { dateInWords } from '@arzi/core/dateWords';
import type { DraftMeta, DraftStatus } from '@arzi/core/types';
import type { T } from '../../contractNext';
import type { DraftsListProps } from '../../contract';
import type { UiLang } from '@arzi/core/signaturesNext';
import { useT, useUiLang } from '../../i18n/language';
import { DateWords, dateBoxDescribedBy } from '../shared/DateWords';
import { Icon } from '../../ui/Icon';

const NOTE_MAX = 280;

// The list hands openDraft the clicked row, so the keyboard returns to it even when the click did not focus it.
type OpenDraft = (id: string, opener?: HTMLElement | null) => void;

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
  fontSize: 15,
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

const fieldStyle: CSSProperties = { marginBottom: 8, minWidth: 0 };

const labelStyle: CSSProperties = {
  display: 'block',
  fontSize: 13,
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

// The read-only line the row shows: the title, then the facts of the draft as plain words.
const readStyle: CSSProperties = { minWidth: 0, paddingRight: 72, overflowWrap: 'anywhere' };

// The title in the serif face at 18px in navy, read as a cause list reads.
const titleTextStyle: CSSProperties = {
  fontFamily: 'var(--font-serif)',
  fontWeight: 600,
  fontSize: 18,
  color: 'var(--accent)',
  wordBreak: 'break-word',
};

// The title, and beside it the words that say what state the draft is in.
const titleRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 12px' };

const dueBadgeStyle: CSSProperties = { fontSize: 13 };

const metaRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '2px 16px',
  marginTop: 4, fontSize: 14 };
const metaItemStyle: CSSProperties = { minWidth: 0, overflowWrap: 'anywhere' };

// The short label of a draft's document type. A draft made before document types existed is a petition. A type this
// build does not know has no short label and the row shows none.
const docTypeShort = (docType: string | undefined, t: T): string | null => {
  const stored = typeof docType === 'string' ? docType.trim() : '';
  const key = `doctype.short.${stored === '' ? 'petition' : stored}`;
  const word = t(key);
  return word === key ? null : word;
};

// Compares two YYYY-MM-DD dates as UTC midnights, so the result does not depend on the
// browser's time zone.
const isOverdue = (dueDate: string | null, today: string): boolean => {
  if (!dueDate) return false;
  const due = Date.parse(`${dueDate}T00:00:00Z`);
  const now = Date.parse(`${today}T00:00:00Z`);
  if (Number.isNaN(due) || Number.isNaN(now)) return false;
  return due < now;
};

// Item 13: "Edited 2 days ago", from the record's updated time (updatedAt) and the given day, both compared as UTC
// midnights so the browser's time zone cannot move the answer by a day. A time after the given day reads as today.
const editedDaysAgo = (updatedAt: string, today: string): number | null => {
  const day = typeof updatedAt === 'string' ? updatedAt.slice(0, 10) : '';
  const then = Date.parse(`${day}T00:00:00Z`);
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

const DraftRow = ({
  draft,
  today,
  statuses,
  onOpen,
  onUpdateMeta,
  t,
  lang,
}: {
  draft: DraftMeta;
  today: string;
  statuses: DraftStatus[];
  onOpen: OpenDraft;
  onUpdateMeta(id: string, patch: Parameters<DraftsListProps['onUpdateMeta']>[1]): void;
  t: T;
  lang: UiLang;
}) => {
  const fieldId = useId();
  const dueId = `${fieldId}-due`;
  const nextId = `${fieldId}-next`;
  const typeShort = docTypeShort(draft.docType, t);
  const court = typeof draft.court === 'string' ? draft.court.trim() : '';
  const edited = editedWords(draft.updatedAt, today, t);
  const [datesOpen, setDatesOpen] = useState(false);
  const datesButtonId = `${fieldId}-dates-button`;
  const datesBodyId = `${fieldId}-dates-body`;
  const titleId = `${fieldId}-title`;

  return (
    <li className="draft-row" style={cardStyle}>
      <div style={topStyle}>
      <div style={readStyle}>
        <div style={titleRowStyle}>
          <span id={titleId} style={titleTextStyle}>{draft.title}</span>
          {draft.status === 'archived' ? (
            <span className="badge" style={{ fontSize: 13 }}> {t('status.archived')}</span>
          ) : null}
          {isOverdue(draft.dueDate, today) ? (
            <span className="badge badge--danger" style={dueBadgeStyle}>
              <Icon name="triangle-alert" size={18} />
              {t('tracker.overdue')}
            </span>
          ) : null}
        </div>
        {/* Item 13: a cause-list row reads title, then the type, the court and when it was last edited. */}
        <div style={metaRowStyle}>
          {typeShort === null ? null : (
            <span className="badge" style={{ fontSize: 13 }}>{typeShort}</span>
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
              <span className="badge badge--danger" style={{ fontSize: 13 }}>{t('drafts.field.urgent')}</span>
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
        onClick={() => setDatesOpen((open) => !open)}
      >
        {t('polish_due_drafts.drafts.dates')}
      </button>
      </div>

      <div id={datesBodyId} role="region" aria-labelledby={datesButtonId} className="span-all" style={datesBodyStyle} hidden={!datesOpen}>
        <div className="card" style={{ boxSizing: 'border-box', maxWidth: '100%', minWidth: 0, padding: 14 }}>
          <div className="form-grid form-grid--narrow">
            <div style={fieldStyle}>
              <label style={labelStyle} htmlFor={`${fieldId}-status`}>
                {t('drafts.field.status')}
              </label>
              <select
                id={`${fieldId}-status`}
                style={controlStyle}
                value={draft.status}
                onChange={(event) => onUpdateMeta(draft.id, { status: event.target.value as DraftStatus })}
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
                value={draft.dueDate ?? ''}
                aria-describedby={dateBoxDescribedBy(dueId, draft.dueDate ?? '')}
                onChange={(event) => onUpdateMeta(draft.id, { dueDate: event.target.value || null })}
              />
              <DateWords id={dueId} value={draft.dueDate ?? ''} />
            </div>

            <div className="check-cell" style={checkRowStyle}>
              <input
                id={`${fieldId}-urgent`}
                type="checkbox"
                style={checkBoxStyle}
                checked={draft.urgent}
                onChange={(event) => onUpdateMeta(draft.id, { urgent: event.target.checked })}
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
                value={draft.nextDate ?? ''}
                aria-describedby={dateBoxDescribedBy(nextId, draft.nextDate ?? '')}
                onChange={(event) =>
                  onUpdateMeta(draft.id, { nextDate: event.target.value || null, nextDateFrom: 'advocate' })
                }
              />
              <DateWords id={nextId} value={draft.nextDate ?? ''} />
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
                value={draft.orderNote}
                onChange={(event) => onUpdateMeta(draft.id, { orderNote: event.target.value })}
              />
            </div>
          </div>
        </div>
      </div>
    </li>
  );
};

export const DraftsList = ({ drafts, today, onOpen, onUpdateMeta, statuses, t: boundT }: Omit<DraftsListProps, 'onOpen'> & { onOpen: OpenDraft }) => {
  // A caller that binds the catalogue keeps that binding; otherwise the list reads in the interface language.
  const fromLang = useT();
  const t = boundT ?? fromLang;
  const lang = useUiLang();
  const visible = drafts.filter((draft) => !draft.deleted);

  if (visible.length === 0) {
    return (
      <p className="empty-state">
        <Icon name="files" size={18} />
        <span>{t('drafts.empty')}</span>
      </p>
    );
  }

  return (
    <ul className="row-list" style={listStyle}>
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
        />
      ))}
    </ul>
  );
};
