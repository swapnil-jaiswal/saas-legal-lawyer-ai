import { useEffect, useId, useRef } from 'react';
import type { CSSProperties } from 'react';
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

export interface SendPreviewProps extends HideNamePartProps {
  /** The masked body, as it will be sent. */
  json: string;
  /** The matter changed after the body was built: it must be made again. */
  outOfDate: boolean;
  busy: boolean;
  /** Why it cannot be sent yet, in plain words, else null. */
  busyReason: string | null;
  /** Marked passages this body leaves out, said in plain words, else null. */
  omitted: string | null;
  onConfirm(): void;
  onCancel(): void;
  onRefresh(): void;
}

export const SendPreview = ({ json, outOfDate, busy, busyReason, omitted, onConfirm, onCancel, onRefresh,
  visibleParts, parties, onHidePart }: SendPreviewProps) => {
  const headingId = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const t = useT();

  // Focus goes into the panel when it opens and back to the button that opened it when it goes away.
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    boxRef.current?.focus();
    return () => {
      if (opener !== null && document.contains(opener)) opener.focus();
    };
  }, []);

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
      {omitted !== null ? <p role="status" style={noteStyle}>{omitted}</p> : null}
      <VisibleNameNotice visibleParts={visibleParts} parties={parties} onHidePart={onHidePart} />
      {busy && busyReason !== null ? <p role="alert" style={warnStyle}>{busyReason}</p> : null}
      {outOfDate ? (
        <p role="alert" style={warnStyle}>
          {t('sections.preview.out_of_date')}
        </p>
      ) : null}
      <pre style={bodyStyle} tabIndex={0} aria-label={t('sections.preview.body')}>{json}</pre>
      <div style={barStyle}>
        <button type="button" onClick={onConfirm} disabled={outOfDate || busy}>{t('sections.preview.confirm')}</button>
        {/* Only "Confirm and send" waits for a running call. Cancel always works, so a preview can be dismissed at
            any moment, and making an out-of-date preview again only reads what is already on screen. */}
        <button type="button" onClick={outOfDate ? onRefresh : onCancel}>
          {outOfDate ? t('sections.preview.make_again') : t('sections.cancel')}
        </button>
      </div>
    </div>
  );
};
