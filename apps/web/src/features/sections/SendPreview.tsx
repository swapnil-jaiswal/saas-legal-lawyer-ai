import { useEffect, useId, useMemo, useRef } from 'react';
import type { CSSProperties } from 'react';
import type { Omission, OmissionKind } from '../../contract';
import { useT } from '../../i18n/language';
import { VisibleNameNotice, type HideNamePartProps } from '../matter/MaskPreview';

// The preview of one outgoing request: the exact masked body that "Confirm and send" sends, byte for byte.
// Nothing leaves the browser before the advocate has seen this. When the matter changes the panel says the
// preview is out of date and offers to make it again instead of sending a body that no longer describes the form.
// A body that leaves a marked passage out says so in words, and a button that cannot be pressed says why.
const boxStyle: CSSProperties = {
  boxSizing: 'border-box', maxWidth: '100%', marginBottom: 16, padding: 12,
  border: '1px solid #d0d0d0', borderRadius: 8,
};

const barStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 };

const bodyStyle: CSSProperties = {
  margin: 0, padding: 8, maxHeight: 240, overflow: 'auto', maxWidth: '100%',
  overflowWrap: 'anywhere', whiteSpace: 'pre-wrap', fontSize: 13, background: '#f6f6f6',
};

const warnStyle: CSSProperties = { margin: '0 0 8px', color: '#8a5a00' };
const noteStyle: CSSProperties = { margin: '0 0 8px', color: '#6b4b00' };

// The catalogue line that says why one reason left passages out. The words are the area's own, in both languages,
// so a preview read in Hindi says the same thing in Hindi.
const REASON_KEY: Readonly<Record<OmissionKind, string>> = {
  changed: 'sections.preview.omitted_reason.changed',
  unreadable: 'sections.preview.omitted_reason.unreadable',
  unread: 'sections.preview.omitted_reason.unread',
  not_permitted: 'sections.preview.omitted_reason.not_permitted',
};

/** True when the body being previewed asks for its text in Hindi, read from the body itself. */
const asksForHindi = (json: string): boolean => {
  try {
    const parsed: unknown = JSON.parse(json);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      && (parsed as Record<string, unknown>).language === 'hi';
  } catch {
    return false;
  }
};

export interface SendPreviewProps extends HideNamePartProps {
  /** The masked body, as it will be sent. */
  json: string;
  /** The matter changed after the body was built: it must be made again. */
  outOfDate: boolean;
  busy: boolean;
  /** Why it cannot be sent yet, in plain words, else null. */
  busyReason: string | null;
  /** Marked passages this body leaves out, as a reason and a count for each, else null. */
  omitted: Omission[] | null;
  onConfirm(): void;
  onCancel(): void;
  onRefresh(): void;
}

export const SendPreview = ({ json, outOfDate, busy, busyReason, omitted, onConfirm, onCancel, onRefresh,
  visibleParts, parties, onHidePart }: SendPreviewProps) => {
  const headingId = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const t = useT();
  const hindi = useMemo(() => asksForHindi(json), [json]);

  // Focus goes into the panel when it opens and back to the button that opened it when it goes away.
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    boxRef.current?.focus();
    return () => {
      if (opener !== null && document.contains(opener)) opener.focus();
    };
  }, []);

  // One whole sentence per reason, from the catalogue: the count and the reason are named, never written here.
  const omittedWords = omitted === null ? null : omitted
    .map((o) => t(o.count === 1 ? 'sections.preview.omitted_one' : 'sections.preview.omitted_many',
      { count: o.count, reason: t(REASON_KEY[o.kind]) }))
    .join(' ');

  return (
    <div
      ref={boxRef}
      role="region"
      aria-labelledby={headingId}
      tabIndex={-1}
      style={boxStyle}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onCancel();
        }
      }}
    >
      <h3 id={headingId} style={{ margin: '0 0 8px', fontSize: 16 }}>{t('sections.preview.heading')}</h3>
      <p style={{ margin: '0 0 8px', fontSize: 13 }}>
        {t('sections.preview.masked_note')}
      </p>
      {/* A Hindi draft asks the model for Hindi text. The advocate is told in plain words, before anything is sent. */}
      {hindi ? <p style={{ margin: '0 0 8px', fontSize: 13 }}>{t('sections.preview.language_hi')}</p> : null}
      {omittedWords !== null ? <p role="status" style={noteStyle}>{omittedWords}</p> : null}
      <VisibleNameNotice visibleParts={visibleParts} parties={parties} onHidePart={onHidePart} />
      {busy && busyReason !== null ? <p role="alert" style={warnStyle}>{busyReason}</p> : null}
      {outOfDate ? (
        <p role="alert" style={warnStyle}>
          {t('sections.preview.out_of_date')}
        </p>
      ) : null}
      <pre style={bodyStyle} tabIndex={0} aria-label={t('sections.preview.body')}>{json}</pre>
      <div style={barStyle}>
        <button type="button" className="btn-primary" onClick={onConfirm} disabled={outOfDate || busy}>
          {t('sections.preview.confirm')}
        </button>
        {/* Only "Confirm and send" waits for a running call. Cancel always works, so a preview can be dismissed at
            any moment, and making an out-of-date preview again only reads what is already on screen. */}
        <button type="button" onClick={outOfDate ? onRefresh : onCancel}>
          {outOfDate ? t('sections.preview.make_again') : t('sections.cancel')}
        </button>
      </div>
    </div>
  );
};
