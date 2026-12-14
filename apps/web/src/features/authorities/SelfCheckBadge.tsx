// S2-6: one citation's status where it is listed: the citation check panel, the download checks and the checklist.
// 'self_checked' always reads "Checked by you, not by the app" and never looks like an Indian Kanoon confirmation:
// a dashed, grey outline, no green, and the word Confirmed is never used for it. The recorded facts are shown as the
// advocate wrote them: the date is printed as stored and nothing is counted from it.
import type { CSSProperties } from 'react';
import type { CitationOutcome, SelfCheckRecord, SelfCheckSource } from '@arzi/core/selfCheck';
import { useS2T } from './s2Words';

export interface SelfCheckBadgeProps { outcome: CitationOutcome; record: SelfCheckRecord | null;
  /** Shown only when outcome.mayRecord: opens the form for this one citation. */
  onOpenForm?(): void }

/**
 * What one listed citation row needs from the screen that holds the draft: its outcome, the record stored for it and
 * the one way to open its form. Passed by intersection in the component file, never in contract.ts, so a screen that
 * does not hand it over renders exactly as before.
 */
export interface SelfCheckControls {
  outcomeOf(key: string): CitationOutcome;
  recordOf(key: string): SelfCheckRecord | null;
  onOpenForm(key: string): void;
}

// Narrow screens first: the badge wraps instead of pushing the row sideways.
const boxStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', margin: '0 0 8px', overflowWrap: 'anywhere' };

// A dashed grey outline, so a check the advocate made himself is never read as the app's own green confirmation.
const badgeStyle: CSSProperties = {
  maxWidth: '100%',
  border: '1px dashed var(--ink-soft)',
  fontSize: '0.85em',
  overflowWrap: 'anywhere',
};

const sentenceStyle: CSSProperties = { ...boxStyle, margin: '0 0 6px' };

const detailStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', margin: '0 0 8px', padding: 0,
  overflowWrap: 'anywhere' };

const termStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', fontSize: '0.85em',
  overflowWrap: 'anywhere' };

const valueStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', margin: '0 0 4px', overflowWrap: 'anywhere' };

// The one control: never wider than the row, and its long words wrap instead of pushing a narrow screen sideways.
const buttonStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', overflowWrap: 'anywhere' };

// The keys of the form's own choices, so the badge and the form ask for the same three places.
const WHERE_KEY: Readonly<Record<SelfCheckSource, string>> = {
  book: 's2cite.form.where.book',
  website: 's2cite.form.where.website',
  certified_copy: 's2cite.form.where.certified_copy',
};

/** Where it was checked, in the reader's words; a value this build does not know shows no row at all. */
const whereKeyOf = (where: string): string | undefined =>
  (Object.prototype.hasOwnProperty.call(WHERE_KEY, where) ? WHERE_KEY[where as SelfCheckSource] : undefined);

/**
 * One citation's self-check, as it stands beside the check the app made. `confirmed` (Indian Kanoon) and a citation
 * with nothing to say about a self-check draw nothing, so the existing list reads exactly as it did.
 */
export const SelfCheckBadge = ({ outcome, record, onOpenForm }: SelfCheckBadgeProps) => {
  const t = useS2T();

  // An Indian Kanoon confirmation keeps its own badge in the panel: the self-check is not used for it.
  if (outcome.status === 'confirmed') return null;

  // A definite problem is a stop: the advocate is told why, and no form can be opened over it.
  if (outcome.status === 'problem') {
    return (
      <p style={sentenceStyle}>
        <span className="badge badge--warn" style={badgeStyle}>{t('s2cite.status.problem')}</span>
      </p>
    );
  }

  const statusWord = outcome.status === 'self_checked'
    ? t('s2cite.status.self_checked')
    : outcome.status === 'lapsed' ? t('s2cite.status.self_lapsed') : null;

  const whereKey = record === null ? undefined : whereKeyOf(record.where);
  const reference = record === null ? '' : record.reference;
  const checkedOn = record === null ? '' : record.checkedOn;
  // The recorded facts are shown only while the record is still the one this citation carries.
  const showRecord = outcome.status === 'self_checked' && record !== null && checkedOn !== '';

  const canOpen = outcome.mayRecord && onOpenForm !== undefined;

  if (statusWord === null && !canOpen) return null;

  return (
    <div style={boxStyle}>
      {statusWord === null ? null : (
        <p style={sentenceStyle}>
          <span className="badge" style={badgeStyle}>{statusWord}</span>
        </p>
      )}

      {showRecord ? (
        <dl style={detailStyle}>
          {whereKey === undefined ? null : (
            <>
              <dt className="muted" style={termStyle}>{t('s2cite.form.where')}</dt>
              <dd style={valueStyle}>{t(whereKey)}</dd>
            </>
          )}
          {reference === '' ? null : (
            <>
              <dt className="muted" style={termStyle}>{t('s2cite.form.reference')}</dt>
              <dd style={valueStyle}>{reference}</dd>
            </>
          )}
          <dt className="muted" style={termStyle}>{t('s2cite.form.date')}</dt>
          {/* The date as the advocate entered it: never an age, never a count of days. */}
          <dd style={valueStyle}>{checkedOn}</dd>
        </dl>
      ) : null}

      {canOpen ? (
        <button type="button" style={buttonStyle} onClick={onOpenForm}>
          {t('s2cite.form.open')}
        </button>
      ) : null}
    </div>
  );
};
