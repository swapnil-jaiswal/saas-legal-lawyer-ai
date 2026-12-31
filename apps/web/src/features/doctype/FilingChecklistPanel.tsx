// Piece C1-checklist (screen half). The "Before filing" points of one document type, as real checkboxes the advocate
// ticks for this matter. The list is a reminder only: the panel says so in one line, names no count, fee, period or
// provision, and nothing here can hold a download back. The ticks are the caller's: the panel keeps no copy and hands
// the next list to onChange. The words come from the catalogue through useT, so it reads in the chosen language.
import { useId } from 'react';
import type { CSSProperties } from 'react';
import { FILING_NOTICE_KEY, filingChecklistFor, filingHeadingKey } from '@arzi/core/filingChecklist';
import type { OwnDefectCheck } from '@arzi/core/defectSettings';
import { enabledOwnChecks, ownDefectTickId } from '@arzi/core/defectSettings';
import { useDefectSettings } from '../../lib/defectSettingsStore';
import { useT } from '../../i18n/language';
import { useS2T } from '../authorities/s2Words';

export interface FilingChecklistPanelProps {
  docTypeId: string;
  checked: readonly string[];
  onChange(next: string[]): void;
  /** The file the ticks belong to, when the draft prints more than one. */
  documentName?: string;
  /** How many citations the advocate checked himself, when the screen counts them; absent says nothing at all. */
  selfCheckedCount?: number;
  /** The advocate's own checks, when the caller hands them over; the stored settings when absent. */
  ownChecks?: readonly OwnDefectCheck[];
}

// Narrow screens first: nothing has a fixed width, text wraps anywhere and a row never grows past the screen.
const sectionStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0 };

const headingStyle: CSSProperties = { fontSize: '1.125rem', margin: '0 0 6px', overflowWrap: 'anywhere' };

const noticeStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', margin: '0 0 12px', fontSize: 'var(--small-text, 13px)',
  overflowWrap: 'anywhere' };

// The count of citations the advocate checked himself: one quiet line, beside the reminder and above the points.
const selfCheckStyle: CSSProperties = { ...noticeStyle, margin: '0 0 12px' };

const listStyle: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, maxWidth: '100%' };

const rowStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, maxWidth: '100%', minWidth: 0,
  minHeight: 44 };

// A box that keeps its size in a flex row, with the line height of the text beside it, so the row stays readable on a
// narrow screen without a fixed row width.
const boxStyle: CSSProperties = { boxSizing: 'border-box', flex: '0 0 auto', width: 24, height: 24, margin: 0 };

// The label fills the row, so the whole row is the target a finger needs (44 px).
const labelStyle: CSSProperties = { display: 'flex', alignItems: 'center', flex: '1 1 auto', maxWidth: '100%', minWidth: 0,
  minHeight: 44, fontSize: '1rem', lineHeight: '24px', overflowWrap: 'anywhere' };

// An own check has a title and a plain-text description under it: both inside the one label, so the whole row ticks.
const ownLabelStyle: CSSProperties = { ...labelStyle, flexDirection: 'column', alignItems: 'flex-start',
  justifyContent: 'center', gap: 2 };
const ownDetailStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0,
  fontSize: 'var(--small-text, 13px)', overflowWrap: 'anywhere' };
const ownTagStyle: CSSProperties = { ...ownDetailStyle, fontSize: 'var(--small-text, 12px)' };

export const FilingChecklistPanel = ({ docTypeId, checked, onChange, selfCheckedCount, documentName, ownChecks }: FilingChecklistPanelProps) => {
  const t = useT();
  const t2 = useS2T();
  const settings = useDefectSettings();
  // One prefix per panel, so two panels on one page still give every box its own id.
  const prefix = useId();
  const headingId = `${prefix}-filing-heading`;
  const items = filingChecklistFor(docTypeId);
  // Own checks come after every built-in point, never in the middle; a switched-off own check is left out.
  const own = ownChecks === undefined ? enabledOwnChecks(settings) : ownChecks.filter((entry) => entry.enabled);

  // A tick is added at the end and removed wherever it was; the list the caller holds is never changed in place.
  const setTick = (id: string, on: boolean): void => {
    const next = on
      ? (checked.includes(id) ? [...checked] : [...checked, id])
      : checked.filter((value) => value !== id);
    onChange(next);
  };

  return (
    <section className="card" style={{ ...sectionStyle, padding: 16 }} aria-labelledby={headingId}>
      <h2 className="section-title" style={headingStyle} id={headingId}>
        {t(filingHeadingKey(docTypeId))}
      </h2>
      {documentName === undefined ? null : (
        <p style={{ ...noticeStyle, fontSize: '1rem', fontWeight: 600 }}>{t('filing.for_document', { document: documentName })}</p>
      )}
      <p className="muted" role="note" style={noticeStyle}>
        {t(FILING_NOTICE_KEY)}
      </p>
      {/* The citations the advocate checked himself are counted here only when the screen hands the count over: the
          court paper never says so. It stays a reminder and holds nothing back. */}
      {selfCheckedCount === undefined ? null : (
        <p style={selfCheckStyle}>{t2(selfCheckedCount === 1 ? 's2cite.checklist.self_checked_one' : 's2cite.checklist.self_checked',
          { count: selfCheckedCount })}</p>
      )}
      {items.length === 0 && own.length === 0 ? null : (
        <ul className="form-grid" style={listStyle}>
          {items.map((item, index) => {
            const boxId = `${prefix}-filing-${index}`;
            return (
              <li key={item.id} style={rowStyle}>
                <input
                  id={boxId}
                  type="checkbox"
                  style={boxStyle}
                  checked={checked.includes(item.id)}
                  onChange={(event) => setTick(item.id, event.target.checked)}
                />
                <label style={labelStyle} htmlFor={boxId}>
                  {t(item.labelKey)}
                </label>
              </li>
            );
          })}
          {own.map((item, index) => {
            const boxId = `${prefix}-own-${index}`;
            const tickId = ownDefectTickId(item.id);
            const descId = `${boxId}-desc`;
            const tagId = `${boxId}-tag`;
            const describedBy = item.description === '' ? tagId : `${descId} ${tagId}`;
            return (
              <li key={tickId} style={rowStyle}>
                <input
                  id={boxId}
                  type="checkbox"
                  style={boxStyle}
                  aria-label={item.title}
                  aria-describedby={describedBy}
                  checked={checked.includes(tickId)}
                  onChange={(event) => setTick(tickId, event.target.checked)}
                />
                <label style={ownLabelStyle} htmlFor={boxId}>
                  <span>{item.title}</span>
                  {item.description === '' ? null : (
                    <span id={descId} className="muted" style={ownDetailStyle}>{item.description}</span>
                  )}
                  <span id={tagId} className="muted" style={ownTagStyle}>{t('filing.own_tag')}</span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
