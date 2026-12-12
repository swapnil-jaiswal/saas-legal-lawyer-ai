// Mask preview: shows exactly what will leave the browser for the relay, with each
// masked span highlighted at its own offset. The real text is never rendered here.
// The component is controlled: the workspace owns the preview, the register and the
// request; every action leaves through a prop.
import { useId, useState } from 'react';
import type { FC, ReactNode } from 'react';
import type { MaskPreviewProps } from '../../contract';
import type { MaskPreview as MaskPreviewData } from '@arzi/core/masking';

/** A warning names the kind of number, never the digits themselves. */
const warningLabels: Record<MaskPreviewData['warnings'][number], string> = {
  phone: 'Phone number',
  aadhaar_like: 'Aadhaar-like number',
};

const WARNING_HINT = 'It is not masked. Remove it from the text before sending.';

// Long text has to stay readable on a narrow screen: it wraps inside the box instead
// of scrolling sideways at 375 px.
const styles = {
  heading: { fontSize: 16, margin: '0 0 8px' },
  text: {
    boxSizing: 'border-box',
    maxWidth: '100%',
    margin: 0,
    padding: 8,
    border: '1px solid #d0d0d0',
    borderRadius: 6,
    background: '#f7f7f7',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    fontSize: 14,
    lineHeight: 1.5,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    wordBreak: 'break-word',
  },
  mark: { background: '#ffe58a', color: 'inherit', padding: '0 1px', borderRadius: 2 },
  alert: {
    boxSizing: 'border-box',
    maxWidth: '100%',
    margin: '12px 0 0',
    padding: 8,
    border: '1px solid #c66',
    borderRadius: 6,
    background: '#fdf1f1',
    color: '#7a1f1f',
  },
  alertTitle: { margin: 0, fontWeight: 600 },
  staleNote: { margin: '12px 0 0', color: '#6b4b00' },
  section: { margin: '12px 0 0', maxWidth: '100%' },
  sectionTitle: { fontSize: 15, margin: '0 0 6px' },
  list: { margin: 0, paddingLeft: 20, maxWidth: '100%', overflowWrap: 'anywhere' },
  actions: { display: 'flex', flexWrap: 'wrap', gap: 8, margin: '16px 0 0' },
  button: { boxSizing: 'border-box', padding: '8px 12px', fontSize: 15, minWidth: 0, maxWidth: '100%' },
} as const;

/**
 * Cuts the masked string into text and highlighted spans, using each span's offsets
 * as given. Out-of-order or overlapping spans are clamped so no character is lost
 * and no character is shown twice.
 */
const segmentsOf = (preview: MaskPreviewData): ReactNode[] => {
  const spans = [...preview.spans].sort((a, b) => a.start - b.start || a.end - b.end);
  const pieces: ReactNode[] = [];
  let at = 0;
  for (const span of spans) {
    const start = Math.min(Math.max(span.start, at), preview.masked.length);
    const end = Math.min(Math.max(span.end, start), preview.masked.length);
    if (start > at) pieces.push(preview.masked.slice(at, start));
    if (end > start) {
      pieces.push(
        <mark key={`${start}-${end}-${span.token}`} style={styles.mark}>
          {preview.masked.slice(start, end)}
        </mark>,
      );
    }
    at = Math.max(at, end);
  }
  if (at < preview.masked.length) pieces.push(preview.masked.slice(at));
  return pieces;
};

/** What the advocate is looking at, so a stale preview is told apart by its content. */
const signatureOf = (preview: MaskPreviewData): string =>
  JSON.stringify([preview.masked, preview.spans, preview.unmaskedHits, preview.warnings]);

export const MaskPreview: FC<MaskPreviewProps> = ({
  preview,
  suggestedNotInRegister,
  onConfirm,
  onCancel,
  onAddName,
  onRefresh,
}: MaskPreviewProps) => {
  const headingId = useId();
  const suggestionsId = useId();
  // Set when the advocate adds a name: from then on this very preview may no longer
  // match the register, so it may not be sent until a new one arrives.
  const [staleFor, setStaleFor] = useState<{ preview: MaskPreviewData; signature: string } | null>(null);

  const signature = signatureOf(preview);
  const stale = staleFor !== null && (staleFor.preview === preview || staleFor.signature === signature);
  const leaks = preview.unmaskedHits.length > 0;
  const blocked = stale || leaks;

  const handleAddName = (name: string): void => {
    setStaleFor({ preview, signature });
    onAddName(name);
  };

  return (
    <div>
      <h2 id={headingId} style={styles.heading}>
        Masked text
      </h2>
      <p style={{ margin: '0 0 6px' }}>
        This is the exact text that leaves the browser. Names are replaced by tokens and restored on the way back.
      </p>

      <section aria-labelledby={headingId}>
        <pre style={styles.text}>{segmentsOf(preview)}</pre>
      </section>

      {leaks ? (
        <div style={styles.alert} role="alert">
          <p style={styles.alertTitle}>Names not masked</p>
          <p style={{ margin: '4px 0 0' }}>
            These names would be sent as they are. Add each one to the register, then refresh the preview.
          </p>
          <ul style={styles.list}>
            {preview.unmaskedHits.map((hit, index) => (
              <li key={`${hit}-${index}`}>{hit}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {stale ? (
        <p style={styles.staleNote} role="status">
          The register changed after this preview was made. Refresh the preview before sending.
        </p>
      ) : null}

      {preview.warnings.length > 0 ? (
        <section style={styles.section} aria-labelledby={`${headingId}-warnings`}>
          <h3 id={`${headingId}-warnings`} style={styles.sectionTitle}>
            Check before sending
          </h3>
          <ul aria-label="Warnings" style={styles.list}>
            {preview.warnings.map((warning, index) => (
              <li key={`${warning}-${index}`}>
                {warningLabels[warning]}: {WARNING_HINT}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {suggestedNotInRegister.length > 0 ? (
        <section style={styles.section} aria-labelledby={suggestionsId}>
          <h3 id={suggestionsId} style={styles.sectionTitle}>
            Names found in the text
          </h3>
          <p style={{ margin: '0 0 6px' }}>
            These names are not in the party register. Add the ones that are parties, so they are masked too.
          </p>
          <ul style={styles.list}>
            {suggestedNotInRegister.map((name) => (
              <li key={name} style={{ marginBottom: 6 }}>
                <button type="button" style={styles.button} onClick={() => handleAddName(name)}>
                  {`Add ${name} to register`}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div style={styles.actions}>
        <button
          type="button"
          style={styles.button}
          onClick={() => {
            if (blocked) return;
            onConfirm();
          }}
          disabled={blocked}
        >
          Confirm and send
        </button>
        <button type="button" style={styles.button} onClick={onRefresh}>
          Refresh preview
        </button>
        <button type="button" style={styles.button} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
};
