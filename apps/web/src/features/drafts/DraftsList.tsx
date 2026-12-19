import { useId } from 'react';
import type { CSSProperties } from 'react';
import type { DraftMeta, DraftStatus } from '@arzi/core/types';
import type { T } from '../../contractNext';
import type { DraftsListProps } from '../../contract';
import { useT } from '../../i18n/language';
import { DateWords, dateBoxDescribedBy } from '../shared/DateWords';
import { Icon } from '../../ui/Icon';
import { Fold } from '../../ui/Fold';

const NOTE_MAX = 280;

// The list hands openDraft the clicked row, so the keyboard returns to it even when the click did not focus it.
type OpenDraft = (id: string, opener?: HTMLElement | null) => void;

// The words of the list come from the catalogue: the `t` a caller binds, or the one of the interface language around
// the list, which reads in English when nothing sets it.

const listStyle: CSSProperties = { listStyle: 'none', padding: 0, maxWidth: '100%' };

const cardStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  padding: 16,
};

// The read-only line and its open button share this box: the button covers only the line, never the fold below it.
const topStyle: CSSProperties = { position: 'relative', minWidth: 0 };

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

// The fold sits below the row's buttons, in its own block, so an open fold covers nothing.
const foldWrapStyle: CSSProperties = { marginTop: 12, minWidth: 0 };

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
const readStyle: CSSProperties = { minWidth: 0, overflowWrap: 'anywhere' };

const titleTextStyle: CSSProperties = {
  fontFamily: 'var(--font-serif)',
  fontWeight: 600,
  fontSize: '1.15rem',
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

const DraftRow = ({
  draft,
  today,
  statuses,
  onOpen,
  onUpdateMeta,
  t,
}: {
  draft: DraftMeta;
  today: string;
  statuses: DraftStatus[];
  onOpen: OpenDraft;
  onUpdateMeta(id: string, patch: Parameters<DraftsListProps['onUpdateMeta']>[1]): void;
  t: T;
}) => {
  const fieldId = useId();
  const dueId = `${fieldId}-due`;
  const nextId = `${fieldId}-next`;
  const dueViewId = `${fieldId}-due-view`;
  const nextViewId = `${fieldId}-next-view`;

  return (
    <li className="draft-row" style={cardStyle}>
      <div style={topStyle}>
      <div style={readStyle}>
        <div style={titleRowStyle}>
          <span style={titleTextStyle}>{draft.title}</span>
          {docTypeShort(draft.docType, t) === null ? null : (
            <span className="badge" style={{ fontSize: 13 }}>{docTypeShort(draft.docType, t)}</span>
          )}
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
        <div style={metaRowStyle}>
          <span style={metaItemStyle}>
            <span className="muted">{t('drafts.field.status')}: </span>
            {t(`status.${draft.status}`)}
          </span>
          {draft.dueDate ? (
            <div style={metaItemStyle}>
              <span className="muted">{t('drafts.field.due_date')}: </span>
              <span className="figures">{draft.dueDate}</span>
              <DateWords id={dueViewId} value={draft.dueDate} />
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
              <span className="figures">{draft.nextDate}</span>
              <DateWords id={nextViewId} value={draft.nextDate} />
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
      </div>

      <div className="span-all" style={foldWrapStyle}>
        <Fold title={t('design_d.drafts.edit_dates')}>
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
        </Fold>
      </div>
    </li>
  );
};

export const DraftsList = ({ drafts, today, onOpen, onUpdateMeta, statuses, t: boundT }: Omit<DraftsListProps, 'onOpen'> & { onOpen: OpenDraft }) => {
  // A caller that binds the catalogue keeps that binding; otherwise the list reads in the interface language.
  const fromLang = useT();
  const t = boundT ?? fromLang;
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
        />
      ))}
    </ul>
  );
};
